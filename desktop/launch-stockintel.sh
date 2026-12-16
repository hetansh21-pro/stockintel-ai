#!/usr/bin/env bash
set -euo pipefail

APP_URL="https://stockintel-ai.vercel.app/"
DATA_DIR="$HOME/.local/share/stockintel"
PROFILE_DIR="$DATA_DIR/chrome-profile"

mkdir -p "$DATA_DIR" "$PROFILE_DIR"

# Launch standalone Linux App Window backed 24x7 by Vercel + Render (no local servers needed)
if command -v google-chrome >/dev/null 2>&1; then
  exec google-chrome \
    --app="$APP_URL" \
    --class=StockIntel \
    --name=StockIntel \
    --user-data-dir="$PROFILE_DIR" \
    --window-size=1380,860 \
    --new-window >/dev/null 2>&1 &
elif command -v brave-browser >/dev/null 2>&1; then
  exec brave-browser \
    --app="$APP_URL" \
    --class=StockIntel \
    --user-data-dir="$PROFILE_DIR" \
    --window-size=1380,860 \
    --new-window >/dev/null 2>&1 &
elif command -v chromium >/dev/null 2>&1; then
  exec chromium \
    --app="$APP_URL" \
    --class=StockIntel \
    --user-data-dir="$PROFILE_DIR" \
    --window-size=1380,860 \
    --new-window >/dev/null 2>&1 &
elif command -v chromium-browser >/dev/null 2>&1; then
  exec chromium-browser \
    --app="$APP_URL" \
    --class=StockIntel \
    --user-data-dir="$PROFILE_DIR" \
    --window-size=1380,860 \
    --new-window >/dev/null 2>&1 &
else
  exec xdg-open "$APP_URL" >/dev/null 2>&1 &
fi
