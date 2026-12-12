#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/hetansh-patel/Projects/Company Analyses"
DATA_DIR="$HOME/.local/share/stockintel"
PROFILE_DIR="$DATA_DIR/chrome-profile"
BACKEND_URL="http://127.0.0.1:8000/api/health"
FRONTEND_URL="http://127.0.0.1:3000/"

mkdir -p "$DATA_DIR" "$PROFILE_DIR"

# 1. Start backend if not already running
if ! curl -sf "$BACKEND_URL" >/dev/null 2>&1; then
  cd "$APP_DIR/backend"
  nohup "$APP_DIR/backend/.venv/bin/uvicorn" app.main:app --host 0.0.0.0 --port 8000 \
    > "$DATA_DIR/backend.log" 2>&1 &
fi

# 2. Start frontend if not already running (auto-build once if .next missing)
if ! curl -sf "$FRONTEND_URL" >/dev/null 2>&1; then
  cd "$APP_DIR/frontend"
  if [ ! -d ".next" ]; then
    npm run build > "$DATA_DIR/frontend-build.log" 2>&1
  fi
  nohup npm run start -- -p 3000 > "$DATA_DIR/frontend.log" 2>&1 &
fi

# 3. Wait until servers respond (up to 25 seconds)
for _ in $(seq 1 50); do
  if curl -sf "$BACKEND_URL" >/dev/null 2>&1 && curl -sf "$FRONTEND_URL" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

# 4. Launch standalone Linux App Window (no browser tabs or URL bar)
if command -v google-chrome >/dev/null 2>&1; then
  exec google-chrome \
    --app="$FRONTEND_URL" \
    --class=StockIntel \
    --name=StockIntel \
    --user-data-dir="$PROFILE_DIR" \
    --window-size=1380,860 \
    --new-window >/dev/null 2>&1 &
elif command -v brave-browser >/dev/null 2>&1; then
  exec brave-browser \
    --app="$FRONTEND_URL" \
    --class=StockIntel \
    --user-data-dir="$PROFILE_DIR" \
    --window-size=1380,860 \
    --new-window >/dev/null 2>&1 &
else
  exec xdg-open "$FRONTEND_URL" >/dev/null 2>&1 &
fi
