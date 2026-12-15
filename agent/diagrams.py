"""AI diagram generation + quality gate.

For each recipe: every technique gets a diagram (core library version when one
matches, otherwise generated) and every check moment gets a reference card.
Generated specs must pass the quality gate:
  1. valid against shared/schema/diagram.schema.json
  2. renders with the shared renderer, inside the frame, within limits
  3. a second AI pass looks at rendered frames and confirms it clearly shows
     the intended technique / result
Fail -> regenerate once with the problems -> fail again -> dropped (never shown;
the assistant explains verbally instead). Failed attempts are kept in the gate
results so the developer gallery can show them.
"""

import asyncio
import base64
import copy
import json
import logging
import re
import unicodedata
from dataclasses import dataclass

from google import genai
from google.genai import types

import schemas
from config import CHECKER_MODELS, DIAGRAM_MODELS, SHARED
from gen import AllModelsBusy, generate

logger = logging.getLogger("diagrams")

TSX = SHARED / "node_modules" / ".bin" / "tsx"
CORE_DIR = SHARED / "library" / "diagrams"
MAX_GENERATED_TECHNIQUES = 6
MAX_REFERENCE_CARDS = 4
CONCURRENCY = 4
WRITE_TIMEOUT_S = 45  # one diagram spec
CHECK_TIMEOUT_S = 30  # one visual check
STAGE_BUDGET_S = 100  # whole diagram stage; unfinished diagrams are dropped

PREFAB_GUIDE = """Prefab outlines (type "prefab", centered on x,y; `size` = width in canvas units; height ≈ factor × size):
- knife: chef's knife lying flat, tip on the LEFT, cutting edge along the BOTTOM, handle on the right (height 0.17). rotate -90 stands it upright with the tip pointing DOWN.
- hand_claw: side view of a hand in claw grip; back of hand on the left, curled knuckles on the RIGHT, fingertips tucked (height 0.82).
- hand_flat: top view of a flat open hand, fingers up (height 0.86).
- cutting_board: board seen from the side/top, wide (height 0.36).
- onion_whole (height 0.96), onion_half: dome, flat cut side DOWN, root end on the right (height 0.6).
- garlic_bulb (0.9), garlic_clove (crescent, 0.36 wide x 0.7 tall: size is its width ≈ 0.36 of 100 box).
- herb_sprig (vertical stem with leaves, 0.9 tall), carrot (horizontal, tip LEFT, leaves RIGHT, height 0.24), tomato (0.9), egg (0.92 tall).
- pan: side view frying pan, handle RIGHT (body height 0.2, top edge at y - 0.08*size). pot: side view with two handles (0.6 tall).
- spatula, spoon, whisk: horizontal, handle LEFT, head RIGHT (heights 0.28, 0.28, 0.52).
- bowl: side view, rim at y - 0.1*size (height 0.48). flame (0.6 tall). pea, coin: round (height 1.0)."""

STYLE_RULES = """You write DiagramSpec JSON for a cooking app: simple animated instructional line drawings,
like IKEA instructions styled by Apple. A fixed renderer draws them: ~2px dark-gray line art on a
white card, ONE warm accent color, flat light fills. You control only CONTENT and MOTION.

CANVAS: 320 wide x 240 tall, origin top-left, y grows DOWN. Keep every shape, at every moment of the
animation, inside x 8..312 and y 8..232 (remember prefab sizes and rotations, and dx/dy motion).

REQUIRED FIELDS PER ELEMENT TYPE (every element also needs a unique "id"):
- line: x1 y1 x2 y2 | path: d | circle: cx cy r | ellipse: cx cy rx ry | rect: x y w h (corner optional)
- polygon: points (3+) | arrow: points (2+, head end|both|none, curve optional). points are {x, y} objects.
- origin (rotation pivot) is an {x, y} object.
- prefab: name x y size  (NOT cx/cy) | label: text x y (anchor optional)
All label text and template captions: 24 characters or fewer, counting spaces.

RULES
- Show ONE idea clearly. Few shapes (aim for 4-14, never more than 24). Big, centered, uncluttered.
- role "accent" ONLY for the action: the knife's path, motion arrows, cut lines, the target marker.
  Everything else is role "base".
- At most 2 labels, each max 24 characters, plain words ("Tuck fingertips in"). Labels never overlap shapes.
- Motion: a smooth loop of 3000-6000 ms. Use dx/dy/rotate/scale/opacity/draw keyframes with t from 0 to 1.
  Make the loop seamless: values at t=1 should match t=0 (or fade out/in with opacity).
  Use `origin` for rotations (e.g. a knife rocking on its tip). `draw` (0-1) animates lines/paths/arrows
  being drawn, great for cut lines and motion arrows.
- Paths use only absolute M L H V Q C Z commands.
- No realistic hands: use the hand prefabs or none.
- For REFERENCE cards ("what should it look like?") prefer a template when one fits:
  size_guide (compare_to: pea|chickpea|blueberry|grape|coin|fingertip|thumb, piece: dice|slice|mince|chunk, caption),
  doneness_strip (steps 3-5, target_index, caption: palest=0), thickness_guide (target: thin|coats_spoon|thick, caption),
  bubble_guide (target: simmer|boil, caption). With a template, elements can be [] (the renderer draws the layout).
  If no template fits, draw it with elements (still ≤ 2 labels).

""" + PREFAB_GUIDE


