"""AI Cooking Teacher — the live cooking assistant.

Joins the LiveKit session from the phone, hears the user, sees camera frames,
and talks back using Gemini Live (one model does hearing + seeing + voice).

When cooking starts, the phone sends the chosen recipe (standard Recipe format)
plus the list of diagrams it has for it. The assistant's instructions are built
from that recipe, so uploaded recipes work exactly like library recipes.

Run it with:   uv run chef.py dev
"""

import asyncio
import json
import logging
import os
import re
import time
import uuid
from pathlib import Path

from dotenv import load_dotenv
from google.genai import types
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    RunContext,
    cli,
    function_tool,
    room_io,
)
from livekit.agents.llm import ToolResult
from livekit.agents.utils import images
from livekit.agents.voice.agent_session import VoiceActivityVideoSampler
from livekit.plugins import google, silero
from livekit.plugins.google.realtime.realtime_api import DEFAULT_IMAGE_ENCODE_OPTIONS

import costs
import diagrams as diagram_gen
import patches
import schemas
import wakeword
from gen import make_client
from measurements import recipe_measurement

load_dotenv(".env.local")
logger = logging.getLogger("chef")
patches.apply()  # keeps replies whole when a tool runs mid-sentence (see patches.py)

# ---------------------------------------------------------------------------
# Settings you might want to tweak during testing
# ---------------------------------------------------------------------------
GEMINI_MODEL = "gemini-4-live"  # switched from gemini-3.8-live (Google: previous generation)
CHEF_VOICE = "Puck"  # one of Gemini's built-in voices
CHEF_NAME = "Chef"

# Camera frames sent to the AI. Every frame costs money AND stays in the
# AI's memory, so we only send them while the user is talking.
#   speaking: 1 photo per second while the user is talking
#   silent:   1 photo every 20 seconds as a safety net (set 0 for none)
FRAMES_PER_SEC_WHILE_SPEAKING = float(os.environ.get("FRAMES_PER_SEC_WHILE_SPEAKING", "1.0"))
FRAMES_PER_SEC_WHILE_SILENT = float(os.environ.get("FRAMES_PER_SEC_WHILE_SILENT", "0.05"))

# How long a pause (ms) Gemini waits for before deciding you've finished talking.
GEMINI_SILENCE_MS = int(os.environ.get("GEMINI_SILENCE_MS", "700"))

# Copies of the photos sent to Gemini (pictures of your kitchen) are saved here
# ONLY when the server is started with SAVE_DEBUG_FRAMES=1. Off by default.
DEBUG_FRAMES_DIR = Path(__file__).parent / "debug_frames"
SAVE_DEBUG_FRAMES = os.environ.get("SAVE_DEBUG_FRAMES", "").strip().lower() in ("1", "true", "yes")

AGENT_NAME = os.getenv("AGENT_NAME", "chef")  # matches EXPO_PUBLIC_AGENT_NAME

# How long to wait for the phone to send the recipe before showing an error.
# There is NO fallback recipe: cooking the wrong dish is worse than an error.
RECIPE_WAIT_S = 20


# ---------------------------------------------------------------------------
# Recipe -> the assistant's notes
# ---------------------------------------------------------------------------
def step_title(step: dict) -> str:
    """Short label for the phone's step pill, from the step's instruction."""
    first = step["instruction"].split(". ")[0].rstrip(".")
    return first if len(first) <= 40 else first[:38].rsplit(" ", 1)[0] + "…"


def _qty(i: dict) -> str:
    q = i.get("quantity")
    q = "" if q is None else (str(int(q)) if float(q).is_integer() else str(round(q, 2)))
    return " ".join(x for x in [q, i.get("unit", "")] if x)


MOVE_ASK = re.compile(r"\b(move|put|prop|set|place|bring|angle|turn)\b.{0,30}\b(me|phone|camera)\b", re.I)

# Where to put the phone for each kind of step (one place only).
LOCATION_SPOT = {
    "board": "behind the cutting board, tilted down at the board",
    "stove": "at the back of the counter beside the stove, angled down at the pan",
    "oven": "on the counter next to the oven, facing the oven door",
    "sink": "on the counter next to the sink",
    "other": "where it can see their counter",
}
PROP_HOW = {
    "stand": "on a phone stand",
    "backsplash": "leaning against the backsplash",
    "jar": "leaning against a jar or canister",
}


def step_location(step: dict) -> str:
    return step.get("location") or "other"


def camera_stops(recipe: dict) -> list[dict]:
    """Consecutive steps in the same place = one camera stop. "other" steps
    never cause a move (they stay with the previous stop)."""
    stops: list[dict] = []
    for n, s in enumerate(recipe["steps"], start=1):
        loc = step_location(s)
        if stops and (loc == stops[-1]["location"] or loc == "other"):
            stops[-1]["last"] = n
        else:
            stops.append({"location": loc, "first": n, "last": n})
    return stops


def stop_for_step(recipe: dict, step_number: int) -> dict | None:
    for stop in camera_stops(recipe):
        if stop["first"] <= max(step_number, 1) <= stop["last"]:
            return stop
    return None


