"""Cook with what I have + preferences (no AI calls)."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

import schemas  # noqa: E402
from api import _parse_profile, _profile_hint  # noqa: E402
from ingest import IngestError, ingest_idea  # noqa: E402
from pantry import SCHEMA, _prefs_text  # noqa: E402


def test_idea_ingest_builds_prompt_and_source():
    ing = ingest_idea(json.dumps({"idea": {"title": "Spinach omelette", "why": "eggs + spinach", "total_time_min": 10,
                                           "difficulty": "easy", "uses": ["eggs"], "missing": ["butter"]},
                                  "ingredients_on_hand": ["eggs", "spinach"]}))
    assert ing.source["type"] == "idea"
    text = ing.parts[0].text
    assert "Spinach omelette" in text and "eggs, spinach" in text and "butter" in text


def test_idea_source_type_is_in_schema():
    assert "idea" in schemas.load("recipe")["properties"]["source"]["properties"]["type"]["enum"]


def test_bad_idea_payload_is_a_friendly_error():
    with pytest.raises(IngestError):
        ingest_idea("not json")


def test_prefs_text_mentions_allergies_as_must_avoid():
    t = _prefs_text({"allergies": ["peanuts"], "diets": ["vegetarian"], "skill": "beginner"})
    assert "must avoid" in t and "peanuts" in t and "vegetarian" in t


def test_profile_parsing_and_hint():
    assert _parse_profile("not json") is None
    assert _parse_profile(json.dumps(["x"])) is None
    p = _parse_profile(json.dumps({"allergies": ["dairy"], "skill": "some"}))
    hint = _profile_hint(p)
    assert "dairy" in hint and "warning" in hint


def test_pantry_schema_has_no_numeric_bounds_for_gemini():
    # Gemini's structured output rejects schemas with many bounds; keep it simple.
    assert "minimum" not in json.dumps(SCHEMA) and "maxItems" not in json.dumps(SCHEMA)
