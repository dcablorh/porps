#!/bin/sh
# Copy the keeper core from markets/keeper/src into api/_keeper for the serverless keeper.
# Relative imports get a .js suffix because Vercel runs functions as native ES modules.
set -e
cd "$(dirname "$0")/.."
for f in keeper config pyth audit; do
  { echo "// GENERATED from markets/keeper/src/$f.ts by scripts/sync-keeper.sh. Edit the original."; sed -E "s#from '\./([a-z-]+)'#from './\1.js'#" ../keeper/src/$f.ts; } > api/_keeper/$f.ts
done
