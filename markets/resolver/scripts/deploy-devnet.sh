#!/usr/bin/env bash
# Build and deploy porps_resolver to DEVNET. Keys live outside the repo.
set -euo pipefail
cd "$(dirname "$0")/.."
DEPLOYER=${DEPLOYER:-$HOME/.config/solana/porps-devnet.json}
PROGRAM_KP=${PROGRAM_KP:-$HOME/.config/solana/porps-resolver-program.json}
cargo build-sbf --manifest-path programs/porps_resolver/Cargo.toml
cp "$PROGRAM_KP" target/deploy/porps_resolver-keypair.json
solana program deploy -u devnet --keypair "$DEPLOYER" --program-id "$PROGRAM_KP" target/deploy/porps_resolver.so