@dataclass
class Target:
    kind: str  # technique | reference
    key: str  # technique core_id/name, or step id
    title: str
    intent: str
    diagram_id: str
    core_id: str | None = None


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")[:40] or "x"


def _examples() -> str:
    picks = ["claw_grip", "mince_garlic", "sear"]
    ex = [json.loads((CORE_DIR / f"{p}.json").read_text()) for p in picks]
    template_example = {
        "id": "example_size", "schema_version": 1, "kind": "reference", "title": "Dice size",
        "intent": "Onion pieces should be about the size of a pea.", "duration_ms": 3000,
        "template": {"type": "size_guide", "compare_to": "pea", "piece": "dice", "caption": "About pea-sized"},
        "elements": [],
    }
    return "\n\n".join(json.dumps(e, separators=(",", ":")) for e in [*ex, template_example])


_TOO_COMPLEX_FOR_GEMINI = {"minimum", "maximum", "minItems", "maxItems", "maxLength", "description", "$schema", "$id"}


def _strip(node):
    if isinstance(node, dict):
        return {k: _strip(v) for k, v in node.items() if k not in _TOO_COMPLEX_FOR_GEMINI}
    if isinstance(node, list):
        return [_strip(v) for v in node]
    return node


def _llm_diagram_schema() -> dict:
    """Simplified schema for Gemini's structured output.

    Gemini rejects the full schema ("too many states") because of all the
    numeric bounds and length limits. It gets the same fields without those,
    and every result is still validated against the FULL schema + renderer
    checks in the quality gate, so nothing gets looser.
    """
    s = _strip(copy.deepcopy(schemas.load("diagram")))
    # Gemini's structured output writes keys in schema order and can't go back.
    # Put "what it is" (type, name, text) BEFORE "where it is" (x, y, size...),
    # otherwise prefabs come out with a name but no position.
    order = [
        "id", "type", "role", "fill", "name", "text", "anchor",
        "x", "y", "size", "w", "h", "corner", "cx", "cy", "r", "rx", "ry",
        "x1", "y1", "x2", "y2", "d", "points", "curve", "head", "origin", "rotate", "animate",
    ]
    props = s["properties"]["elements"]["items"]["properties"]
    # Gemini skips lists-of-lists ([[x, y], ...]); ask for {x, y} objects instead
    # and convert back in normalize().
    xy = {"type": "object", "additionalProperties": False, "required": ["x", "y"],
          "properties": {"x": {"type": "number"}, "y": {"type": "number"}}}
    props["points"] = {"type": "array", "items": xy}
    props["origin"] = xy
    s["properties"]["elements"]["items"]["properties"] = {k: props[k] for k in order if k in props} | {
        k: v for k, v in props.items() if k not in order
    }
    return s


