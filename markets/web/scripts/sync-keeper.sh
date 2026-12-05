#!/bin/sh
# Copy the keeper core from markets/keeper/src into api/_keeper for the serverless keeper, plus the
# porps_resolver client layout (markets/resolver/client/layout.ts, owned by the resolver track).
# Relative imports get a .js suffix because Vercel runs functions as native ES modules.
set -e
cd "$(dirname "$0")/.."
for f in keeper config pyth audit resolver; do
  { echo "// GENERATED from markets/keeper/src/$f.ts by scripts/sync-keeper.sh. Edit the original."
    sed -E "s#from '\./([a-z-]+)'#from './\1.js'#; s#from '\.\./\.\./resolver/client/layout'#from './resolver-layout.js'#" ../keeper/src/$f.ts; } > api/_keeper/$f.ts
done
{ echo "// GENERATED from markets/resolver/client/layout.ts by scripts/sync-keeper.sh. Edit the original."; cat ../resolver/client/layout.ts; } > api/_keeper/resolver-layout.ts
