# ComfyUI gateway verification guide

Status: Phase 1, Phase 2, and Phase 3 checks are implemented. The gateway suite
passes against a fake ComfyUI. Live Panel control was verified against a local
TLS gateway and fake ComfyUI. Phase 4 is deployed and verified at
`comfy-api.bkmcoding.com`; the edge rate rule is active.

## Phase 1 evidence in this tree

Run from `extensions/nulaunchpad`:

```bash
npm run typecheck
php tests/php/comfyui_config_test.php
php tests/php/comfyui_model_service_test.php
php tests/php/comfyui_controller_test.php
php tests/php/comfyui_transport_test.php
php tests/php/comfyui_test.php
npm run test:docs
```

The tests cover:

| Gate | Evidence |
| --- | --- |
| Cross-service secret isolation | Two service configs produce different Access/Basic headers; auth mode `none` produces none. |
| HTTP rejection | Public HTTP and HTTP-with-credentials are refused before a connection. |
| Origin-swap rejection | `originChangeRequiresConfirmation` refuses an unconfirmed change when credentials exist; the controller returns `409`. |
| Private-target denial | Loopback is refused without `allow_private`; link-local/metadata is always refused. |
| Non-admin Connect denial | `LaunchpadHandoff` returns no base URL or auth mode to a non-admin; the viewer UI has no origin to render. |
| Lock ownership | A stale token cannot release a newer lock; the action lock has a 60-second TTL. |
| Audit | A failed load writes an action row without a secret. |
| Finite key expiry | The access-key API requires a supported duration; the UI defaults to 30 days. |

Limits of this evidence: these are unit tests with doubles and a loopback HTTP
fixture. They do not prove a deployed gateway, a real Cloudflare Tunnel, or a
live ComfyUI origin. The live Models check is separate.

## Phase 2 gateway checks

Run the gateway suite from `extensions/nulaunchpad`:

```bash
npm run test:gateway
```

This runs `go test ./...`, `go vet ./...`, and the Python contract test. The same
suite is part of the aggregate `npm run check` entrypoint; `npm run test:go`
also runs it and prints the pre-existing host-agent skip when `host-agent/` is
absent. Use a fake ComfyUI server. The suite covers:

Local smoke evidence (2026-12-11): the gateway ran on `127.0.0.1:8190` against
the live loopback ComfyUI. An unauthenticated status request returned `401`, a
control key returned `200`, and `/prompt` and `/manager` returned `404`. The
process stopped after the local check. The public route was added later the
same day.

1. Missing or malformed bearer key -> `401`.
2. Expired or revoked key -> `401`.
3. Valid key with the wrong scope -> `403`.
4. Valid `generate` key reaches a job; valid `control` key reaches the Panel
   control route only.
5. Prompt JSON over 4 MiB -> `413`; other body over
   8 MiB -> `413`.
6. Rate and concurrency limits -> `429` without starting a second job.
7. A key cannot read or delete another key's job -> `404`.
8. Every raw ComfyUI route (`/prompt`, `/upload`, `/history`, `/view`, `/free`)
   -> `404`.
9. `/manager` -> `404`.
10. Unknown template ID or unknown input field -> `422`.
11. Output retrieval requires the owning key and returns no public ComfyUI URL.
12. Audit rows include key ID, job, action, and result, and no secret or raw
    output.
13. The gateway rejects redirects and never follows one to a second host.
14. A DNS name that resolves to a private address is denied unless the gateway
    is explicitly configured for an internal origin; the public listener must
    not use private-address fallback.

## Phase 3 Panel checks

- A `gateway_bearer` mode is available only for a ComfyUI service.
- Status, load, unload, and preset preflight go through the gateway control
  route. The load path performs the preset preflight before it queues the
  warm-up; a failed preflight prevents the load.
- The control key is encrypted at rest; the API returns only a set flag.
- Existing direct-origin services keep working only with the Phase 1 rules.
- Cross-service isolation remains: changing one service's key or origin does
  not alter another.
- The viewer catalog returns no gateway origin, control key, or auth mode, and
  the viewer service page does not render the Connect section.
- Gateway mode shows gateway key management in the Access tab, not the
  Cloudflare Access service-token UI.

