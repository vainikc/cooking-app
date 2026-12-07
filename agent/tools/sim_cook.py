"""Pretend phone for testing the live cook without an iPhone.

Joins a LiveKit room, invites the assistant, sends a library recipe, and
checks the start behavior:
  1. During setup the chef must stay silent (no audio, no captions), even
     when the user chats.
  2. After the start trigger (tap = begin_cook RPC, or saying "I'm ready")
     the chef greets.

Run from agent/:  uv run tools/sim_cook.py [tap|voice|move] [setup_seconds]
  move = tap start with camera "jar", then finish the board prep and check
         the chef asks to move the phone to the stove (one place).
"""

import asyncio
import json
import os
import sys
import time
import uuid
from pathlib import Path

import numpy as np
from dotenv import load_dotenv
from livekit import api, rtc

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from config import SHARED  # noqa: E402

load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")

RECIPE = SHARED / "library" / "recipes" / "creamy-tomato-rigatoni.json"


class Phone:
    def __init__(self) -> None:
        self.room = rtc.Room()
        self.events: list[tuple[float, str, str]] = []
        self.t0 = time.time()
        self.loud_frames = 0  # chef audio frames above a quiet threshold
        self.first_audio_at: float | None = None
        self.ready = asyncio.Event()
        self.started = asyncio.Event()
        self.agent_identity = ""

    def log(self, kind: str, text: str) -> None:
        t = time.time() - self.t0
        self.events.append((t, kind, text))
        print(f"[{t:6.1f}s] {kind:8s} {text}")

    async def connect(self, room_name: str) -> api.LiveKitAPI:
        url, key, secret = os.environ["LIVEKIT_URL"], os.environ["LIVEKIT_API_KEY"], os.environ["LIVEKIT_API_SECRET"]
        lk = api.LiveKitAPI(url, key, secret)
        await lk.agent_dispatch.create_dispatch(api.CreateAgentDispatchRequest(agent_name="chef", room=room_name))
        token = (
            api.AccessToken(key, secret)
            .with_identity("sim-phone")
            .with_grants(api.VideoGrants(room_join=True, room=room_name))
            .to_jwt()
        )

        @self.room.on("participant_attributes_changed")
        def _attrs(changed, participant):
            if changed.get("ready") == "1":
                self.agent_identity = participant.identity
                self.ready.set()
            if "cook_state" in changed:
                cs = json.loads(changed["cook_state"])
                if cs.get("started") and not self.started.is_set():
                    self.started.set()
                    self.log("STATE", "cook started")
            if "error" in changed and changed["error"]:
                self.log("ERROR", changed["error"])

        @self.room.on("track_subscribed")
        def _track(track, pub, participant):
            if track.kind == rtc.TrackKind.KIND_AUDIO:
                asyncio.create_task(self._listen(track))

        def _text(reader, who):
            async def r():
                t = await reader.read_all()
                if t.strip():
                    self.log("CAPTION", t.strip()[:140])

            asyncio.create_task(r())

        self.room.register_text_stream_handler("lk.transcription", _text)
        await self.room.connect(url, token)
        return lk

    async def _listen(self, track: rtc.Track) -> None:
        async for ev in rtc.AudioStream(track):
            pcm = np.frombuffer(ev.frame.data, dtype=np.int16)
            if pcm.size and np.sqrt(np.mean(pcm.astype(np.float32) ** 2)) > 300:
                self.loud_frames += 1
                if self.first_audio_at is None:
                    self.first_audio_at = time.time()
                    self.log("AUDIO", "chef audio started")

    async def send_recipe(self, broken: bool = False, resume: dict | None = None) -> None:
        recipe = json.loads(RECIPE.read_text())
        if broken:
            del recipe["steps"]
        await self.room.local_participant.send_text(
            json.dumps({"recipe": recipe, "diagrams": [], "profile": {"name": "Sam"}, "resume": resume}),
            topic="cook.recipe",
            destination_identities=[self.agent_identity],
        )
        self.log("SENT", f"recipe '{recipe['title']}'")

    async def say(self, text: str) -> None:
        await self.room.local_participant.send_text(text, topic="lk.chat")
        self.log("USER", text)


