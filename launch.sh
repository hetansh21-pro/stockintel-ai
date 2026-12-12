#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Starting AI Stock Intelligence..."

# Start Backend (FastAPI on :8000) if not running
if ! curl -sf http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
  echo "-> Starting Backend API on http://localhost:8000 ..."
  (cd "$ROOT_DIR/backend" && nohup .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 >/tmp/asi_backend.log 2>&1 &)
  for i in $(seq 1 30); do
    if curl -sf http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

# Start Frontend (Next.js on :3000) if not running
if ! curl -sf http://127.0.0.1:3000 >/dev/null 2>&1; then
  echo "-> Starting Frontend UI on http://localhost:3000 ..."
  (cd "$ROOT_DIR/frontend" && nohup npm run start -- -p 3000 >/tmp/asi_frontend.log 2>&1 &)
  for i in $(seq 1 30); do
    if curl -sf http://127.0.0.1:3000 >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

echo "-> AI Stock Intelligence is ready at http://localhost:3000"

if command -v google-chrome >/dev/null 2>&1; then
  google-chrome --app="http://localhost:3000" >/dev/null 2>&1 &
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:3000" >/dev/null 2>&1 &
fi
