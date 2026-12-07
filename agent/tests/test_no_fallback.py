"""The assistant must never cook a default recipe when the phone's recipe is missing or broken."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import chef  # noqa: E402
from config import SHARED  # noqa: E402


def _good():
    return json.loads((SHARED / "library" / "recipes" / "greek-salad.json").read_text())


def test_valid_recipe_is_accepted():
    recipe, err = chef.check_recipe_payload({"recipe": _good(), "diagrams": []})
    assert err is None and recipe["title"] == "Greek salad"


def test_broken_recipe_gives_an_error_not_a_default():
    bad = _good()
    del bad["steps"]
    recipe, err = chef.check_recipe_payload({"recipe": bad})
    assert recipe is None
    assert err["code"] == "invalid_recipe" and "steps" in err["detail"]


def test_missing_or_unreadable_payload_gives_an_error():
    assert chef.check_recipe_payload({"diagrams": []})[1]["code"] == "no_recipe"
    assert chef.check_recipe_payload(None)[1]["code"] == "bad_payload"


def test_there_is_no_fallback_recipe_anymore():
    src = Path(chef.__file__).read_text()
    assert "FALLBACK" not in src and "_load_fallback" not in src
