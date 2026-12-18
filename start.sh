#!/usr/bin/env bash
# Serve the app locally (ES modules require http://)
cd "$(dirname "$0")"
PORT="${1:-8000}"
echo "Galloping horse at http://localhost:${PORT}"
exec python3 -m http.server "$PORT"