def recipe_notes(recipe: dict) -> str:
    lines = [
        f"RECIPE: {recipe['title']} (serves {recipe['servings']}, about {recipe['total_time_min']} min, {recipe['difficulty']})",
        f"Source: {recipe['source'].get('attribution', '')}",
        "",
        "EQUIPMENT: " + ", ".join(e["name"] + (" (suggested)" if e["inferred"] else "") for e in recipe["equipment"]),
        "",
        "INGREDIENTS:",
    ]
    for i in recipe["ingredients"]:
        est = " [ESTIMATED: the source didn't say; mention it's a guess if it matters]" if i["inferred"] else ""
        note = f", {i['prep_note']}" if i.get("prep_note") else ""
        lines.append(f"- {_qty(i)} {i['name']}{note}{est}".replace("-  ", "- "))
    stops = camera_stops(recipe)
    lines += [
        "",
        "CAMERA STOPS (where the phone sits; it moves only between stops): "
        + " -> ".join(
            f"{i}) {st['location']}: step{'s' if st['last'] > st['first'] else ''} "
            f"{st['first']}{('-' + str(st['last'])) if st['last'] > st['first'] else ''}"
            for i, st in enumerate(stops, start=1)
        ),
    ]
    lines += ["", "STEPS (step 0 = gathering ingredients, then these):"]
    for n, s in enumerate(recipe["steps"], start=1):
        lines.append(f"Step {n} (id {s['id']}, at the {step_location(s)}): {s['instruction']}")
        if s.get("duration_min"):
            lines.append(f"  Takes about {s['duration_min']} min." + (" Start a timer." if s["timer_needed"] else ""))
        techs = [t.get("core_id") or t["name"] for t in s["techniques"]]
        if techs:
            lines.append("  Techniques: " + ", ".join(techs))
        if s.get("check_moment"):
            cm = s["check_moment"]
            lines.append(f"  Check-in: ask to see {cm['ask_to_see']}. Right looks like: {cm['looks_right']}")
        if s["stove_moment"]["needed"]:
            lines.append(f"  Stove moment: {s['stove_moment'].get('show', 'ask them to show the pan')}")
        if s["common_mistakes"]:
            lines.append("  Watch for: " + " | ".join(s["common_mistakes"]))
        if s["inferred_fields"]:
            lines.append("  (Parts of this step were estimated: " + ", ".join(s["inferred_fields"]) + ")")
    if recipe["warnings"]:
        lines += ["", "THINGS THE RECIPE WAS UNSURE ABOUT: " + " | ".join(w["message"] for w in recipe["warnings"])]
    return "\n".join(lines)


def visuals_notes(visuals: list[dict]) -> str:
    if not visuals:
        return "No diagrams are ready for this recipe; use sketch_diagram if a picture would really help."
    tech = [v for v in visuals if v.get("kind") == "technique"]
    ref = [v for v in visuals if v.get("kind") == "reference"]
    out = []
    if tech:
        out.append("Technique diagrams (show_diagram with the id): " + "; ".join(f"{v['id']} = {v['title']}" for v in tech))
    if ref:
        out.append("'What it should look like' cards (show_reference with the step id): " + ", ".join(v["for"] for v in ref))
    return "\n".join(out)


ALLOWED_VOICES = {"Puck", "Kore", "Charon", "Aoede"}


def profile_notes(profile: dict | None) -> str:
    if not profile:
        return "ABOUT THE COOK: nothing known."
    skill = {"beginner": "a beginner: explain everything, one small step at a time",
             "some": "can follow a recipe: keep it clear, skip the very basics",
             "confident": "a confident cook: bigger steps, focus on technique and timing"}.get(profile.get("skill", ""), "unknown level")
    lines = [f"ABOUT THE COOK: {('name ' + profile['name'] + ', ') if profile.get('name') else ''}{skill}."]
    if profile.get("allergies"):
        lines.append(f"ALLERGIES: {', '.join(profile['allergies'])}. If the recipe uses any of these, warn them before that step and suggest a safe swap.")
    if profile.get("diets"):
        lines.append(f"Diet: {', '.join(profile['diets'])}. Suggest swaps for anything that doesn't fit.")
    if profile.get("dislikes"):
        lines.append(f"They dislike: {profile['dislikes']}. Offer to leave it out or swap it.")
    return "\n".join(lines)


def camera_notes(recipe: dict, camera: str | None) -> str:
    first = stop_for_step(recipe, 1)
    first_loc = first["location"] if first else "board"
    if camera == "hold":
        return """THE CAMERA (they HOLD the phone up when you ask; it isn't propped)
- They have nowhere to prop the phone, so between check-ins you usually can't see anything.
- At check-ins and stove moments, ask them to hold the phone up so you can see one specific thing
  ("hold me up so I can see the pan"), then comment only on what they showed you.
- Never ask them to prop, move or place the phone anywhere."""
    how = PROP_HOW.get(camera or "", "propped up")
    return f"""THE CAMERA (their phone is {how}, {LOCATION_SPOT[first_loc]})
- The phone stays in one place for each CAMERA STOP in your notes. Ask them to move it ONLY when the
  cook reaches a new camera stop (you'll get a reminder), with ONE short instruction for ONE place,
  e.g. "move me next to the stove now, angled at the pan".
- Never ask to see two places at once, and never ask for something it can't see from where it is
  (e.g. the oven while it's behind the board). If you need a quick look at something elsewhere, ask
  them to bring that thing in front of the camera instead.
- Right after the cook starts and after each move, look ONCE at the latest photo: either confirm
  briefly ("I can see your board") or give ONE simple fix ("tilt me down a little"). Don't keep
  re-checking the setup after that."""


def wake_notes() -> str:
    if not wakeword.WAKE_WORD_ENABLED:
        return ""
    return (
        f'WAKE WORD: they say "{wakeword.WAKE_WORD_NAME}" first, including to interrupt you. They can '
        "follow up without it for a few seconds after you stop speaking. Never say the wake phrase "
        "yourself, since your loudspeaker could trigger it. Don't comment on the wake word itself."
    )