Local evidence used a TLS gateway on the Mac, a fake ComfyUI, and the running
Panel container. The Panel status, load, unload, and preflight calls completed
through the gateway. Browser checks exercised the admin credential form, the
private-target switch, origin-change confirmation, root-only Connect, and the
viewer denial. This was a local Panel check; the deployed edge is covered in
Phase 4.

## Phase 4 edge checks

Verified on 2026-12-11 unless marked pending.

- DNS: `comfy-api.bkmcoding.com` and the Access-gated
  `comfy-bot.bkmcoding.com` resolve; no `comfy`, `comfyui`, `image`, or public
  `8188` path.
- The bot host returns `403` without an Access token. With the bot service
  token, `/system_stats` and `/queue` return `200`; `/manager` and `/ws` return
  `404`.
- TLS only. An HTTP request gets no 2xx and no credential-bearing redirect.
- Cloudflare WAF and rate rules do not bypass gateway auth. The edge rate rule
  blocks one IP after 200 requests in 10 seconds for 10 seconds; the gateway
  rate, concurrency, and budget limits are active.
- The gateway ingress points only at `127.0.0.1:8190`. The bot ingress points
  at Caddy on `18082`, never at `8188`. No tracked relay config names a raw
  ComfyUI target.
- ComfyUI listens only on `127.0.0.1:8188`; a second host cannot connect.
- Manager is absent or `404`.
- A canary client creates a job, reads its own output, and cannot read another
  key's output.
- Rollback removes the public record and leaves ComfyUI loopback-only.

Phase 4 evidence: a public canary created a 512×512 image, read its own output,
and received `404` for another key's job and output. Raw `/prompt`, `/upload`,
`/history`, `/view`, `/free`, and `/manager` returned `404`; unauthenticated
status returned `401`. Removing the DNS record left no public A record, and the
restored CNAME returned `401` again. The edge rate rule returned `429` with
`error code: 1015` and `Retry-After` during a 600-request burst: 215 requests
reached the gateway as `401`, and 385 were blocked. Normal `401` and control
`200` returned after the 10-second block. The gateway limits were checked live:
a 2/minute key returned `429` on the third call, a 1-concurrency key returned
`429` on a second job, and a 1-job budget key returned `429` on the next job.

Bot host evidence (2026-12-12): `comfy-bot.bkmcoding.com` returned `403` without
credentials and `200` for `/system_stats` and `/queue` with the Access service
token. `/manager` and `/ws` returned `404`; the gateway `/health` stayed `200`.

Panel mapping evidence (2026-12-11): the host agent advertises `comfyui` with only
`health`. The Panel maps a `ComfyUI` service to
`https://comfy-api.bkmcoding.com` in `gateway_bearer` mode and stores the
control key encrypted. The Panel health check returned `up` with HTTP `200`;
the status returned `reachable` on `mps` with queue `0/0`; a checkpoint load
returned `202`, and the next status showed `succeeded`. The service header
shows the agent process state as `Unknown` because a health-only HTTP entry has
no process state; the health result is separate.

## Live security review (2026-12-11)

- The gateway env, control key, SQLite registry, tunnel config, and all
  LaunchAgent plists are `0600`; the gateway, output, and backup directories are
  `0700`. The live Cloudflare tunnel credential is `0400`. The `.local`
  Cloudflare deploy token is `0600` and gitignored.
- Gateway, tunnel, health-check, and rotation logs are `0600`. The Caddy log
  was `0644` and outside rotation; it is now `0600` and included. The
  `agent-audit.jsonl` is `0600` and is not rotated. No gateway key, tunnel
  token, authorization header, pepper, or password value was found in the
  gateway, tunnel, or agent logs. The LiteLLM log's matches were migration names
  and UI-password error text, not credentials. Logs rotate at a 2 MiB threshold
  or one day, keep five gzip archives, and are checked every 15 minutes by
  `com.nulaunchpad.logrotate`. The 2 MiB value is a threshold, not a hard
  ceiling; a fast log can exceed it until the next run. Copy-and-truncate keeps
  the open descriptor; a write can be lost between the copy and the truncate.
  The actual ComfyUI process writes stdout/stderr to Unix sockets, not a file.
  The rotation agent writes to `/dev/null`, so it adds no unbounded log.
