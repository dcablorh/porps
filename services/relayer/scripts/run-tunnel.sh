#!/usr/bin/env bash
# Supervisor: cloudflared quick tunnel -> relayer. URL changes on every restart; current URL in /home/box/solgo-run/tunnel-url.txt
set -u
RUN=/home/box/solgo-run; mkdir -p "$RUN/logs"
echo $$ > "$RUN/tunnel-supervisor.pid"
while true; do
  : > "$RUN/tunnel-url.txt"
  ( for i in $(seq 1 60); do
      u=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$RUN/logs/tunnel.log" 2>/dev/null | tail -1)
      [ -n "$u" ] && { echo "$u" > "$RUN/tunnel-url.txt"; break; }; sleep 1; done ) &
  : > "$RUN/logs/tunnel.log"
  /home/box/bin/cloudflared tunnel --no-autoupdate --protocol http2 --url http://127.0.0.1:${PORT:-8787} >> "$RUN/logs/tunnel.log" 2>&1
  echo "[$(date -Is)] tunnel exited; restarting in 3s" >> "$RUN/logs/tunnel-events.log"
  sleep 3
done
