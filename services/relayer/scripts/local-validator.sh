#!/usr/bin/env bash
# LOCAL TESTING ONLY: fresh solana-test-validator with the SOLGO program and two
# forged Pyth PriceUpdateV2 accounts:
#   SOL/USD at the real devnet push-feed address, publish_time = now + 1h
#     (always fresh and "after expiry" -> exercises keeper settle_position)
#   BTC/USD at a throwaway address, publish_time = now + REFUND_FEED_FRESH_SECS
#     (goes stale before expiry -> exercises keeper refund_expired)
# Usage: local-validator.sh <program.so> <workdir>   (RPC on :8999, WS on :9000)
set -euo pipefail
SO=${1:?program .so}; DIR=${2:?workdir}
HERE=$(cd "$(dirname "$0")" && pwd)
PROGRAM_ID=${PROGRAM_ID:-FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E}
TEMPLATE=${TEMPLATE:-/workspace/solgo-local/feed.json}
REFUND_FEED_FRESH_SECS=${REFUND_FEED_FRESH_SECS:-90}
mkdir -p "$DIR"; rm -rf "$DIR/ledger"
NOW=$(date +%s)
node "$HERE/forge-price-account.mjs" "$TEMPLATE" "$DIR/sol-feed.json" 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE \
  ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d 14200000000 -8 $((NOW + 3600))
BTC_FEED=$(solana-keygen new --no-bip39-passphrase -s -o "$DIR/btc-feed-addr.json" --force >/dev/null && solana-keygen pubkey "$DIR/btc-feed-addr.json")
node "$HERE/forge-price-account.mjs" "$TEMPLATE" "$DIR/btc-feed.json" "$BTC_FEED" \
  e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43 9124000000000 -8 $((NOW + REFUND_FEED_FRESH_SECS))
echo "$BTC_FEED" > "$DIR/btc-feed.pubkey"
exec solana-test-validator --reset --quiet --ledger "$DIR/ledger" --rpc-port 8999 --faucet-port 9901 --gossip-port 18000 --dynamic-port-range 18001-18200 \
  --bpf-program "$PROGRAM_ID" "$SO" \
  --account 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE "$DIR/sol-feed.json" \
  --account "$BTC_FEED" "$DIR/btc-feed.json"
