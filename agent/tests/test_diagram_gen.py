"""Diagram generation helpers (no AI calls): planning, normalizing, gate wiring."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import diagrams  # noqa: E402
import schemas  # noqa: E402


def recipe(techs, check=True):
    step = {"id": "s1", "instruction": "Do it.", "techniques": [{"name": t} for t in techs]}
    if check:
        step["check_moment"] = {"ask_to_see": "the pan", "looks_right": "golden"}
    return {"id": "r1", "steps": [step]}


def test_core_names_use_core_diagrams():
    gen, core = diagrams.plan_targets(recipe(["Whisk", "Sauté", "deglaze"]))
    assert {c["diagram_id"] for c in core} == {"core_whisk", "core_stir_saute"}
    assert [t.diagram_id for t in gen] == ["r1_tech_deglaze", "r1_ref_s1"]


def test_reference_cards_are_capped():
    r = {"id": "r1", "steps": [
        {"id": f"s{i}", "instruction": "x", "techniques": [], "check_moment": {"ask_to_see": "a", "looks_right": "b"}}
        for i in range(1, 10)
    ]}
    gen, _ = diagrams.plan_targets(r)
    assert len([t for t in gen if t.kind == "reference"]) == diagrams.MAX_REFERENCE_CARDS


def test_normalize_fixes_only_mechanical_slips():
    spec = {
        "id": "x", "schema_version": 1, "kind": "technique", "title": "T", "intent": "i", "duration_ms": 3000,
        "template": {"type": "size_guide", "compare_to": "pea", "caption": "Small even dice, pea-sized"},
        "elements": [
            {"id": "p", "type": "prefab", "name": "pan", "cx": 100, "cy": 120, "size": 120},
            {"id": "a", "type": "arrow", "points": [{"x": 10, "y": 20}, {"x": 30, "y": 40}], "origin": {"x": 5, "y": 6}},
            {"id": "l", "type": "label", "text": "This label is far too long for the card", "x": 160, "y": 30},
        ],
    }
    out = diagrams.normalize(spec)
    p, a, l = out["elements"]
    assert (p["x"], p["y"]) == (100, 120) and "cx" not in p
    assert a["points"] == [[10, 20], [30, 40]] and a["origin"] == [5, 6]
    assert len(l["text"]) <= 24 and len(out["template"]["caption"]) <= 24
    assert schemas.errors("diagram", out) == []


def test_gemini_schema_puts_what_before_where():
    props = list(diagrams._llm_diagram_schema()["properties"]["elements"]["items"]["properties"])
    assert props.index("name") < props.index("x")
    assert props.index("text") < props.index("y")
