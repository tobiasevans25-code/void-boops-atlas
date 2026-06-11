#!/bin/zsh
set -u

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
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
BUILD_VERSION="$(sed -n "s/.*version: '\\([^']*\\)'.*/\\1/p" "$PROJECT_DIR/WorldData.js" | head -n 1)"
URL="http://$HOST:$PORT/"
[ -n "$BUILD_VERSION" ] && URL="${URL}?build=$BUILD_VERSION"

if same_project_server "$PORT" && server_responds "$PORT"; then
  echo "Void Atlas server is already running."
  open "$URL"
  echo "Opened $URL"
  exit 0
fi

if port_is_listening "$PORT"; then
  echo "Port $PORT is already in use by another local server."
  echo "Close that server first so Void Atlas can stay on one port."
  read -r "?Press Return to close."
  exit 1
fi

(
  for _ in {1..60}; do
    if server_responds "$PORT"; then
      open "$URL"
      exit 0
    fi
    sleep 0.15
  done
) &

echo "Void Atlas is starting at $URL"
echo "Keep this Terminal window open while using the Atlas."
echo "Close this window or press Control-C to stop the local server."
echo "Server log: $LOG_FILE"
echo ""

/usr/bin/python3 -m http.server "$PORT" --bind "$HOST" 2>&1 | tee "$LOG_FILE"