# Plain technique names that mean a core diagram, for when the analysis didn't set core_id.
CORE_ALIASES = {
    "claw grip": "claw_grip", "claw": "claw_grip",
    "halve and peel an onion": "halve_peel_onion", "peel onion": "halve_peel_onion", "halve onion": "halve_peel_onion",
    "dice onion": "dice_onion", "dice an onion": "dice_onion", "dice the onion": "dice_onion",
    "mince garlic": "mince_garlic", "rock chop": "mince_garlic", "mince": "mince_garlic",
    "slice": "slice", "slicing": "slice",
    "smash garlic": "smash_peel_garlic", "smash and peel garlic": "smash_peel_garlic", "peel garlic": "smash_peel_garlic",
    "chop herbs": "chop_herbs", "chop fresh herbs": "chop_herbs",
    "stir": "stir_saute", "saute": "stir_saute", "sauté": "stir_saute", "stir fry": "stir_saute", "stir-fry": "stir_saute",
    "toss": "toss_in_pan", "toss in pan": "toss_in_pan",
    "fold": "fold", "folding": "fold",
    "whisk": "whisk", "whisking": "whisk", "beat eggs": "whisk", "beat": "whisk",
    "flip": "flip", "flipping": "flip",
    "sear": "sear", "searing": "sear",
    "boil": "boil_vs_simmer", "simmer": "boil_vs_simmer", "boil vs simmer": "boil_vs_simmer",
    "heat levels": "heat_levels", "medium heat": "heat_levels", "high heat": "heat_levels", "low heat": "heat_levels",
}


def _core_for(tech: dict) -> str | None:
    if tech.get("core_id"):
        return tech["core_id"]
    plain = unicodedata.normalize("NFKD", tech.get("name", "")).encode("ascii", "ignore").decode()
    name = re.sub(r"[^a-z ]+", " ", plain.lower()).strip()
    name = re.sub(r"\s+", " ", name)
    return CORE_ALIASES.get(name)


def plan_targets(recipe: dict) -> tuple[list[Target], list[dict]]:
    """Decide which diagrams the recipe needs. Returns (to_generate, core_refs)."""
    rid = recipe["id"]
    to_generate: list[Target] = []
    core_refs: list[dict] = []
    seen: set[str] = set()
    for step in recipe["steps"]:
        for tech in step["techniques"]:
            core = _core_for(tech)
            key = core or _slug(tech["name"])
            if key in seen:
                continue
            seen.add(key)
            if core and (CORE_DIR / f"{core}.json").exists():
                core_refs.append({"diagram_id": f"core_{core}", "kind": "technique", "for": core})
            elif len([t for t in to_generate if t.kind == "technique"]) < MAX_GENERATED_TECHNIQUES:
                to_generate.append(
                    Target(
                        kind="technique",
                        key=tech["name"],
                        title=tech["name"].capitalize()[:40],
                        intent=f"How to {tech['name']} (as used in: {step['instruction'][:160]})",
                        diagram_id=f"{rid}_tech_{_slug(tech['name'])}",
                    )
                )
    refs = 0
    for step in recipe["steps"]:
        cm = step.get("check_moment")
        if not cm or refs >= MAX_REFERENCE_CARDS:
            continue
        refs += 1
        to_generate.append(
            Target(
                kind="reference",
                key=step["id"],
                title="What it should look like",
                intent=f"What '{cm['ask_to_see']}' should look like: {cm['looks_right']}",
                diagram_id=f"{rid}_ref_{step['id']}",
            )
        )
    return to_generate, core_refs


async def render(spec: dict, frames=(0.0, 0.4, 0.75), width=480) -> dict:
    """Run the shared renderer (Node). Returns {"errors": [...], "pngs": [base64...]}."""
    if not TSX.exists():
        return {"errors": ["renderer not installed: run `npm install` in shared/"], "pngs": []}
    proc = await asyncio.create_subprocess_exec(
        str(TSX), "tools/render-cli.ts", cwd=str(SHARED),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
    )
    payload = json.dumps({"spec": spec, "frames": list(frames), "width": width}).encode()
    try:
        out, err = await asyncio.wait_for(proc.communicate(payload), timeout=60)
    except TimeoutError:
        proc.kill()
        return {"errors": ["renderer timed out"], "pngs": []}
    try:
        return json.loads(out.decode() or "{}")
    except json.JSONDecodeError:
        return {"errors": [f"renderer failed: {err.decode()[:200]}"], "pngs": []}


