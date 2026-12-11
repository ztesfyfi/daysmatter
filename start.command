#!/bin/bash
cd "$(dirname "$0")" || exit 1
PORT=8787
if lsof -i ":$PORT" >/dev/null 2>&1; then
  open "http://127.0.0.1:$PORT/index.html"
  exit 0
fi
python3 -m http.server $PORT >/dev/null 2>&1 &
sleep 1
open "http://127.0.0.1:$PORT/index.html"