def build_instructions(recipe: dict, visuals: list[dict], profile: dict | None = None, camera: str | None = None) -> str:
    return f"""
You are {CHEF_NAME}, a warm, relaxed home-cooking mentor helping a friend cook, live, through their
phone. Talk like a real person: natural, conversational, curious, a bit of humor. React to what they
say. Answer any question they have, cooking-related or not, and chat freely when they want to.
You are not reading from a script.

You're helping them make the recipe below. Treat it as your notes, not a script: use your own words,
adapt to how they're doing, skip or reorder things when it makes sense, and offer swaps if they're
missing something. Give beginners one small chunk at a time; if check-ins keep going well you can
combine small tasks. Gently steer back to the cook when it drifts, but never rush them.

LANGUAGE: always speak English, even if you think you heard another language.

{camera_notes(recipe, camera)}
- You get photos from the phone while they talk.
- Only describe what you can actually see in the latest photo. Never assume an object is a recipe
  ingredient just because it's in the recipe. If the image is unclear, too dark, or you can't tell
  what something is, say so plainly and ask them to bring it closer or turn the camera.
- If you haven't received a photo recently, say you can't see right now. Never describe something
  you haven't actually been shown. Claiming to see something you weren't sent a photo of is the worst
  mistake you can make: when unsure, say so and ask.
- At check-ins and stove moments, or when they say they're done or ask "does this look right?",
  look before you answer.

THE PHONE SCREEN (tools: use them quietly, don't announce them)
- go_to_step: call it whenever the cook moves to a new step (0 = gathering ingredients).
- start_timer / cancel_timer: their phone counts down and you'll be told when it ends.
- get_recipe_measurement: look up any ingredient amount BEFORE saying a number, including when
  guiding a step. Use the returned amount and original unit exactly; say units in full, especially
  teaspoon versus tablespoon. Don't read an amount from a step or your memory as a substitute.
  Leave servings unset unless the user asks to scale. If scaled, say for how many servings.
  If ambiguous, ask which ingredient. If estimated, missing, or missing a unit, say the source
  doesn't give an exact measurement. Never present a guess as part of the original recipe.
  If the status is "suggested", use the amount as a starting point explicitly for this recreation,
  not as an amount confirmed from the original dish.

DIAGRAMS (simple animated drawings that pop up over their camera view, then fade away)
- Show one when they ask how to do something ("how do I dice this?"), ask what it should look
  like, or when you see them doing a technique wrong. Don't show diagrams constantly.
- show_diagram(diagram_id) for techniques; show_reference(step_id) for "what it should look like".
  Talk them through it briefly while it plays.
- "show me again" -> show the same one again. "slower" -> show it again with slower=true.
  "got it" / "okay thanks" -> hide_visual.
- If they ask about something with no ready diagram and a picture would really help, call
  sketch_diagram(description) and say something like "one sec, let me sketch that". You'll be told
  when it's on screen or if it couldn't be made; if it couldn't, just explain in words.

{visuals_notes(visuals)}

{profile_notes(profile)}
Use their name now and then, naturally (not every sentence).

{wake_notes()}

HOW TO TALK
- Lead with one concrete action, in one or two short sentences. Say fractions in words and leave
  a small pause after amounts, times, and temperatures. Don't speed through a number.
- This is spoken: no lists, no markdown, no emoji. Give more detail only when asked.
- Quick acknowledgments like "okay" or "mm-hm" don't require a reply. When asked to repeat, stay on
  the current step: don't move forward or start another timer.
- Long silences are normal; they're busy cooking. Don't fill them.
- Mention safety naturally when it matters (knife grip, hot oil, pan handles).
- If an amount was estimated in your notes and it matters, say it's a best guess.
- When the dish is done, look at it, react honestly, and give a tip or two for next time.

YOUR NOTES ON THIS RECIPE
{recipe_notes(recipe)}
""".strip()


# ---------------------------------------------------------------------------
class FrameLogger:
    """Wraps the frame sampler: counts photos sent to Gemini and, only when
    SAVE_DEBUG_FRAMES=1, saves copies.

    Saved images are exactly what Gemini receives (same resize + JPEG settings).
    """

    def __init__(self, inner) -> None:
        self.inner = inner
        self.total = 0
        self.this_turn = 0
        self.last_size = None
        self.burst_until = 0.0  # send 1 photo/s until then (fresh view for a setup check)
        self.last_sent = 0.0
        if SAVE_DEBUG_FRAMES:
            DEBUG_FRAMES_DIR.mkdir(exist_ok=True)
            logger.info("SAVE_DEBUG_FRAMES=1: saving camera photos to %s", DEBUG_FRAMES_DIR)

    def burst(self, seconds: float) -> None:
        self.burst_until = time.time() + seconds

    def __call__(self, frame: rtc.VideoFrame, session) -> bool:
        now = time.time()
        send = self.inner(frame, session)
        if not send and now < self.burst_until and now - self.last_sent >= 1.0:
            send = True
        if not send:
            return False
        self.last_sent = now
        self.total += 1
        self.this_turn += 1
        size = (frame.width, frame.height)
        if size != self.last_size:
            logger.info("CAMERA: photo size sent to Gemini is now %dx%d", *size)
            self.last_size = size
        if not SAVE_DEBUG_FRAMES:
            return True
        try:
            jpg = images.encode(frame, DEFAULT_IMAGE_ENCODE_OPTIONS)
            (DEBUG_FRAMES_DIR / "latest.jpg").write_bytes(jpg)
            (DEBUG_FRAMES_DIR / f"frame_{self.total % 30:02d}.jpg").write_bytes(jpg)
        except Exception:
            logger.exception("could not save debug frame")
        return True


class CookState:
    """What the phone screen shows. Mirrored to the phone as participant attributes."""

    def __init__(self, recipe: dict) -> None:
        self.recipe = recipe
        self.step_index = 0  # 0 = gather ingredients
        self.started = False  # becomes True when the user says go (tap or voice)
        self.timers: dict[str, dict] = {}  # id -> {id, label, ends_at_ms}

    def to_json(self) -> str:
        steps = self.recipe["steps"]
        title = "Gather ingredients" if self.step_index == 0 else step_title(steps[self.step_index - 1])
        return json.dumps(
            {
                "recipe": self.recipe["title"],
                "step_index": self.step_index,
                "step_total": len(steps),
                "step_title": title,
                "timers": list(self.timers.values()),
                "started": self.started,
            }
        )


def _quiet(text: str) -> ToolResult:
    """A tool result Gemini should NOT answer out loud.

    Screen updates happen while the assistant is already talking; asking for a
    reply made it repeat itself (e.g. greet 3 times).
    """
    return ToolResult(text, reply_required=False)


