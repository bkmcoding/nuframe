#!/bin/sh
# Rotate the launchd logs in place. Copy-and-truncate keeps the open launchd
# file descriptors valid because launchd opens these logs in append mode.
set -eu
umask 077

LOG_DIR="$HOME/Library/Logs/NuLaunchPad"
CADDY_LOG="$HOME/Library/Application Support/NuLaunchpad/gateway/caddy.log"
MAX_BYTES=2097152
KEEP=5
MAX_AGE_SECONDS=86400
[ -d "$LOG_DIR" ] || exit 0
[ -f "$CADDY_LOG" ] && chmod 600 "$CADDY_LOG"

now=$(date +%s)
rotated=0
for f in "$LOG_DIR"/*.log "$CADDY_LOG"; do
  [ -f "$f" ] || continue
  size=$(stat -f %z "$f")
  mtime=$(stat -f %m "$f")
  [ "$size" -eq 0 ] && continue
  age=$((now - mtime))
  if [ "$size" -gt "$MAX_BYTES" ] || [ "$age" -ge "$MAX_AGE_SECONDS" ]; then
    i=$KEEP
    while [ "$i" -gt 1 ]; do
      prev=$((i-1))
      if [ -f "$f.$prev.gz" ]; then
        mv -f "$f.$prev.gz" "$f.$i.gz"
      fi
      i=$prev
    done
    cp -p "$f" "$f.1"
    : > "$f"
    /usr/bin/gzip -f "$f.1"
    chmod 600 "$f" "$f.1.gz" 2>/dev/null || true
    rotated=$((rotated+1))
  fi
done
printf 'last_run=%s rotated=%s max_bytes=%s keep=%s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$rotated" "$MAX_BYTES" "$KEEP" \
  > "$LOG_DIR/logrotate.status"
chmod 600 "$LOG_DIR/logrotate.status"
exit 0
