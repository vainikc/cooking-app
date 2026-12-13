"""Schema tests: library recipes are valid, the AI-facing schema is derived correctly."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

import schemas  # noqa: E402
from analyze import _finalize  # noqa: E402
from config import SHARED  # noqa: E402
from ingest import classify_link  # noqa: E402

LIBRARY = sorted((SHARED / "library" / "recipes").glob("*.json"))


def test_schema_itself_is_valid():
    schemas.validator("recipe")  # raises if the schema is malformed


@pytest.mark.parametrize("path", LIBRARY, ids=lambda p: p.stem)
def test_library_recipe_valid(path):
    recipe = json.loads(path.read_text())
    assert schemas.errors("recipe", recipe) == []
    ids = [s["id"] for s in recipe["steps"]]
    assert ids == [f"s{i}" for i in range(1, len(ids) + 1)]


def test_library_has_recipes():
    assert len(LIBRARY) >= 3


def test_llm_schema_has_no_server_fields():
    inner = schemas.llm_recipe_schema()["properties"]["recipe"]
    for key in schemas.SERVER_FILLED:
        assert key not in inner["properties"]
        assert key not in inner["required"]


def test_finalize_renumbers_steps_and_flags_guesses():
    draft = {
        "title": "Toast", "servings": 1, "total_time_min": 5, "difficulty": "easy",
        "ingredients": [{"name": "bread", "quantity": 1, "unit": "slice", "inferred": True}],
        "equipment": [],
        "steps": [{"id": "a", "instruction": "Toast it.", "timer_needed": False, "techniques": [],
                   "stove_moment": {"needed": False}, "common_mistakes": [], "inferred_fields": []}],
        "warnings": [],
    }
    r = _finalize(draft, {"type": "text", "attribution": "test"})
    assert r["steps"][0]["id"] == "s1"
    assert r["warnings"], "a guessed ingredient must produce a warning"
    assert schemas.errors("recipe", r) == []


def test_recreation_flags_unverified_amounts_even_when_model_does_not():
    draft = {
        "title": "Rose milk", "servings": 1, "total_time_min": 5, "difficulty": "easy",
        "ingredients": [{"name": "Rose syrup", "quantity": 1, "unit": "tsp", "inferred": False}],
        "equipment": [],
        "steps": [{"id": "s1", "instruction": "Stir the syrup into milk.", "timer_needed": False,
                   "techniques": [], "stove_moment": {"needed": False}, "common_mistakes": [],
                   "inferred_fields": []}],
        "warnings": [],
    }
    recipe = _finalize(draft, {"type": "recreation", "attribution": "Suggested recreation from your photo"})
    assert recipe["ingredients"][0]["inferred"]
    assert recipe["steps"][0]["inferred_fields"] == ["instruction"]
    assert "not the original" in recipe["warnings"][0]["message"]
    assert schemas.errors("recipe", recipe) == []


@pytest.mark.parametrize(
    "url,kind",
    [
        ("https://www.youtube.com/watch?v=abc", "youtube"),
        ("https://youtu.be/abc", "youtube"),
        ("https://www.tiktok.com/@x/video/1", "tiktok"),
        ("https://vm.tiktok.com/abc", "tiktok"),
        ("https://www.instagram.com/reel/abc", "instagram"),
        ("https://www.tasteofhome.com/recipes/x/", "link"),
    ],
)
def test_classify_link(url, kind):
    assert classify_link(url) == kind


def test_library_steps_have_locations_and_prep_comes_first():
    import json

    from config import SHARED

    for path in (SHARED / "library" / "recipes").glob("*.json"):
        r = json.loads(path.read_text())
        locs = [s.get("location") for s in r["steps"]]
        assert all(locs), f"{path.name}: every step needs a location"
        # the phone should not bounce back and forth: stove/oven never comes before the first board step
        if "board" in locs:
            first_board = locs.index("board")
            assert all(loc == "board" for loc in locs[: first_board + 1]), f"{path.name}: board prep first ({locs})"


def test_gemini_must_tag_step_locations():
    step = schemas.llm_recipe_schema()["properties"]["recipe"]["properties"]["steps"]["items"]
    assert "location" in step["required"]
    assert step["properties"]["location"]["enum"] == ["board", "stove", "oven", "sink", "other"]