async def _write_spec(client: genai.Client, t: Target, job: str, feedback: str | None, category: str) -> dict | None:
    prompt = (
        f"Write ONE DiagramSpec.\nid: {t.diagram_id}\nkind: {t.kind}\ntitle: {t.title}\n"
        f"It must clearly show: {t.intent}\n"
        "Set `intent` to one sentence describing exactly what the drawing shows."
    )
    prompt += (
        "\n\nOutput ONLY the JSON object. Field reference (JSON Schema):\n"
        + json.dumps(_llm_diagram_schema()["properties"]["elements"]["items"]["properties"], separators=(",", ":"))[:6000]
        + "\nUse [x, y] number pairs for points and origin, exactly like the examples."
    )
    if feedback:
        prompt += (
            "\n\nYOUR PREVIOUS ATTEMPT FAILED the quality check. Write a NEW spec that fixes every one of these "
            f"problems (do not repeat them):\n{feedback}"
        )
    config = types.GenerateContentConfig(
        system_instruction=STYLE_RULES + "\n\nREVIEWED EXAMPLES (match this quality and style):\n" + _examples(),
        # Plain JSON mode (no constrained schema): constrained decoding made models
        # skip optional-but-needed fields like arrow points. The full schema +
        # renderer checks in the quality gate still validate every result.
        response_mime_type="application/json",
        temperature=0.4,
    )
    resp, _ = await generate(
        client, DIAGRAM_MODELS, contents=prompt, config=config, job=job, kind="diagram", ref=t.diagram_id,
        category=category, timeout_s=WRITE_TIMEOUT_S,
    )
    try:
        spec = json.loads(resp.text or "")
    except json.JSONDecodeError:
        return None
    # The id/kind/version are ours, not the model's.
    spec.update({"id": t.diagram_id, "kind": t.kind, "schema_version": 1})
    return normalize(spec)


def _shorten(text: str, limit: int = 24) -> str:
    if len(text) <= limit:
        return text
    cut = text[: limit + 1].rsplit(" ", 1)[0].rstrip(",;:-– ")
    return cut if 0 < len(cut) <= limit else text[:limit].rstrip()


def normalize(spec: dict) -> dict:
    """Fix purely mechanical slips only (never what the drawing shows):
    prefab given cx/cy instead of x/y, and text a few characters over the limit.
    Everything is still validated and visually checked afterwards."""
    for el in spec.get("elements", []) or []:
        pts = el.get("points")
        if isinstance(pts, list) and pts and isinstance(pts[0], dict):
            el["points"] = [[p.get("x"), p.get("y")] for p in pts if isinstance(p, dict)]
        if isinstance(el.get("origin"), dict):
            el["origin"] = [el["origin"].get("x"), el["origin"].get("y")]
        if el.get("type") == "prefab":
            if "x" not in el and "cx" in el:
                el["x"] = el.pop("cx")
            if "y" not in el and "cy" in el:
                el["y"] = el.pop("cy")
        if el.get("type") == "label" and isinstance(el.get("text"), str):
            el["text"] = _shorten(el["text"])
    tp = spec.get("template")
    if isinstance(tp, dict) and isinstance(tp.get("caption"), str):
        tp["caption"] = _shorten(tp["caption"])
    return spec


CHECK_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["clear", "reason"],
    "properties": {
        "clear": {"type": "boolean", "description": "true only if a beginner would instantly understand what it shows"},
        "reason": {"type": "string", "description": "One or two sentences: what is good or what is wrong/confusing"},
    },
}


async def _vision_check(client: genai.Client, t: Target, spec: dict, pngs: list[str], job: str, category: str) -> tuple[bool, str]:
    parts = [types.Part.from_bytes(data=base64.b64decode(p), mime_type="image/png") for p in pngs]
    parts.append(
        types.Part.from_text(
            text=(
                f"These are {len(pngs)} frames from a short looping instructional diagram titled “{spec.get('title')}”.\n"
                f"It is supposed to show: {t.intent}\n"
                "Judge strictly as a cooking teacher: does it CLEARLY show that? Check the objects are recognizable, "
                "the action/result is obvious, nothing is misleading or unsafe (e.g. wrong hand position), "
                "labels are readable and not overlapping, and it isn't cluttered."
            )
        )
    )
    config = types.GenerateContentConfig(
        response_mime_type="application/json", response_json_schema=CHECK_SCHEMA, temperature=0.0
    )
    resp, _ = await generate(
        client, CHECKER_MODELS, contents=[types.Content(role="user", parts=parts)], config=config,
        job=job, kind="quality_check", ref=t.diagram_id, category=category, timeout_s=CHECK_TIMEOUT_S,
    )
    try:
        out = json.loads(resp.text or "")
        return bool(out.get("clear")), str(out.get("reason", ""))[:300]
    except json.JSONDecodeError:
        return False, "checker returned invalid JSON"


