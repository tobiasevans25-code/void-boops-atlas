#!/bin/zsh
set -u

# GROK VOID ATLAS — One-click Mac launcher (dev only)
# Double-click to start the local server on 127.0.0.1:8012 and open the browser.
# Safe: detects running instance for this project, avoids port stacking, adds build cache-buster.

HARDCODED_PROJECT_DIR="/Users/tstylin22/GROK_VOID_ATLAS"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Prefer the script's own directory if it looks like the atlas project (supports running from inside or from Desktop copy)
if [ -f "$SCRIPT_DIR/WorldData.js" ] && [ -f "$SCRIPT_DIR/index.html" ]; then
  PROJECT_DIR="$SCRIPT_DIR"
elif [ -f "$HARDCODED_PROJECT_DIR/WorldData.js" ] && [ -f "$HARDCODED_PROJECT_DIR/index.html" ]; then
  PROJECT_DIR="$HARDCODED_PROJECT_DIR"
else
  echo "ERROR: Could not locate GROK_VOID_ATLAS project."
  echo "Expected at: $HARDCODED_PROJECT_DIR"
  echo "Or run this launcher from inside the project folder."
  read -r "?Press Return to close."
  exit 1
fi

HOST="127.0.0.1"
START_PORT="${VOID_ATLAS_PORT:-8012}"
LOG_FILE="$PROJECT_DIR/.void-atlas-server.log"

cd "$PROJECT_DIR" || exit 1

port_is_listening() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

listening_pid() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -n 1
}

same_project_server() {
  local pid
  local cwd
  pid="$(listening_pid "$1")"
  [ -n "$pid" ] || return 1
  cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1)"
  [ "$cwd" = "$PROJECT_DIR" ]
}

server_responds() {
  curl -fsS "http://$HOST:$1/" >/dev/null 2>&1
}

PORT="$START_PORT"

# Pull the exact build version for cache-busting query (prevents stale JS/texture feels on localhost)
BUILD_VERSION="$(sed -n "s/.*version: '\\([^']*\\)'.*/\\1/p" "$PROJECT_DIR/WorldData.js" | head -n 1)"
URL="http://$HOST:$PORT/"
[ -n "$BUILD_VERSION" ] && URL="${URL}?build=$BUILD_VERSION"

if same_project_server "$PORT" && server_responds "$PORT"; then
  echo "Void Atlas server is already running for this project."
  open "$URL"
  echo "Opened $URL"
  exit 0
fi

if port_is_listening "$PORT"; then
  echo "Port $PORT is already in use by another local server."
  echo "Close that server first so Void Atlas can stay on the single expected port (8012)."
  read -r "?Press Return to close."
  exit 1
fi

# Background waiter: open browser as soon as server answers (with build query)
(
  for _ in {1..90}; do
    if server_responds "$PORT"; then
      open "$URL"
      echo "Browser opened to $URL"
      exit 0
    fi
    sleep 0.12
  done
  echo "Server did not respond in time; you can open $URL manually."
) &

echo "Grok Void Atlas is starting..."
echo "  Project: $PROJECT_DIR"
echo "  URL:     $URL"
echo "  Log:     $LOG_FILE"
echo ""
echo "Keep this Terminal window open while using the Atlas."
echo "To stop: close this Terminal window, or press Control-C here."
echo "To restart cleanly: close this, then double-click the launcher again."
echo ""

# Start the bound server (clean localhost, no 0.0.0.0 exposure)
/usr/bin/python3 -m http.server "$PORT" --bind "$HOST" 2>&1 | tee "$LOG_FILE"
