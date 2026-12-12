# Bot access for `/bkmagine`

The Discord bot `tibblesbotbig` calls raw ComfyUI routes for `/bkmagine`:
`/queue`, `/system_stats`, `/object_info/*`, `/upload/image`, `/prompt`,
`/history/*`, `/view`, and `/free`. The gateway serves only `/v1/*`, so the bot
uses a separate host.

```text
bot (/bkmagine)
  |  HTTPS + Cloudflare Access service token
  v
comfy-bot.bkmcoding.com  (same nulaunchpad-comfyui tunnel)
  |
  v
127.0.0.1:18082  (Caddy allowlist)
  |
  v
127.0.0.1:8188  (ComfyUI, loopback only)
```

## Security

This path exposes raw ComfyUI to the bot. Two controls gate it:

1. Cloudflare Access, with a `non_identity` policy for one service token. No
   other identity or token can enter.
2. The Caddy allowlist. Only the routes in `Caddyfile.site` reach ComfyUI.
   `/manager`, `/ws`, `/settings`, and every other route return `404`.

The service token is the only client key. Keep it in the bot's untracked
`.env`, never in git. Do not remove Access, add an identity policy, or point
the tunnel at `127.0.0.1:8188`. Caddy binds loopback only.

## Files

| File | Purpose |
| --- | --- |
| `Caddyfile.site` | The `:18082` site and its route allowlist. |
| `install.sh` | Adds the site and the tunnel ingress when missing, then reloads both. |
| `access-token.sh` | Creates, rotates, revokes, or lists the Access service token. |
| `../../cloudflared.example.yml` | The tracked tunnel ingress for this host. |

Keep the allowlist in step with `tibblesbotbig/src/comfy.js`. If the bot adds a
route, add it here and reload Caddy.

## Install or rebuild

Run as the desktop user, not with `sudo`:

```sh
cd deploy/gateway/comfyui/bot-access
./install.sh
```

The installer expects the gateway Caddy, its binary, and the tunnel config:

- `~/Library/Application Support/NuLaunchpad/gateway/Caddyfile`
- `~/Library/Application Support/NuLaunchpad/gateway/bin/caddy`
- `~/Library/Application Support/NuLaunchpad/gateway/gateway.env`
- `~/Library/Application Support/NuLaunchpad/comfyui-gateway/comfyui-tunnel.yml`

Override a path with `CADDYFILE`, `CADDY_BIN`, `CADDY_ENV`, `TUNNEL_CONFIG`, or
`TUNNEL_LABEL`. The installer backs up each file before it changes it and does
nothing when the site and ingress are already present.

The tunnel DNS record is separate. If `dig +short comfy-bot.bkmcoding.com` is
empty, run:

```sh
cloudflared tunnel route dns <tunnel> comfy-bot.bkmcoding.com
```

Use the tunnel that the gateway already uses.

## Create the Access app and token

With an API token that can edit Access apps and service tokens:

```sh
export CF_API_TOKEN=...   # do not put this in the repo
export CF_ACCOUNT_ID=...
./access-token.sh create
```

The script creates the `NuLaunchpad ComfyUI bot` app for
`comfy-bot.bkmcoding.com` if it is missing, a service token named
`tibblesbot-comfy`, and a `non_identity` policy that includes only that token.
It prints the client id and secret once.

You can do the same in Zero Trust: **Access > Applications > Add an
application > Self-hosted**, domain `comfy-bot.bkmcoding.com`, then add a
**Service Auth** policy with one service token. Do not add an Allow policy.

Set the values in the bot:

```sh
COMFYUI_URL=https://comfy-bot.bkmcoding.com
COMFYUI_CF_ACCESS_CLIENT_ID=...
COMFYUI_CF_ACCESS_CLIENT_SECRET=...
```

The bot sends both headers on every ComfyUI request. Restart it with its normal
start command.

## Test

```sh
HOST=comfy-bot.bkmcoding.com

# 403: Access rejects the request without the token.
curl -s -o /dev/null -w '%{http_code}\n' "https://$HOST/system_stats"

# 200: the service token enters.
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "CF-Access-Client-Id: $COMFYUI_CF_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $COMFYUI_CF_ACCESS_CLIENT_SECRET" \
  "https://$HOST/system_stats"

# 404: the allowlist blocks the manager and WebSocket routes.
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "CF-Access-Client-Id: $COMFYUI_CF_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $COMFYUI_CF_ACCESS_CLIENT_SECRET" \
  "https://$HOST/manager"
```

Then run `/bkmagine` in Discord with an image and check the bot log.

## Rotate the token

1. Make a new token and add it to a second policy:
   ```sh
   ./access-token.sh rotate
   ```
   The old token keeps working during the change.
2. Replace `COMFYUI_CF_ACCESS_CLIENT_ID` and
   `COMFYUI_CF_ACCESS_CLIENT_SECRET` in the bot's `.env`.
3. Restart the bot and run `/bkmagine`.
4. Revoke the old token and its policy:
   ```sh
   ./access-token.sh revoke <old-token-id>
   ```
   Use `./access-token.sh list` to find the id if you do not have it.

If you rotate in Zero Trust instead, create the new token on the app, update the
bot, test, then delete the old token and its policy. Never post the secret in a
chat or commit it.

## Rollback

1. Delete the bot host route: remove the `:18082` site from the Caddyfile and
   reload, or restore the installer's backup.
2. Remove the `comfy-bot` ingress from the tunnel config and restart the tunnel,
   or restore its backup.
3. Delete the Access app and the service token in Zero Trust.
4. The bot falls back to its `COMFYUI_URL` default. Do not replace this path
   with a public raw ComfyUI origin.
