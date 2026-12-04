"""Core diagram library: valid against the schema AND the shared renderer's checks."""

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

import schemas  # noqa: E402
from config import SHARED  # noqa: E402

CORE = sorted((SHARED / "library" / "diagrams").glob("*.json"))
CORE_IDS = schemas.load("recipe")["properties"]["steps"]["items"]["properties"]["techniques"]["items"]["properties"]["core_id"]["enum"]
TSX = SHARED / "node_modules" / ".bin" / "tsx"


def test_one_core_diagram_per_core_technique():
    assert sorted(p.stem for p in CORE) == sorted(CORE_IDS)


@pytest.mark.parametrize("path", CORE, ids=lambda p: p.stem)
def test_core_diagram_schema(path):
    assert schemas.errors("diagram", json.loads(path.read_text())) == []


@pytest.mark.skipif(not TSX.exists(), reason="run `npm install` in shared/ first")
@pytest.mark.parametrize("path", CORE, ids=lambda p: p.stem)
def test_core_diagram_renders_inside_limits(path):
    spec = json.loads(path.read_text())
    out = subprocess.run(
        [str(TSX), "tools/render-cli.ts"],
        input=json.dumps({"spec": spec, "frames": [0, 0.5], "width": 320}),
        capture_output=True, text=True, cwd=SHARED, timeout=60,
    )
    res = json.loads(out.stdout)
    assert res["errors"] == []
    assert len(res["pngs"]) == 2
