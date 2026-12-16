#!/bin/bash
# Starts everything the AI Cooking Teacher needs on this Mac.
#
#   ./start.sh            stop any old servers, then start all three fresh
#   ./start.sh --rebuild  same, and also rebuild + install the app on your
#                         plugged-in iPhone
#   ./start.sh --stop     just stop everything
#
# Logs go to the .logs folder (one file per server).

set -u
cd "$(dirname "$0")"
ROOT="$(pwd)"
LOGS="$ROOT/.logs"
mkdir -p "$LOGS"

UV="$HOME/.local/bin/uv"
command -v uv >/dev/null 2>&1 && UV="$(command -v uv)"
BUNDLE_ID="com.aicookingteacher.devlimkp"

REBUILD=0
STOP_ONLY=0
for arg in "$@"; do
  case "$arg" in
    --rebuild) REBUILD=1 ;;
    --stop) STOP_ONLY=1 ;;
    -h|--help) sed -n 2,9p "$0"; exit 0 ;;
    *) echo "Unknown option: $arg  (use --rebuild, --stop or --help)"; exit 1 ;;
  esac
done

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
fail() { printf '  \033[31m✗ %s\033[0m\n' "$*"; }

# ---------------------------------------------------------------------------
stop_all() {
  say "Stopping any old servers..."
  # The assistant's restart loop first (so it can't start a new copy), then
  # every process that belongs to one of the three servers.
  pkill -f "cooking-app-chef-loop" 2>/dev/null
  pkill -f "chef.py" 2>/dev/null
  pkill -f "uvicorn api:app" 2>/dev/null
  pkill -f "expo start" 2>/dev/null
  # Anything else still holding the server ports.
  for port in 8787 8081; do
    pids=$(lsof -ti tcp:$port -sTCP:LISTEN 2>/dev/null)
    [ -n "$pids" ] && kill $pids 2>/dev/null
  done
  # Give them a few seconds to exit, then force it.
  for _ in $(seq 1 20); do
    pgrep -f "chef.py|uvicorn api:app|expo start|cooking-app-chef-loop" >/dev/null || break
    sleep 0.5
  done
  pkill -9 -f "cooking-app-chef-loop|chef.py|uvicorn api:app|expo start" 2>/dev/null
  for port in 8787 8081; do
    pids=$(lsof -ti tcp:$port -sTCP:LISTEN 2>/dev/null)
    [ -n "$pids" ] && kill -9 $pids 2>/dev/null
  done
  ok "Old servers stopped"
}

wait_for() {  # wait_for <seconds> <command...>
  local secs=$1; shift
  for _ in $(seq 1 $((secs * 2))); do
    "$@" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  return 1
}

mac_ip() {
  ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo ""
}

# ---------------------------------------------------------------------------
stop_all
[ $STOP_ONLY = 1 ] && { say "Everything is stopped."; exit 0; }

say "Checking setup..."
[ -x "$UV" ] || { fail "uv not found (expected at ~/.local/bin/uv)"; exit 1; }
command -v npx >/dev/null || { fail "npx (Node.js) not found"; exit 1; }
[ -f agent/.env.local ] || { fail "agent/.env.local is missing (it holds your API keys)"; exit 1; }
[ -d app/node_modules ] || { echo "  Installing app packages (first run only)..."; (cd app && npm install) >"$LOGS/npm-install.log" 2>&1 || { fail "npm install failed, see .logs/npm-install.log"; exit 1; }; }
(cd agent && "$UV" run tools/download_wakeword_models.py) >"$LOGS/wakeword-setup.log" 2>&1 || { fail "Wake word setup failed, see .logs/wakeword-setup.log"; exit 1; }
ok "Setup looks good"

IP=$(mac_ip)
[ -z "$IP" ] && { fail "This Mac isn't on Wi-Fi. Connect it to the same Wi-Fi as your iPhone."; exit 1; }

say "Starting servers..."

# 1. Recipe server (uploads, analysis, diagrams, pantry ideas)
(cd agent && exec nohup "$UV" run uvicorn api:app --host 0.0.0.0 --port 8787) \
  </dev/null >"$LOGS/recipe-server.log" 2>&1 &

