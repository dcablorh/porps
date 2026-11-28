#!/usr/bin/env bash
# Bundle the relayer into a self-contained Vercel Node function (no install step on Vercel).
# Usage: vercel/build.sh [OUT_DIR]   (default /workspace/solgo-relayer-site). Deploy OUT_DIR as the project root.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-/workspace/solgo-relayer-site}"
rm -rf "$OUT" && mkdir -p "$OUT/api"
npx esbuild src/vercel.ts --bundle --platform=node --target=node22 --format=cjs \
  --external:bufferutil --external:utf-8-validate --minify --outfile="$OUT/api/index.js"
cat > "$OUT/package.json" <<'J'
{ "name": "solgo-relayer", "private": true, "engines": { "node": "22.x" } }
J
cat > "$OUT/vercel.json" <<'J'
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": null,
  "functions": { "api/index.js": { "maxDuration": 60, "memory": 1024 } },
  "rewrites": [{ "source": "/(.*)", "destination": "/api" }]
}
J
ls -la "$OUT" "$OUT/api"