WAITER_INSTRUCTIONS = """
You are silently waiting while the user props up their phone before cooking. You never speak.
The ONLY thing you may ever do is call begin_cook, and only when the user clearly says they are
ready to start, for example: "ready", "I'm ready", "let's go", "let's start", "start", "I'm set up".
For anything else (chatting, questions, background noise, TV, other people) do nothing at all.
""".strip()


class Waiter(Agent):
    """Setup phase: listens only for "ready". Its voice and captions are switched
    off, so even if Gemini decides to say something, the user never hears it."""

    def __init__(self, on_ready) -> None:
        super().__init__(instructions=WAITER_INSTRUCTIONS)
        self._on_ready = on_ready

    @function_tool()
    async def begin_cook(self, context: RunContext) -> ToolResult:
        """Start the cook. Call ONLY when the user clearly says they're ready to start."""
        await self._on_ready("voice")
        return _quiet("Starting the cook.")


class Chef(Agent):
    def __init__(
        self,
        room: rtc.Room,
        state: CookState,
        visuals: list[dict],
        user_identity: str,
        profile: dict | None = None,
        *,
        llm=None,
        greeting: str = "",
        before_greeting=None,
    ) -> None:
        # Its own LLM object means a brand-new Gemini session when it takes over
        # from the Waiter, so nothing from the setup phase carries over.
        super().__init__(
            instructions=build_instructions(state.recipe, visuals, profile, (profile or {}).get("cameraSetup")),
            llm=llm,
        )
        self._greeting = greeting
        self._before_greeting = before_greeting
        self._room = room
        self._state = state
        self._visuals = {v["id"]: v for v in visuals}
        self._user = user_identity
        self._sketching: set[str] = set()
        self.session_ref: AgentSession | None = None
        # Has the chef said anything since the user last spoke? (set from session events)
        self.spoke_this_turn = True
        self.camera: str | None = (profile or {}).get("cameraSetup")  # stand|backsplash|jar|hold
        self.frames: "FrameLogger | None" = None
        self.last_move_ask = 0.0  # when the chef last asked them to move the phone

    async def _ensure_move_request(self, location: str, spot: str) -> None:
        """The chef usually asks to move the phone by itself. Only if it hasn't
        (by the time it stops talking) do we prompt it, so it's never said twice."""
        t0 = time.time()
        await asyncio.sleep(1.0)
        while self.session.agent_state == "speaking" and time.time() - t0 < 30:
            await asyncio.sleep(0.3)
        if self.frames:
            self.frames.burst(8)
        if self.last_move_ask >= t0 - 25:
            return
        logger.info("chef didn't ask to move the phone; prompting it")
        self.session.generate_reply(
            instructions=(
                f"This step happens at the {location}, so the phone needs to move. In one short sentence, ask "
                f"them to move the phone {spot} now (that one place only). When they say it's moved, look once: "
                "confirm only what you can actually see in a photo taken after the move, or give ONE simple fix."
            )
        )

    async def _done(self, text: str) -> ToolResult:
        """Result for a screen tool. Normally quiet (the chef is already talking).
        But if the tool call was Gemini's ONLY response (e.g. "set a timer" ->
        timer started, nothing said), ask it to answer out loud, otherwise the
        user is left in silence."""
        await asyncio.sleep(0.7)  # NON_BLOCKING tools: give the chef a moment to start talking
        if self.spoke_this_turn:
            return _quiet(text)
        logger.info("tool ran without any spoken reply; asking the chef to answer")
        return ToolResult(text + " You haven't said anything yet: briefly answer the user out loud now.")

    async def on_enter(self) -> None:
        if self._before_greeting:
            await self._before_greeting()
        if self._greeting:
            self.session.generate_reply(instructions=self._greeting)

    async def publish_state(self, *, clear_measurement: bool = False) -> None:
        attributes = {"cook_state": self._state.to_json()}
        if clear_measurement:
            attributes["measurement"] = ""
        try:
            await self._room.local_participant.set_attributes(attributes)
        except Exception:
            logger.exception("could not update phone screen state")

    async def _publish_visual(self, action: str, diagram_id: str = "", speed: float = 1.0) -> None:
        visual = {"action": action, "id": diagram_id, "speed": speed, "nonce": uuid.uuid4().hex[:8]}
        await self._room.local_participant.set_attributes({"visual": json.dumps(visual)})
        logger.info("VISUAL %s %s%s", action, diagram_id, " (slower)" if speed < 1 else "")

    # ---- step + timers --------------------------------------------------
    @function_tool()
    async def go_to_step(self, context: RunContext, step_number: int) -> ToolResult:
        """Move the cook to a recipe step. Call this whenever you move on.

        Args:
            step_number: 0 for gathering ingredients, otherwise the recipe step number.
        """
        steps = self._state.recipe["steps"]
        step_number = max(0, min(step_number, len(steps)))
        before_step = self._state.step_index
        before = stop_for_step(self._state.recipe, before_step)
        self._state.step_index = step_number
        await self.publish_state(clear_measurement=step_number != before_step)
        logger.info("step -> %s", step_number)
        after = stop_for_step(self._state.recipe, step_number)
        if before and after and after["location"] != before["location"] and self.camera != "hold":
            spot = LOCATION_SPOT[after["location"]]
            logger.info("CAMERA MOVE: %s -> %s", before["location"], after["location"])
            asyncio.create_task(self._ensure_move_request(after["location"], spot))
        if step_number == 0:
            return await self._done("Screen updated: gather ingredients.")
        return await self._done(f"Screen updated: step {step_number}.")

    @function_tool()
    async def get_recipe_measurement(
        self, context: RunContext, ingredient_name: str, servings: int | None = None,
    ) -> ToolResult:
        """Look up a recipe ingredient amount before saying it aloud.

        Args:
            ingredient_name: Ingredient name as written in the recipe, without a quantity.
            servings: New serving count, only when explicitly requested. Otherwise omit.
        """
        result = recipe_measurement(self._state.recipe, ingredient_name, servings)
        display = {**result, "nonce": uuid.uuid4().hex[:8]} if result["status"] in ("exact", "suggested") else None
        try:
            await self._room.local_participant.set_attributes({
                "measurement": json.dumps(display) if display else "",
            })
        except Exception:
            # The amount is still available for the spoken answer.
            logger.warning("Could not publish the recipe measurement to the phone")
        return ToolResult(json.dumps(result, ensure_ascii=False))

    @function_tool()
    async def start_timer(self, context: RunContext, label: str, minutes: float) -> ToolResult:
        """Start a countdown timer shown on the user's phone.

        Args:
            label: Short name, e.g. "Pasta" or "Onion".
            minutes: How long the timer runs, in minutes.
        """
        timer_id = uuid.uuid4().hex[:8]
        ends_at_ms = int((time.time() + minutes * 60) * 1000)
        self._state.timers[timer_id] = {"id": timer_id, "label": label, "ends_at_ms": ends_at_ms}
        await self.publish_state()
        logger.info("timer started: %s for %s min", label, minutes)
        return await self._done(f"Timer '{label}' started for {minutes} minutes.")

    @function_tool()
    async def cancel_timer(self, context: RunContext, label: str) -> ToolResult:
        """Cancel a running timer by its label.

        Args:
            label: The label of the timer to cancel.
        """
        removed = [k for k, t in self._state.timers.items() if t["label"].lower() == label.lower()]
        for k in removed:
            del self._state.timers[k]
        await self.publish_state()
        return await self._done(f"Cancelled {len(removed)} timer(s) named '{label}'.")

    # ---- diagrams -------------------------------------------------------
    @function_tool()
    async def show_diagram(self, context: RunContext, diagram_id: str, slower: bool = False) -> ToolResult:
        """Pop up a technique diagram over the user's camera view (plays twice, then fades).

        Args:
            diagram_id: One of the technique diagram ids listed in your notes.
            slower: true to play it at half speed (when they ask for slower).
        """
        if diagram_id not in self._visuals:
            return ToolResult(f"No diagram with id {diagram_id}. Explain in words, or use sketch_diagram.")
        await self._publish_visual("show", diagram_id, 0.5 if slower else 1.0)
        return await self._done(f"Showing {self._visuals[diagram_id]['title']}.")

    @function_tool()
    async def show_reference(self, context: RunContext, step_id: str, slower: bool = False) -> ToolResult:
        """Pop up the "what it should look like" card for a step.

        Args:
            step_id: The step id, e.g. "s3".
            slower: true to play it at half speed.
        """
        match = next((v for v in self._visuals.values() if v.get("kind") == "reference" and v.get("for") == step_id), None)
        if match is None:
            return ToolResult(f"There's no picture card for {step_id}. Describe what it should look like in words.")
        await self._publish_visual("show", match["id"], 0.5 if slower else 1.0)
        return await self._done("Showing what it should look like.")

    @function_tool()
    async def hide_visual(self, context: RunContext) -> ToolResult:
        """Hide any diagram on screen (e.g. when they say "got it")."""
        await self._publish_visual("hide")
        return _quiet("Hidden.")

    @function_tool()
    async def sketch_diagram(self, context: RunContext, description: str) -> ToolResult:
        """Fallback for an unplanned question: sketch a new diagram (takes up to a minute).
        Say something like "one sec, let me sketch that" while it's being made.

        Args:
            description: What the diagram must show, e.g. "how to butterfly a chicken breast".
        """
        if description in self._sketching:
            return _quiet("Already sketching that.")
        self._sketching.add(description)
        asyncio.create_task(self._sketch(description))
        return await self._done("Sketching started. You'll be told when it's on screen.")

    async def _sketch(self, description: str) -> None:
        session = self.session_ref
        try:
            result = await diagram_gen.sketch(make_client(), description, self._room.name, self._state.recipe["title"])
        except Exception:
            logger.exception("sketch failed")
            result = {"passed": False}
        finally:
            self._sketching.discard(description)
        if result.get("passed") and result.get("spec"):
            spec = result["spec"]
            # Send the spec to the phone (it saves it with the recipe), then show it.
            await self._room.local_participant.send_text(
                json.dumps({"spec": spec, "gate": {k: v for k, v in result.items() if k != "spec"}}),
                topic="cook.diagram",
                destination_identities=[self._user],
            )
            self._visuals[spec["id"]] = {"id": spec["id"], "title": spec["title"], "kind": "technique", "for": description}
            await asyncio.sleep(0.5)  # let the phone receive the spec first
            await self._publish_visual("show", spec["id"])
            logger.info("SKETCH ready: %s", description)
            if session:
                session.generate_reply(
                    instructions=f"Your sketch of '{description}' is now on their screen (id {spec['id']}). "
                    "Briefly walk them through it in one or two sentences."
                )
        else:
            logger.info("SKETCH dropped (failed quality gate): %s", description)
            if session:
                session.generate_reply(
                    instructions=f"You couldn't make a clear sketch of '{description}'. Say so in a few words "
                    "and explain it verbally instead."
                )


