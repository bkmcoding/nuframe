#!/usr/bin/env bash
# Install the bot-only ComfyUI host on an existing Mac deployment. Adds the
# Caddy site and the tunnel ingress only when they are missing, then reloads
# both. Run it as the desktop user, not with sudo.
#
# Env overrides:
#   CADDYFILE     default ~/Library/Application Support/NuLaunchpad/gateway/Caddyfile
#   CADDY_BIN     default ~/Library/Application Support/NuLaunchpad/gateway/bin/caddy
#   CADDY_ENV     default ~/Library/Application Support/NuLaunchpad/gateway/gateway.env
#   TUNNEL_CONFIG default ~/Library/Application Support/NuLaunchpad/comfyui-gateway/comfyui-tunnel.yml
#   TUNNEL_LABEL  default com.nulaunchpad.comfyui-tunnel
set -euo pipefail

HOST=comfy-bot.bkmcoding.com
HERE=$(cd -- "$(dirname -- "$0")" && pwd)
HOME_DIR=${HOME:?}

CADDYFILE=${CADDYFILE:-"$HOME_DIR/Library/Application Support/NuLaunchpad/gateway/Caddyfile"}
CADDY_BIN=${CADDY_BIN:-"$HOME_DIR/Library/Application Support/NuLaunchpad/gateway/bin/caddy"}
CADDY_ENV=${CADDY_ENV:-"$HOME_DIR/Library/Application Support/NuLaunchpad/gateway/gateway.env"}
TUNNEL_CONFIG=${TUNNEL_CONFIG:-"$HOME_DIR/Library/Application Support/NuLaunchpad/comfyui-gateway/comfyui-tunnel.yml"}
TUNNEL_LABEL=${TUNNEL_LABEL:-com.nulaunchpad.comfyui-tunnel}

die() { echo "error: $*" >&2; exit 1; }
stamp() { date +%Y%m%d-%H%M%S; }

[ -r "$CADDYFILE" ] || die "Caddyfile not found: $CADDYFILE (install the gateway Caddy first)"
[ -x "$CADDY_BIN" ] || die "Caddy binary not found: $CADDY_BIN"
[ -r "$TUNNEL_CONFIG" ] || die "tunnel config not found: $TUNNEL_CONFIG"

grep -Eq '^[[:space:]]*order rate_limit' "$CADDYFILE" ||
  die "Caddyfile does not order rate_limit; use the gateway Caddyfile or add: order rate_limit before basic_auth"

trap 'rm -f "$CADDYFILE.new.$$"' EXIT

if [ -r "$CADDY_ENV" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$CADDY_ENV"
  set +a
fi

if grep -Eq '^[[:space:]]*:18082[[:space:]]*\{' "$CADDYFILE"; then
  echo "Caddy: $HOST site already present"
else
  candidate="$CADDYFILE.new.$$"
  cp "$CADDYFILE" "$candidate"
  {
    printf '\n'
    cat "$HERE/Caddyfile.site"
  } >> "$candidate"
  if ! "$CADDY_BIN" validate --config "$candidate" --adapter caddyfile >/dev/null; then
    die "Caddyfile candidate did not validate; nothing changed"
  fi
  cp -p "$CADDYFILE" "$CADDYFILE.bak-$(stamp)"
  cp "$candidate" "$CADDYFILE"
  rm -f "$candidate"
  echo "Caddy: added $HOST site"
fi

"$CADDY_BIN" validate --config "$CADDYFILE" --adapter caddyfile >/dev/null
"$CADDY_BIN" reload --config "$CADDYFILE" --adapter caddyfile >/dev/null
echo "Caddy: reloaded"

if grep -q "hostname: $HOST" "$TUNNEL_CONFIG"; then
  echo "Tunnel: $HOST ingress already present"
else
  cp -p "$TUNNEL_CONFIG" "$TUNNEL_CONFIG.bak-$(stamp)"
  python3 - "$TUNNEL_CONFIG" "$HOST" <<'PY'
import sys

path, host = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8").read()
ingress = f"  - hostname: {host}\n    service: http://127.0.0.1:18082\n"
catch_all = "  - service: http_status:404"
if ingress in text:
    raise SystemExit(0)
if catch_all not in text:
    raise SystemExit("tunnel config has no catch-all ingress; add the ingress by hand")
open(path, "w", encoding="utf-8").write(text.replace(catch_all, ingress + catch_all, 1))
PY
  echo "Tunnel: added $HOST ingress"
fi

if launchctl print "gui/$(id -u)/$TUNNEL_LABEL" >/dev/null 2>&1; then
  launchctl kickstart -k "gui/$(id -u)/$TUNNEL_LABEL"
  echo "Tunnel: restarted $TUNNEL_LABEL"
else
  echo "warning: LaunchAgent $TUNNEL_LABEL is not loaded; start the tunnel by hand" >&2
fi

if command -v dig >/dev/null 2>&1 && ! dig +short "$HOST" | grep -q .; then
  echo "warning: $HOST does not resolve; run: cloudflared tunnel route dns <tunnel> $HOST" >&2
fi

cat <<TXT

Next: create the Access service token and set the bot environment.
See $HERE/README.md.
TXT
