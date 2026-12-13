"""Wake word gate: the chef only hears you when you address it.

The phone's mic audio already streams to the assistant. This sits between
that stream and Gemini:
  - a small detector (openWakeWord features + our own "hey chef" model, see
    tools/train_wakeword.py) listens to everything, locally, for the wake word
  - Gemini only receives your voice when the gate is open; otherwise it gets
    silence (so TV and other people in the kitchen are never answered)
  - the gate opens on the wake word (including pre-roll so the question
    arrives complete) and for FOLLOW_UP_S after the chef finishes
  - while the chef speaks, only a fresh wake word opens the gate, so the
    speaker, background noise and casual acknowledgments don't cut it off

Renaming the chef = train a new model and set WAKE_WORD_MODEL / WAKE_WORD_NAME.
"""

from __future__ import annotations

import collections
import logging
import os
import time
from pathlib import Path

import numpy as np
from livekit import rtc
from livekit.agents.voice.io import AudioInput

logger = logging.getLogger("chef.wake")

AGENT_DIR = Path(__file__).parent
WAKE_WORD_MODEL = Path(os.environ.get("WAKE_WORD_MODEL", str(AGENT_DIR / "models" / "hey_chef.npz")))
WAKE_WORD_NAME = os.environ.get("WAKE_WORD_NAME", "Hey Chef")
# "off" = no wake word: the chef hears everything (handy for tests)
WAKE_WORD_ENABLED = os.environ.get("WAKE_WORD", "on").lower() not in ("off", "0", "false", "no")
FOLLOW_UP_S = float(os.environ.get("WAKE_FOLLOW_UP_S", "10"))
# Override the model's threshold (higher = fewer false wakes, more missed ones)
WAKE_THRESHOLD = float(os.environ["WAKE_WORD_THRESHOLD"]) if os.environ.get("WAKE_WORD_THRESHOLD") else None
AFTER_WAKE_S = 8.0  # time to start your question after saying the wake word
PRE_ROLL_S = 1.5
INTERRUPT_PRE_ROLL_S = 0.32  # avoid replaying the chef's loudspeaker audio
DETECT_SR = 16000
CHUNK = 1280  # 80 ms at 16 kHz: one detector decision
REFRACTORY_S = 1.5


class WakeWordDetector:
    """Streaming detector: feed 16 kHz int16 audio, get True on the wake word."""

    def __init__(self, model_path: Path = WAKE_WORD_MODEL, threshold: float | None = None) -> None:
        from openwakeword.utils import AudioFeatures

        d = np.load(model_path, allow_pickle=False)
        self.W1, self.b1, self.W2, self.b2 = d["W1"], d["b1"], d["W2"], d["b2"]
        self.mean, self.std = d["mean"], d["std"]
        self.threshold = float(threshold if threshold is not None else d["threshold"])
        self.phrase = str(d["phrase"])
        self.window = self.W1.shape[0] // 96
        self.features = AudioFeatures(inference_framework="onnx")
        self._pending = np.zeros(0, dtype=np.int16)
        self._last_hit = 0.0
        self.last_score = 0.0

    def score_window(self, emb: np.ndarray) -> float:
        x = (emb.reshape(1, -1) - self.mean) / self.std
        h = np.maximum(0, x @ self.W1 + self.b1)
        return float(1 / (1 + np.exp(-(h @ self.W2 + self.b2)[0, 0])))

    def process(self, pcm16k: np.ndarray) -> bool:
        self._pending = np.concatenate([self._pending, pcm16k])
        hit = False
        while len(self._pending) >= CHUNK:
            chunk, self._pending = self._pending[:CHUNK], self._pending[CHUNK:]
            self.features(chunk)
            s = self.score_window(self.features.get_features(self.window)[0])
            self.last_score = s
            now = time.time()
            if s >= self.threshold and now - self._last_hit > REFRACTORY_S:
                self._last_hit = now
                hit = True
        return hit