# 2. Cooking assistant: exactly one copy. If it ever crashes, this loop
#    restarts it after 10 seconds (still only one copy at a time).
(cd agent && exec nohup bash -c '
  # cooking-app-chef-loop  (name used by ./start.sh to find and stop this loop)
  while true; do
    PYTHONUNBUFFERED=1 "$0" run chef.py start
    echo "=== assistant exited at $(date), restarting in 10s ==="
    sleep 10
  done' "$UV") </dev/null >"$LOGS/assistant.log" 2>&1 &

# 3. App code server (sends the app's code to the phone)
# No CI=1 here: CI mode turns off file watching, so code changes never reach the phone.
(cd app && exec nohup npx expo start --dev-client) \
  </dev/null >"$LOGS/app-code-server.log" 2>&1 &

problems=0
if wait_for 60 curl -sf http://localhost:8787/health; then ok "Recipe server running"
else fail "Recipe server didn't start, see .logs/recipe-server.log"; problems=1; fi

if wait_for 90 grep -q "registered worker" "$LOGS/assistant.log"; then ok "Cooking assistant connected (1 copy)"
else fail "Cooking assistant didn't connect, see .logs/assistant.log"; problems=1; fi

if wait_for 120 curl -sf http://localhost:8081/status; then ok "App code server running"
else fail "App code server didn't start, see .logs/app-code-server.log"; problems=1; fi

APP_URL="aicookingteacher://expo-development-client/?url=http%3A%2F%2F${IP}%3A8081"

# ---------------------------------------------------------------------------
if [ $REBUILD = 1 ]; then
  say "Rebuilding the app for your iPhone (takes a few minutes)..."
  # A real (physical) iPhone that is reachable right now: skips "unavailable"
  # phones (e.g. an old iPhone this Mac remembers) and simulators.
  DEVICE=$(xcrun devicectl list devices 2>/dev/null | grep "physical" | grep -v "unavailable" \
    | grep -E "available|connected" | grep -oE "[0-9A-F]{8}-[0-9A-F]{16}" | head -1)
  if [ -z "$DEVICE" ]; then
    fail "No iPhone found. Plug it in with a cable, unlock it, then run ./start.sh --rebuild again."
    problems=1
  else
    ok "Found iPhone $DEVICE"
    # The iOS project is named after the app (e.g. Chefwise.xcworkspace).
    PROJ=$(basename "$(ls -d app/ios/*.xcworkspace 2>/dev/null | head -1)" .xcworkspace)
    if (cd app/ios && xcodebuild -workspace "$PROJ.xcworkspace" -scheme "$PROJ" \
          -configuration Debug -destination "id=$DEVICE" -derivedDataPath build-dev \
          -allowProvisioningUpdates -allowProvisioningDeviceRegistration build) >"$LOGS/iphone-build.log" 2>&1; then
      ok "App built"
      APP_PATH=$(ls -d app/ios/build-dev/Build/Products/Debug-iphoneos/*.app 2>/dev/null | head -1)
      installed=0
      for try in 1 2 3; do
        if xcrun devicectl device install app --device "$DEVICE" "$APP_PATH" >"$LOGS/iphone-install.log" 2>&1; then
          installed=1; break
        fi
        sleep 3
      done
      if [ $installed = 1 ]; then
        ok "App installed on your iPhone"
        if xcrun devicectl device process launch --device "$DEVICE" --terminate-existing \
             --payload-url "$APP_URL" "$BUNDLE_ID" >"$LOGS/iphone-launch.log" 2>&1; then
          ok "App opened on your iPhone"
          LAUNCHED=1
        fi
      else
        fail "Install failed, see .logs/iphone-install.log (is the phone unlocked?)"; problems=1
      fi
    else
      fail "Build failed, see .logs/iphone-build.log"
      grep -E "error:" "$LOGS/iphone-build.log" | sort -u | head -3 | sed 's/^/    /'
      problems=1
    fi
  fi
fi

# ---------------------------------------------------------------------------
echo
if [ $problems = 0 ]; then
  say "✅ Everything is running. Open the app on your iPhone now."
else
  say "⚠️  Something didn't start (see the ✗ lines above)."
fi
cat <<EOF
  • Your iPhone must be on the same Wi-Fi as this Mac.
  • Open "AI Cooking Teacher". If it shows a list of servers, tap the one
    ending in ${IP}:8081. The first load can take about a minute.
  • The servers keep running after you close this window.
    To stop them: ./start.sh --stop
  • Logs: .logs/ (recipe-server, assistant, app-code-server)
EOF
[ "${LAUNCHED:-0}" = 1 ] && echo "  • The app was already opened on your phone for you."
exit $problems
