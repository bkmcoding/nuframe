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

for label in com.nulaunchpad.logrotate com.nulaunchpad.comfyui-healthcheck; do
  source="$HERE/$label.plist"
  target="$AGENTS/$label.plist"
  sed "s#__HOME__#$HOME#g" "$source" > "$target"
  chmod 600 "$target"
  plutil -lint "$target"
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$target"
  launchctl enable "gui/$(id -u)/$label"
done
