"""Cook with what I have: photos of ingredients/fridge -> what's there + 3 ideas.

Honest by design: only lists ingredients it can actually see, and says when a
photo is too dark/blurry/far away. Respects the user's diet, allergies,
dislikes and skill level. The chosen idea becomes a full recipe via the normal
analysis pipeline (kind "idea").
"""

import json
import logging

from google import genai
from google.genai import types

from config import ANALYSIS_MODELS
from gen import AllModelsBusy, generate

logger = logging.getLogger("pantry")

SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["ingredients", "ideas"],
    "properties": {
        "ingredients": {"type": "array", "items": {"type": "string"}, "description": "Ingredients clearly visible (or given), plain names"},
        "unclear": {"type": "string", "description": "Short note if photos were too dark/blurry/far to be sure; omit if all clear"},
        "ideas": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["title", "why", "total_time_min", "difficulty", "uses", "missing"],
                "properties": {
                    "title": {"type": "string"},
                    "why": {"type": "string", "description": "One appealing sentence: why this fits what they have"},
                    "total_time_min": {"type": "integer"},
                    "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
                    "uses": {"type": "array", "items": {"type": "string"}},
                    "missing": {"type": "array", "items": {"type": "string"}, "description": "Things they likely need but weren't seen (beyond oil, salt, pepper, water)"},
                },
            },
        },
    },
}

SYSTEM = """You help a home cook decide what to make from what they already have.
1. Look carefully at the photos. List ONLY ingredients you can actually see (plus any the user typed).
   Never guess hidden items. Use simple names ("eggs", "spinach", "cheddar").
2. If a photo is too dark, blurry, far away or blocked, say so briefly in `unclear`.
3. Suggest exactly 3 different, realistic home recipes that mostly use those ingredients.
   Assume basics are available: oil, salt, pepper, water. Put anything else needed in `missing`
   (keep it short; prefer ideas with little missing).
4. Respect the user's preferences: never suggest something containing their allergens or that breaks
   their diet; avoid their dislikes; match their skill level.
Output JSON only."""


def _prefs_text(profile: dict | None) -> str:
    if not profile:
        return "No preferences given."
    parts = []
    if profile.get("diets"):
        parts.append("Diet: " + ", ".join(profile["diets"]))
    if profile.get("allergies"):
        parts.append("Allergies (must avoid): " + ", ".join(profile["allergies"]))
    if profile.get("dislikes"):
        parts.append("Dislikes: " + profile["dislikes"])
    if profile.get("skill"):
        parts.append("Skill: " + profile["skill"])
    return "; ".join(parts) or "No preferences given."


class PantryError(Exception):
    pass


async def suggest(client: genai.Client, photos: list[tuple[bytes, str]], profile: dict | None, typed: list[str], job: str) -> dict:
    if not photos and not typed:
        raise PantryError("Take a photo of your ingredients first.")
    parts = [types.Part.from_bytes(data=b, mime_type=m) for b, m in photos]
    text = f"User preferences: {_prefs_text(profile)}"
    if typed:
        text += "\nIngredients the user confirmed they have (use these as the list): " + ", ".join(typed)
    parts.append(types.Part.from_text(text=text))
    config = types.GenerateContentConfig(
        system_instruction=SYSTEM, response_mime_type="application/json", response_json_schema=SCHEMA, temperature=0.5
    )
    try:
        resp, _ = await generate(
            client, ANALYSIS_MODELS, contents=[types.Content(role="user", parts=parts)], config=config,
            job=job, kind="pantry", timeout_s=60,
        )
    except AllModelsBusy as e:
        raise PantryError("Google's AI is very busy right now. Please try again in a minute.") from e
    try:
        out = json.loads(resp.text or "")
    except json.JSONDecodeError as e:
        raise PantryError("Something went wrong reading the suggestions. Please try again.") from e
    out.setdefault("unclear", None)
    out["ideas"] = out.get("ideas", [])[:3]
    if typed:
        out["ingredients"] = typed
    return out
