# AI Cooking Teacher

Pick a recipe, point the camera at what you're making from any clear angle, and cook with an AI
assistant that hears you, checks your work on camera, and shows simple animated diagrams.

```
 iPhone app (app/)                         Mac: agent/ (Python)                         Google
 ├─ Home / Add / Processing / Review ──Wi-Fi──▶ api.py   recipe upload + analysis ──▶ gemini-3.8-flash
 ├─ My recipes + diagrams (on phone)            diagrams.py  AI diagrams + quality gate   (fallbacks: 4 Hydrogen,
 ├─ Cooking screen (live camera) ◀─LiveKit─▶ chef.py  live cooking assistant ──▶ gemini-4-live  3.5 Flash-Lite)
 │                                              wakeword.py  "Hey Chef" detector (local, free)
 └─ Diagram renderer ─────── shared/ ─────── render CLI (same renderer → PNG for the quality check)
```

- `shared/`: the ONE Recipe format and Diagram Spec format (JSON Schemas), the diagram renderer used
  by both app and server, the recipe library and the 15 hand-reviewed core diagrams
- `agent/`: `api.py` (upload/analysis/diagrams), `chef.py` (live assistant), `wakeword.py` (wake
  word), `costs.py` (cost log), `tools/` (test and training scripts, see below)
- `app/`: the Expo iPhone app

## Run it

From the `cooking-app` folder in Terminal:

```
./start.sh            # stops old servers, starts all three, tells you when to open the app
./start.sh --rebuild  # same, plus rebuilds and installs the app on your plugged-in iPhone
./start.sh --stop     # stops everything
```

Only use `--rebuild` after a change that adds a new phone package (it takes a few minutes). For
everything else, just swipe the app closed and reopen it to get the latest code.

Logs are in `.logs/`. Camera photos are not saved unless you start the assistant with
`SAVE_DEBUG_FRAMES=1` (they go to `agent/debug_frames/`, which is never uploaded).

Settings you can put in front of `./start.sh` (no app update needed):

| Setting | What it does |
|---|---|
| `WAKE_WORD=off` | No wake word: the chef hears everything |
| `WAKE_WORD_THRESHOLD=0.998` | Stricter wake word: fewer false wakes, more misses (default 0.995) |
| `WAKE_FOLLOW_UP_S=15` | How long you can ask follow-ups without "Hey Chef" (default 10 s) |
| `SAVE_DEBUG_FRAMES=1` | Save the camera photos the chef sees, for debugging |
| `GEMINI_SILENCE_MS=500` | How long a pause ends your turn (default 700 ms; lower felt no faster in tests) |

What `start.sh` runs, if you ever need to start one by hand:

| What | Command (in Terminal) |
|---|---|
| Recipe server | `cd ~/cooking-app/agent && uv run uvicorn api:app --host 0.0.0.0 --port 8787` |
| Cooking assistant | `cd ~/cooking-app/agent && uv run chef.py start` |
| App code server | `cd ~/cooking-app/app && npx expo start --dev-client` |

