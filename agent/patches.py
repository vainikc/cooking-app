"""Small, targeted fix for livekit-plugins-google 1.8.13 (Gemini Live).

Problem: when Gemini calls a tool in the middle of a spoken reply, the plugin
ends the current "generation" (_mark_current_generation_done). With
NON_BLOCKING tools Gemini keeps talking in the same turn, so the next words
arrive with "no active generation" and are DROPPED. Users hear the assistant
clip itself ("Just crack them ... grab a fork") every time it updates the
step label or shows a diagram.

Fix: for NON_BLOCKING tools, forward the tool call but keep the generation
open; it still ends normally when Gemini signals the turn is complete.
Applied only to the exact plugin version it was written and tested against;
otherwise we log a warning and leave the plugin unchanged.
"""

import json
import logging

from google.genai import types
from livekit.agents import llm, utils

logger = logging.getLogger("chef.patches")

TESTED_PLUGIN_VERSION = "1.8.13"


def apply() -> bool:
    from livekit.plugins.google.realtime import realtime_api as rt
    from livekit.plugins.google.version import __version__

    if __version__ != TESTED_PLUGIN_VERSION:
        logger.warning(
            "livekit-plugins-google is %s, patch was tested on %s: NOT applied (check if the "
            "mid-reply tool call bug is fixed upstream)", __version__, TESTED_PLUGIN_VERSION,
        )
        return False

    original = rt.RealtimeSession._handle_tool_calls

    def _handle_tool_calls_keep_talking(self, tool_call: types.LiveServerToolCall) -> None:
        if self._opts.tool_behavior != types.Behavior.NON_BLOCKING or not self._current_generation:
            return original(self, tool_call)
        gen = self._current_generation
        calls = []
        for fnc_call in tool_call.function_calls or []:
            arguments = json.dumps(fnc_call.args)
            call_id = fnc_call.id
            if not call_id:
                call_id = utils.shortuuid("fnc-call-")
                self._synthetic_call_ids.add(call_id)
            self._open_call_ids.add(call_id)
            calls.append((call_id, fnc_call.name or "", arguments))
            gen.function_ch.send_nowait(llm.FunctionCall(call_id=call_id, name=fnc_call.name, arguments=arguments))
        # NOT calling self._mark_current_generation_done(): Gemini is still talking.
        for call_id, name, arguments in calls:
            self._chat_ctx.insert(llm.FunctionCall(call_id=call_id, name=name, arguments=arguments))

    rt.RealtimeSession._handle_tool_calls = _handle_tool_calls_keep_talking
    logger.info("applied mid-reply tool call fix for livekit-plugins-google %s", __version__)
    return True
