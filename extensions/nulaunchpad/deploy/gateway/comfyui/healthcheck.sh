#!/bin/sh
# Check the public gateway health endpoint, the ComfyUI upstream, and expiry
# dates. The check is read-only. It sends a macOS notification and writes a
# rotated log. Set HEALTHCHECK_PING_URL to add an external dead-man heartbeat.
set -eu
umask 077

BASE_URL=${HEALTH_BASE_URL:-https://comfy-api.bkmcoding.com}
KEY_FILE=${GATEWAY_CONTROL_KEY_FILE:-"$HOME/Library/Application Support/NuLaunchpad/comfyui-gateway/control.key"}
LOG=${HEALTH_LOG:-"$HOME/Library/Logs/NuLaunchPad/comfy-api-health.log"}
STATE_DIR=${HEALTH_STATE_DIR:-"$HOME/Library/Application Support/NuLaunchpad/comfyui-gateway/health-alerts"}
CF_TOKEN_ENV=${CF_TOKEN_ENV:-"$HOME/.cloudflare/bkmcoding-rulesets.env"}
WARN_DAYS=${EXPIRY_WARN_DAYS:-7}
NOTIFY=${HEALTH_NOTIFY:-1}
HEARTBEAT_URL=${HEALTHCHECK_PING_URL:-}
CURL=${CURL:-/usr/bin/curl}
PYTHON=${PYTHON:-/usr/bin/python3}
OSASCRIPT=${OSASCRIPT:-/usr/bin/osascript}

mkdir -p "$(dirname "$LOG")" "$STATE_DIR"
chmod 700 "$(dirname "$LOG")" "$STATE_DIR"
: >> "$LOG"
chmod 600 "$LOG"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT HUP INT TERM

log() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$LOG"
}

notify() {
  log "ALERT $1"
  if [ "$NOTIFY" != "1" ]; then
    return 0
  fi
  if "$OSASCRIPT" -e "display notification \"$1\" with title \"comfy-api health\"" \
    >/dev/null 2>&1; then
    return 0
  fi
  log "macOS notification failed"
  return 1
}

state_path() {
  printf '%s/%s' "$STATE_DIR" "$1"
}

alert_once() {
  path=$(state_path "$1")
  if [ -f "$path" ]; then
    return 0
  fi
  if notify "$2"; then
    date +%s > "$path"
    chmod 600 "$path"
  fi
}

clear_once() {
  rm -f "$(state_path "$1")"
}

alert_daily() {
  path=$(state_path "$1")
  now=$(date +%s)
  if [ -f "$path" ]; then
    last=$(cat "$path" 2>/dev/null || true)
    last=${last:-0}
    if [ $((now - last)) -lt 86400 ]; then
      return 0
    fi
  fi
  if notify "$2"; then
    echo "$now" > "$path"
    chmod 600 "$path"
  fi
}

health_json_ok() {
  "$PYTHON" - "$1" <<'PY'
import json
import sys
try:
    with open(sys.argv[1], encoding="utf-8") as stream:
        body = json.load(stream)
except Exception:
    sys.exit(1)
sys.exit(0 if body.get("ok") is True else 1)
PY
}

control_status_ok() {
  "$PYTHON" - "$1" <<'PY'
import json
import sys
try:
    with open(sys.argv[1], encoding="utf-8") as stream:
        body = json.load(stream)
except Exception:
    sys.exit(1)
server = body.get("server") or {}
sys.exit(0 if server.get("reachable") is True else 1)
PY
}

key_expiry_report() {
  "$PYTHON" - "$1" "$WARN_DAYS" <<'PY'
import json
import sys
from datetime import datetime, timedelta, timezone

try:
    with open(sys.argv[1], encoding="utf-8") as stream:
        body = json.load(stream)
    warn_days = int(sys.argv[2])
    now = datetime.now(timezone.utc)
except Exception:
    sys.exit(2)

limit = now + timedelta(days=warn_days)
rows = []
for key in body.get("keys") or []:
    if key.get("revoked_at"):
        continue
    try:
        expires = datetime.fromisoformat(str(key.get("expires_at", "")).replace("Z", "+00:00"))
    except ValueError:
        continue
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires <= limit:
        days = (expires - now).total_seconds() / 86400
        state = "expired" if days < 0 else "expires"
        rows.append("%s (%s) %s at %s (%.1f days)" % (
            key.get("name", "key"), key.get("id", ""), state, expires.isoformat(), days
        ))
if not rows:
    sys.exit(1)
print("\n".join(rows))
PY
}

