#!/usr/bin/env bash
# Build and deploy porps_resolver to DEVNET as SBPFv3 (Agave 4.x / SIMD-0500).
# Keys live outside the repo. Requires Solana CLI 4.3+ so the ELF can be parsed
# (this box: /home/box/solana-sdk-4/solana-release/bin).
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -d /home/box/solana-sdk-4/solana-release/bin ]]; then
  export PATH="/home/box/solana-sdk-4/solana-release/bin:$PATH"
fi
DEPLOYER=${DEPLOYER:-$HOME/.config/solana/porps-devnet.json}
PROGRAM_KP=${PROGRAM_KP:-$HOME/.config/solana/porps-resolver-program.json}
# Devnet Agave 4.5 rejects SBPFv0; build v3 with platform tools v1.57.
cargo build-sbf --arch v3 --tools-version v1.57 --manifest-path programs/porps_resolver/Cargo.toml
cp "$PROGRAM_KP" target/deploy/porps_resolver-keypair.json
solana program deploy -u devnet --keypair "$DEPLOYER" --program-id "$PROGRAM_KP" target/deploy/porps_resolver.so
