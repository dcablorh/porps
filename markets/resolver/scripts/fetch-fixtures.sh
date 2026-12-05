#!/usr/bin/env bash
# Dump the devnet pm-AMM + Metaplex programs and the mUSDC mint for LiteSVM tests (not committed).
set -euo pipefail
cd "$(dirname "$0")/../tests/fixtures"
solana program dump -u devnet GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y pm_amm.so
solana program dump -u devnet metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s mpl_token_metadata.so
solana account -u devnet 3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ --output json -o musdc_mint.json >/dev/null
ls -la