Your Mac and iPhone must be on the **same Wi-Fi**. The app finds the recipe server through
`EXPO_PUBLIC_API_URL` in `app/.env` (your Mac's Wi-Fi address, e.g. `http://192.168.1.3:8787`).

First-time setup on a new Mac: run `npm ci` in both `shared` and `app`, then run
`uv sync` and `uv run tools/download_wakeword_models.py` in `agent`. The
starter script also downloads the wake-word feature models when they're missing.
Keep API keys and secrets in `agent/.env.local` (see `agent/.env.example`).
The phone's `app/.env` needs the **development token server ID**, not a LiveKit
API key or secret. The token server and the chef's credentials must use the
same LiveKit project. Neither env file is committed. If using a separate
worker for a local trial, set `AGENT_NAME` for the agent and the matching
`EXPO_PUBLIC_AGENT_NAME` for Expo.

### Install on your own iPhone

Run the following from the repository root. Replace the team ID, bundle ID,
and device ID with yours. Run `xcrun devicectl list devices` to list paired
devices. Keep your iPhone connected and unlocked.

```sh
(cd app && IOS_APPLE_TEAM_ID=YOUR_TEAM_ID IOS_BUNDLE_IDENTIFIER=com.example.cooking.dev npx expo prebuild --platform ios)
bash app/scripts/install-iphone.sh YOUR_DEVICE_ID
```

The script builds outside iCloud Drive, verifies the signed app before
installing it, and streams the iPhone console. Add `--install-only` to reuse a
successful build. Cooking timer alerts are local notifications; the build does
not request remote push capability.

### Local browser preview

Run `npm run web` in `app` and open `/landing-preview` to review the mobile
landing screen without replacing the app's Home tab. Tap its sample call or
open `/preview/prep` or `/preview/live` directly. The sample uses mocked cooking
data; it doesn't start a native camera or chef call.

## How a cook works

1. **Setup screen.** The phone connects and sends the recipe. The chef stays silent. The screen
   shows the camera preview so you can choose any clear angle. A stand is optional; you can hold
   the phone up when you want to show something. Your preference is remembered for next time.
2. **Start.** Nothing happens until you tap **I'm set up** or say "I'm ready". Then the chef
   starts guiding you without waiting for a camera check, and the cook timer starts.
3. **Cooking.** Ask with **"Hey Chef, …"**; follow-ups right after the chef talks don't need it.
   "Thinking…" shows as soon as you stop talking. The chef uses the view you already have, including
   at step changes. If a visual check matters and the food isn't visible, it'll ask to see the
   specific item once or explain what to look for yourself.
4. **Timers** live on the phone and ring as a notification with sound, even if the app is closed or
   the phone is locked. If one went off while you were away, the chef hears about it when you return.
5. **Dropped connection.** A "Reconnecting…" banner shows; the phone reconnects on its own and the
   chef carries on from your step with your timers.
6. **Leaving.** Swiping back asks: Keep cooking / Come back later / End cook. "Come back later"
   puts a **Pick up where you left off** card on Home for 12 hours.
7. **Wrong recipe is impossible.** If the recipe doesn't reach the assistant or is broken, you get
   an error with **Retry**; there is no fallback recipe.

Recipe format: each step has a `location` (`board`, `stove`, `oven`, `sink`, `other`); see
`shared/schema/recipe.schema.json`.

## Adding recipes: limits

Use **Scan recipe photo** for written recipes. **Recreate a dish** accepts a
photo of a finished dish or drink plus optional notes and generates a suggested
version. The app labels its measurements as suggestions, not amounts proven
by the photo. PDF imports remain supported by the API for existing clients.

MP4/MOV videos up to 200 MB and **2 minutes**, PDFs up to 30 MB, photos up to 25 MB. For YouTube,
select a section of no more than 2 minutes. For TikTok and Instagram, upload a saved short clip
or paste the recipe text; their links don't give the importer a verified duration. The phone
checks before uploading and the server checks again. Upload jobs are saved in `agent/data/jobs/`, so a server
restart shows "interrupted, please try again" instead of losing them (cleaned up after 7 days).

## Wake word ("Hey Chef")

The chef only hears you after "Hey Chef", while you talk, while it talks, and for about 10 s after
it finishes. The detector runs inside the assistant (`agent/wakeword.py`) on the mic audio the phone
already sends; Gemini gets silence otherwise, so TV and other people aren't answered. It keeps the
1.5 s before the wake word, so "Hey Chef, how do I dice this?" arrives in one go. The setup screen
listens without the wake word so "I'm ready" works.

Model: `agent/models/hey_chef.npz`, trained free and offline with `agent/tools/train_wakeword.py`
(results in `hey_chef.json`). Current accuracy on unseen voices in loud noise: catches about 4 in 5,
about one false wake per 2 hours of conversation. Recording real people saying "Hey Chef" would
improve it.

- Rename the chef: train a new model (`uv run tools/train_wakeword.py --phrase "hey basil" --out
  models/hey_basil.npz`, optionally with extra voices from `tools/gen_kokoro_clips.py`), then start with
  `WAKE_WORD_MODEL=models/hey_basil.npz WAKE_WORD_NAME="Hey Basil"`. Server only; no app update.
  Takes about an hour of computer time.

## Developer gallery
Long-press **"What are we cooking?"** on the Home screen. Diagrams tab: every core diagram plus the
AI-generated ones grouped by recipe, with quality-gate pass/fail and reasons (failed ones are never
shown during a cook). Costs tab: estimated cost per upload and per cooking session.

## Tests
`cd agent && uv run pytest` (schemas, library recipes, core diagrams, flexible camera framing, no fallback
recipe, upload limits and saved jobs, wake word gate).

Test scripts in `agent/tools/` (run with `cd agent && uv run tools/<name>.py`, servers running):

| Script | What it checks |
|---|---|
| `sim_cook.py` | Pretend phone (text): silent setup, tap/voice start, camera moves, bad/late recipe errors, resume |
| `voice_bench.py` | Reply speed with real audio in quiet, fan and sizzle noise (needs `WAKE_WORD=off`) |
| `wake_test.py` | Wake word live: answers "Hey Chef", ignores TV and other people |

## Notes
- Costs are estimates at Google's paid prices (`agent/config.py`). On the free tier you pay nothing
  but Gemini 3.8 Flash is limited to 20 requests/day, so uploads fall back to other models.
- Voice replies take about 1.5–2 s; almost all of that is Gemini itself (network is ~0.15 s).
- The assistant runs on your Mac for now. For the app to work away from your Mac it has to move to a
  cloud server, which is a paid service (to be decided).
- `agent/patches.py` fixes a LiveKit Gemini plugin bug (1.8.13) that cut off the assistant's words
  whenever it updated the screen mid-sentence. Remove it when the plugin is updated.
