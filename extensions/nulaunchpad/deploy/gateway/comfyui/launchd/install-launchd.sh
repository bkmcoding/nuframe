#!/bin/sh
# Install the log rotation and health check LaunchAgents for the current user.
set -eu
umask 077

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
AGENTS="$HOME/Library/LaunchAgents"
SUPPORT="$HOME/Library/Application Support/NuLaunchpad"
mkdir -p "$AGENTS" "$SUPPORT/scripts" "$SUPPORT/comfyui-gateway"
chmod 700 "$SUPPORT/scripts" "$SUPPORT/comfyui-gateway"

install -m 700 "$HERE/rotate-launchd-logs.sh" "$SUPPORT/scripts/rotate-launchd-logs.sh"
install -m 700 "$HERE/../healthcheck.sh" "$SUPPORT/comfyui-gateway/check-health.sh"
install -m 700 "$HERE/../backup-gateway.sh" "$SUPPORT/comfyui-gateway/backup-gateway.sh"

for label in com.nulaunchpad.logrotate com.nulaunchpad.comfyui-healthcheck com.nulaunchpad.gateway-backup; do
  source="$HERE/$label.plist"
  target="$AGENTS/$label.plist"
  staged="$AGENTS/.$label.plist.new"
  sed "s#__HOME__#$HOME#g" "$source" > "$staged"
  # The heartbeat URL is a secret and is never tracked. Keep the installed
  # value when the plist is rebuilt from the template.
  if [ "$label" = "com.nulaunchpad.comfyui-healthcheck" ] && [ -f "$target" ]; then
    keep=$(/usr/libexec/PlistBuddy -c 'Print :EnvironmentVariables:HEALTHCHECK_PING_URL' "$target" 2>/dev/null || true)
    if [ -n "$keep" ]; then
      /usr/libexec/PlistBuddy -c 'Add :EnvironmentVariables dict' "$staged" 2>/dev/null || true
      /usr/libexec/PlistBuddy -c "Add :EnvironmentVariables:HEALTHCHECK_PING_URL string $keep" "$staged"
    fi
  fi
  chmod 600 "$staged"
  mv "$staged" "$target"
  plutil -lint "$target"
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$target"
  launchctl enable "gui/$(id -u)/$label"
done
