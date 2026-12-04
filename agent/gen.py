"""One place to call Gemini (non-live) with time limits, retries and fallback.

Gemini models can be temporarily overloaded (503 "high demand", 504, 429).
Google's SDK would otherwise retry quietly for a long time, which looks like a
hang to the user. Here: each model gets a time limit and one retry, then we
fall back to the next model in the chain. Cost is logged for the model that
actually answered.
"""

import asyncio
import logging
import time

from google import genai
from google.genai import errors, types

import costs

logger = logging.getLogger("gen")

RETRYABLE = {429, 500, 502, 503, 504}


class AllModelsBusy(Exception):
    pass


# Models that just refused (429 quota) or timed out are skipped for a while, so
# every later call doesn't wait out the same failure again.
_cooldown_until: dict[str, float] = {}
QUOTA_COOLDOWN_S = 120  # per-minute limits clear quickly
DAILY_QUOTA_COOLDOWN_S = 900  # daily limit: don't keep knocking
TIMEOUT_COOLDOWN_S = 60


def _cool(model: str, seconds: float, why: str) -> None:
    _cooldown_until[model] = time.time() + seconds
    logger.warning("%s %s; skipping it for %ds", model, why, seconds)


def _available(models: list[str]) -> list[str]:
    now = time.time()
    ready = [m for m in models if _cooldown_until.get(m, 0) <= now]
    # If everything is cooling down, still try the one that recovers soonest.
    return ready or [min(models, key=lambda m: _cooldown_until.get(m, 0))]


def make_client() -> genai.Client:
    # We handle retries ourselves (per model), so the SDK does at most 2 tries.
    return genai.Client(
        http_options=types.HttpOptions(
            timeout=180_000,  # ms per request (video analysis can take a while)
            # 429 is NOT retried by the SDK: we move to the next model instead.
            retry_options=types.HttpRetryOptions(attempts=2, initial_delay=2, max_delay=8, http_status_codes=[500, 502, 503, 504]),
        )
    )


async def generate(
    client: genai.Client,
    models: list[str],
    *,
    contents,
    config: types.GenerateContentConfig,
    job: str,
    kind: str,
    ref: str = "",
    timeout_s: float = 120,
    category: str = "upload",
):
    """Try each model in order. Returns (response, model_used).

    timeout_s is a hard limit per model (enforced here; the SDK's own timeout
    isn't reliable for async calls).
    """
    last: Exception | None = None
    for model in _available(models):
        try:
            resp = await asyncio.wait_for(
                client.aio.models.generate_content(model=model, contents=contents, config=config),
                timeout=timeout_s,
            )
        except errors.APIError as e:
            code = getattr(e, "code", None)
            if code == 429:
                daily = "per_day" in str(e).lower() or "requests_per_day" in str(e).lower() or "free_tier_requests" in str(e)
                _cool(model, DAILY_QUOTA_COOLDOWN_S if daily else QUOTA_COOLDOWN_S, "is over quota (429)")
                last = e
                continue
            if code in RETRYABLE:
                logger.warning("%s unavailable (%s), trying next model", model, code)
                last = e
                continue
            raise
        except (TimeoutError, asyncio.TimeoutError) as e:
            _cool(model, TIMEOUT_COOLDOWN_S, f"gave no answer within {timeout_s}s")
            last = e
            continue
        costs.record_generate(job=job, kind=kind, model=model, usage=resp.usage_metadata, ref=ref, category=category)
        if model != models[0]:
            logger.info("used fallback model %s for %s", model, kind)
        return resp, model
    raise AllModelsBusy(f"All models busy: {last}")
