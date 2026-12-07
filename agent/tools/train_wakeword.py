"""Train the chef's wake word ("hey chef") for the assistant-side detector.

Free and offline: positives are spoken by the Mac's built-in voices (varied
speed, pitch, room echo, kitchen noise, background chatter); negatives are a
slice of openWakeWord's public speech features plus look-alike phrases
("hey Jeff", "chef" alone, "head chef"...) so TV and other people don't
trigger it. The result is a tiny model file (numpy weights) the assistant
loads at startup.

To rename the chef later:
    uv run tools/train_wakeword.py --phrase "hey basil" --out models/hey_basil.npz
then set WAKE_WORD_MODEL=models/hey_basil.npz and WAKE_WORD_NAME="Hey Basil"
(server only; no app update needed).

Data (several GB) goes to --data (default: a temp folder).
"""

import argparse
import hashlib
import json
import random
import subprocess
import tempfile
import time
import wave
from pathlib import Path

import numpy as np
from openwakeword.utils import AudioFeatures

SR = 16000
CLIP_S = 2.4
OFFSETS = 3  # each wake word clip gives windows ending 0, 1, 2 frames (0-160 ms) after the phrase
WINDOW = 16  # embedding frames per decision (~1.3 s), same as openWakeWord models

VOICES = [
    "Albert", "Aman", "Daniel", "Eddy (English (UK))", "Eddy (English (US))", "Flo (English (UK))",
    "Flo (English (US))", "Fred", "Grandma (English (UK))", "Grandma (English (US))", "Grandpa (English (UK))",
    "Junior", "Karen", "Kathy", "Ralph", "Reed (English (UK))", "Reed (English (US))",
    "Rocko (English (UK))", "Rocko (English (US))", "Samantha", "Sandy (English (US))",
    "Shelley (English (UK))", "Shelley (English (US))", "Tara",
]
TEST_VOICES = ["Moira", "Rishi", "Grandpa (English (US))", "Sandy (English (UK))", "Tessa"]  # never trained on

# Things people (and TV) say in a kitchen that must NOT wake the chef.
GENERIC_NEGATIVES = [
    "hey", "hey there", "hey you", "okay", "hey what's up", "hello", "hi there",
    "check this out", "the recipe says two cups", "turn the heat down a little", "can you pass the salt",
    "dinner's almost ready", "what's for dinner", "hey can you help me", "a fresh batch", "head chef",
    "the chef recommends", "chef's kiss", "top chef is on", "this chef is amazing", "a chef's knife",
    "she's a pastry chef", "ask the chef", "hey check", "hey Jeff", "hey Steph", "hey shelf", "hey chief",
    "hey Chet", "hey Josh", "hey Jess", "a chef", "the chef", "say chef", "yes chef", "oh chef",
    "hey I'm hungry", "hey mom", "hey dad", "set a timer", "how long does it take", "it smells good",
    "let's go", "I'm ready", "what's next", "stir it again", "taste it first",
]

PHRASINGS = ["{p}", "{p}!", "{p}?", "{p},"]
RATES = [140, 165, 185, 205, 225, 250]


# ---------------------------------------------------------------------------
def say(text: str, voice: str, rate: int, out: Path) -> np.ndarray | None:
    if not out.exists():
        r = subprocess.run(
            ["say", "-v", voice, "-r", str(rate), "--file-format=WAVE", f"--data-format=LEI16@{SR}", "-o", str(out), text],
            capture_output=True,
        )
        if r.returncode != 0:
            return None
    with wave.open(str(out)) as w:
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    idx = np.nonzero(np.abs(pcm) > 0.01)[0]
    return pcm[idx[0] : idx[-1] + 1] if idx.size else None


def resample(x: np.ndarray, factor: float) -> np.ndarray:
    """Speed + pitch shift together (factor > 1 = faster/higher)."""
    n = int(len(x) / factor)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


