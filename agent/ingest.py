"""Turn each kind of input into Gemini content parts + source/attribution info.

Supported: web link (JSON-LD recipe preferred, else main text), a bounded YouTube
clip, PDF, photo, video and pasted text. TikTok and Instagram videos must be
uploaded as files so their duration can be verified.

We never bypass logins or platform blocks. If a link doesn't give us enough,
we say so and ask the user to save the video and upload it.
"""

import asyncio
import json
import logging
import re
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse

import extruct
import httpx
import trafilatura
from google import genai
from google.genai import types

from config import INLINE_LIMIT_BYTES, MAX_VIDEO_SECONDS

logger = logging.getLogger("ingest")

SAVE_VIDEO_MSG = (
    "Use “Video” to upload a clip that's 2 minutes or less, or paste the recipe text."
)
USER_AGENT = "AICookingTeacher/0.1 (recipe import; +https://aicookingteacher.app)"


class IngestError(Exception):
    """A problem we can explain to the user in plain words."""


@dataclass
class Ingested:
    parts: list  # google.genai types.Part list for the analysis prompt
    source: dict  # Recipe.source (type, url/filename, attribution)
    hints: list[str] = field(default_factory=list)  # extra context for the prompt
    uploaded_files: list[str] = field(default_factory=list)  # Gemini Files to delete later


# ---------------------------------------------------------------------------
# Links
# ---------------------------------------------------------------------------
def classify_link(url: str) -> str:
    host = (urlparse(url).hostname or "").lower().removeprefix("www.").removeprefix("m.")
    if host in ("youtube.com", "youtu.be", "music.youtube.com"):
        return "youtube"
    if host == "tiktok.com" or host.endswith(".tiktok.com"):
        return "tiktok"
    if host == "instagram.com" or host.endswith(".instagram.com"):
        return "instagram"
    return "link"


async def _get(client: httpx.AsyncClient, url: str, **kw) -> httpx.Response:
    try:
        r = await client.get(url, follow_redirects=True, timeout=20, **kw)
    except httpx.HTTPError as e:
        raise IngestError("We couldn't open that link. Check it and try again.") from e
    return r


def _find_recipe_jsonld(items) -> dict | None:
    """Find a schema.org Recipe object anywhere in JSON-LD data (incl. @graph)."""
    stack = list(items) if isinstance(items, list) else [items]
    while stack:
        node = stack.pop()
        if isinstance(node, list):
            stack.extend(node)
            continue
        if not isinstance(node, dict):
            continue
        t = node.get("@type")
        types_ = t if isinstance(t, list) else [t]
        if any(isinstance(x, str) and x.lower() == "recipe" for x in types_):
            return node
        for v in node.values():
            if isinstance(v, (dict, list)):
                stack.append(v)
    return None


def _trim_jsonld(recipe: dict) -> dict:
    """Keep the useful recipe fields; drop reviews, ratings, huge image lists."""
    keep = (
        "name", "description", "recipeYield", "prepTime", "cookTime", "totalTime",
        "recipeIngredient", "recipeInstructions", "tool", "recipeCategory",
        "recipeCuisine", "author", "keywords", "nutrition", "suitableForDiet",
    )
    return {k: recipe[k] for k in keep if k in recipe}


def _author_name(recipe: dict) -> str:
    a = recipe.get("author")
    if isinstance(a, list) and a:
        a = a[0]
    if isinstance(a, dict):
        return str(a.get("name") or "")
    return str(a or "")


