#!/usr/bin/env bash
# Supervisor: runs the SOLGO relayer + keeper against devnet, restarts on crash.
# Logs: /home/box/solgo-run/logs/relayer.log. Stop: kill $(cat /home/box/solgo-run/relayer-supervisor.pid)
set -u
RUN=/home/box/solgo-run; mkdir -p "$RUN/logs"
echo $$ > "$RUN/relayer-supervisor.pid"
cd /workspace/solgo-svc/services/relayer
export RPC_URL="${RPC_URL:-https://api.devnet.solana.com}"
export WS_URL="${WS_URL:-wss://api.devnet.solana.com}"
export PORT="${PORT:-8787}" HOST=0.0.0.0
export FEE_PAYER_KEYPAIR=/home/box/solgo-keys/relayer.json
export RUN_RELAYER=1 RUN_KEEPER=1 CORS_ORIGINS='*'
export HISTORY_FILE="$RUN/history.json"
export LOG_LEVEL="${LOG_LEVEL:-info}"
while true; do
  echo "[$(date -Is)] starting relayer" >> "$RUN/logs/relayer.log"
  ./node_modules/.bin/tsx src/index.ts >> "$RUN/logs/relayer.log" 2>&1
  echo "[$(date -Is)] exited code $?; restarting in 3s" >> "$RUN/logs/relayer.log"
  sleep 3
done