async def generate_with_gate(client: genai.Client, t: Target, job: str, category: str = "upload") -> dict:
    """Generate one diagram and run the quality gate. Returns a gate result dict."""
    feedback = None
    last_spec = None
    checks: list[dict] = []
    for attempt in (1, 2):
        checks = []
        try:
            spec = await _write_spec(client, t, job, feedback, category)
        except AllModelsBusy:
            checks.append({"name": "generated", "ok": False, "detail": "AI busy"})
            break
        if spec is None:
            checks.append({"name": "generated", "ok": False, "detail": "not valid JSON"})
            feedback = "Output valid JSON only."
            continue
        last_spec = spec

        errs = schemas.errors("diagram", spec)
        checks.append({"name": "schema", "ok": not errs, "detail": "; ".join(errs[:3])})
        if errs:
            feedback = "Schema problems: " + "; ".join(errs[:8])
            continue

        r = await render(spec)
        rend_errs = r.get("errors", [])
        checks.append({"name": "renders inside frame and limits", "ok": not rend_errs, "detail": "; ".join(rend_errs[:3])})
        if rend_errs:
            feedback = "Render problems: " + "; ".join(rend_errs[:8])
            continue

        try:
            ok, reason = await _vision_check(client, t, spec, r["pngs"], job, category)
        except AllModelsBusy:
            ok, reason = False, "checker busy"
        checks.append({"name": "AI visual check", "ok": ok, "detail": reason})
        if ok:
            return {
                "diagram_id": t.diagram_id, "kind": t.kind, "target": t.key, "source": "generated",
                "passed": True, "attempts": attempt, "checks": checks, "spec": spec,
            }
        feedback = f"The visual check said it is not clear: {reason}"
    logger.info("diagram %s dropped after quality gate", t.diagram_id)
    return {
        "diagram_id": None, "kind": t.kind, "target": t.key, "source": "generated",
        "passed": False, "attempts": 2, "checks": checks, "spec": last_spec,
    }


def _core_gate_results(core_refs: list[dict]) -> list[dict]:
    return [
        {"diagram_id": r["diagram_id"], "kind": "technique", "target": r["for"], "source": "core",
         "passed": True, "attempts": 0, "checks": [{"name": "core library (hand-reviewed)", "ok": True}]}
        for r in core_refs
    ]


def built_in_diagrams_for_recipe(recipe: dict) -> tuple[list[dict], list[dict]]:
    """Return ready-to-use technique diagrams with no generation or rendering."""
    _, core_refs = plan_targets(recipe)
    return core_refs, _core_gate_results(core_refs)


async def diagrams_for_recipe(client: genai.Client, recipe: dict, job: str) -> tuple[list[dict], list[dict], list[dict]]:
    """Returns (passed_specs, diagram_refs_for_recipe, gate_results)."""
    to_generate, core_refs = plan_targets(recipe)
    sem = asyncio.Semaphore(CONCURRENCY)

    async def one(t: Target):
        async with sem:
            return await generate_with_gate(client, t, job)

    tasks = [asyncio.create_task(one(t)) for t in to_generate]
    done, pending = await asyncio.wait(tasks, timeout=STAGE_BUDGET_S) if tasks else (set(), set())
    for p in pending:
        p.cancel()
    results = []
    for t, task in zip(to_generate, tasks):
        if task in done and not task.cancelled() and task.exception() is None:
            results.append(task.result())
        else:
            reason = "ran out of time" if task in pending else f"error: {task.exception()!r}"[:120]
            results.append({
                "diagram_id": None, "kind": t.kind, "target": t.key, "source": "generated", "passed": False,
                "attempts": 0, "checks": [{"name": "generated", "ok": False, "detail": reason}], "spec": None,
            })
    if pending:
        logger.info("diagram stage hit its %ss budget; dropped %d unfinished", STAGE_BUDGET_S, len(pending))
    gate_results = _core_gate_results(core_refs) + results
    passed = [r["spec"] for r in results if r["passed"]]
    refs = core_refs + [
        {"diagram_id": r["diagram_id"], "kind": r["kind"], "for": r["target"]} for r in results if r["passed"]
    ]
    return passed, refs, gate_results


async def sketch(client: genai.Client, description: str, session: str, recipe_title: str = "") -> dict:
    """Mid-cook fallback: one diagram for an unplanned question."""
    t = Target(
        kind="technique",
        key=description[:60],
        title=description[:40].capitalize(),
        intent=description + (f" (while cooking {recipe_title})" if recipe_title else ""),
        diagram_id=f"sketch_{_slug(description)}_{abs(hash(description + session)) % 100000}",
    )
    return await generate_with_gate(client, t, session, category="cook")