class WakeGate(AudioInput):
    """Wraps the room's mic input: passes audio through only while open."""

    def __init__(self, source: AudioInput, detector: WakeWordDetector | None, on_change=None) -> None:
        super().__init__(label="WakeGate", source=source)
        self.detector = detector
        self.on_change = on_change  # called with True/False when the gate opens/closes
        self.always_open = detector is None
        self.force_open = True  # setup phase: open so "I'm ready" works
        self.user_speaking = False
        self.agent_speaking = False
        self.interrupt_until = 0.0
        self.open_until = 0.0
        self._pre_roll: collections.deque[rtc.AudioFrame] = collections.deque()
        self._pre_roll_s = 0.0
        self._replay: collections.deque[rtc.AudioFrame] = collections.deque()
        self._resampler: rtc.AudioResampler | None = None
        self._rate = 0
        self._was_open = None
        self.wakes = 0

    # ---- state from the session ------------------------------------------
    def is_open(self) -> bool:
        if self.always_open or self.force_open:
            return True
        if self.agent_speaking:
            return self.interrupt_until > 0 and (
                self.user_speaking or time.time() < self.interrupt_until
            )
        return (
            self.user_speaking or time.time() < self.open_until
        )

    def chef_started_speaking(self) -> None:
        self.agent_speaking = True
        self.interrupt_until = 0.0
        self._pre_roll.clear()
        self._pre_roll_s = 0.0
        self._replay.clear()
        self._notify()

    def chef_finished_speaking(self) -> None:
        self.agent_speaking = False
        self.interrupt_until = 0.0
        self.open_until = max(self.open_until, time.time() + FOLLOW_UP_S)
        self._notify()

    def user_stopped_speaking(self) -> None:
        # keep listening a moment for the chef's reply / a quick add-on
        self.open_until = max(self.open_until, time.time() + 4.0)

    def _notify(self) -> None:
        now_open = self.is_open()
        if now_open != self._was_open:
            self._was_open = now_open
            if self.on_change:
                self.on_change(now_open)

    # ---- audio ---------------------------------------------------------------
    def _detect(self, frame: rtc.AudioFrame) -> bool:
        if self.detector is None:
            return False
        if self._rate != frame.sample_rate:
            self._rate = frame.sample_rate
            self._resampler = (
                rtc.AudioResampler(frame.sample_rate, DETECT_SR, num_channels=1)
                if frame.sample_rate != DETECT_SR else None
            )
        mono = frame
        if frame.num_channels > 1:
            pcm = np.frombuffer(frame.data, dtype=np.int16).reshape(-1, frame.num_channels).mean(1).astype(np.int16)
            mono = rtc.AudioFrame(pcm.tobytes(), frame.sample_rate, 1, len(pcm))
        frames = self._resampler.push(mono) if self._resampler else [mono]
        hit = False
        for f in frames:
            hit = self.detector.process(np.frombuffer(f.data, dtype=np.int16)) or hit
        return hit

    async def __anext__(self) -> rtc.AudioFrame:
        if self._replay:
            return self._replay.popleft()
        frame = await self.source.__anext__()  # type: ignore[union-attr]
        woke = self._detect(frame)
        if woke and not self.always_open:
            self.wakes += 1
            was_open = self.is_open()
            self.open_until = max(self.open_until, time.time() + AFTER_WAKE_S)
            if self.agent_speaking:
                self.interrupt_until = self.open_until
            logger.info("WAKE WORD heard (score %.2f)%s", self.detector.last_score if self.detector else 0,
                        "" if was_open else ": listening")
            if not was_open:
                # replay what was said just before (the wake word itself + the start of the question)
                self._replay.extend(self._pre_roll)
                self._pre_roll.clear()
                self._pre_roll_s = 0.0
                self._replay.append(frame)
                self._notify()
                return self._replay.popleft()
        self._notify()
        if self.is_open():
            return frame
        # closed: remember recent audio for the pre-roll, send silence instead
        self._pre_roll.append(frame)
        self._pre_roll_s += frame.samples_per_channel / frame.sample_rate
        limit = INTERRUPT_PRE_ROLL_S if self.agent_speaking else PRE_ROLL_S
        while self._pre_roll and self._pre_roll_s > limit:
            old = self._pre_roll.popleft()
            self._pre_roll_s -= old.samples_per_channel / old.sample_rate
        n_bytes = frame.samples_per_channel * frame.num_channels * 2  # int16
        return rtc.AudioFrame(bytes(n_bytes), frame.sample_rate, frame.num_channels, frame.samples_per_channel)


def load_detector() -> WakeWordDetector | None:
    if not WAKE_WORD_ENABLED:
        logger.info("wake word OFF: the chef hears everything")
        return None
    if not WAKE_WORD_MODEL.exists():
        logger.warning("wake word model %s missing: the chef hears everything", WAKE_WORD_MODEL)
        return None
    det = WakeWordDetector(threshold=WAKE_THRESHOLD)
    logger.info("wake word ON: '%s' (model %s, threshold %.2f)", WAKE_WORD_NAME, WAKE_WORD_MODEL.name, det.threshold)
    return det