cf_token_report() {
  "$PYTHON" - "$1" "$WARN_DAYS" <<'PY'
import re
import sys
from datetime import datetime, timezone

try:
    text = open(sys.argv[1], encoding="utf-8").read()
    match = re.search(r"^CF_TOKEN_EXPIRES=(.+)$", text, re.M)
    if not match:
        sys.exit(2)
    expires = datetime.fromisoformat(match.group(1).strip().replace("Z", "+00:00"))
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    warn_days = int(sys.argv[2])
    now = datetime.now(timezone.utc)
except Exception:
    sys.exit(2)
days = (expires - now).total_seconds() / 86400
print("Cloudflare token expires at %s (%.1f days)" % (expires.isoformat(), days))
sys.exit(0 if days <= warn_days else 1)
PY
}

health_code=$("$CURL" -sS -o "$TMP/health.json" -w '%{http_code}' \
  --max-time 10 "$BASE_URL/health" 2>"$TMP/health.err" || true)
health_code=${health_code:-000}
if [ "$health_code" = "200" ] && health_json_ok "$TMP/health.json"; then
  clear_once health
else
  alert_once health "Public health check failed (HTTP $health_code)."
  exit 0
fi

if [ ! -r "$KEY_FILE" ]; then
  alert_once key-auth "The gateway control key file is missing or unreadable."
  exit 0
fi
KEY=$(tr -d '\r\n' < "$KEY_FILE")
if [ -z "$KEY" ]; then
  alert_once key-auth "The gateway control key file is empty."
  exit 0
fi
printf 'header = "Authorization: Bearer %s"\n' "$KEY" > "$TMP/auth"
chmod 600 "$TMP/auth"
keys_code=$("$CURL" --config "$TMP/auth" -sS -o "$TMP/keys.json" -w '%{http_code}' \
  --max-time 10 "$BASE_URL/v1/keys" 2>"$TMP/keys.err" || true)
keys_code=${keys_code:-000}
if [ "$keys_code" != "200" ]; then
  if [ "$keys_code" = "401" ] || [ "$keys_code" = "403" ]; then
    alert_once key-auth "The gateway control key was rejected. It may be expired."
  else
    alert_once key-auth "The key expiry check failed (HTTP $keys_code)."
  fi
  exit 0
fi
clear_once key-auth

status_code=$("$CURL" --config "$TMP/auth" -sS -o "$TMP/status.json" -w '%{http_code}' \
  --max-time 10 "$BASE_URL/v1/control/status" 2>"$TMP/status.err" || true)
status_code=${status_code:-000}
if [ "$status_code" = "200" ] && control_status_ok "$TMP/status.json"; then
  clear_once upstream
else
  alert_once upstream "ComfyUI upstream is not reachable (HTTP $status_code)."
fi

if [ -r "$CF_TOKEN_ENV" ]; then
  if cf_report=$(cf_token_report "$CF_TOKEN_ENV"); then
    log "$cf_report"
    alert_daily cloudflare-token "The Cloudflare API token expires within $WARN_DAYS days."
  else
    status=$?
    if [ "$status" = "1" ]; then
      clear_once cloudflare-token
    else
      alert_once cloudflare-token "The Cloudflare token expiry could not be read."
    fi
  fi
else
  alert_once cloudflare-token "The Cloudflare token expiry file is missing."
fi

if key_report=$(key_expiry_report "$TMP/keys.json"); then
  printf '%s\n' "$key_report" | while IFS= read -r line; do
    if [ -n "$line" ]; then
      log "$line"
    fi
  done
  alert_daily keys "A gateway key expires within $WARN_DAYS days. See the health log."
else
  status=$?
  if [ "$status" = "1" ]; then
    clear_once keys
  else
    alert_once keys "The key expiry list could not be read."
  fi
fi

if [ -n "$HEARTBEAT_URL" ]; then
  "$CURL" -fsS --max-time 10 "$HEARTBEAT_URL" >/dev/null 2>&1 || log "external heartbeat failed"
fi

exit 0
