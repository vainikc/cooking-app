"""HTTP API for the app: recipe upload + analysis jobs, cost log.

Run:  uv run uvicorn api:app --host 0.0.0.0 --port 8787
(The live cooking assistant is a separate process: uv run chef.py dev)
API keys stay here on the server; the app never sees them.
"""

import asyncio
import dataclasses
import json
import logging
import mimetypes
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from google import genai

import costs
import schemas
from analyze import AnalysisError, analyze, safe_filename
from diagrams import built_in_diagrams_for_recipe, diagrams_for_recipe, sketch
from config import MAX_VIDEO_SECONDS, UPLOADS
from gen import make_client
from ingest import IngestError, Ingested, ingest_file, ingest_finished_dish, ingest_idea, ingest_link, ingest_text, youtube_clip
from pantry import PantryError, suggest as pantry_suggest
from video_duration import movie_duration_seconds

load_dotenv(".env.local")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("api")

app = FastAPI(title="AI Cooking Teacher API")
_client: genai.Client | None = None


def client() -> genai.Client:
    global _client
    if _client is None:
        _client = make_client()  # reads GOOGLE_API_KEY; time limits + retries
    return _client


# ---------------------------------------------------------------------------
# Upload limits (friendly messages; the phone checks the same limits first)
# ---------------------------------------------------------------------------
MAX_UPLOAD_MB = {"video": 200, "pdf": 30, "photo": 25}
VIDEO_FILE_TYPES = {".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv", ".mpeg", ".mpg",
                    ".3gp", ".3g2", ".ts", ".mts", ".m2ts", ".wmv", ".flv"}


def too_big_message(kind: str) -> str:
    if kind == "video":
        return f"That video's too big. Choose a video up to {MAX_UPLOAD_MB[kind]} MB."
    return f"That {'PDF' if kind == 'pdf' else 'photo'} is too big. Try one under {MAX_UPLOAD_MB[kind]} MB."


# ---------------------------------------------------------------------------
# Jobs: kept in memory AND on disk (data/jobs), so a server restart doesn't
# lose them. A job cut off by a restart says so instead of vanishing.
# ---------------------------------------------------------------------------
JOBS_DIR = Path(__file__).parent / "data" / "jobs"
JOB_KEEP_DAYS = 7
STAGES = ["Reading recipe", "Organizing steps and check-ins", "Sketching diagrams", "Final check"]
VIDEO_STAGES = ["Reading video", "Extracting ingredients and steps", "Final check"]


@dataclass
class Job:
    id: str
    kind: str
    status: str = "running"  # running | done | error
    stage: int = 0
    stages: list[str] = field(default_factory=lambda: list(STAGES))
    error: str | None = None
    recipe: dict | None = None
    diagrams: list[dict] = field(default_factory=list)
    gate_results: list[dict] = field(default_factory=list)
    created: float = field(default_factory=time.time)
    finished: float | None = None
    profile: dict | None = None

    def public(self) -> dict:
        return {
            "job_id": self.id,
            "kind": self.kind,
            "status": self.status,
            "stage": self.stage,
            "stages": self.stages,
            "error": self.error,
            "recipe": self.recipe,
            "diagrams": self.diagrams,
            "gate_results": self.gate_results,
            "cost_usd": costs.job_total(self.id),
            "seconds": round((self.finished or time.time()) - self.created, 1),
        }


JOBS: dict[str, Job] = {}


def save_job(job: Job) -> None:
    try:
        JOBS_DIR.mkdir(parents=True, exist_ok=True)
        tmp = JOBS_DIR / f"{job.id}.json.tmp"
        tmp.write_text(json.dumps(dataclasses.asdict(job)))
        tmp.replace(JOBS_DIR / f"{job.id}.json")
    except Exception:  # noqa: BLE001
        logger.exception("could not save job %s", job.id)


def load_job(job_id: str) -> Job | None:
    if job_id in JOBS:
        return JOBS[job_id]
    if not job_id.replace("_", "").isalnum():
        return None
    path = JOBS_DIR / f"{job_id}.json"
    if not path.exists():
        return None
    try:
        job = Job(**json.loads(path.read_text()))
    except Exception:  # noqa: BLE001
        logger.exception("could not read saved job %s", job_id)
        return None
    if job.status == "running":  # this server restarted while it was working
        job.status = "error"
        job.error = "This was interrupted because the recipe server restarted. Please try again."
        job.finished = job.finished or time.time()
        save_job(job)
    JOBS[job_id] = job
    return job


def cleanup_old_jobs() -> None:
    if not JOBS_DIR.exists():
        return
    cutoff = time.time() - JOB_KEEP_DAYS * 86400
    for p in JOBS_DIR.glob("*.json"):
        if p.stat().st_mtime < cutoff:
            p.unlink(missing_ok=True)


