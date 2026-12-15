"""The chef follows the cook's framing instead of prescribing phone placement."""
import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import chef  # noqa: E402
from config import SHARED  # noqa: E402


def _rigatoni():
    return json.loads((SHARED / "library" / "recipes" / "creamy-tomato-rigatoni.json").read_text())


def test_recipe_locations_are_work_context_only():
    notes = chef.recipe_notes(_rigatoni())
    assert "at the board" in notes and "at the stove" in notes
    assert "CAMERA STOPS" not in notes
    assert "behind the cutting board" not in notes


def test_any_angle_works_regardless_of_how_they_hold_the_phone():
    for mode in (None, "stand", "jar", "backsplash", "hold"):
        notes = chef.camera_notes(mode)
        assert "Any angle is fine" in notes
        assert "use the newest relevant" in notes
        assert "ask once for the specific thing" in notes
        assert "don't repeat the request" in notes
        assert "Never require a stand" in notes
        assert "behind the cutting board" not in notes


def test_first_action_does_not_require_camera_setup():
    recipe = _rigatoni()
    greeting = chef.start_greeting(recipe)
    assert "one useful first action" in greeting
    assert "Don't discuss phone placement or wait for a camera check" in greeting
    for reconnect in (False, True):
        state = chef.CookState(recipe)
        state.step_index = 2
        resumed = chef.resume_greeting(recipe, state, reconnect)
        assert "step 2" in resumed
        assert "setup" not in resumed and "camera" not in resumed


def test_board_to_stove_refreshes_frames_without_asking_to_move_phone():
    recipe = {"steps": [{"location": "board"}, {"location": "stove"}]}
    state = chef.CookState(recipe)
    state.step_index = 1
    agent = SimpleNamespace(
        _state=state,
        frames=Mock(),
        publish_state=AsyncMock(),
        _done=AsyncMock(),
        session=Mock(),
    )

    asyncio.run(chef.Chef.go_to_step(agent, None, 2))
    assert state.step_index == 2
    agent.frames.burst.assert_called_once_with(4)
    agent.publish_state.assert_awaited_once_with(clear_measurement=True)
    agent._done.assert_awaited_once_with("Screen updated: step 2.")
    agent.session.generate_reply.assert_not_called()

    asyncio.run(chef.Chef.go_to_step(agent, None, 2))
    agent.frames.burst.assert_called_once_with(4)
