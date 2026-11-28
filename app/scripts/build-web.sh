#!/usr/bin/env bash
# Build the read-only web landing (live price, relayer status, Ghana ranks, "open on Android").
# Usage: scripts/build-web.sh [RELAYER_URL] [OUT_DIR]
#   RELAYER_URL defaults to $EXPO_PUBLIC_RELAYER_URL, else the quick-tunnel URL in /home/box/solgo-run/tunnel-url.txt.
#   OUT_DIR defaults to /workspace/solgo-web-site. Nothing is deployed.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${1:-${EXPO_PUBLIC_RELAYER_URL:-$(cat /home/box/solgo-run/tunnel-url.txt 2>/dev/null || true)}}"
OUT="${2:-/workspace/solgo-web-site}"
echo "relayer: ${URL:-<none>}  out: $OUT"
EXPO_PUBLIC_RELAYER_URL="$URL" npx expo export --platform web --output-dir "$OUT"