def room(x: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Simple kitchen echo: exponentially decaying noise impulse response."""
    rt = rng.uniform(0.15, 0.6)
    n = int(rt * SR)
    ir = rng.standard_normal(n) * np.exp(-6.9 * np.arange(n) / n)
    ir[0] = 1.0 / rng.uniform(0.3, 1.0)
    y = np.convolve(x, ir)[: len(x)]
    return (y / (np.max(np.abs(y)) + 1e-9) * np.max(np.abs(x))).astype(np.float32)


def noise(n: int, rng: np.random.Generator) -> np.ndarray:
    kind = rng.choice(["fan", "sizzle", "hum", "white"])
    if kind == "fan":
        b = np.cumsum(rng.standard_normal(n)).astype(np.float32)
        b -= np.convolve(b, np.ones(800) / 800, mode="same")
    elif kind == "sizzle":
        b = np.diff(rng.standard_normal(n + 1)).astype(np.float32)
        pops = rng.integers(0, n, size=max(1, n // 400))
        b[pops] += rng.uniform(4, 10, size=pops.size)
    elif kind == "hum":
        t = np.arange(n) / SR
        b = np.sin(2 * np.pi * rng.choice([50, 60, 120]) * t).astype(np.float32) + 0.3 * rng.standard_normal(n)
    else:
        b = rng.standard_normal(n).astype(np.float32)
    return b / (np.std(b) + 1e-9)


def place(speech: np.ndarray, rng: np.random.Generator, babble: list[np.ndarray], end_at: float | None) -> np.ndarray:
    """Put speech in a 2 s clip (ending at end_at seconds, or random), add
    noise / background chatter at a random level."""
    n = int(CLIP_S * SR)
    clip = np.zeros(n, dtype=np.float32)
    s = speech[: n - 1]
    end = int((end_at if end_at is not None else rng.uniform(len(s) / SR, CLIP_S)) * SR)
    start = max(0, min(end - len(s), n - len(s)))
    clip[start : start + len(s)] = s * rng.uniform(0.3, 1.0)
    level = np.sqrt(np.mean(clip**2)) + 1e-6
    if rng.random() < 0.8:
        clip += noise(n, rng) * level * 10 ** (-rng.uniform(5, 25) / 20)  # SNR 5-25 dB
    if babble and rng.random() < 0.35:
        b = babble[rng.integers(len(babble))]
        off = rng.integers(0, max(1, len(b) - n)) if len(b) > n else 0
        seg = np.zeros(n, dtype=np.float32)
        seg[: min(n, len(b) - off)] = b[off : off + n]
        clip += seg * level * 10 ** (-rng.uniform(8, 20) / 20)  # other people talking, quieter
    return np.clip(clip * rng.uniform(0.5, 1.0) / (np.max(np.abs(clip)) + 1e-9), -1, 1)


def to_int16(x: np.ndarray) -> np.ndarray:
    return (x * 32767).astype(np.int16)


# ---------------------------------------------------------------------------
def build(phrase: str, data: Path, rng: np.random.Generator, augment: int):
    tts = data / "tts"
    tts.mkdir(parents=True, exist_ok=True)

    def speak_all(texts, voices, rates):
        from concurrent.futures import ThreadPoolExecutor

        jobs = [(t, v, r) for v in voices for t in texts for r in rates]

        def one(job):
            t, v, r = job
            name = hashlib.md5(f"{t}|{v}|{r}".encode()).hexdigest()
            return say(t, v, r, tts / f"{name}.wav"), v

        with ThreadPoolExecutor(8) as ex:  # `say` is slow; run 8 at once
            results = list(ex.map(one, jobs))
        return [(pcm, v) for pcm, v in results if pcm is not None and len(pcm) > 1600]

    t0 = time.time()
    pos_texts = [p.format(p=phrase) for p in PHRASINGS]
    pos = speak_all(pos_texts, VOICES, RATES)
    pos_test = speak_all(pos_texts, TEST_VOICES, [160, 200, 235])
    word = phrase.split()[-1]
    negs = GENERIC_NEGATIVES + [word, f"the {word}", f"a {word}", f"{word} said", f"my {word}"]
    negs = [n for n in negs if n.lower().strip("!?,.") != phrase.lower()]
    neg = speak_all(negs, VOICES, [150, 200, 240])
    neg_test = speak_all(negs, TEST_VOICES, [175])
    babble = [p for p, _ in neg[:: max(1, len(neg) // 120)]]
    print(f"TTS: {len(pos)} positive, {len(neg)} look-alike clips ({time.time() - t0:.0f}s)")

    def clips(items, n_aug, positive):
        out = []
        for pcm, _ in items:
            for _ in range(n_aug):
                x = resample(pcm, rng.uniform(0.9, 1.12))
                if rng.random() < 0.6:
                    x = room(x, rng)
                end = rng.uniform(CLIP_S - 0.3, CLIP_S - 0.02) if positive else None
                out.append(to_int16(place(x, rng, babble, end)))
        return np.stack(out)

    # extra speakers (Kokoro blends, tools/gen_kokoro_clips.py), if present
    def wavs(folder: Path):
        out = []
        for f in sorted(folder.glob("*.wav")) if folder.exists() else []:
            with wave.open(str(f)) as w:
                pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
            idx = np.nonzero(np.abs(pcm) > 0.01)[0]
            if idx.size > 1600:
                out.append((pcm[idx[0] : idx[-1] + 1], "kokoro"))
        return out

    extra = data / "kokoro"
    kp, kn = wavs(extra / "train" / "pos"), wavs(extra / "train" / "neg")
    kpt, knt = wavs(extra / "test" / "pos"), wavs(extra / "test" / "neg")
    print(f"extra speakers: {len(kp)} wake word, {len(kn)} look-alike (test {len(kpt)}/{len(knt)})")
    return (
        clips(pos + kp, augment, True), clips(neg + kn, max(2, augment // 3), False),
        clips(pos_test + kpt, 4, True), clips(neg_test + knt, 4, False),
    )


def embed(feat: AudioFeatures, clips: np.ndarray, every_window: bool) -> np.ndarray:
    e = feat.embed_clips(clips, batch_size=64)  # (n, frames, 96)
    if not every_window:  # windows ending just after the phrase: (n, OFFSETS, WINDOW, 96)
        f = e.shape[1]
        return np.stack([e[:, f - WINDOW - k : f - k, :] for k in range(OFFSETS)], axis=1)
    wins = [e[:, i : i + WINDOW, :] for i in range(0, e.shape[1] - WINDOW + 1, 3)]
    return np.concatenate(wins)


def load_partial_npy(path: Path) -> np.ndarray:
    """Memory-map a .npy whose download was cut short (its header still
    lists the full size): use only the complete rows that are present."""
    from numpy.lib import format as npf

    with path.open("rb") as f:
        ver = npf.read_magic(f)
        shape, _, dtype = (npf.read_array_header_1_0 if ver == (1, 0) else npf.read_array_header_2_0)(f)
        offset = f.tell()
    row = int(np.prod(shape[1:])) * np.dtype(dtype).itemsize
    rows = (path.stat().st_size - offset) // row
    return np.memmap(path, dtype=dtype, mode="r", offset=offset, shape=(rows, *shape[1:]))


# ---------------------------------------------------------------------------
class TinyMLP:
    """1536 -> 64 -> 1, trained with Adam; weights saved as plain numpy."""

    def __init__(self, n_in: int, hidden: int, rng: np.random.Generator):
        self.W1 = (rng.standard_normal((n_in, hidden)) * np.sqrt(2 / n_in)).astype(np.float32)
        self.b1 = np.zeros(hidden, np.float32)
        self.W2 = (rng.standard_normal((hidden, 1)) * np.sqrt(1 / hidden)).astype(np.float32)
        self.b2 = np.zeros(1, np.float32)

    def forward(self, X):
        h = np.maximum(0, X @ self.W1 + self.b1)
        return h, 1 / (1 + np.exp(-(h @ self.W2 + self.b2)[:, 0]))

    def predict(self, X):
        return self.forward(X)[1]

    def fit(self, X, y, w, epochs, rng, lr=1e-3, batch=512, l2=1e-4):
        params = [self.W1, self.b1, self.W2, self.b2]
        m = [np.zeros_like(p) for p in params]
        v = [np.zeros_like(p) for p in params]
        t = 0
        for ep in range(epochs):
            order = rng.permutation(len(X))
            for i in range(0, len(X), batch):
                idx = order[i : i + batch]
                xb, yb, wb = X[idx], y[idx], w[idx]
                h, p = self.forward(xb)
                g = (p - yb) * wb / wb.sum()  # weighted BCE gradient
                gW2 = h.T @ g[:, None] + l2 * self.W2
                gb2 = np.array([g.sum()], np.float32)
                gh = (g[:, None] @ self.W2.T) * (h > 0)
                gW1 = xb.T @ gh + l2 * self.W1
                gb1 = gh.sum(0)
                t += 1
                for k, (prm, gr) in enumerate(zip(params, [gW1, gb1, gW2, gb2])):
                    m[k] = 0.9 * m[k] + 0.1 * gr
                    v[k] = 0.999 * v[k] + 0.001 * gr**2
                    prm -= lr * (m[k] / (1 - 0.9**t)) / (np.sqrt(v[k] / (1 - 0.999**t)) + 1e-8)
            print(f"  epoch {ep + 1}/{epochs}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--phrase", default="hey chef")
    ap.add_argument("--data", default=str(Path(tempfile.gettempdir()) / "wakeword"))
    ap.add_argument("--out", default="models/hey_chef.npz")
    ap.add_argument("--augment", type=int, default=12)
    ap.add_argument("--negatives-gb", type=float, default=1.5)
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--hidden", type=int, default=64)
    ap.add_argument("--hard-rounds", type=int, default=1, help="retrain with the sounds that fooled it")
    ap.add_argument("--pos-share", type=float, default=0.4, help="share of total training weight on the wake word")
    a = ap.parse_args()
    rng = np.random.default_rng(1)
    random.seed(1)
    data = Path(a.data)
    feat = AudioFeatures(inference_framework="onnx")

    n_extra = len(list((data / "kokoro").rglob("*.wav"))) if (data / "kokoro").exists() else 0
    cache = data / f"emb_{hashlib.md5(f'{a.phrase}|{a.augment}|{CLIP_S}|{n_extra}'.encode()).hexdigest()[:8]}.npz"
    if cache.exists():  # retraining with other settings: reuse the processed clips
        c = np.load(cache)
        Xp, Xn, Xpt, Xnt = c["Xp"], c["Xn"], c["Xpt"], c["Xnt"]
        print("using cached clips", cache.name)
    else:
        pos, neg, pos_test, neg_test = build(a.phrase, data, rng, a.augment)
        print(f"clips: {len(pos)} positive, {len(neg)} look-alike (+ test {len(pos_test)}/{len(neg_test)})")
        t0 = time.time()
        Xp, Xn = embed(feat, pos, False), embed(feat, neg, True)
        Xpt, Xnt = embed(feat, pos_test, False), embed(feat, neg_test, True)
        print(f"embedded in {time.time() - t0:.0f}s")
        np.savez(cache, Xp=Xp, Xn=Xn, Xpt=Xpt, Xnt=Xnt)

    # big pool of ordinary speech/noise (openWakeWord ACAV100M features, a slice)
    acav = load_partial_npy(data / "acav_part.npy")  # only a slice of the 17 GB file is downloaded
    n_take = min(len(acav), int(a.negatives_gb * 1e9 / (WINDOW * 96 * 2)))
    Xa = np.asarray(acav[:n_take], dtype=np.float32)
    print(f"general negatives: {len(Xa)} windows")

    Xp = Xp.reshape(-1, WINDOW, 96)  # all offsets are training positives
    X = np.concatenate([Xp, Xn, Xa]).reshape(-1, WINDOW * 96)
    y = np.concatenate([np.ones(len(Xp)), np.zeros(len(Xn) + len(Xa))]).astype(np.float32)
    # positives and look-alikes matter most; the huge general pool gets a smaller weight each
    # balance: the wake word gets pos_share of the total weight, look-alikes 25%, everything else the rest
    ps = a.pos_share
    w = np.concatenate([
        np.full(len(Xp), ps / len(Xp)),
        np.full(len(Xn), 0.25 / len(Xn)),
        np.full(len(Xa), (0.75 - ps) / len(Xa)),
    ]).astype(np.float32) * len(y)
    mean, std = X.mean(0), X.std(0) + 1e-6
    model = TinyMLP(WINDOW * 96, a.hidden, rng)
    model.fit((X - mean) / std, y, w, a.epochs, rng)

    # Hard-negative mining: run it over speech it hasn't trained on (the rest of
    # the downloaded slice), add whatever fooled it, with a big weight, retrain.
    pool = np.asarray(acav[n_take:], dtype=np.float32)
    for r in range(a.hard_rounds if len(pool) else 0):
        sc = model.predict((pool.reshape(-1, WINDOW * 96) - mean) / std)
        hard = pool[sc >= 0.3].reshape(-1, WINDOW * 96)
        print(f"hard negatives round {r + 1}: {len(hard)} of {len(pool)} fooled it")
        if not len(hard):
            break
        X = np.concatenate([X, hard])
        y = np.concatenate([y, np.zeros(len(hard), np.float32)])
        w = np.concatenate([w, np.full(len(hard), float(w[len(Xp)]) * 8, np.float32)])
        model = TinyMLP(WINDOW * 96, a.hidden, rng)
        model.fit((X - mean) / std, y, w, a.epochs, rng)

    def score(Z):
        return model.predict((Z.reshape(-1, WINDOW * 96) - mean) / std)

    # ---- evaluation on voices / phrases it never saw ----
    val = np.load(data / "validation.npy", mmap_mode="r", allow_pickle=False)
    val = np.asarray(val, dtype=np.float32)
    if val.ndim == 2:  # (frames, 96) continuous stream -> sliding windows
        val = np.lib.stride_tricks.sliding_window_view(val, (WINDOW, 96))[:, 0]
    sv = score(val)
    hours = len(val) * 0.08 / 3600
    report = {"phrase": a.phrase, "validation_hours": round(hours, 1)}
    best = None
    for thr in [0.9, 0.95, 0.98, 0.99, 0.995, 0.998]:
        # a wake word counts as heard if any of the windows just after it fires (as when streaming)
        tpr = float((score(Xpt).reshape(len(Xpt), -1).max(1) >= thr).mean())
        look = float((score(Xnt) >= thr).mean())
        # false accepts/hour: count rising edges, at most one per ~1.5 s
        hits = np.nonzero(sv >= thr)[0]
        fa = 0
        last = -999
        for h in hits:
            if h - last > 18:
                fa += 1
            last = h
        row = {"threshold": thr, "unseen_voice_hit_rate": round(tpr, 3),
               "lookalike_trigger_rate": round(look, 4), "false_alarms_per_hour": round(fa / hours, 2)}
        print(row)
        report.setdefault("thresholds", []).append(row)
        if best is None and fa / hours <= 0.5 and look <= 0.03:
            best = row
    best = best or report["thresholds"][-1]
    report["chosen"] = best
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        out, W1=model.W1, b1=model.b1, W2=model.W2, b2=model.b2, mean=mean.astype(np.float32),
        std=std.astype(np.float32), threshold=np.float32(best["threshold"]),
        phrase=np.array(a.phrase),
    )
    out.with_suffix(".json").write_text(json.dumps(report, indent=1))
    print("saved", out, "chosen", best)


if __name__ == "__main__":
    main()
