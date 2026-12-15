"""Voice speed test: a pretend phone that TALKS to the chef with real audio.

It speaks a realistic cooking conversation (macOS `say` voices) into a live
room, optionally over kitchen noise, and measures for every turn the time from
"user stopped talking" to "first chef audio heard". It also tests whether
noise alone (no speech) cuts the chef off.

Run from agent/ while ./start.sh is running:
    uv run tools/voice_bench.py quiet|fan|sizzle [label]

Results: printed, and appended to data/voice_bench.jsonl. The assistant-side
breakdown comes from TIMING lines in ../.logs/assistant.log.
"""

import asyncio
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import uuid
import wave
from pathlib import Path

import numpy as np
from dotenv import load_dotenv
from livekit import api, rtc

AGENT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AGENT_DIR))
from config import SHARED  # noqa: E402

load_dotenv(AGENT_DIR / ".env.local")

SR = 48000
FRAME = SR // 100  # 10 ms
RECIPE = SHARED / "library" / "recipes" / "creamy-tomato-rigatoni.json"
ASSISTANT_LOG = AGENT_DIR.parent / ".logs" / "assistant.log"
RESULTS = AGENT_DIR / "data" / "voice_bench.jsonl"

TURNS = [
    "Okay, I've got everything out on the counter.",
    "How small should I dice the shallots?",
    "Is this about the right size?",
    "So I've diced the shallots, | and now I'm wondering about the garlic.",  # "|" = a 0.7 s pause
    "Should I start boiling the pasta water now?",
    "How much salt goes in the water?",
    "Can you set a timer for the pasta, please?",
    "The garlic is starting to smell really good.",
    "What does it mean if the sauce looks split?",
    "Okay, I added the cream. What's next?",
    "Thanks, this looks great.",
]
LONG_QUESTION = "Can you explain why pasta water makes the sauce silky?"

SPEECH_RMS = 0.10  # about -20 dBFS: normal voice at arm's length
NOISE_RMS = {"quiet": 0.0, "fan": 0.02, "sizzle": 0.03}  # ~14 dB / ~10 dB below speech
LOUD = 300  # int16 RMS above this counts as chef audio


# ---------------------------------------------------------------------------
PAUSE_S = 0.7  # a natural mid-sentence hesitation


def tts(text: str, folder: Path, voice: str = "Samantha") -> np.ndarray:
    if "|" in text:  # speech, a pause, more speech: the chef must NOT jump in during the pause
        parts = [tts(t.strip(), folder, voice) for t in text.split("|")]
        gap = np.zeros(int(PAUSE_S * SR), dtype=np.float32)
        out_pcm = parts[0]
        for p in parts[1:]:
            out_pcm = np.concatenate([out_pcm, gap, p])
        return out_pcm
    out = folder / f"{abs(hash((text, voice)))}.wav"
    if not out.exists():
        subprocess.run(
            ["say", "-v", voice, "--file-format=WAVE", f"--data-format=LEI16@{SR}", "-o", str(out), text],
            check=True,
        )
    with wave.open(str(out)) as w:
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    # trim the synth's leading/trailing silence so "speech end" is exact
    idx = np.nonzero(np.abs(pcm) > 0.01)[0]
    pcm = pcm[idx[0] : idx[-1] + 1]
    return pcm * (SPEECH_RMS / (np.sqrt(np.mean(pcm**2)) + 1e-9))


def make_noise(kind: str, seconds: float, rng: np.random.Generator) -> np.ndarray:
    n = int(seconds * SR)
    if kind == "quiet":
        return np.zeros(n, dtype=np.float32)
    # fan: brown-ish rumble + motor hum
    brown = np.cumsum(rng.standard_normal(n)).astype(np.float32)
    brown -= np.convolve(brown, np.ones(4800) / 4800, mode="same")  # remove drift
    t = np.arange(n) / SR
    fan = brown / (np.std(brown) + 1e-9) + 0.3 * np.sin(2 * np.pi * 120 * t)
    out = fan / np.sqrt(np.mean(fan**2))
    if kind == "sizzle":
        hiss = np.diff(rng.standard_normal(n + 1)).astype(np.float32)  # bright hiss
        crackle = np.zeros(n, dtype=np.float32)
        pops = rng.integers(0, n, size=int(seconds * 40))
        for p in pops:
            ln = min(int(rng.integers(40, 400)), n - p)
            crackle[p : p + ln] += rng.standard_normal(ln) * np.exp(-np.arange(ln) / 60) * rng.uniform(2, 6)
        siz = hiss / np.std(hiss) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.3 * t)) + crackle
        out = 0.5 * out + siz / np.sqrt(np.mean(siz**2))
        out /= np.sqrt(np.mean(out**2))
    return (out * NOISE_RMS[kind]).astype(np.float32)


