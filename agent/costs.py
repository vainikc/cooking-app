"""Token usage + estimated cost log (one JSON line per AI call or cooking session).

Used for: each recipe upload (analysis + diagram generation + quality checks)
and each cooking session. Read back by GET /costs for the developer gallery.
"""

import json
import threading
import time
from typing import Any

from config import COST_LOG, price_for

_lock = threading.Lock()


def _append(entry: dict) -> None:
    with _lock, COST_LOG.open("a") as f:
        f.write(json.dumps(entry) + "\n")


def record_generate(*, job: str, kind: str, model: str, usage: Any, ref: str = "", category: str = "upload") -> float:
    """Log one generate_content call. `usage` is response.usage_metadata.

    kind: 'analysis' | 'diagram' | 'quality_check'. category: 'upload' | 'cook'. Returns the estimated cost in USD.
    """
    p = price_for(model)
    prompt = getattr(usage, "prompt_token_count", 0) or 0
    output = getattr(usage, "candidates_token_count", 0) or 0
    thoughts = getattr(usage, "thoughts_token_count", 0) or 0  # billed as output
    cost = (prompt * p["input"] + (output + thoughts) * p["output"]) / 1_000_000
    _append(
        {
            "ts": time.time(),
            "job": job,
            "category": category,
            "kind": kind,
            "ref": ref,
            "model": model,
            "input_tokens": prompt,
            "output_tokens": output + thoughts,
            "cost_usd": round(cost, 6),
        }
    )
    return cost


def record_live_session(*, session: str, model: str, summary: Any, recipe_id: str = "") -> float:
    """Log a finished cooking session from LiveKit's UsageSummary."""
    p = price_for(model)
    g = lambda name: getattr(summary, name, 0) or 0  # noqa: E731
    in_audio, in_image = g("llm_input_audio_tokens"), g("llm_input_image_tokens")
    in_text = g("llm_input_text_tokens")
    out_audio = g("llm_output_audio_tokens")
    out_total = g("llm_completion_tokens")
    out_text = max(0, out_total - out_audio)
    cost = (
        in_text * p["input_text"]
        + in_audio * p["input_audio"]
        + in_image * p["input_image"]
        + out_text * p["output_text"]
        + out_audio * p["output_audio"]
    ) / 1_000_000
    _append(
        {
            "ts": time.time(),
            "job": session,
            "category": "cook",
            "kind": "live_session",
            "ref": recipe_id,
            "model": model,
            "input_tokens": in_text + in_audio + in_image,
            "output_tokens": out_total,
            "detail": {
                "input_text": in_text,
                "input_audio": in_audio,
                "input_image": in_image,
                "output_text": out_text,
                "output_audio": out_audio,
            },
            "cost_usd": round(cost, 6),
        }
    )
    return cost


def read_all() -> list[dict]:
    if not COST_LOG.exists():
        return []
    out = []
    for line in COST_LOG.read_text().splitlines():
        try:
            out.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return out


def job_total(job: str) -> float:
    return round(sum(e["cost_usd"] for e in read_all() if e["job"] == job), 6)
