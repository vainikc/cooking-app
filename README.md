# AI Cooking Teacher

Pick a recipe (our library, or add your own from a link, PDF, photo, video or text), prop up your
phone, and cook with an AI assistant that sees you, hears you, checks your work on camera and pops
up simple animated diagrams.

```
 iPhone app (app/)                         Mac: agent/ (Python)                         Google
 ├─ Home / Add / Processing / Review ──Wi-Fi──▶ api.py   recipe upload + analysis ──▶ gemini-3.8-flash
 ├─ My recipes + diagrams (on phone)            diagrams.py  AI diagrams + quality gate   (fallbacks: 4 Hydrogen,
 ├─ Cooking screen (live camera) ◀─LiveKit─▶ chef.py  live cooking assistant ──▶ gemini-4-live  3.5 Flash-Lite)
 └─ Diagram renderer ─────── shared/ ─────── render CLI (same renderer → PNG for the quality check)
```

- `shared/`: the ONE Recipe format and Diagram Spec format (JSON Schemas), the diagram renderer used
  by both app and server, the recipe library and the 15 hand-reviewed core diagrams
- `agent/`: `api.py` (upload/analysis/diagrams), `chef.py` (live assistant), `costs.py` (cost log)
- `app/`: the Expo iPhone app

## Wake word ("Hey Chef")

The chef only hears you after "Hey Chef" (plus about 10 s of follow-ups after it speaks). The detector
runs inside the assistant (`agent/wakeword.py`) on the mic audio the phone already sends; Gemini gets
silence otherwise, so TV and other people aren't answered. Model: `agent/models/hey_chef.npz`
(trained free and offline with `agent/tools/train_wakeword.py`; results in `hey_chef.json`).

- Turn it off (the chef hears everything): `WAKE_WORD=off ./start.sh`
- Fewer false wakes / fewer misses: `WAKE_WORD_THRESHOLD=0.998 ./start.sh` (default 0.995)
- Rename the chef: train a new model (`uv run tools/train_wakeword.py --phrase "hey basil" --out
  models/hey_basil.npz`, optionally with extra voices from `tools/gen_kokoro_clips.py`), then start with
  `WAKE_WORD_MODEL=models/hey_basil.npz WAKE_WORD_NAME="Hey Basil"`. Server only; no app update.
- Tests: `uv run tools/wake_test.py` (live, real audio). The voice speed test needs `WAKE_WORD=off`.

## Run it

From the `cooking-app` folder in Terminal:

```
./start.sh            # stops old servers, starts all three, tells you when to open the app
./start.sh --rebuild  # same, plus rebuilds and installs the app on your plugged-in iPhone
./start.sh --stop     # stops everything
```

Logs are in `.logs/`. Camera photos are not saved unless you start the assistant with
`SAVE_DEBUG_FRAMES=1` (they go to `agent/debug_frames/`, which is never uploaded).

What `start.sh` runs, if you ever need to start one by hand:

| What | Command (in Terminal) |
|---|---|
| Recipe server | `cd ~/cooking-app/agent && uv run uvicorn api:app --host 0.0.0.0 --port 8787` |
| Cooking assistant | `cd ~/cooking-app/agent && uv run chef.py start` |
| App code server | `cd ~/cooking-app/app && npx expo start --dev-client` |

Your Mac and iPhone must be on the **same Wi-Fi**. The app finds the recipe server through
`EXPO_PUBLIC_API_URL` in `app/.env` (your Mac's Wi-Fi address, e.g. `http://192.168.1.3:8787`).

First-time setup on a new Mac: `cd shared && npm install`, `cd app && npm install`,
`cd agent && uv sync`. Keys go in `agent/.env.local` (see `agent/.env.example`) and `app/.env`.

## Developer gallery
Long-press **"What are we cooking?"** on the Home screen. Diagrams tab: every core diagram plus the
AI-generated ones grouped by recipe, with quality-gate pass/fail and reasons (failed ones are never
shown during a cook). Costs tab: estimated cost per upload and per cooking session.

## Tests
`cd agent && uv run pytest` (schemas, library recipes, core diagrams render inside limits,
diagram generation helpers).

## Notes
- Costs are estimates at Google's paid prices (`agent/config.py`). On the free tier you pay nothing
  but Gemini 3.8 Flash is limited to 20 requests/day, so uploads fall back to other models.
- `agent/patches.py` fixes a LiveKit Gemini plugin bug (1.8.13) that cut off the assistant's words
  whenever it updated the screen mid-sentence. Remove it when the plugin is updated.