def sizzle_burst(seconds: float, rng: np.random.Generator) -> np.ndarray:
    """A loud pan sizzle/oil spit, as loud as speech: tests false interruptions."""
    n = int(seconds * SR)
    hiss = np.diff(rng.standard_normal(n + 1)).astype(np.float32)
    env = np.minimum(1, np.arange(n) / 2400) * np.minimum(1, (n - np.arange(n)) / 2400)
    b = hiss * env
    return (b / np.sqrt(np.mean(b**2)) * SPEECH_RMS).astype(np.float32)


# ---------------------------------------------------------------------------
class Mic:
    """Streams a constant noise bed plus whatever speech is queued, in real time."""

    def __init__(self, bed: np.ndarray) -> None:
        self.source = rtc.AudioSource(SR, 1, queue_size_ms=40)
        self.bed = bed
        self.pos = 0
        self.queue: list[np.ndarray] = []
        self.cur: np.ndarray | None = None
        self.cur_pos = 0
        self.speech_done = asyncio.Event()
        self.last_speech_end = 0.0

    def play(self, pcm: np.ndarray) -> None:
        self.speech_done.clear()
        self.queue.append(pcm)

    async def run(self) -> None:
        next_t = time.perf_counter()
        while True:
            chunk = self.bed[self.pos : self.pos + FRAME]
            if len(chunk) < FRAME:
                self.pos = 0
                chunk = self.bed[:FRAME]
            self.pos += FRAME
            chunk = chunk.copy()
            if self.cur is None and self.queue:
                self.cur, self.cur_pos = self.queue.pop(0), 0
            if self.cur is not None:
                part = self.cur[self.cur_pos : self.cur_pos + FRAME]
                chunk[: len(part)] += part
                self.cur_pos += FRAME
                if self.cur_pos >= len(self.cur):
                    self.cur = None
                    self.last_speech_end = time.time()
                    self.speech_done.set()
            data = (np.clip(chunk, -1, 1) * 32767).astype(np.int16)
            await self.source.capture_frame(rtc.AudioFrame(data.tobytes(), SR, 1, FRAME))
            next_t += 0.01
            await asyncio.sleep(max(0, next_t - time.perf_counter()))


class Ear:
    """Listens to the chef's audio and records when it's audible."""

    def __init__(self) -> None:
        self.loud_times: list[float] = []

    async def listen(self, track: rtc.Track) -> None:
        async for ev in rtc.AudioStream(track, sample_rate=SR, num_channels=1):
            pcm = np.frombuffer(ev.frame.data, dtype=np.int16)
            if pcm.size and np.sqrt(np.mean(pcm.astype(np.float32) ** 2)) > LOUD:
                self.loud_times.append(time.time())

    def first_after(self, t: float) -> float | None:
        return next((x for x in self.loud_times if x > t), None)

    def last_loud(self) -> float:
        return self.loud_times[-1] if self.loud_times else 0.0

    async def wait_quiet(self, quiet_s: float = 1.5, max_s: float = 40) -> None:
        start = time.time()
        while time.time() - start < max_s:
            if time.time() - self.last_loud() >= quiet_s:
                return
            await asyncio.sleep(0.1)


# ---------------------------------------------------------------------------
def agent_timings(since: float) -> list[tuple[str, str, float]]:
    out = []
    if not ASSISTANT_LOG.exists():
        return out
    for line in ASSISTANT_LOG.read_text(errors="ignore").splitlines():
        m = re.search(r"TIMING (\w+) (\S+)(?: \S+)* ([0-9]{10}\.[0-9]+)", line)
        if m and float(m.group(3)) >= since:
            out.append((m.group(1), m.group(2), float(m.group(3))))
        g = re.search(r"TIMING gemini ttft=(-?[0-9.]+) duration=([0-9.]+) at ([0-9.]+)", line)
        if g and float(g.group(3)) >= since:
            out.append(("gemini", f"ttft={g.group(1)}", float(g.group(3))))
    return out


