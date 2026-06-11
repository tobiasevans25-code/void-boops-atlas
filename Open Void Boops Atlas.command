#!/bin/bash
# Launcher for the Void Boops Atlas sandbox (duplicate of GROK_VOID_ATLAS + Boops evolution)
cd "$(dirname "$0")" || exit 1

PORT=8013
URL="http://127.0.0.1:${PORT}"

echo "Void Boops Atlas sandbox"
echo "Port: ${PORT} (different from main Atlas at 8012 to avoid conflicts)"
echo "This is the ambitious merge sandbox — originals are untouched."

if lsof -ti "tcp:${PORT}" >/dev/null 2>&1; then
  echo "Port in use — opening ${URL}"
  open "${URL}"
  exit 0
fi

python3 -m http.server ${PORT} --bind 127.0.0.1 &
SERVER_PID=$!
sleep 1.0
open "${URL}"
echo "Server PID: $SERVER_PID (use 'kill $SERVER_PID' or close this terminal to stop)"
wait "${SERVER_PID}"
