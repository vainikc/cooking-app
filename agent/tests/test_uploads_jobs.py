"""Upload limits and jobs that survive a server restart."""
import asyncio
import json
import struct
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import api  # noqa: E402
import ingest  # noqa: E402
from config import SHARED  # noqa: E402
from video_duration import movie_duration_seconds  # noqa: E402


def _box(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I4s", len(data) + 8, kind) + data


def _fake_mov(path: Path, seconds: float, *, fragmented: bool = False, version: int = 0) -> None:
    """Minimal boxed media for duration checks, not a playable movie."""
    timescale = 600
    ticks = round(seconds * timescale)
    mvhd = bytes([version, 0, 0, 0]) + (
        struct.pack(">QQIQ", 0, 0, timescale, ticks) if version else struct.pack(">IIII", 0, 0, timescale, ticks)
    )
    moov = _box(b"mvhd", mvhd) + (_box(b"mvex", b"") if fragmented else b"")
    path.write_bytes(_box(b"ftyp", b"qt  " + b"\x00" * 8) + _box(b"mdat", b"example") + _box(b"moov", moov))


@pytest.mark.parametrize("version", [0, 1])
def test_video_length_is_read_from_the_header(tmp_path, version):
    p = tmp_path / "v.mov"
    _fake_mov(p, 120, version=version)
    assert movie_duration_seconds(p) == 120
    q = tmp_path / "junk.mov"
    q.write_bytes(_box(b"mdat", b"mvhd" + b"\x00" * 100))
    assert movie_duration_seconds(q) is None


@pytest.mark.parametrize(("seconds", "fragmented", "code"), [(120, False, 200), (120.01, False, 413), (30, True, 415)])
def test_video_upload_requires_a_verified_duration_at_or_under_two_minutes(monkeypatch, tmp_path, seconds, fragmented, code):
    p = tmp_path / "long.mov"
    _fake_mov(p, seconds, fragmented=fragmented)
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    monkeypatch.setattr(api, "UPLOADS", uploads)
    monkeypatch.setattr(api, "JOBS", {})
    run = AsyncMock()
    monkeypatch.setattr(api, "_run", run)
    with TestClient(api.app) as c, p.open("rb") as f:
        r = c.post("/recipes/analyze", data={"kind": "video"}, files={"file": ("long.mov", f, "video/quicktime")})
    assert r.status_code == code
    if code == 200:
        run.assert_awaited_once()
    else:
        run.assert_not_called()
        assert "2 minutes or less" in r.json()["detail"]
        assert not list(uploads.iterdir())


def test_video_cannot_be_sent_as_a_recipe_photo():
    with TestClient(api.app) as c:
        r = c.post("/recipes/analyze", data={"kind": "photo"}, files={"file": ("a.mov", b"movie", "image/jpeg")})
    assert r.status_code == 415
    assert "Use Video" in r.json()["detail"]


def test_too_big_upload_is_rejected(monkeypatch, tmp_path):
    monkeypatch.setitem(api.MAX_UPLOAD_MB, "photo", 1)
    p = tmp_path / "big.jpg"
    p.write_bytes(b"\xff" * (2 * 1024 * 1024))
    with TestClient(api.app) as c, p.open("rb") as f:
        r = c.post("/recipes/analyze", data={"kind": "photo"}, files={"file": ("big.jpg", f, "image/jpeg")})
    assert r.status_code == 413 and "too big" in r.json()["detail"]


def test_pasted_recipe_can_be_short():
    text = "Mix 1 cup milk and 1 tsp rose syrup."
    assert len(text) < 40
    assert text in api.ingest_text(text).parts[0].text


def test_whitespace_is_not_a_pasted_recipe():
    with TestClient(api.app) as client:
        response = client.post("/recipes/analyze", data={"kind": "text", "text": "  \n "})
    assert response.status_code == 400
    assert "Paste the recipe text" in response.json()["detail"]


@pytest.mark.parametrize(("url", "start", "end", "detail"), [
    ("https://www.youtube.com/watch?v=example", "2:15", "", "Enter an end time"),
    ("https://www.youtube.com/watch?v=example", "", "", "Enter an end time"),
    ("https://youtu.be/example", "0:30", "2:31", "2 minutes or less"),
    ("https://www.youtube.com/watch?v=example", "2:15", "1:15", "after the start"),
    ("https://www.youtube.com/watch?v=example", "1:75", "3:15", "minutes:seconds"),
    ("https://example.com/my-recipe", "0", "3:10", "only work with a YouTube link"),
    ("https://vm.tiktok.com/example", "", "", "can't verify the length"),
    ("https://www.instagram.com/reel/example", "", "", "can't verify the length"),
])
def test_invalid_youtube_clip_does_not_start_a_job(url, start, end, detail):
    with TestClient(api.app) as client:
        res = client.post("/recipes/analyze", data={
            "kind": "link", "url": url, "clip_start": start, "clip_end": end,
        })
    assert res.status_code == 400
    assert detail in res.json()["detail"]


@pytest.mark.parametrize(("start", "end", "offsets"), [
    ("2:15", "4:15", ("135s", "255s")),
    ("", "90", ("0s", "90s")),
])
def test_youtube_clip_sends_media_bounds_to_gemini(monkeypatch, tmp_path, start, end, offsets):
    from threading import Event

    url = "https://www.youtube.com/watch?v=example"
    fake_metadata = SimpleNamespace(status_code=200, json=lambda: {"title": "Cooking", "author_name": "Cook"})
    monkeypatch.setattr(ingest, "_get", AsyncMock(return_value=fake_metadata))
    monkeypatch.setattr(api, "JOBS", {})
    monkeypatch.setattr(api, "JOBS_DIR", tmp_path)
    payloads = []
    done = Event()

    async def fake_run(job, make):
        try:
            payloads.append(await make())
        finally:
            done.set()

    monkeypatch.setattr(api, "_run", fake_run)
    with TestClient(api.app) as client:
        res = client.post("/recipes/analyze", data={
            "kind": "link", "url": url, "clip_start": start, "clip_end": end,
        })
        assert res.status_code == 200
        assert done.wait(2)

    assert len(payloads) == 1
    media = payloads[0].parts[0]
    assert media.file_data.file_uri == url
    assert (media.video_metadata.start_offset, media.video_metadata.end_offset) == offsets
    assert media.video_metadata.fps is None  # keep the default frame rate for measurement overlays
    assert "selected" in payloads[0].hints[-1]


@pytest.mark.parametrize(("kind", "source_type"), [("video", "video"), ("link", "youtube")])
def test_video_import_keeps_source_and_measurements_without_waiting_for_custom_diagrams(
    monkeypatch, tmp_path, kind, source_type
):
    recipe = json.loads(
        (SHARED / "library" / "recipes" / "creamy-tomato-rigatoni.json").read_text()
    )
    original_ingredients = [dict(item) for item in recipe["ingredients"]]
    # Use a real validated recipe schema and simulate the output of video analysis.
    recipe["steps"][0]["techniques"] = [{"name": "whisk", "core_id": "whisk"}]
    ingested = api.Ingested(
        parts=[api.genai.types.Part.from_bytes(data=b"test audiovisual input", mime_type="video/mp4")],
        source={"type": source_type},
        hints=[],
        uploaded_files=["files/video-test"],
    )
    job = api.Job(id="j_video_fast", kind=kind)
    analyze = AsyncMock(return_value=recipe)
    custom = AsyncMock(side_effect=AssertionError("Custom diagrams must not block a video import"))
    saved_during_cleanup = []

    async def delete_media(*, name):
        saved_during_cleanup.append(json.loads((tmp_path / f"{job.id}.json").read_text()))

    fake_client = SimpleNamespace(aio=SimpleNamespace(files=SimpleNamespace(delete=AsyncMock(side_effect=delete_media))))
    monkeypatch.setattr(api, "JOBS_DIR", tmp_path)
    monkeypatch.setattr(api, "client", lambda: fake_client)
    monkeypatch.setattr(api, "analyze", analyze)
    monkeypatch.setattr(api, "diagrams_for_recipe", custom)
    asyncio.run(api._run(job, AsyncMock(return_value=ingested)))

    analyze.assert_awaited_once_with(fake_client, ingested, job.id)
    custom.assert_not_called()
    fake_client.aio.files.delete.assert_awaited_once_with(name="files/video-test")
    assert saved_during_cleanup[0]["status"] == "done"
    assert job.status == "done"
    assert job.recipe["ingredients"] == original_ingredients
    assert {"diagram_id": "core_whisk", "kind": "technique", "for": "whisk"} in job.recipe["diagrams"]
    assert all(ref["diagram_id"].startswith("core_") for ref in job.recipe["diagrams"])
    assert job.diagrams == []
    assert job.stages == api.VIDEO_STAGES


def test_finished_dish_uses_recreation_mode_and_the_photo_limit(monkeypatch, tmp_path):
    from threading import Event

    captured = {}
    done = Event()
    monkeypatch.setattr(api, "UPLOADS", tmp_path)
    monkeypatch.setattr(api, "client", lambda: object())
    monkeypatch.setitem(api.MAX_UPLOAD_MB, "photo", 1)

    async def fake_ingest(_client, path, mime, notes):
        captured.update({"bytes": path.read_bytes(), "mime": mime, "notes": notes})
        return object()

    async def fake_run(job, make):
        try:
            captured["kind"] = job.kind
            captured["first_stage"] = job.stages[0]
            await make()
        finally:
            done.set()

    monkeypatch.setattr(api, "ingest_finished_dish", fake_ingest)
    monkeypatch.setattr(api, "_run", fake_run)
    with TestClient(api.app) as client:
        bad = client.post("/recipes/analyze", data={"kind": "recreation"},
                          files={"file": ("fake.pdf", b"not an image", "application/pdf")})
        big = client.post("/recipes/analyze", data={"kind": "recreation"},
                          files={"file": ("big.jpg", b"x" * (1024 * 1024 + 1), "image/jpeg")})
        ok = client.post("/recipes/analyze", data={"kind": "recreation", "text": "  floral and creamy  "},
                         files={"file": ("drink.jpg", b"fake JPEG", "application/octet-stream")})
        assert done.wait(2)
    assert bad.status_code == 415 and big.status_code == 413 and ok.status_code == 200
    assert captured == {
        "kind": "recreation", "first_stage": "Looking at the finished dish",
        "bytes": b"fake JPEG", "mime": "image/jpeg", "notes": "floral and creamy",
    }
    assert not list(tmp_path.iterdir())


def test_jobs_survive_a_restart_and_interrupted_ones_say_so(monkeypatch, tmp_path):
    monkeypatch.setattr(api, "JOBS_DIR", tmp_path)
    done = api.Job(id="j_done123", kind="text", status="done", recipe={"title": "x"})
    running = api.Job(id="j_run456", kind="text", status="running")
    api.save_job(done)
    api.save_job(running)
    api.JOBS.clear()  # = server restarted
    assert api.load_job("j_done123").recipe == {"title": "x"}
    j = api.load_job("j_run456")
    assert j.status == "error" and "interrupted" in j.error
    assert api.load_job("../etc/passwd") is None