- Live log rotation test (2026-12-11): `comfyui-gateway.log` was rotated in
  place while the gateway was running. The next public `/health` request wrote
  one new line at that time. The health route no longer logs: after the rebuilt
  binary was deployed, one `/health` request grew the log from 828 to 828 bytes.
  The live file had no NUL bytes or leading gap, was 54 bytes at the older test,
  and stayed below the 2 MiB threshold. The gateway PID changed to 1484 after
  the rebuilt binary was deployed, and `/health` returned `200`; the archive is
  `comfyui-gateway.log.1.gz`, `0600`.
- Caddy log test (2026-12-11): the live `caddy.log` was 4,812,352 bytes and
  `0644`, outside rotation. After installing the tracked LaunchAgents and
  running the rotation script, the live file was `0` bytes and `0600`; it then
  received 254 bytes from the running Caddy process. The archive is
  `caddy.log.1.gz`, `195,698` bytes, `0600`, and passes `gzip -t`. Caddy PID
  1072 did not change and `/health` returned `200`.
- One key is active: the Panel key has scope `control,keys:manage`, a 30-day
  expiry, rate 1000/min, concurrency 5, and job budget -1. The canary and
  rate/concurrency test keys are revoked. The `keys:manage` scope is required by
  the Panel Access tab; it is the highest-privilege gateway credential and
  remains a residual risk. It is `0600` on disk and encrypted in the Panel. No
  generate or read key is active.
- Output retention is 7 days and audit retention is 30 days. Cleanup runs on
  start and every 6 hours. Live data has 0 jobs, 0 output files, and 7 audit
  rows; none is older than the policy.
- No rollback backup existed. A backup is now at
  `~/Library/Application Support/NuLaunchpad/comfyui-gateway/backups/20261211-150508`.
  It contains a single-file SQLite registry (journal `delete`, integrity `ok`,
  5 keys), the env pepper, the control key, the binary, the tunnel config and
  credentials, and the gateway and tunnel plists. It was extended with the
  health-check and rotation scripts and their two plists. All files are `0600`
  in a `0700` directory. `RESTORE.md` has the restore steps. The backup is
  local; an off-host encrypted copy is still a gap.
- The gateway and tunnel LaunchAgents use `KeepAlive`. The log rotation and
  health check agents run on intervals. Every route except `GET /health`
  requires a key; `/health` returns `200` without one. The control key returns
  `200`, and `/prompt` returns `404`; the Panel health/status returns `200` and
  the last load is `succeeded`.
- `com.nulaunchpad.comfyui-healthcheck` checks `/health`, `/v1/keys`, and
  `/v1/control/status` every 5 minutes. It warns when ComfyUI is unreachable,
  when a non-revoked key expires within 7 days, when the control key is rejected,
  and when `CF_TOKEN_EXPIRES` is within 7 days. It writes alert state only after
  a notification succeeds, so a failed `osascript` call is retried on the next
  run. Alerts go to the macOS notification center and
  `~/Library/Logs/NuLaunchPad/comfy-api-health.log`; the log rotation job keeps
  that log bounded. The live check wrote 0 bytes of alerts and left the state
  directory empty. The checker is `deploy/gateway/comfyui/healthcheck.sh`.
- The external dead-man heartbeat is live: the checker pings a Healthchecks.io
  check when the health route and the ComfyUI upstream both answer. A dead Mac,
  dead tunnel, lost network, rejected key, or unreachable ComfyUI stops the
  ping, and the hosted check emails the account address. A live test stopped
  the job and sent a failure signal; the check went down, then the job started
  again and pinged. The Mac-local checker cannot alert through the Mac itself;
  the hosted check does that.

## Security gate

No high finding may remain. A high finding includes:

- a public raw ComfyUI route;
- unauthenticated 2xx on a gateway route other than `GET /health`;
- a cross-key output or job read;
- a stored secret sent to a different origin without confirmation;
- a private/metadata target reachable from a public origin;
- an unrevokable or non-expiring client key;
- a gateway that accepts HTTP or follows redirects with credentials.

Run dependency and secret scans before release. Review the gateway key registry
and audit schema externally. Do not treat a unit test with a fake ComfyUI as a
live deployment test.