async def ingest_web_link(url: str) -> Ingested:
    host = urlparse(url).hostname or url
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}) as client:
        r = await _get(client, url)
    if r.status_code >= 400:
        raise IngestError(f"That page didn't load (error {r.status_code}). Check the link and try again.")
    html = r.text

    try:
        data = extruct.extract(html, base_url=str(r.url), syntaxes=["json-ld"], uniform=True)
        recipe = _find_recipe_jsonld(data.get("json-ld", []))
    except Exception:  # noqa: BLE001 - broken markup shouldn't kill the import
        logger.warning("JSON-LD parse failed for %s", url, exc_info=True)
        recipe = None

    if recipe:
        author = _author_name(recipe)
        text = json.dumps(_trim_jsonld(recipe), ensure_ascii=False)[:60_000]
        parts = [types.Part.from_text(text=f"Structured recipe data (schema.org JSON-LD) from {host}:\n{text}")]
        hints = ["The source is structured recipe data from a web page; it is usually reliable."]
    else:
        main = trafilatura.extract(html, include_comments=False, include_tables=True) or ""
        if len(main) < 200:
            raise IngestError("We couldn't find a recipe on that page.")
        author = ""
        parts = [types.Part.from_text(text=f"Main text of a web page from {host}:\n{main[:60_000]}")]
        hints = ["The source is the main text of a web page; ignore stories, ads and comments."]

    attribution = f"Adapted from {author + ', ' if author else ''}{host}"
    return Ingested(parts=parts, source={"type": "link", "url": str(r.url), "attribution": attribution}, hints=hints)


def _link_url(url: str) -> str:
    url = url.strip()
    return url if re.match(r"^https?://", url, re.I) else "https://" + url


def _timestamp_seconds(value: str, label: str) -> int:
    if re.fullmatch(r"[0-9]{1,6}", value):
        return int(value)
    match = re.fullmatch(r"([0-9]{1,4}):([0-5][0-9])", value)
    if match:
        return int(match[1]) * 60 + int(match[2])
    raise IngestError(f"Enter the {label} time as minutes:seconds, like 2:30.")


def youtube_clip(url: str, start: str | None, end: str | None) -> tuple[int, int] | None:
    """Enforce the video link policy before creating a job or calling Gemini."""
    start, end = (start or "").strip(), (end or "").strip()
    try:
        kind = classify_link(_link_url(url))
    except ValueError as exc:
        raise IngestError("Check the link and try again.") from exc
    if kind in ("tiktok", "instagram"):
        raise IngestError("We can't verify the length of that social video link. " + SAVE_VIDEO_MSG)
    if kind != "youtube":
        if start or end:
            raise IngestError("Start and end times only work with a YouTube link.")
        return None
    if not end:
        raise IngestError("Enter an end time for a YouTube section that's 2 minutes or less.")
    bounds = (_timestamp_seconds(start or "0", "start"), _timestamp_seconds(end, "end"))
    if bounds[1] <= bounds[0]:
        raise IngestError("The end time needs to be after the start time.")
    if bounds[1] - bounds[0] > MAX_VIDEO_SECONDS:
        raise IngestError("That YouTube section is too long. Choose 2 minutes or less.")
    return bounds


async def ingest_youtube(url: str, clip: tuple[int, int]) -> Ingested:
    if not (0 <= clip[0] < clip[1] <= clip[0] + MAX_VIDEO_SECONDS):
        raise IngestError("Choose a YouTube section that's 2 minutes or less.")
    title, author = "", ""
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}) as client:
        r = await _get(client, "https://www.youtube.com/oembed", params={"url": url, "format": "json"})
        if r.status_code == 200:
            meta = r.json()
            title, author = meta.get("title", ""), meta.get("author_name", "")
        elif r.status_code in (401, 403, 404):
            raise IngestError("That YouTube video isn't public, so we can't read it. " + SAVE_VIDEO_MSG)
    start, end = clip
    # Set actual media bounds on the API request; URL playback offsets don't trim it.
    metadata = types.VideoMetadata(start_offset=f"{start}s", end_offset=f"{end}s")
    parts = [types.Part(file_data=types.FileData(file_uri=url), video_metadata=metadata)]
    hints = [f"The source is a YouTube video{f' titled “{title}”' if title else ''}. Use both what is shown and what is said."]
    attribution = f"Adapted from {author or 'a YouTube video'} on YouTube"
    start_time, end_time = (f"{sec // 60}:{sec % 60:02d}" for sec in clip)
    attribution += f" · {start_time}–{end_time}"
    hints.append(
        f"Only use the selected {start_time}–{end_time} excerpt. If it leaves out key "
        "ingredients, amounts, or steps, flag what's missing rather than claiming it was shown."
    )
    return Ingested(parts=parts, source={"type": "youtube", "url": url, "attribution": attribution}, hints=hints)


