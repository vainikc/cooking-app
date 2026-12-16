"""Generate the dish photo library with Google's top image model.

Every dish in shared/library/dish-photos/dishes.json gets one photo in the same
house style (STYLE below), saved as images/<id>.jpg (1000x750 JPEG, 4:3) and
listed in manifest.json. Resumable: dishes already in the manifest are skipped.

    uv run tools/gen_dish_photos.py --only greek-salad,ramen   # a few
    uv run tools/gen_dish_photos.py --samples                  # the 10 review samples
    uv run tools/gen_dish_photos.py                            # everything left
    uv run tools/gen_dish_photos.py --redo ramen               # replace one

Paid per image (see PRICE_PER_IMAGE); the total is printed at the end.
"""

import argparse
import asyncio
import io
import json
import sys
import time
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import errors, types
from PIL import Image, ImageOps

load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")
LIB = Path(__file__).resolve().parents[2] / "shared" / "library" / "dish-photos"
IMAGES = LIB / "images"
MANIFEST = LIB / "manifest.json"
MODEL = "gemini-3-pro-image"
PRICE_PER_IMAGE = 0.134  # USD estimate at 1K/2K output; check Google's pricing page
SIZE = (1000, 750)
WORKERS = 4
SAMPLES = [
    "greek-salad", "spaghetti-carbonara", "chicken-tikka-masala", "ramen", "cheeseburger",
    "shakshuka", "fish-tacos", "chocolate-chip-cookies", "mango-lassi", "pad-thai",
]

STYLE = """Professional editorial food photograph of {name}{hint}.
It must be clearly and authentically {name}, made the traditional way, with the ingredients
and look a cook would expect, ready to eat.
House style for a whole series of recipe cards (keep it consistent):
- soft natural daylight from a window on the left, gentle shadows, true-to-life warm color
- camera at about a 45-degree angle, the dish centered and filling most of the frame,
  shallow depth of field with a softly blurred background
- served on simple matte ceramic in warm neutral tones (or a clear glass for drinks)
  on a light natural wood table with a hint of linen; minimal props, nothing distracting
- looks like a real, beautifully styled home-cooked dish: appetizing, sharp, realistic
  textures, not plastic, not over-saturated, not illustration or 3D render
- no text, no labels, no logos, no watermarks, no people, no hands
Landscape 4:3."""

HINTS = {"Drinks": " served as a drink", "Desserts": " as a dessert"}


def load_manifest() -> dict:
    return json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}


def to_card(raw: bytes) -> bytes:
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    img = ImageOps.fit(img, SIZE, Image.Resampling.LANCZOS)
    out = io.BytesIO()
    img.save(out, "JPEG", quality=84, optimize=True, progressive=True)
    return out.getvalue()


async def make(client: genai.Client, dish: dict) -> bytes:
    prompt = STYLE.format(name=dish["name"], hint=dish.get("hint") or HINTS.get(dish["category"], ""))
    for attempt in range(4):
        try:
            resp = await client.aio.models.generate_content(
                model=MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_modalities=["IMAGE"],
                    image_config=types.ImageConfig(aspect_ratio="4:3", image_size="1K"),
                ),
            )
            for part in resp.candidates[0].content.parts:
                if part.inline_data and part.inline_data.data:
                    return part.inline_data.data
            raise RuntimeError("no image in the reply")
        except errors.APIError as e:
            if getattr(e, "code", None) in (429, 500, 502, 503, 504) and attempt < 3:
                await asyncio.sleep(20 * (attempt + 1))
                continue
            raise
    raise RuntimeError("gave up")


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--redo", default="")
    ap.add_argument("--samples", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--library", action="store_true", help="photos for the built-in recipes (uses their descriptions)")
    a = ap.parse_args()
    IMAGES.mkdir(parents=True, exist_ok=True)
    dishes = json.loads((LIB / "dishes.json").read_text())["dishes"]
    if a.library:
        # Built-in recipes: id = recipe file name, prompt uses the recipe's own description
        dishes = []
        for f in sorted((LIB.parent / "recipes").glob("*.json")):
            r = json.loads(f.read_text())
            dishes.append({"id": f.stem, "name": r["title"], "category": "Built-in recipes",
                           "hint": f" ({r.get('description', '').rstrip('.')})"})
    manifest = load_manifest()
    redo = {x for x in a.redo.split(",") if x}
    only = {x for x in a.only.split(",") if x} | redo | (set(SAMPLES) if a.samples else set())
    if a.library:
        redo |= {d["id"] for d in dishes if manifest.get(d["id"], {}).get("category") != "Built-in recipes"}
    todo = [d for d in dishes if (not only or d["id"] in only) and (d["id"] not in manifest or d["id"] in redo)]
    if a.limit:
        todo = todo[: a.limit]
    print(f"{len(todo)} to make, about ${len(todo) * PRICE_PER_IMAGE:.2f}", flush=True)
    client = genai.Client()
    sem = asyncio.Semaphore(WORKERS)
    made = 0
    lock = asyncio.Lock()

    async def run(d):
        nonlocal made
        async with sem:
            t = time.time()
            try:
                card = to_card(await make(client, d))
            except Exception as e:  # noqa: BLE001
                print(f"FAIL {d['id']}: {type(e).__name__} {str(e)[:150]}", flush=True)
                return
            (IMAGES / f"{d['id']}.jpg").write_bytes(card)
            async with lock:
                made += 1
                manifest[d["id"]] = {
                    "name": d["name"], "category": d["category"], "file": f"images/{d['id']}.jpg",
                    "source": f"AI-generated ({MODEL})",
                }
                MANIFEST.write_text(json.dumps(dict(sorted(manifest.items())), indent=1))
            print(f"ok   {d['id']} ({time.time() - t:.0f}s, {len(card) // 1024} KB)", flush=True)

    await asyncio.gather(*(run(d) for d in todo))
    print(f"made {made}; library has {len(manifest)}/{len(dishes)}; cost about ${made * PRICE_PER_IMAGE:.2f}")


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