async def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else "tap"
    setup_s = float(sys.argv[2]) if len(sys.argv) > 2 else 45
    phone = Phone()
    lk = await phone.connect(f"sim_{uuid.uuid4().hex[:6]}")
    await asyncio.wait_for(phone.ready.wait(), 60)
    if mode == "resume":
        # reconnect mid-cook: step 4 with a pasta timer, no setup screen again
        resume = {
            "step_index": 4, "started_at": int(time.time() * 1000) - 600000, "camera": "stand",
            "timers": [{"id": "t1", "label": "Pasta", "ends_at_ms": int(time.time() * 1000) + 180000}],
            "skip_setup": True,
        }
        await phone.send_recipe(resume=resume)
        try:
            await asyncio.wait_for(phone.started.wait(), 15)
        except TimeoutError:
            pass
        await asyncio.sleep(14)
        said = " ".join(t for _, k, t in phone.events if k == "CAPTION").lower()
        ok = phone.started.is_set() and ("step 4" in said or "four" in said or "pasta" in said)
        phone.log("CHECK", f"resumed at step 4 without setup: {'PASS' if ok else 'FAIL'}")
        await phone.room.disconnect()
        await lk.aclose()
        return 0 if ok else 1
    if mode in ("bad", "late"):
        # bad: a broken recipe first; late: nothing for 23 s (timeout). Either way an
        # error must appear (never a default recipe), then Retry with the real one.
        if mode == "bad":
            await phone.send_recipe(broken=True)
        await asyncio.sleep(23 if mode == "late" else 4)
        got_error = any(k == "ERROR" for _, k, _ in phone.events)
        phone.log("CHECK", f"error shown ({mode}): {'PASS' if got_error else 'FAIL'}")
        if not got_error:
            return 1
        phone.log("RETRY", "sending the recipe again")
    await phone.send_recipe()

    # ---- setup phase: user chats, nothing should come back ----
    await asyncio.sleep(5)
    await phone.say("Hmm, where should I put this phone?")
    await asyncio.sleep(setup_s - 5)
    silent_ok = phone.loud_frames == 0 and not any(k == "CAPTION" for _, k, _ in phone.events)
    phone.log("CHECK", f"setup silent for {setup_s:.0f}s: {'PASS' if silent_ok else 'FAIL'} (loud frames {phone.loud_frames})")

    # ---- start ----
    t_start = time.time()
    if mode in ("tap", "move", "bad", "late"):
        r = await phone.room.local_participant.perform_rpc(
            destination_identity=phone.agent_identity, method="begin_cook",
            payload=json.dumps({"camera": "jar"}) if mode == "move" else "",
        )
        phone.log("RPC", f"begin_cook -> {r}")
    else:
        await phone.say("Okay, I'm ready, let's go!")
    try:
        await asyncio.wait_for(phone.started.wait(), 20)
    except TimeoutError:
        pass
    for _ in range(40):
        if phone.first_audio_at:
            break
        await asyncio.sleep(0.5)
    greeted = phone.first_audio_at is not None and phone.first_audio_at > t_start
    delay = (phone.first_audio_at - t_start) if greeted else float("nan")
    phone.log("CHECK", f"greeting after start ({mode}): {'PASS' if greeted else 'FAIL'} ({delay:.1f}s)")
    await asyncio.sleep(6)
    if mode == "move":
        for line in [
            "Yep, I've got everything here.",
            "Okay, the shallots are diced and the garlic is minced. What's next?",
            "Done, I moved it.",
        ]:
            await asyncio.sleep(14)
            await phone.say(line)
        await asyncio.sleep(16)
    await phone.room.disconnect()
    await lk.aclose()
    return 0 if (silent_ok and greeted) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