cleanup_old_jobs()


async def _run(job: Job, make_ingested) -> None:
    ing: Ingested | None = None
    try:
        started = time.monotonic()
        job.stage = 0
        save_job(job)
        ing = await make_ingested()
        ingested_at = time.monotonic()
        # Preserve full audio/video extraction, but don't hold the recipe behind
        # custom illustrations. The live chef can still sketch on request.
        video_import = job.kind == "video" or ing.source.get("type") == "youtube"
        if video_import and job.stages == STAGES:
            job.stages = list(VIDEO_STAGES)
        if job.profile:
            ing.hints.append(_profile_hint(job.profile))
        job.stage = 1
        save_job(job)
        recipe = await analyze(client(), ing, job.id)
        analyzed_at = time.monotonic()
        job.stage = 2
        save_job(job)
        if video_import:
            specs = []
            refs, gate_results = built_in_diagrams_for_recipe(recipe)
        else:
            specs, refs, gate_results = await diagrams_for_recipe(client(), recipe, job.id)
            job.stage = 3
            save_job(job)
        recipe["diagrams"] = refs
        problems = schemas.errors("recipe", recipe)
        if problems:  # should never happen; refs are built by us
            logger.error("recipe invalid after adding diagrams: %s", problems[:3])
            raise AnalysisError("Something went wrong preparing that recipe. Please try again.")
        job.diagrams, job.gate_results = specs, gate_results
        job.recipe = recipe
        job.status = "done"
        logger.info("job %s timing: ingest %.1fs, extract %.1fs, finish %.1fs (%s diagrams)",
                    job.id, ingested_at - started, analyzed_at - ingested_at,
                    time.monotonic() - analyzed_at, "built-in" if video_import else "standard")
    except (IngestError, AnalysisError) as e:
        job.status, job.error = "error", str(e)
    except Exception:
        logger.exception("job %s crashed", job.id)
        job.status, job.error = "error", "Something went wrong on our side. Please try again."
    finally:
        job.finished = time.time()
        save_job(job)  # persist the result before waiting for remote file cleanup
        logger.info("job %s %s in %.1fs cost $%.4f", job.id, job.status, job.finished - job.created, costs.job_total(job.id))
        for name in ing.uploaded_files if ing else []:  # also clean up when analysis fails
            try:
                await client().aio.files.delete(name=name)
            except Exception:  # noqa: BLE001
                logger.warning("could not delete uploaded file %s", name)


def _parse_profile(raw: str | None) -> dict | None:
    if not raw:
        return None
    try:
        p = json.loads(raw)
        return p if isinstance(p, dict) else None
    except json.JSONDecodeError:
        return None


def _profile_hint(p: dict) -> str:
    bits = []
    if p.get("allergies"):
        bits.append(f"allergic to {', '.join(p['allergies'])}")
    if p.get("diets"):
        bits.append(f"diet: {', '.join(p['diets'])}")
    if p.get("dislikes"):
        bits.append(f"dislikes: {p['dislikes']}")
    if p.get("skill"):
        bits.append(f"skill: {p['skill']}")
    return (
        "The cook's preferences: " + "; ".join(bits) + ". Do NOT change the recipe to fit them, but add a "
        "warning for any ingredient that conflicts with their allergies or diet, with a simple swap."
    ) if bits else "No special preferences."


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.get("/health")
def health():
    return {"ok": True}


