#!/bin/sh
# Keeps the box keeper running. Restarts it when the process is gone, or when it has written nothing to its log
# for STALE_SECS (a hung tick, or the box being paused/forked and resumed). Only one watchdog runs at a time.
# Start:  setsid nohup sh scripts/watchdog.sh >/dev/null 2>&1 < /dev/null &
cd "$(dirname "$0")/.." || exit 1
LOG=${KEEPER_LOG:-/tmp/porps-keeper.log}
WLOG=${WATCHDOG_LOG:-/tmp/porps-keeper-watchdog.log}
STALE_SECS=${STALE_SECS:-240}
CHECK_SECS=${CHECK_SECS:-30}
PIDFILE=/tmp/porps-keeper-watchdog.pid

if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null && [ "$(cat "$PIDFILE")" != "$$" ]; then
  echo "$(date -u +%FT%TZ) watchdog already running (pid $(cat "$PIDFILE"))" >> "$WLOG"; exit 0
fi
echo $$ > "$PIDFILE"
wlog() { echo "$(date -u +%FT%TZ) $*" >> "$WLOG"; }

keeper_pids() { pgrep -f "[t]sx/dist/loader.mjs src/index.ts|[t]sx src/index.ts" | while read -r p; do [ "$(readlink /proc/$p/cwd 2>/dev/null)" = "$PWD" ] && echo "$p"; done; }

start_keeper() {
  setsid nohup node_modules/.bin/tsx src/index.ts >> "$LOG" 2>&1 < /dev/null &
  wlog "started keeper"
}

wlog "watchdog up (stale after ${STALE_SECS}s, check every ${CHECK_SECS}s)"
while true; do
  pids=$(keeper_pids)
  if [ -z "$pids" ]; then
    wlog "keeper not running"; start_keeper
  else
    age=$(( $(date +%s) - $(stat -c %Y "$LOG" 2>/dev/null || echo 0) ))
    if [ "$age" -gt "$STALE_SECS" ]; then
      wlog "keeper log silent for ${age}s, restarting keeper (pids: $(echo $pids))"
      # shellcheck disable=SC2086
      kill $pids 2>/dev/null; sleep 3; kill -9 $pids 2>/dev/null
      start_keeper
      sleep 60
    fi
  fi
  sleep "$CHECK_SECS"
done
