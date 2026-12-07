"""Extra speaker variety for wake word training (optional, offline, free).

Uses Kokoro (open-source TTS, Apache 2.0) and BLENDS its English voices into
hundreds of new synthetic speakers, so the detector learns the phrase rather
than a handful of voices. Writes 16 kHz WAVs that tools/train_wakeword.py
picks up with --extra-dir.

Kokoro needs its own Python env (it isn't an assistant dependency):
    uv venv --python 3.12 kvenv && uv pip install --python kvenv/bin/python kokoro-onnx soundfile
    kvenv/bin/python tools/gen_kokoro_clips.py --phrase "hey chef" --model-dir DIR --out DIR/kokoro
"""

import argparse
import hashlib
import random
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

HELD_OUT = {"af_river", "am_eric", "bf_lily", "bm_lewis"}  # test-only voices
NEGATIVES = [
    "hey", "hey there", "head chef", "the chef recommends", "yes chef", "a chef's knife", "hey Jeff",
    "hey check", "hey Steph", "hey chief", "hey shelf", "chef", "the chef", "ask the chef", "top chef is on",
    "hey can you help me", "check this out", "turn the heat down", "what's next", "I'm ready",
]
_k = None


def _init(model_dir: str) -> None:
    global _k
    from kokoro_onnx import Kokoro

    _k = Kokoro(f"{model_dir}/kokoro-v1.0.onnx", f"{model_dir}/voices-v1.0.bin")


def _render(job):
    text, a, b, mix, speed, out = job
    if Path(out).exists():
        return out
    style = _k.get_voice_style(a) * mix + _k.get_voice_style(b) * (1 - mix)
    pcm, sr = _k.create(text, voice=style, speed=speed, lang="en-gb" if a.startswith("b") else "en-us")
    n = int(len(pcm) * 16000 / sr)
    pcm16 = np.interp(np.linspace(0, len(pcm) - 1, n), np.arange(len(pcm)), pcm)
    sf.write(out, pcm16.astype(np.float32), 16000, subtype="PCM_16")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--phrase", default="hey chef")
    ap.add_argument("--model-dir", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--speakers", type=int, default=260)
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    rnd = random.Random(7)
    _init(a.model_dir)
    voices = [v for v in _k.get_voices() if v[:2] in ("af", "am", "bf", "bm")]
    train_v = [v for v in voices if v not in HELD_OUT]
    test_v = [v for v in voices if v in HELD_OUT]
    jobs = []

    def add(split, kind, text, a_, b_, mix, speed):
        d = Path(a.out) / split / kind
        d.mkdir(parents=True, exist_ok=True)
        name = hashlib.md5(f"{text}|{a_}|{b_}|{mix:.2f}|{speed:.2f}".encode()).hexdigest()
        jobs.append((text, a_, b_, mix, speed, str(d / f"{name}.wav")))

    phr = [a.phrase, a.phrase + "!", a.phrase + "?", a.phrase + ","]
    for _ in range(a.speakers):  # blended training speakers
        x, y = rnd.sample(train_v, 2)
        mix, speed = rnd.uniform(0.2, 0.8), rnd.uniform(0.8, 1.25)
        add("train", "pos", rnd.choice(phr), x, y, mix, speed)
        add("train", "pos", rnd.choice(phr), x, y, mix, rnd.uniform(0.8, 1.25))
        add("train", "neg", rnd.choice(NEGATIVES), x, y, mix, speed)
    for v in test_v:  # unseen voices
        for s in (0.85, 1.0, 1.15):
            for p in phr:
                add("test", "pos", p, v, v, 1.0, s)
            for n in NEGATIVES[:10]:
                add("test", "neg", n, v, v, 1.0, s)
    print(len(jobs), "clips")
    with ProcessPoolExecutor(a.workers, initializer=_init, initargs=(a.model_dir,)) as ex:
        for i, _ in enumerate(ex.map(_render, jobs, chunksize=8)):
            if i % 200 == 0:
                print(i, flush=True)
    print("done")


if __name__ == "__main__":
    main()
