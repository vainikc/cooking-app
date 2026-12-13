"""Wake word gate: Gemini gets silence unless the chef was addressed."""
import asyncio
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from livekit import rtc  # noqa: E402

import wakeword  # noqa: E402


class FakeSource:
    def __init__(self, n):
        self.i, self.n = 0, n

    async def __anext__(self):
        if self.i >= self.n:
            raise StopAsyncIteration
        self.i += 1
        pcm = np.full(480, self.i, dtype=np.int16)  # 10 ms at 48 kHz, value = frame number
        return rtc.AudioFrame(pcm.tobytes(), 48000, 1, 480)

    def on_attached(self):
        pass

    def on_detached(self):
        pass


class FakeDetector:
    """Says 'wake word!' on frame number `at`."""

    def __init__(self, at):
        self.at, self.seen, self.last_score = at, 0, 1.0


def make_gate(n, wake_at=None):
    gate = wakeword.WakeGate(FakeSource(n), detector=None)
    gate.always_open = False
    gate.force_open = False
    if wake_at is not None:
        counter = {"i": 0}

        def detect(frame):
            counter["i"] += 1
            return counter["i"] == wake_at

        gate._detect = detect
    return gate


def values(frames):
    return [int(np.frombuffer(f.data, dtype=np.int16)[0]) for f in frames]


async def take(gate, k):
    return [await gate.__anext__() for _ in range(k)]


def test_closed_gate_sends_silence():
    gate = make_gate(20)
    out = asyncio.run(take(gate, 20))
    assert values(out) == [0] * 20


def test_wake_word_opens_and_replays_what_came_just_before():
    gate = make_gate(300, wake_at=100)
    out = asyncio.run(take(gate, 200))
    v = values(out)
    assert v[:99] == [0] * 99  # before the wake word: silence
    # right after it: the last ~1.5 s (frames 1..100 fit) replayed, then live audio continues
    assert v[99:199] == list(range(1, 101))


def test_follow_up_window_after_the_chef_speaks():
    gate = make_gate(10)
    gate.chef_finished_speaking()
    assert gate.is_open()
    gate.open_until = time.time() - 1
    assert not gate.is_open()


def test_existing_follow_up_does_not_interrupt_the_chef_but_a_fresh_wake_does():
    gate = make_gate(120, wake_at=80)
    gate.open_until = time.time() + 10
    gate.user_speaking = True
    gate.chef_started_speaking()
    assert not gate.is_open()
    frames = values(asyncio.run(take(gate, 110)))
    assert frames[:79] == [0] * 79  # surrounding audio never reaches the model
    assert 1 < frames[79] < 80     # a short pre-roll keeps the user's first words
    assert gate.wakes == 1 and gate.is_open()
    gate.chef_finished_speaking()
    assert gate.is_open()  # natural follow-ups immediately after a reply


def test_setup_phase_is_open_and_no_detector_means_always_open():
    g = wakeword.WakeGate(FakeSource(1), detector=None)
    assert g.is_open()  # no model -> the chef hears everything
    g2 = make_gate(1)
    g2.force_open = True
    assert g2.is_open()
