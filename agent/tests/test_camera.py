"""Camera placement: steps grouped into camera stops, one move per location change."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import chef  # noqa: E402
from config import SHARED  # noqa: E402


def _recipe(locs):
    return {"steps": [{"id": f"s{i}", "instruction": "x", "location": loc} for i, loc in enumerate(locs, 1)]}


def test_consecutive_steps_share_a_stop_and_other_never_moves():
    stops = chef.camera_stops(_recipe(["board", "board", "other", "stove", "stove", "other", "board"]))
    assert [(s["location"], s["first"], s["last"]) for s in stops] == [
        ("board", 1, 3),
        ("stove", 4, 6),
        ("board", 7, 7),
    ]


def test_missing_location_counts_as_other():
    r = {"steps": [{"id": "s1", "instruction": "x"}, {"id": "s2", "instruction": "y", "location": "stove"}]}
    assert [s["location"] for s in chef.camera_stops(r)] == ["other", "stove"]


def test_library_rigatoni_moves_the_phone_once():
    r = json.loads((SHARED / "library" / "recipes" / "creamy-tomato-rigatoni.json").read_text())
    assert [s["location"] for s in chef.camera_stops(r)] == ["board", "stove"]
    notes = chef.recipe_notes(r)
    assert "CAMERA STOPS" in notes and "1) board: step 1" in notes


def test_camera_instructions_by_setup():
    r = _recipe(["board", "stove"])
    held = chef.camera_notes(r, "hold")
    assert "Never ask them to prop, move or place the phone" in held
    propped = chef.camera_notes(r, "jar")
    assert "against a jar" in propped and "behind the cutting board" in propped
    assert "Never ask to see two places at once" in propped