async def ingest_link(url: str, clip: tuple[int, int] | None = None) -> Ingested:
    url = _link_url(url)
    kind = classify_link(url)
    if kind == "youtube":
        if clip is None:
            raise IngestError("Choose a YouTube section that's 2 minutes or less.")
        return await ingest_youtube(url, clip)
    if kind in ("tiktok", "instagram"):
        raise IngestError("We can't verify the length of that social video link. " + SAVE_VIDEO_MSG)
    return await ingest_web_link(url)


# ---------------------------------------------------------------------------
# Files (PDF, photo, video) and text
# ---------------------------------------------------------------------------
async def _file_part(client: genai.Client, path: Path, mime: str) -> tuple[types.Part, str | None]:
    """Inline small files; send big ones (and all videos over the limit) via the Files API."""
    size = path.stat().st_size
    if size <= INLINE_LIMIT_BYTES:
        return types.Part.from_bytes(data=path.read_bytes(), mime_type=mime), None

    f = await client.aio.files.upload(file=str(path), config=types.UploadFileConfig(mime_type=mime))
    # Videos (and some large files) need processing before use.
    for _ in range(120):  # up to ~10 minutes
        if f.state is None or f.state.name == "ACTIVE":
            break
        if f.state.name == "FAILED":
            raise IngestError("Google couldn't process that file. Try a shorter or smaller one.")
        await asyncio.sleep(5)
        f = await client.aio.files.get(name=f.name)
    else:
        raise IngestError("That file took too long to process. Try a shorter one.")
    return types.Part.from_uri(file_uri=f.uri, mime_type=mime), f.name


async def ingest_file(client: genai.Client, kind: str, path: Path, mime: str, filename: str) -> Ingested:
    part, uploaded = await _file_part(client, path, mime)
    hint = {
        "pdf": "The source is a PDF document.",
        "photo": "The source is a photo or screenshot (cookbook page, handwritten card, or screenshot). Read it carefully.",
        "video": "The source is a cooking video. Use both what is shown on screen and what is said; quantities are often vague.",
    }[kind]
    return Ingested(
        parts=[part],
        source={"type": kind, "filename": filename, "attribution": f"Adapted from {filename}"},
        hints=[hint],
        uploaded_files=[uploaded] if uploaded else [],
    )


async def ingest_finished_dish(
    client: genai.Client, path: Path, mime: str, notes: str = "",
) -> Ingested:
    part, uploaded = await _file_part(client, path, mime)
    parts = [part]
    if notes:
        parts.append(types.Part.from_text(text=f"Cook's optional notes about the dish:\n{notes}"))
    return Ingested(
        parts=parts,
        source={"type": "recreation", "attribution": "Suggested recreation from your photo"},
        hints=["The image is a reference for what the finished dish should look like, not a recipe source."],
        uploaded_files=[uploaded] if uploaded else [],
    )


def ingest_text(text: str) -> Ingested:
    text = text.strip()
    if not text:
        raise IngestError("Paste the recipe text first.")
    return Ingested(
        parts=[types.Part.from_text(text=f"Recipe text pasted by the user:\n{text[:60_000]}")],
        source={"type": "text", "attribution": "Pasted by you"},
        hints=["The source is text the user pasted."],
    )


def ingest_idea(payload: str) -> Ingested:
    """A recipe idea chosen in "Cook with what I have" -> create the full recipe."""
    try:
        data = json.loads(payload)
        idea = data["idea"]
        on_hand = data.get("ingredients_on_hand", [])
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        raise IngestError("That recipe idea couldn't be read. Please pick it again.") from e
    text = (
        f"Create a complete recipe for: {idea.get('title')}.\n"
        f"Idea: {idea.get('why', '')}\n"
        f"Target time: about {idea.get('total_time_min', 30)} minutes. Difficulty: {idea.get('difficulty', 'easy')}.\n"
        f"Ingredients the cook has: {', '.join(on_hand) or 'not specified'}.\n"
        f"They may also need: {', '.join(idea.get('missing', [])) or 'nothing else'}."
    )
    return Ingested(
        parts=[types.Part.from_text(text=text)],
        source={"type": "idea", "attribution": "Created for you from what's in your kitchen"},
        hints=[
            "You are writing this recipe yourself from the idea (not converting a source). Use the cook's "
            "ingredients; give real quantities. Mark inferred=true only for ingredients they didn't say they have."
        ],
    )