@app.post("/recipes/analyze")
async def start_analysis(
    kind: str = Form(..., description="link | text | pdf | photo | video | idea | recreation"),
    url: str | None = Form(None),
    text: str | None = Form(None),
    profile: str | None = Form(None, description="JSON: diets, allergies, dislikes, skill"),
    file: UploadFile | None = File(None),
    clip_start: str | None = Form(None),
    clip_end: str | None = Form(None),
):
    job = Job(id=f"j_{uuid.uuid4().hex[:10]}", kind=kind)
    job.profile = _parse_profile(profile)
    if kind == "recreation":
        job.stages = ["Looking at the finished dish", "Writing a suggested recipe", "Sketching diagrams", "Final check"]
    elif kind == "video":
        job.stages = list(VIDEO_STAGES)

    if kind == "link":
        if not url:
            raise HTTPException(400, "Paste a link first.")
        try:
            clip = youtube_clip(url, clip_start, clip_end)
        except IngestError as exc:
            raise HTTPException(400, str(exc)) from exc
        if clip:
            job.stages = ["Reading selected video section", *VIDEO_STAGES[1:]]
        make = lambda: ingest_link(url, clip)  # noqa: E731
    elif kind == "idea":
        if not text:
            raise HTTPException(400, "Pick a recipe idea first.")
        make = lambda: asyncio.sleep(0, result=ingest_idea(text))  # noqa: E731
    elif kind == "text":
        if not text or not text.strip():
            raise HTTPException(400, "Paste the recipe text first.")
        make = lambda: asyncio.sleep(0, result=ingest_text(text))  # noqa: E731
    elif kind in ("pdf", "photo", "video", "recreation"):
        if file is None:
            raise HTTPException(400, "Choose a file first.")
        name = safe_filename(file.filename or kind)
        mime = file.content_type
        if not mime or mime == "application/octet-stream":
            mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
        if kind != "video" and (mime.startswith("video/") or Path(name).suffix.lower() in VIDEO_FILE_TYPES):
            raise HTTPException(415, "Use Video to add a clip that's 2 minutes or less.")
        if kind == "recreation" and not mime.startswith("image/"):
            raise HTTPException(415, "Choose a photo of a finished dish or drink.")
        path = UPLOADS / f"{job.id}_{name}"
        limit_kind = "photo" if kind == "recreation" else kind
        limit = MAX_UPLOAD_MB[limit_kind] * 1024 * 1024
        written = 0
        with path.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                written += len(chunk)
                if written > limit:
                    break
                out.write(chunk)
        if written > limit:
            path.unlink(missing_ok=True)
            logger.info("upload rejected: %s over %s MB", kind, MAX_UPLOAD_MB[limit_kind])
            raise HTTPException(413, too_big_message(limit_kind))
        if kind == "video":
            seconds = movie_duration_seconds(path)
            if seconds is None:
                path.unlink(missing_ok=True)
                raise HTTPException(415, "We couldn't verify this video's length. Choose an MP4 or MOV that's 2 minutes or less.")
            if seconds > MAX_VIDEO_SECONDS:
                path.unlink(missing_ok=True)
                logger.info("upload rejected: video is %.1fs", seconds)
                raise HTTPException(
                    413, "That video's too long. Trim it to 2 minutes or less and try again."
                )
        if kind == "pdf":
            mime = "application/pdf"

        async def make(path=path, mime=mime, name=name):
            try:
                if kind == "recreation":
                    return await ingest_finished_dish(client(), path, mime, (text or "").strip()[:500])
                return await ingest_file(client(), kind, path, mime, file.filename or name)
            finally:
                path.unlink(missing_ok=True)  # don't keep user uploads around
    else:
        raise HTTPException(400, f"Unknown kind {kind!r}")

    JOBS[job.id] = job
    asyncio.create_task(_run(job, make))
    return {"job_id": job.id}


@app.get("/jobs/{job_id}")
def get_job(job_id: str):
    job = load_job(job_id)
    if job is None:
        raise HTTPException(404, "Unknown job")
    return job.public()


class SketchRequest(BaseModel):
    description: str
    session: str = "sketch"
    recipe_title: str = ""


@app.post("/diagrams/sketch")
async def sketch_diagram(req: SketchRequest):
    """Mid-cook fallback: generate + quality-gate one diagram (a few seconds)."""
    result = await sketch(client(), req.description, req.session, req.recipe_title)
    return result


@app.post("/pantry/suggest")
async def pantry(
    photos: list[UploadFile] = File(default=[]),
    profile: str | None = Form(None),
    ingredients: str | None = Form(None, description="JSON list of ingredients the user confirmed"),
):
    """Cook with what I have: photos (and/or a confirmed ingredient list) -> 3 ideas."""
    job = f"p_{uuid.uuid4().hex[:10]}"
    data = []
    for f in photos[:3]:
        b = await f.read()
        if b:
            data.append((b, f.content_type or "image/jpeg"))
    typed: list[str] = []
    if ingredients:
        try:
            typed = [str(x) for x in json.loads(ingredients)][:40]
        except json.JSONDecodeError:
            typed = []
    try:
        return await pantry_suggest(client(), data, _parse_profile(profile), typed, job)
    except PantryError as e:
        raise HTTPException(400, str(e)) from e


@app.get("/costs")
def get_costs():
    entries = costs.read_all()
    uploads = [e for e in entries if e["category"] == "upload"]
    cooks = [e for e in entries if e["category"] == "cook"]
    sessions = {e["job"] for e in cooks if e["kind"] == "live_session"}
    by_job: dict[str, float] = {}
    for e in uploads:
        by_job[e["job"]] = by_job.get(e["job"], 0) + e["cost_usd"]
    return {
        "entries": entries[-500:],
        "uploads": {"count": len(by_job), "total_usd": round(sum(by_job.values()), 4)},
        "cooks": {"count": len(sessions), "total_usd": round(sum(e["cost_usd"] for e in cooks), 4)},
    }
