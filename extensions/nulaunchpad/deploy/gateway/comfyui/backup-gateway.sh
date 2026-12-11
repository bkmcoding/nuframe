#!/bin/sh
# Build a rollback backup of the live ComfyUI gateway, then keep four.
set -eu
umask 077

LIVE="$HOME/Library/Application Support/NuLaunchpad/comfyui-gateway"
AGENTS="$HOME/Library/LaunchAgents"
CRED="$HOME/.cloudflared/320aee17-934e-40e3-bcd7-0d2b6d49aa04.json"
KEEP=4
STAMP=$(date -u +%Y%m%d-%H%M%S)
B="$LIVE/backups/$STAMP"

for f in "$LIVE/bin/gateway" "$LIVE/gateway.env" "$LIVE/control.key" \
  "$LIVE/gateway.sqlite" "$LIVE/monitor.env" "$LIVE/comfyui-tunnel.yml" "$CRED" \
  "$LIVE/check-health.sh" "$LIVE/../scripts/rotate-launchd-logs.sh" \
  "$AGENTS/com.nulaunchpad.comfyui-gateway.plist" \
  "$AGENTS/com.nulaunchpad.comfyui-tunnel.plist" \
  "$AGENTS/com.nulaunchpad.comfyui-healthcheck.plist" \
  "$AGENTS/com.nulaunchpad.logrotate.plist"; do
  [ -f "$f" ] || { echo "missing source: $f" >&2; exit 1; }
done

mkdir -p "$B"
chmod 700 "$B"

cp -p "$LIVE/bin/gateway" "$B/gateway"
cp -p "$LIVE/gateway.env" "$B/gateway.env"
cp -p "$LIVE/control.key" "$B/control.key"
cp -p "$LIVE/monitor.env" "$B/monitor.env"
cp -p "$LIVE/comfyui-tunnel.yml" "$B/comfyui-tunnel.yml"
cp -p "$CRED" "$B/tunnel-credentials.json"
cp -p "$LIVE/check-health.sh" "$B/check-health.sh"
cp -p "$LIVE/../scripts/rotate-launchd-logs.sh" "$B/rotate-launchd-logs.sh"
cp -p "$AGENTS/com.nulaunchpad.comfyui-gateway.plist" "$B/"
cp -p "$AGENTS/com.nulaunchpad.comfyui-tunnel.plist" "$B/"
cp -p "$AGENTS/com.nulaunchpad.comfyui-healthcheck.plist" "$B/"
cp -p "$AGENTS/com.nulaunchpad.logrotate.plist" "$B/"

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$LIVE/gateway.sqlite" ".backup '$B/gateway.sqlite'"
else
  cp -p "$LIVE/gateway.sqlite" "$B/gateway.sqlite"
fi

chmod 600 "$B"/*

BIN_SUM=$(shasum -a 256 "$B/gateway" | cut -d' ' -f1)
cat > "$B/MANIFEST.txt" <<EOF
NuLaunchpad ComfyUI gateway backup
Created: $(date -u +%Y-%m-%dT%H:%M:%SZ)
Live root: $LIVE

Contents and sources:
  gateway                              $LIVE/bin/gateway (sha256 $BIN_SUM)
  gateway.env                          $LIVE/gateway.env (key pepper)
  control.key                          $LIVE/control.key (Panel control key)
  gateway.sqlite                       $LIVE/gateway.sqlite (sqlite .backup)
  monitor.env                          $LIVE/monitor.env (heartbeat URL and token)
  comfyui-tunnel.yml                   $LIVE/comfyui-tunnel.yml
  tunnel-credentials.json              $CRED
  check-health.sh                      $LIVE/check-health.sh
  rotate-launchd-logs.sh               $LIVE/../scripts/rotate-launchd-logs.sh
  com.nulaunchpad.comfyui-gateway.plist
  com.nulaunchpad.comfyui-tunnel.plist
  com.nulaunchpad.comfyui-healthcheck.plist (holds HEALTHCHECK_PING_URL)
  com.nulaunchpad.logrotate.plist

All files are 0600. The directory is 0700. This set contains secrets.
The newest four backups are kept.
Restore steps: see RESTORE.md.
EOF

cat > "$B/RESTORE.md" <<EOF
# Restore the gateway

1. Stop the four agents:
   \`launchctl bootout "gui/\$(id -u)/com.nulaunchpad.comfyui-gateway"\`
   and the same for \`com.nulaunchpad.comfyui-tunnel\`,
   \`com.nulaunchpad.comfyui-healthcheck\`, and \`com.nulaunchpad.logrotate\`.
2. Put the binary at
   \`~/Library/Application Support/NuLaunchpad/comfyui-gateway/bin/gateway\`
   with mode 0700. Create \`bin/\` if it is missing.
3. Copy \`gateway.env\`, \`control.key\`, \`gateway.sqlite\`, \`monitor.env\`, and
   \`comfyui-tunnel.yml\` to
   \`~/Library/Application Support/NuLaunchpad/comfyui-gateway/\` with mode 0600.
4. Copy \`tunnel-credentials.json\` to
   \`~/.cloudflared/320aee17-934e-40e3-bcd7-0d2b6d49aa04.json\` with mode 0600.
5. Copy the four plists to \`~/Library/LaunchAgents/\` with mode 0600. The
   health-check plist holds the live \`HEALTHCHECK_PING_URL\`; keep it.
6. Install \`check-health.sh\` at
   \`~/Library/Application Support/NuLaunchpad/comfyui-gateway/check-health.sh\`
   (0700) and \`rotate-launchd-logs.sh\` at
   \`~/Library/Application Support/NuLaunchpad/scripts/rotate-launchd-logs.sh\`
   (0700).
7. Load each agent: \`launchctl bootstrap "gui/\$(id -u)" <plist>\`.
8. Check \`https://comfy-api.bkmcoding.com/health\` returns 200 with
   \`{"ok":true}\`, and \`/v1/control/status\` returns 401 without a key.
9. Wait for one health check, then confirm the external monitor shows a fresh
   ping.
EOF

chmod 600 "$B/MANIFEST.txt" "$B/RESTORE.md"

find "$LIVE/backups" -maxdepth 1 -type d -name '20[0-9][0-9][0-1][0-9][0-3][0-9]-*' -print \
  | sort -r | tail -n +$((KEEP + 1)) | while IFS= read -r old; do
    rm -rf "$old"
  done

printf '%s\n' "$B"
