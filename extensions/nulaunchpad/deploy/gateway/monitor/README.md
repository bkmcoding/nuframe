# Gateway monitor

A Cloudflare Worker that watches the public gateway from outside the Mac. It
sees an outage when the Mac, the tunnel, or the home network is down, which a
local check cannot do.

Live: `https://comfy-gateway-monitor.wab-d15.workers.dev`

## What it does

- A cron trigger runs every five minutes and calls
  `https://comfy-api.bkmcoding.com/health`. The route must return `200` with
  `{"ok":true}`.
- The local health check calls `GET /ping/<token>` after its own checks pass.
  The Worker stores that time in KV.
- One status comes from both signals. `problems` is empty when the probe passes
  and the last ping is younger than 15 minutes. Otherwise it holds
  `unreachable`, `heartbeat_stale`, or both.
- A message goes out on a change: down, then one recovery. While an outage
  lasts, the alert repeats every 60 minutes. A healthy run sends nothing.

The alert channel is pushing to an ntfy topic. See "Channel" below.

## Endpoints

| Path | Token | Purpose |
| --- | --- | --- |
| `GET /ping/<token>` | in the path | Record a heartbeat. Returns `OK`. |
| `GET /status?token=...` | query | Last ping age, last probe, last alert. |
| `GET /check?token=...` | query | Probe now and change nothing. |
| `GET /test?token=...` | query | Send one test message. |

A wrong or missing token returns `404`, so the routes are not discoverable.

## Deploy

```bash
cd extensions/nulaunchpad/deploy/gateway/monitor
npx wrangler kv namespace create MONITOR   # put the id in wrangler.toml
npx wrangler secret put ACCESS_TOKEN       # random 32 hex characters
npx wrangler secret put NTFY_TOPIC
npx wrangler secret put NTFY_USER          # optional
npx wrangler secret put NTFY_PASSWORD      # optional
npx wrangler deploy
```

`PROBE_URL`, `HEARTBEAT_TIMEOUT_SEC`, and `RE_ALERT_SEC` are plain variables in
`wrangler.toml`. Secrets never go in that file and never go in git.

After a deploy, check the live state:

```bash
curl "https://comfy-gateway-monitor.wab-d15.workers.dev/status?token=$ACCESS_TOKEN"
```

## Channel

The Worker posts to `https://ntfy.sh/<topic>` with a title, priority, and tags.
Set `NTFY_TOKEN` for a bearer token, or `NTFY_USER` and `NTFY_PASSWORD` for
basic auth.

This channel does not deliver today. Cloudflare's shared egress addresses
exhaust the ntfy.sh daily message quota, so the service answers `429`. The
monitor still records pings and probe results, but no alert leaves it. Before
you rely on an alert, connect a channel with its own credentials: a hosted
email check such as Healthchecks.io, or a webhook. A failed push does not start
the quiet window, so the next run tries again.

## Test

```bash
node --test test_monitor.mjs
```

The tests cover classification, the alert and quiet windows, recovery, token
checks, the probe contract, and the routes. They never touch the network.

## Rotate the token

Put a new value with `wrangler secret put ACCESS_TOKEN`, then update
`HEALTHCHECK_PING_URL` in
`~/Library/LaunchAgents/com.nulaunchpad.comfyui-healthcheck.plist` and reload
the job. The old URL stops working at once.
