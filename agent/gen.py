"""One place to call Gemini (non-live) with time limits, retries and fallback.

Gemini models can be temporarily overloaded (503 "high demand", 504, 429).
Google's SDK would otherwise retry quietly for a long time, which looks like a
hang to the user. Here: each model gets a time limit and one retry, then we
fall back to the next model in the chain. Cost is logged for the model that
actually answered.
"""

import asyncio
import logging

from google import genai
from google.genai import errors, types

import costs

logger = logging.getLogger("gen")

RETRYABLE = {429, 500, 502, 503, 504}


class AllModelsBusy(Exception):
    pass


def make_client() -> genai.Client:
    # We handle retries ourselves (per model), so the SDK does at most 2 tries.
    return genai.Client(
        http_options=types.HttpOptions(
            timeout=180_000,  # ms per request (video analysis can take a while)
            retry_options=types.HttpRetryOptions(attempts=2, initial_delay=2, max_delay=8, http_status_codes=sorted(RETRYABLE)),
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
    for model in models:
        try:
            resp = await asyncio.wait_for(
                client.aio.models.generate_content(model=model, contents=contents, config=config),
                timeout=timeout_s,
            )
        except errors.APIError as e:
            if getattr(e, "code", None) in RETRYABLE:
                logger.warning("%s unavailable (%s), trying next model", model, e.code)
                last = e
                continue
            raise
        except (TimeoutError, asyncio.TimeoutError) as e:
            logger.warning("%s gave no answer within %ss, trying next model", model, timeout_s)
            last = e
            continue
        costs.record_generate(job=job, kind=kind, model=model, usage=resp.usage_metadata, ref=ref, category=category)
        if model != models[0]:
            logger.info("used fallback model %s for %s", model, kind)
        return resp, model
    raise AllModelsBusy(f"All models busy: {last}")
