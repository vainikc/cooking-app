"""Upload limits and jobs that survive a server restart."""
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

import api  # noqa: E402


def _fake_mov(path: Path, seconds: float, timescale: int = 600) -> None:
    """Minimal MOV/MP4 bytes with an 'mvhd' header saying how long it is."""
    mvhd = b"mvhd" + bytes([0, 0, 0, 0]) + struct.pack(">II", 0, 0) + struct.pack(">II", timescale, int(seconds * timescale))
    path.write_bytes(b"\x00\x00\x00\x20ftypqt  " + b"\x00" * 20 + struct.pack(">I", len(mvhd) + 4) + mvhd + b"\x00" * 100)


def test_video_length_is_read_from_the_header(tmp_path):
    p = tmp_path / "v.mov"
    _fake_mov(p, 20 * 60)
    assert round(api.video_minutes(p)) == 20
    q = tmp_path / "junk.mov"
    q.write_bytes(b"not a video")
    assert api.video_minutes(q) is None


def test_long_video_gets_a_friendly_message(tmp_path):
    p = tmp_path / "long.mov"
    _fake_mov(p, 25 * 60)
    with TestClient(api.app) as c, p.open("rb") as f:
        r = c.post("/recipes/analyze", data={"kind": "video"}, files={"file": ("long.mov", f, "video/quicktime")})
    assert r.status_code == 413
    assert "too long" in r.json()["detail"] and "15 minutes" in r.json()["detail"]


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
