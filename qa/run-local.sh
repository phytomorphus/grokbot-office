#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
port="${OFFICE_PORT:-8149}"
python3 -m http.server "$port" --bind 127.0.0.1 >/tmp/grokbot-office-qa-http.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
export OFFICE_URL="http://127.0.0.1:$port/"
export OFFICE_OUTPUT="$PWD/evidence"
for _ in {1..25}; do
  curl --noproxy '*' -fsS "$OFFICE_URL" -o /dev/null 2>/dev/null && break
  sleep .2
done
curl --noproxy '*' -fsS "$OFFICE_URL" -o /dev/null
node qa/browser-test.cjs | tee evidence/test.log
