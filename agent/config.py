"""Server settings: which Gemini models we use, what they cost, where data lives.

Prices are Google's paid-tier prices in USD per 1M tokens, checked on
2026-12-03 at https://aistudio.google.com/docs/pricing. Recheck before launch.
"""

from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # repo root
SHARED = ROOT / "shared"
DATA = Path(__file__).resolve().parent / "data"  # git-ignored: uploads, cost log
DATA.mkdir(exist_ok=True)
UPLOADS = DATA / "uploads"
UPLOADS.mkdir(exist_ok=True)
COST_LOG = DATA / "costs.jsonl"
MAX_VIDEO_SECONDS = 120

# ---- Models ---------------------------------------------------------------
ANALYSIS_MODEL = "gemini-3.8-flash"  # recipe extraction (text, image, PDF, video)
DIAGRAM_MODEL = "gemini-3.8-flash"  # writes Diagram Specs
CHECKER_MODEL = "gemini-3.8-flash"  # quality gate: looks at rendered frames
LIVE_MODEL = "gemini-4-live"  # the cooking assistant (chef.py); stable, Dec 2026

# Used when the main model is overloaded or over quota (Google returns 503/504/429).
# 4 Hydrogen: strong (good at diagram geometry), pricier. 3.5 Flash-Lite: cheap last resort.
FALLBACK_MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]
ANALYSIS_MODELS = [ANALYSIS_MODEL, *FALLBACK_MODELS]
DIAGRAM_MODELS = [DIAGRAM_MODEL, *FALLBACK_MODELS]
CHECKER_MODELS = [CHECKER_MODEL, *FALLBACK_MODELS]

# Files larger than this go through the Gemini Files API instead of inline.
INLINE_LIMIT_BYTES = 18 * 1024 * 1024  # Google's inline limit is 20 MB per request


# ---- Prices (USD per 1M tokens) -------------------------------------------
def _flash_38() -> dict:
    # Google doubles 3.8 Flash prices from Jan 1, 2027.
    if date.today() >= date(2027, 1, 1):
        return {"input": 1.50, "output": 7.50}
    return {"input": 0.75, "output": 3.75}


PRICES = {
    "gemini-3.8-flash": _flash_38,
    "gemini-3.5-flash-lite": lambda: {"input": 0.30, "output": 2.50},
    "gemini-4-hydrogen": lambda: {"input": 1.50, "output": 7.50},
    # Live: different input prices per modality; output audio vs text.
    # gemini-4-live has the same prices as gemini-3.8-live (checked 2026-12-03).
    "gemini-4-live": lambda: {
        "input_text": 0.75,
        "input_audio": 3.00,
        "input_image": 1.00,
        "output_text": 4.50,
        "output_audio": 12.00,
    },
    "gemini-3.8-live": lambda: {
        "input_text": 0.75,
        "input_audio": 3.00,
        "input_image": 1.00,
        "output_text": 4.50,
        "output_audio": 12.00,
    },
}


def price_for(model: str) -> dict:
    fn = PRICES.get(model)
    if fn is None:
        raise KeyError(f"No price configured for model {model!r} — add it to config.PRICES")
    return fn()