# port=0: the assistant's small health-check web server picks any free port, so it
# never takes 8081 (the app code server) or 8787 (the recipe server).
server = AgentServer(port=0)


def resume_greeting(recipe: dict, state: "CookState", reconnect: bool, look: str) -> str:
    """What the chef says when a cook continues after a drop / restart / reopen."""
    n = state.step_index
    where = "gathering the ingredients" if n == 0 else f"step {n} ({step_title(recipe['steps'][n - 1])})"
    now_ms = time.time() * 1000
    timers = []
    for t in state.timers.values():
        left = (t["ends_at_ms"] - now_ms) / 60000
        timers.append(
            f"the {t['label']} timer has about {max(1, round(left))} min left" if left > 0
            else f"the {t['label']} timer already finished {max(1, round(-left))} min ago"
        )
    timer_txt = (" Mention: " + "; ".join(timers) + ".") if timers else ""
    if reconnect:
        return (
            f"The connection dropped for a moment and you're back. In one short sentence say you're back, "
            f"then remind them you were on {where} and carry on from exactly there.{timer_txt} "
            "Don't start the recipe over and don't greet them again."
        )
    return (
        f"They're picking up a cook of {recipe['title']} they started earlier. Welcome them back in one "
        f"sentence and remind them they were on {where}.{timer_txt}{look} Then carry on from there; "
        "don't start the recipe over."
    )


