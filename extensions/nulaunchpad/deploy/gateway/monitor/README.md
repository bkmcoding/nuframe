# Gateway monitor

A Cloudflare Worker that watches the public gateway from outside the Mac. It
sees an outage when the Mac, the tunnel, or the home network is down.

Live: `https://comfy-gateway-monitor.wab-d15.workers.dev`

## What it does

- A cron trigger runs every five minutes and calls
  `https://comfy-api.bkmcoding.com/health`. The route must return `200` with
  `{"ok":true}`.
- The local health check can call `GET /ping/<token>` after its own checks
  pass. The Worker stores that time in KV.
- One status comes from both signals. `problems` is empty when the probe passes
  and the last ping is younger than 15 minutes. Otherwise it holds
  `unreachable`, `heartbeat_stale`, or both.

The Worker only records state and sends no messages. The live alert path is the
Healthchecks.io check that the health check pings, so a stopped heartbeat sends
an email. The live health-check plist points at that check, not at this Worker,
so the Worker's heartbeat stays stale. The probe and the status still work.

## Endpoints

| Path | Token | Purpose |
| --- | --- | --- |
| `GET /ping/<token>` | in the path | Record a heartbeat. Returns `OK`. |
| `GET /status?token=...` | query | Last ping age, last probe, and status. |
| `GET /check?token=...` | query | Probe now and change nothing. |

A wrong or missing token returns `404`, so the routes are not discoverable.

## Deploy

```bash
cd extensions/nulaunchpad/deploy/gateway/monitor
npx wrangler kv namespace create MONITOR   # put the id in wrangler.toml
npx wrangler secret put ACCESS_TOKEN       # random 32 hex characters
npx wrangler deploy
```

`PROBE_URL` and `HEARTBEAT_TIMEOUT_SEC` are plain variables in `wrangler.toml`.
Secrets never go in that file and never go in git.

After a deploy, check the live state:

```bash
curl "https://comfy-gateway-monitor.wab-d15.workers.dev/status?token=$ACCESS_TOKEN"
```

## Test

```bash
node --test test_monitor.mjs
```

The tests cover classification, the probe contract, the token checks, and the
routes. They never touch the network.

## Rotate the token

Put a new value with `wrangler secret put ACCESS_TOKEN`. If the checker points
at this Worker, also update `HEALTHCHECK_PING_URL` in
`~/Library/LaunchAgents/com.nulaunchpad.comfyui-healthcheck.plist` and reload
the job. The old URL stops working at once.
