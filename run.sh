#!/usr/bin/env bash
# Build the frontend, then run the backend on 0.0.0.0:8888 serving both /api and the built UI.
#
# frontend/node_modules is shared with the Mac (darwin-only native binaries), so the build
# runs in a Linux-only copy outside the shared folder and writes its output to frontend/dist.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="${FRONTEND_BUILD_DIR:-$HOME/.cache/pdf-quiz-frontend-build}"
PORT="${PORT:-8888}"

echo ">> Syncing frontend sources to $BUILD_DIR"
mkdir -p "$BUILD_DIR"
tar -C "$ROOT/frontend" --exclude=node_modules --exclude=dist -cf - . | tar -C "$BUILD_DIR" -xf -

# Reinstall Linux deps only when the lockfile changed.
if ! cmp -s "$BUILD_DIR/package-lock.json" "$BUILD_DIR/.installed-lock" 2>/dev/null; then
  echo ">> Installing frontend dependencies (Linux)"
  (cd "$BUILD_DIR" && npm ci --no-audit --no-fund)
  cp "$BUILD_DIR/package-lock.json" "$BUILD_DIR/.installed-lock"
fi

echo ">> Building frontend"
(cd "$BUILD_DIR" && VITE_API_URL= npm run build -- --outDir "$ROOT/frontend/dist" --emptyOutDir)

echo ">> Starting backend on http://0.0.0.0:$PORT"
cd "$ROOT/backend"
FRONTEND_DIST="$ROOT/frontend/dist" exec .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