def cutoffs_since(since_wall: float) -> int:
    n = 0
    for line in ASSISTANT_LOG.read_text(errors="ignore").splitlines():
        if "CHEF SAID [CUT OFF]" in line:
            m = re.search(r'"timestamp": "([^"]+)"', line)
            if m:
                from datetime import datetime

                if datetime.fromisoformat(m.group(1)).timestamp() >= since_wall:
                    n += 1
    return n


async def main() -> None:
    cond = sys.argv[1] if len(sys.argv) > 1 else "quiet"
    label = sys.argv[2] if len(sys.argv) > 2 else ""
    rng = np.random.default_rng(7)
    tmp = Path(tempfile.gettempdir()) / "voice_bench_tts"
    tmp.mkdir(exist_ok=True)
    speech = [tts(t, tmp) for t in TURNS]
    long_q = tts(LONG_QUESTION, tmp)

    url, key, secret = os.environ["LIVEKIT_URL"], os.environ["LIVEKIT_API_KEY"], os.environ["LIVEKIT_API_SECRET"]
    room_name = f"bench_{uuid.uuid4().hex[:6]}"
    lk = api.LiveKitAPI(url, key, secret)
    await lk.agent_dispatch.create_dispatch(api.CreateAgentDispatchRequest(agent_name=os.environ.get("AGENT_NAME", "chef"), room=room_name))
    token = (
        api.AccessToken(key, secret).with_identity("bench-phone")
        .with_grants(api.VideoGrants(room_join=True, room=room_name)).to_jwt()
    )
    room = rtc.Room()
    ear = Ear()
    ready = asyncio.Event()
    started = asyncio.Event()
    agent_id = {"v": ""}
    thinking_times: list[float] = []

    @room.on("participant_attributes_changed")
    def _attrs(changed, p):
        if changed.get("ready") == "1":
            agent_id["v"] = p.identity
            ready.set()
        if changed.get("turn") == "thinking":
            thinking_times.append(time.time())
        if "cook_state" in changed and json.loads(changed["cook_state"]).get("started"):
            started.set()

    @room.on("track_subscribed")
    def _sub(track, pub, p):
        if track.kind == rtc.TrackKind.KIND_AUDIO:
            asyncio.create_task(ear.listen(track))

    await room.connect(url, token)
    mic = Mic(make_noise(cond, 30, rng))
    await room.local_participant.publish_track(
        rtc.LocalAudioTrack.create_audio_track("mic", mic.source),
        rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE),
    )
    # a static "kitchen" picture as the camera, like the phone's video track
    vsrc = rtc.VideoSource(1280, 720)
    await room.local_participant.publish_track(
        rtc.LocalVideoTrack.create_video_track("cam", vsrc),
        rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_CAMERA),
    )
    img = (rng.integers(80, 180, size=(720, 1280, 4))).astype(np.uint8)
    img[..., 3] = 255

    async def camera():
        while True:
            vsrc.capture_frame(rtc.VideoFrame(1280, 720, rtc.VideoBufferType.RGBA, img.tobytes()))
            await asyncio.sleep(0.2)

    tasks = [asyncio.create_task(mic.run()), asyncio.create_task(camera())]
    await asyncio.wait_for(ready.wait(), 60)
    recipe = json.loads(RECIPE.read_text())
    await room.local_participant.send_text(
        json.dumps({"recipe": recipe, "diagrams": [], "profile": {"name": "Sam"}}),
        topic="cook.recipe", destination_identities=[agent_id["v"]],
    )
    await asyncio.sleep(3)

    # network: phone -> LiveKit -> assistant -> back (RPC round trip)
    rtts = []
    for _ in range(5):
        t = time.perf_counter()
        try:
            await room.local_participant.perform_rpc(destination_identity=agent_id["v"], method="begin_cook", payload="")
            rtts.append(time.perf_counter() - t)
        except Exception:
            pass
        await asyncio.sleep(0.3)
    await asyncio.wait_for(started.wait(), 20)
    await asyncio.sleep(2)
    await ear.wait_quiet(1.5)  # let the greeting finish

    rows = []
    for i, pcm in enumerate(speech):
        await ear.wait_quiet(1.5)
        await asyncio.sleep(0.8)
        mic.play(pcm)
        await mic.speech_done.wait()
        t_end = mic.last_speech_end
        first = None
        while time.time() - t_end < 15:
            first = ear.first_after(t_end - len(pcm) / SR + 0.2)  # any chef audio once the user began
            if first:
                break
            await asyncio.sleep(0.05)
        early = first is not None and first < t_end
        delay = (first - t_end) if first else None
        tl = agent_timings(t_end - len(pcm) / SR)
        vad_end = next((t for k, v, t in tl if k == "user" and v == "listening" and t >= t_end - 0.5), None)
        think = next((t for k, v, t in tl if k == "agent" and v == "thinking" and t >= t_end - 0.5), None)
        speak = next((t for k, v, t in tl if k == "agent" and v == "speaking" and t >= t_end - 0.5), None)
        tools = [v for k, v, t in tl if k == "tools" and t >= t_end - 0.5 and (first is None or t <= first + 2)]
        shown = next((t for t in thinking_times if t >= t_end - 0.3), None)
        row = {
            "turn": i + 1, "text": TURNS[i],
            "thinking_shown": round(shown - t_end, 2) if shown and (not first or shown <= first) else None,
            "delay": round(delay, 2) if delay is not None else None,
            "early": early,
            "local_vad_end": round(vad_end - t_end, 2) if vad_end else None,
            "agent_thinking": round(think - t_end, 2) if think else None,
            "agent_speaking": round(speak - t_end, 2) if speak else None,
            "net_playout": round(first - speak, 2) if (first and speak) else None,
            "tools": tools,
        }
        rows.append(row)
        d = f"{delay:5.2f}s" if delay is not None else "NO REPLY"
        print(f"turn {i+1:2d} {d}  shown={row['thinking_shown']} vad={row['local_vad_end']} speak={row['agent_speaking']} "
              f"net={row['net_playout']} tools={tools}  | {TURNS[i]}")

    # ---- false interruptions: loud sizzle bursts while the chef is talking ----
    await ear.wait_quiet(1.5)
    await asyncio.sleep(0.8)
    t_fi = time.time()
    mic.play(long_q)
    await mic.speech_done.wait()
    t_q = mic.last_speech_end
    while ear.first_after(t_q) is None and time.time() - t_q < 15:
        await asyncio.sleep(0.05)
    bursts = 0
    if ear.first_after(t_q):
        for _ in range(3):
            await asyncio.sleep(1.5)
            mic.play(sizzle_burst(1.0, rng))
            await mic.speech_done.wait()
            bursts += 1
    await ear.wait_quiet(2.0)
    await asyncio.sleep(2)
    cut = cutoffs_since(t_fi)

    for t in tasks:
        t.cancel()
    await room.disconnect()
    await lk.aclose()

    d = [r["delay"] for r in rows if r["delay"] is not None]
    summary = {
        "condition": cond, "label": label, "when": time.strftime("%Y-%m-%d %H:%M"),
        "turns": len(rows), "replied": len(d),
        "median": round(float(np.median(d)), 2) if d else None,
        "p90": round(float(np.percentile(d, 90)), 2) if d else None,
        "worst": round(max(d), 2) if d else None,
        "no_reply": [r["turn"] for r in rows if r["delay"] is None],
        "early_replies": [r["turn"] for r in rows if r["early"]],
        "thinking_shown_median": (
            round(float(np.median([r["thinking_shown"] for r in rows if r["thinking_shown"] is not None])), 2)
            if any(r["thinking_shown"] is not None for r in rows) else None
        ),
        "rpc_rtt_ms": round(1000 * float(np.median(rtts))) if rtts else None,
        "false_interrupt_bursts": bursts, "chef_cut_off": cut,
        "rows": rows,
    }
    RESULTS.parent.mkdir(exist_ok=True)
    with RESULTS.open("a") as f:
        f.write(json.dumps(summary) + "\n")
    print(json.dumps({k: v for k, v in summary.items() if k != "rows"}, indent=1))


if __name__ == "__main__":
    asyncio.run(main())
