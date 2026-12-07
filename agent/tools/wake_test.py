"""Wake word test: real audio into a live cook, with voices the detector never
trained on. Checks the chef answers "Hey Chef, ..." and quick follow-ups, and
ignores TV / other people / sentences that merely contain "chef".

Run from agent/ while ./start.sh is running:  uv run tools/wake_test.py
"""
import asyncio
import json
import os
import sys
import tempfile
import time
import uuid
from pathlib import Path

import numpy as np
from livekit import api, rtc

sys.path.insert(0, str(Path(__file__).resolve().parent))
from voice_bench import RECIPE, Ear, Mic, make_noise, tts  # noqa: E402

USER = "Moira"  # held out from training
OTHERS = ["Tessa", "Rishi"]  # "TV" / other people, also held out

# (who, text, should_answer)
SCRIPT = [
    (USER, "Hey Chef, how small should I dice the shallots?", True),
    (USER, "Okay, and should the pieces all be the same size?", True),  # follow-up, no wake word
    ("WAIT", 14, None),  # follow-up window closes
    (OTHERS[0], "Coming up after the break, we'll bake the perfect sourdough loaf.", False),  # TV
    (OTHERS[1], "Can you grab the milk from the fridge on your way?", False),  # someone else
    (OTHERS[0], "The chef said to add a pinch of salt and keep stirring.", False),  # contains "chef"
    (USER, "Hey Chef, should I start the pasta water now?", True),
    ("WAIT", 14, None),
    (USER, "I wonder if the oven is hot yet.", False),  # talking to herself, no wake word
    (USER, "Hey Chef, what's next?", True),
]


async def main() -> int:
    tmp = Path(tempfile.gettempdir()) / "voice_bench_tts"
    tmp.mkdir(exist_ok=True)
    rng = np.random.default_rng(3)
    url, key, secret = os.environ["LIVEKIT_URL"], os.environ["LIVEKIT_API_KEY"], os.environ["LIVEKIT_API_SECRET"]
    room_name = f"wake_{uuid.uuid4().hex[:6]}"
    lk = api.LiveKitAPI(url, key, secret)
    await lk.agent_dispatch.create_dispatch(api.CreateAgentDispatchRequest(agent_name="chef", room=room_name))
    token = (api.AccessToken(key, secret).with_identity("wake-phone")
             .with_grants(api.VideoGrants(room_join=True, room=room_name)).to_jwt())
    room = rtc.Room()
    ear = Ear()
    ready, started = asyncio.Event(), asyncio.Event()
    agent = {"id": ""}

    @room.on("participant_attributes_changed")
    def _a(changed, p):
        if changed.get("ready") == "1":
            agent["id"] = p.identity
            ready.set()
        if "cook_state" in changed and json.loads(changed["cook_state"]).get("started"):
            started.set()

    @room.on("track_subscribed")
    def _s(track, pub, p):
        if track.kind == rtc.TrackKind.KIND_AUDIO:
            asyncio.create_task(ear.listen(track))

    await room.connect(url, token)
    mic = Mic(make_noise("fan", 30, rng))
    await room.local_participant.publish_track(
        rtc.LocalAudioTrack.create_audio_track("mic", mic.source),
        rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE))
    runner = asyncio.create_task(mic.run())
    await asyncio.wait_for(ready.wait(), 60)
    await room.local_participant.send_text(
        json.dumps({"recipe": json.loads(RECIPE.read_text()), "diagrams": [], "profile": {"name": "Sam"}}),
        topic="cook.recipe", destination_identities=[agent["id"]])
    await asyncio.sleep(3)
    await room.local_participant.perform_rpc(destination_identity=agent["id"], method="begin_cook", payload="")
    await asyncio.wait_for(started.wait(), 20)
    await asyncio.sleep(2)
    await ear.wait_quiet(1.5)
    await asyncio.sleep(12)  # let the follow-up window after the greeting close

    results = []
    for who, text, should in SCRIPT:
        if who == "WAIT":
            await asyncio.sleep(text)
            continue
        await ear.wait_quiet(1.5)
        await asyncio.sleep(0.8)
        mic.play(tts(text, tmp, who))
        await mic.speech_done.wait()
        t_end = mic.last_speech_end
        answered = False
        while time.time() - t_end < 7:
            if ear.first_after(t_end - 0.5):
                answered = True
                break
            await asyncio.sleep(0.1)
        ok = answered == should
        results.append(ok)
        print(f"{'PASS' if ok else 'FAIL'}  {'answered' if answered else 'ignored ':8s}  ({who}) {text}")
        if answered:
            await ear.wait_quiet(1.5, 30)
            if not should:
                await asyncio.sleep(12)  # don't let a wrong answer open a follow-up for the next line
    runner.cancel()
    await room.disconnect()
    await lk.aclose()
    print(f"{sum(results)}/{len(results)} correct")
    return 0 if all(results) else 1


if __name__ == "__main__":
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")
    sys.exit(asyncio.run(main()))
