# ComfyUI gateway deployment guide

Status: Phases 2, 3, and 4 are deployed on the Mac. The `nulaunchpad-comfyui`
tunnel sends `comfy-api.bkmcoding.com` to `127.0.0.1:8190`, and ComfyUI stays
on `127.0.0.1:8188`. The edge rate rule allows 200 requests per 10 seconds per
IP, then blocks for 10 seconds; the gateway's own limits are active. The host
agent exposes a health-only `comfyui` service. The Panel maps a `ComfyUI`
service to `https://comfy-api.bkmcoding.com` with a gateway bearer control key;
its health, status, and load controls are verified. Do not publish port 8188 or
expose ComfyUI-Manager. A second host, `comfy-bot.bkmcoding.com`, is an
Access-gated exception for the Discord bot's `/bkmagine` command. It does not
reach 8188 directly; Caddy on 18082 allows only the bot's routes. See
[Bot access for `/bkmagine`](#bot-access-for-bkmagine).

See [the ADR](comfyui-gateway-adr.md) for the architecture and
[the verification plan](gateway-verification-plan.md) for the exit gates.

## Target topology

```text
client
  |  HTTPS + gateway bearer key
  v
comfy-api.bkmcoding.com  (Cloudflare Tunnel)
  |
  v
127.0.0.1:8190  (Go gateway)
  |
  v
127.0.0.1:8188  (ComfyUI, loopback only)
```

```text
bot (/bkmagine)
  |  HTTPS + Cloudflare Access service token
  v
comfy-bot.bkmcoding.com  (same tunnel)
  |
  v
127.0.0.1:18082  (Caddy allowlist)
  |
  v
127.0.0.1:8188  (ComfyUI, loopback only)
```

- The gateway and bot hostnames resolve. The bot host needs a service token and
  allows only the routes `/bkmagine` uses.
- The gateway ingress points at `http://127.0.0.1:8190`. The bot ingress points
  at 18082 (Caddy). The tunnel never points at `8188`.
- ComfyUI starts with `--listen 127.0.0.1`. No published container port, no
  router port forward, no LAN bind.
- ComfyUI-Manager is disabled or absent on the public path. It must not be
  reachable through the gateway.
- Cloudflare Access may protect the admin/human path. It is not the client key.
  For the bot host, Access is the client gate.

## Phase 1 prerequisites (done in this tree)

- Per-service Access and Basic credentials are stored encrypted on the service.
- The Panel transport enforces the auth mode, HTTPS, private-target opt-in, and
  public port allowlist.
- Origin changes require confirmation when credentials are stored.
- API handoff details are root-admin only.
- Access keys have finite expiry.
- ComfyUI actions write an audit row.
- The model action lock has an owner token.

The Panel can use gateway mode or a direct private origin. A direct origin is a
local admin control path only. Do not point a direct origin at a public raw
ComfyUI host. The bot host is not a general client path: Access and the Caddy
allowlist gate it.

## Phase 2 gateway implementation (in this tree)

1. `deploy/gateway/comfyui` is a Go module with no Pterodactyl core dependency.
2. Its SQLite registry stores HMAC-SHA256 key hashes, scopes, expiry, rate,
   concurrency, job budget, and revoke state. Plaintext tokens are returned only
   at creation.
3. The workflow registry has typed `image.generate` inputs. Unknown template IDs
   and unknown fields are rejected.
4. `/v1/control/*` serves the Panel; `/v1/jobs/*` and `/v1/keys`
   serve clients and key management. Every raw ComfyUI route returns `404`.
5. Prompt JSON is capped at 4 MiB, and other requests at 8 MiB. Per-key rate and concurrency are enforced in the gateway.
6. Outputs are stored outside the ComfyUI tree and served only to the key that
   owns the job.
7. Audit rows record key, job, action, result, and timestamp. They never record
   secrets, raw prompts, or output bytes.
8. The approved HTTP loopback upstream needs `GATEWAY_ALLOW_PRIVATE_ORIGIN=true`.
   It permits only the operator-configured `COMFYUI_ORIGIN`, not client-selected
   targets. A public HTTP origin is still refused.
9. The Go tests use a fake ComfyUI. They cover auth, scope, expiry, each size
   cap, rate, concurrency, budget, cross-key output, raw-route rejection, and
   template validation.

Build and test locally:

```bash
cd extensions/nulaunchpad
npm run test:gateway
# or directly
cd deploy/gateway/comfyui
 go test ./...
 go vet ./...
```

## Phase 3 Panel integration (in this tree)

- ComfyUI has a `gateway_bearer` mode. The service stores the gateway origin
  and one encrypted control key.
- Status, load, unload, and preset preflight call `/v1/control/*` through the
  gateway.
- The Access tab creates and revokes gateway client keys through the control
  key. The Cloudflare Access UI appears only for direct
  `cloudflare_access_caddy_basic` services.
- The Connect tab is root-admin only and shows gateway endpoints, not raw
  ComfyUI paths.

## Phase 4 edge deployment

Deployed on 2026-12-11: the `nulaunchpad-comfyui` tunnel, a proxied CNAME for
`comfy-api.bkmcoding.com`, and LaunchAgents for the gateway, tunnel, health
check, and log rotation. A
canary job, cross-key denial, raw-route checks, and a DNS rollback passed. The
edge rate rule is active: hostname `comfy-api.bkmcoding.com`, IP characteristic,
200 requests per 10 seconds, block for 10 seconds. A 600-request burst returned
385 `429` responses; normal traffic recovered after 10 seconds. The gateway's
rate, concurrency, and budget limits are active.

1. Create the Cloudflare Tunnel and DNS record for `comfy-api.bkmcoding.com`.
   Keep the tunnel token out of git and use the host's secret store.
2. Set the gateway ingress to `http://127.0.0.1:8190`. Do not point any
   ingress at `8188`. The bot host is the one other ingress: it targets Caddy
   on `18082` and is documented below. The tracked `cloudflared.example.yml` is
   the only tunnel config; `relay.md` is policy only and names no relay target
   for ComfyUI.
3. Enforce TLS, WAF, and rate rules at the edge. The gateway also enforces its
   own key limits; the edge is not the only control. TLS, the edge rate rule,
   and the gateway limits are active.
4. Keep ComfyUI on loopback and Manager disabled. Confirm the origin is not
   reachable from the LAN or the internet.
5. Deploy to a staging host and run the verification plan. Then allow one
   canary client. Keep the previous gateway build available for rollback.
6. Test rollback before adding more clients.

## Bot access for `/bkmagine`

The Discord bot `tibblesbotbig` calls raw ComfyUI routes for `/bkmagine`. The
gateway serves only `/v1/*`, so the bot uses a separate host. The tracked files
are in `deploy/gateway/comfyui/bot-access/`; its README has the full steps.

```text
comfy-bot.bkmcoding.com
  |  Cloudflare Access service token only
  v
nulaunchpad-comfyui tunnel
  |
  v
127.0.0.1:18082  (Caddy allowlist)
  |
  v
127.0.0.1:8188  (ComfyUI)
```

- Host: `comfy-bot.bkmcoding.com` in the same tunnel as the gateway. The
  ingress points at Caddy on 18082, never at 8188.
- Access app: `NuLaunchpad ComfyUI bot`, with a `non_identity` policy for one
  service token. No other identity or token enters.
- Caddy: binds `127.0.0.1` and allows `GET /queue`, `/system_stats`,
  `/object_info/*`, `/history/*`, `/view`, and `POST /upload/image`, `/prompt`,
  `/free`. All other routes and methods return `404`, including `/manager` and
  `/ws`.
- Caddy rate limits, keyed on `CF-Connecting-IP`: reads 240/min, `/prompt`
  4/min, `/upload/image` 30/min, `/free` 4/min. The `/prompt` limit caps how
  fast a leaked token can queue jobs. A limit returns `429`; the windows are in
  memory and reset on reload.
- The bot sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` on every
  request.

This path exposes raw ComfyUI to the bot. Access, the method/path allowlist, and
the rate limits are the gates. Do not remove Access, add an identity policy, or
point the tunnel at 8188.

Install or rebuild:

1. `cd deploy/gateway/comfyui/bot-access && ./install.sh`. It adds the Caddy
   site and the tunnel ingress when missing, then reloads both.
2. Create the token with `CF_API_TOKEN=... CF_ACCOUNT_ID=... ./access-token.sh
   create`, or with the Zero Trust dashboard. The script prints the client id
   and secret once.
3. Set `COMFYUI_URL=https://comfy-bot.bkmcoding.com`,
   `COMFYUI_CF_ACCESS_CLIENT_ID`, and `COMFYUI_CF_ACCESS_CLIENT_SECRET` in the
   bot's untracked `.env`.
4. Restart the bot and run `/bkmagine` with an image.

Keep the allowlist in step with `tibblesbotbig/src/comfy.js`. If the bot adds a
route, add it to `bot-access/Caddyfile.site` and reload Caddy.

## Key and credential rotation

- Panel control key: create a replacement in the gateway, save it on the
  ComfyUI service, verify status/load, then revoke the old key.
- Client key: create a replacement, hand it to the client, confirm a job, then
  revoke the old key. Keys expire, so the replacement should overlap.
- Bot Access service token: run `access-token.sh rotate`, update the bot
  `.env`, restart, test `/bkmagine`, then `access-token.sh revoke <old-id>`.
  The live app is `NuLaunchpad ComfyUI bot` and the token is
  `tibblesbot-comfy`.
- Caddy Basic credential: rotate on the service form.
  If the origin changes, confirm the change explicitly. The old secret is
  replaced in place and is never returned.
- If a key is leaked, revoke it first, then inspect audit rows for its key ID.
  Do not rotate the origin secret as a substitute for revoking the key.

## Rollback

1. Stop routing new clients to the gateway hostname.
2. Keep the Panel control path working only if it still uses a private origin.
3. Restore the previous gateway build and key registry backup. The newest
   backup is the last directory under
   `~/Library/Application Support/NuLaunchpad/comfyui-gateway/backups/`; the
   weekly job keeps four. It holds the binary, secrets, database, tunnel files,
   plists, and both scripts. Its `RESTORE.md` has the restore steps.
4. If the gateway cannot be trusted, remove the public DNS record and tunnel
   ingress. ComfyUI stays loopback-only; do not fall back to a public 8188.
5. For the bot host, delete the Access app and token, then remove the `:18082`
   site and the tunnel ingress. `/bkmagine` falls back to its `COMFYUI_URL`
   default; do not point it at a public raw origin.
6. Revoke keys created during the failed deployment. Confirm the audit trail.

## Operational checks

- `comfy-api.bkmcoding.com` and `comfy-bot.bkmcoding.com` resolve;
  `comfy.bkmcoding.com`, `comfyui.bkmcoding.com`, and
  `image.bkmcoding.com` do not.
- `comfy-bot.bkmcoding.com` returns `403` without an Access token. With the bot
  token, `GET /system_stats`, `/queue`, and `/object_info/*` return `200`;
  `/manager`, `/ws`, and `DELETE /history/x` return `404`.
- A burst over a bot rate limit returns `429` for that client address; another
  address still gets `200`.
- Every route except `GET /health` needs a key; `GET /health` returns `200`.
- A raw `/prompt`, `/upload`, `/history`, `/view`, or `/free` route gets `404`.
- `/manager` gets `404`.
- Port 8188 is not reachable from another host.
- A key from one client cannot read another client's job output.
- Expired and revoked keys get `401`.
- Oversized request bodies get `413`; over-rate requests get `429`.
- Panel load and unload still work through the control route.

## Health, logs, and external monitoring

`GET https://comfy-api.bkmcoding.com/health` is public and returns
`{"ok":true,...}` without a key. The health route does not write a gateway log
line. The `com.nulaunchpad.comfyui-healthcheck` LaunchAgent calls it every 5
minutes. It also reads `/v1/keys` with the local control key, calls
`/v1/control/status` and requires `server.reachable`, and reads
`CF_TOKEN_EXPIRES` from `~/.cloudflare/bkmcoding-rulesets.env`. It warns when:

- the public health route fails;
- ComfyUI is unreachable through the gateway;
- a non-revoked gateway key expires within 7 days, or the control key is
  rejected;
- the Cloudflare token expires within 7 days.

Alerts go to the macOS notification center and
`~/Library/Logs/NuLaunchPad/comfy-api-health.log`. Alert state is written only
when the notification succeeds, so a failed `osascript` call is retried on the
next 5-minute run. The checker is `deploy/gateway/comfyui/healthcheck.sh`;
install it as
`~/Library/Application Support/NuLaunchpad/comfyui-gateway/check-health.sh`.

Install the tracked operational files with
`deploy/gateway/comfyui/launchd/install-launchd.sh`. It installs the health
check, the rotation script, and both LaunchAgents. The rotation job runs every
15 minutes. It rotates `~/Library/Logs/NuLaunchPad/*.log` and
`~/Library/Application Support/NuLaunchpad/gateway/caddy.log`, keeps five gzip
archives, and sets the live file and archive to `0600`. The 2 MiB value is a
threshold, not a hard ceiling; a fast log can exceed it until the next run.
Copy-and-truncate keeps the open launchd/Caddy descriptor; a write can be lost
between the copy and the truncate. The actual ComfyUI process writes stdout and
stderr to Unix sockets, not a file. `~/Library/Logs/NuLaunchPad/agent-audit.jsonl`
is `0600` but is not rotated.

### External dead-man heartbeat

The checker supports `HEALTHCHECK_PING_URL`. When it is set, the checker sends
one heartbeat, and only when the public health route and the ComfyUI upstream
both answer. A dead Mac, a dead tunnel, a lost network, a rejected control key,
or an unreachable ComfyUI stops it, so a local fault reaches the external
monitor too. Create a check with an
external monitor that supports a periodic ping and email or phone alerts, then
add the ping URL to the health-check LaunchAgent environment. The URL is a
secret: keep the plist `0600` and keep the URL out of git. The tracked template
holds no URL, and `install-launchd.sh` keeps the installed value when it reruns. The live job points the heartbeat at
a Healthchecks.io check, which emails the account address when the pings stop.
The Worker in `deploy/gateway/monitor/` keeps the external probe and the status
routes, but it sends no messages.

## Secrets

Never commit tunnel tokens, gateway keys, Access secrets, Basic passwords, or
`.env` files. The repository ignores the local gateway secret paths. Deployment
uses the host's secret store or an untracked environment file with restrictive
permissions.