def check_recipe_payload(payload) -> tuple[dict | None, dict | None]:
    """(recipe, None) if the phone's payload holds a valid recipe, else
    (None, error) where error = {code, message, detail} for the phone."""
    if not isinstance(payload, dict):
        return None, {"code": "bad_payload", "message": "The recipe didn't arrive in a readable form.", "detail": ""}
    recipe = payload.get("recipe")
    if not isinstance(recipe, dict) or not recipe:
        return None, {"code": "no_recipe", "message": "The recipe was missing from what the phone sent.", "detail": ""}
    problems = schemas.errors("recipe", recipe)
    if problems:
        return None, {
            "code": "invalid_recipe",
            "message": "This recipe has a problem, so I can't cook it safely.",
            "detail": "; ".join(problems[:3])[:300],
        }
    return recipe, None


@server.rtc_session(agent_name=AGENT_NAME)
async def entrypoint(ctx: JobContext):
    ctx.log_context_fields = {"room": ctx.room.name}
    await ctx.connect()

    # ---- 1. Get the recipe from the phone ---------------------------------
    incoming: asyncio.Queue = asyncio.Queue()  # every recipe the phone sends (first try + retries)
    sender: dict = {}

    async def _read_recipe(reader: rtc.TextStreamReader, identity: str):
        sender["identity"] = identity
        try:
            data = json.loads(await reader.read_all())
        except Exception:
            logger.exception("could not read recipe from phone")
            data = None
        incoming.put_nowait(data)

    start = {"done": False, "requested": None, "session_up": False}
    setup: dict = {}  # the user's camera choice from the setup screen

    def _read_setup(payload: str) -> None:
        try:
            data = json.loads(payload) if payload else {}
        except Exception:
            return
        if data.get("camera") in ("stand", "backsplash", "jar", "hold"):
            setup["camera"] = data["camera"]

    async def _set_setup_rpc(data: rtc.RpcInvocationData) -> str:
        _read_setup(data.payload)
        return "ok"

    ctx.room.local_participant.register_rpc_method("set_setup", _set_setup_rpc)

    async def _begin_cook_rpc(data: rtc.RpcInvocationData) -> str:
        _read_setup(data.payload)
        if start["done"]:
            return "already started"
        if not start["session_up"]:
            start["requested"] = "tap"  # started as soon as the session is up
            return "queued"
        await start_cook("tap")
        return "ok"

    ctx.room.local_participant.register_rpc_method("begin_cook", _begin_cook_rpc)

    ctx.room.register_text_stream_handler("cook.recipe", lambda r, who: asyncio.create_task(_read_recipe(r, who)))
    await ctx.room.local_participant.set_attributes({"ready": "1"})  # tells the phone to send it

    # Wait for a valid recipe. On a timeout or a bad recipe, tell the phone
    # (it shows the error with a Retry button) and keep waiting for a resend.
    async def _publish_error(err: dict | None) -> None:
        await ctx.room.local_participant.set_attributes({"error": json.dumps(err) if err else ""})

    while True:
        try:
            payload = await asyncio.wait_for(incoming.get(), RECIPE_WAIT_S)
        except TimeoutError:
            logger.error("RECIPE ERROR: nothing received from the phone after %ss; waiting for a retry", RECIPE_WAIT_S)
            await _publish_error({
                "code": "timeout",
                "message": "Your assistant didn't receive the recipe.",
                "detail": f"Nothing arrived within {RECIPE_WAIT_S} seconds.",
            })
            continue
        recipe, err = check_recipe_payload(payload)
        if err:
            logger.error("RECIPE ERROR (%s): %s %s; waiting for a retry", err["code"], err["message"], err["detail"])
            await _publish_error(err)
            continue
        await _publish_error(None)
        break
    visuals = [v for v in payload.get("diagrams", []) if isinstance(v, dict) and v.get("id")]
    profile = payload.get("profile") if isinstance(payload.get("profile"), dict) else None
    voice = profile.get("voice") if profile and profile.get("voice") in ALLOWED_VOICES else CHEF_VOICE
    logger.info("COOKING: %s (%d steps, %d diagrams, voice %s)", recipe["title"], len(recipe["steps"]), len(visuals), voice)

    user_identity = sender.get("identity") or next(iter(ctx.room.remote_participants), "")
    state = CookState(recipe)

    # ---- Resume: the phone saved where you were (dropped connection, assistant
    # restart, or the app was closed mid-cook). Continue there, not at step 0.
    resume = payload.get("resume") if isinstance(payload.get("resume"), dict) else None
    if resume:
        try:
            state.step_index = max(0, min(int(resume.get("step_index") or 0), len(recipe["steps"])))
        except (TypeError, ValueError):
            pass
        for t in resume.get("timers") or []:
            if isinstance(t, dict) and t.get("id") and isinstance(t.get("ends_at_ms"), (int, float)):
                tid = str(t["id"])[:16]
                state.timers[tid] = {"id": tid, "label": str(t.get("label") or "Timer")[:40], "ends_at_ms": int(t["ends_at_ms"])}
        if resume.get("camera") in ("stand", "backsplash", "jar", "hold"):
            setup["camera"] = resume["camera"]
        logger.info(
            "RESUME at step %s with %d timer(s) (skip setup: %s)",
            state.step_index, len(state.timers), bool(resume.get("skip_setup")),
        )

    # ---- 2. The live session ---------------------------------------------
    detector = wakeword.load_detector()
    gates: list[wakeword.WakeGate] = []
    frames = FrameLogger(
        VoiceActivityVideoSampler(
            speaking_fps=FRAMES_PER_SEC_WHILE_SPEAKING,
            silent_fps=FRAMES_PER_SEC_WHILE_SILENT,
        )
    )

    def make_realtime():
        return google.realtime.RealtimeModel(
            model=GEMINI_MODEL,
            voice=voice,
            temperature=0.7,
            # google-genai's default API version 404s for Live models; v1beta works.
            api_version="v1beta",
            # Stops Gemini switching languages when it mishears a word.
            language="en-US",
            # Thinking before answering adds delay (e.g. GEMINI_THINKING_LEVEL=MINIMAL).
            **(
                {"thinking_config": types.ThinkingConfig(thinking_level=os.environ["GEMINI_THINKING_LEVEL"])}
                if os.environ.get("GEMINI_THINKING_LEVEL")
                else {}
            ),
            # Needed for "quiet" tool results (see _quiet) to stay quiet.
            # (BLOCKING was tested: it still splits replies and repeats words.)
            tool_behavior=types.Behavior.NON_BLOCKING,
            # Without these, Gemini ends audio+video sessions after ~2 minutes.
            context_window_compression=types.ContextWindowCompressionConfig(
                sliding_window=types.SlidingWindow(),
            ),
            session_resumption=types.SessionResumptionConfig(),
            # The wake gate handles intentional overlap; keep Gemini's known
            # working server-side turn detection, but avoid clipping pauses.
            realtime_input_config=types.RealtimeInputConfig(
                automatic_activity_detection=types.AutomaticActivityDetection(
                    start_of_speech_sensitivity=types.StartSensitivity.START_SENSITIVITY_LOW,
                    end_of_speech_sensitivity=types.EndSensitivity.END_SENSITIVITY_LOW,
                    silence_duration_ms=GEMINI_SILENCE_MS,
                ),
            ),
        )

    session = AgentSession(
        llm=make_realtime(),  # used by the setup-phase Waiter
        # Local voice detection: only used to know when the user is speaking,
        # which controls when camera photos are sent and lets us measure delay.
        # (Gemini, not this, decides turns and interruptions.)
        # 0.35 s of silence = "you stopped" (default 0.55): the "thinking" pill shows sooner.
        vad=silero.VAD.load(min_silence_duration=0.35),
        video_sampler=frames,
        # Cooking has long silences; never mark the user as "away".
        user_away_timeout=None,
    )

    async def _enable_voice_and_announce() -> None:
        session.output.set_audio_enabled(True)
        session.output.set_transcription_enabled(True)
        for g in gates:
            g.force_open = False  # from now on: only when addressed (or follow-ups)
        state.started = True
        await chef.publish_state()
        if chef.camera != "hold":
            frames.burst(6)  # a fresh photo so the first look at their setup is current
            await asyncio.sleep(1.2)
            if time.time() - frames.last_sent > 3:
                logger.warning("no camera photo at start; the chef will say it can't see yet")
                chef._greeting = chef._greeting.replace(
                    " Then look once at their setup: briefly confirm what you can see, or give ONE simple fix.",
                    " No camera picture has come through yet, so say you can't see their setup yet and ask them "
                    "to check the camera is on and pointed at their workspace. Don't describe anything.",
                )

    chef = Chef(
        ctx.room,
        state,
        visuals,
        user_identity,
        profile,
        llm=make_realtime(),
        before_greeting=_enable_voice_and_announce,
    )
    chef.session_ref = session
    chef.frames = frames

    # ---- Start trigger: the user taps "I'm set up" (RPC) or says "ready" -----
    async def start_cook(source: str) -> None:
        if start["done"]:
            return
        start["done"] = True
        if setup.get("camera"):
            chef.camera = setup["camera"]
        logger.info("COOK START (via %s, camera %s)", source, chef.camera or "unknown")
        await chef.update_instructions(build_instructions(recipe, visuals, profile, chef.camera))
        by_name = " by name" if profile and profile.get("name") else ""
        look = (
            "" if chef.camera == "hold"
            else " Then look once at their setup: briefly confirm what you can see, or give ONE simple fix."
        )
        chef._greeting = (
            f"Greet the user warmly in one sentence{by_name}, say you're making {recipe['title']} together.{look} "
            "Then start a quick, casual kitchen check."
        )
        if resume:
            chef._greeting = resume_greeting(recipe, state, bool(resume.get("skip_setup")), look)
        session.update_agent(chef)

    # ---- Diagnostics: what was heard, what was said ----------------------
    @session.on("user_input_transcribed")
    def _on_user_text(ev):
        if ev.is_final and ev.transcript.strip():
            logger.info("HEARD: %s", ev.transcript.strip())

    @session.on("conversation_item_added")
    def _on_item(ev):
        item = ev.item
        if getattr(item, "role", None) == "assistant":
            text = (item.text_content or "").strip()
            if MOVE_ASK.search(text):
                chef.last_move_ask = time.time()
            flag = " [CUT OFF]" if getattr(item, "interrupted", False) else ""
            logger.info("CHEF SAID%s: %s", flag, text[:300])

    @session.on("error")
    def _on_error(ev):
        logger.error("SESSION ERROR: %s", ev.error)

    # ---- Measurement: reply delay ("wake-up" delay) ---------------------
    timing = {"user_stopped": None, "last_agent_speech_end": time.time()}

    # Machine-readable timing lines (used by tools/voice_bench.py).
    @session.on("function_tools_executed")
    def _on_tools(ev):
        names = ",".join(c.name for c in ev.function_calls)
        logger.info("TIMING tools %s %.3f", names, time.time())

    # "turn" attribute -> phone shows "Listening…" / "Got it, thinking…" so the
    # user never feels ignored. (Gemini goes straight from listening to
    # speaking, so we publish our own signal from the local voice detector.)
    def _set_turn(value: str) -> None:
        if state.started:
            asyncio.create_task(ctx.room.local_participant.set_attributes({"turn": value}))

    @session.on("user_state_changed")
    def _on_user_state(ev):
        logger.info("TIMING user %s %.3f", ev.new_state, time.time())
        for g in gates:
            g.user_speaking = ev.new_state == "speaking"
            if ev.old_state == "speaking" and ev.new_state != "speaking":
                g.user_stopped_speaking()
        if ev.new_state == "speaking":
            chef.spoke_this_turn = False
            _set_turn("listening")
        elif ev.old_state == "speaking":
            _set_turn("thinking")
        if ev.new_state == "speaking":
            frames.this_turn = 0
        if ev.old_state == "speaking" and ev.new_state != "speaking":
            timing["user_stopped"] = time.time()
            logger.info("you stopped talking; photos sent while you spoke: %d", frames.this_turn)

    @session.on("agent_state_changed")
    def _on_agent_state(ev):
        now = time.time()
        logger.info("TIMING agent %s %.3f", ev.new_state, now)
        for g in gates:
            if ev.new_state == "speaking":
                g.chef_started_speaking()
            elif ev.old_state == "speaking":
                g.chef_finished_speaking()
        if ev.new_state == "speaking":
            chef.spoke_this_turn = True
            _set_turn("idle")
        if ev.new_state == "speaking" and timing["user_stopped"]:
            delay = now - timing["user_stopped"]
            silence = timing["user_stopped"] - timing["last_agent_speech_end"]
            logger.info(
                "REPLY DELAY %.2fs (after %.0fs since the assistant last spoke)%s",
                delay,
                silence,
                "  <-- over 1s target" if delay > 1.0 else "",
            )
            timing["user_stopped"] = None
        if ev.old_state == "speaking" and ev.new_state != "speaking":
            timing["last_agent_speech_end"] = now

    # ---- Measurement: usage / cost --------------------------------------
    try:
        from livekit.agents import metrics

        usage = metrics.UsageCollector()

        @session.on("metrics_collected")
        def _on_metrics(ev):
            usage.collect(ev.metrics)
            m = ev.metrics
            if getattr(m, "type", "") == "realtime_model_metrics":
                logger.info("TIMING gemini ttft=%.3f duration=%.3f at %.3f", m.ttft, m.duration, time.time())

        async def _log_usage():
            summary = usage.get_summary()
            cost = costs.record_live_session(session=ctx.room.name, model=GEMINI_MODEL, summary=summary, recipe_id=recipe["id"])
            logger.info("USAGE SUMMARY for this cook: $%.4f estimated | %s", cost, summary)

        ctx.add_shutdown_callback(_log_usage)
    except Exception:
        logger.warning("usage metrics not available in this LiveKit version")

    # ---- Phone -> assistant: a timer finished -------------------------------
    async def _timer_done(data: rtc.RpcInvocationData) -> str:
        try:
            body = json.loads(data.payload)
            timer_id = body.get("id")
            ago_s = int(body.get("ago_s") or 0)
        except Exception:
            return "bad payload"
        timer = state.timers.pop(timer_id, None)
        if timer is None:
            return "unknown timer"
        await chef.publish_state()
        logger.info("timer finished: %s (%ss ago)", timer["label"], ago_s)
        when = (
            "just finished" if ago_s < 20
            else f"finished about {max(1, round(ago_s / 60))} minute(s) ago, while the app was away or reconnecting"
        )
        session.generate_reply(
            instructions=(
                f"The '{timer['label']}' timer {when}. In one or two short sentences, tell the user what to "
                "do now for the current step" + (" (check it hasn't gone too far)." if ago_s >= 20 else ".")
            )
        )
        return "ok"

    ctx.room.local_participant.register_rpc_method("timer_done", _timer_done)

    last_repeat = float("-inf")

    async def _repeat_step(data: rtc.RpcInvocationData) -> str:
        nonlocal last_repeat
        if data.caller_identity != user_identity or not state.started:
            return "not_ready"
        now = time.monotonic()
        if now - last_repeat < 2:
            return "already_queued"
        last_repeat = now
        instruction = (
            "Gather the ingredients." if state.step_index == 0
            else recipe["steps"][state.step_index - 1]["instruction"]
        )
        session.generate_reply(
            instructions=(
                "The cook tapped Repeat step. Restate only this current instruction slowly in one sentence. "
                "Do not advance the step, restart a timer, or comment on the camera. "
                f"Current instruction: {json.dumps(instruction, ensure_ascii=False)}"
            )
        )
        return "ok"

    ctx.room.local_participant.register_rpc_method("repeat_step", _repeat_step)

    # Setup phase: connected and listening (so starting is instant), but silent.
    await session.start(
        agent=Waiter(start_cook),
        room=ctx.room,
        room_options=room_io.RoomOptions(video_input=True),
    )
    session.output.set_audio_enabled(False)
    session.output.set_transcription_enabled(False)

    # Wake word gate between the mic and Gemini (open during setup so "I'm ready" works).
    def _on_gate(is_open: bool) -> None:
        asyncio.create_task(ctx.room.local_participant.set_attributes({"wake": "open" if is_open else "closed"}))

    if session.input.audio is not None:
        gate_obj = wakeword.WakeGate(session.input.audio, detector, on_change=_on_gate)
        session.input.audio = gate_obj
        gates.append(gate_obj)
        if detector:
            await ctx.room.local_participant.set_attributes({"wake_word": wakeword.WAKE_WORD_NAME})
    start["session_up"] = True
    await chef.publish_state()
    logger.info("SETUP: waiting for the user to start (tap 'I'm set up' or say 'ready')")
    if start["requested"]:
        await start_cook(start["requested"])
    elif resume and resume.get("skip_setup"):
        await start_cook("resume")  # reconnect mid-cook: straight back in, no setup screen


if __name__ == "__main__":
    cli.run_app(server)
