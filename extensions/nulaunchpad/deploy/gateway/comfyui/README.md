# ComfyUI gateway

This directory contains the tracked Go gateway for ComfyUI. It is the general
public path to ComfyUI: it accepts gateway-issued bearer keys, builds approved
workflow graphs on the server, owns job outputs, and exposes no raw ComfyUI
routes.

Read first:

- [Architecture decision](../../../docs/comfyui-gateway-adr.md)
- [Deployment guide](../../../docs/gateway-deployment.md)
- [Verification guide](../../../docs/gateway-verification-plan.md)

## Topology

```text
client
  |  HTTPS, Authorization: Bearer gwk_...
  v
comfy-api.bkmcoding.com  (Cloudflare Tunnel)
  |
  v
127.0.0.1:8190  (this Go gateway)
  |
  v
127.0.0.1:8188  (ComfyUI, loopback only)
```

The gateway ingress points at `127.0.0.1:8190`. The bot ingress points at Caddy
on `127.0.0.1:18082`, never at `8188`. ComfyUI is never a direct tunnel ingress,
port 8188 is never published, and ComfyUI-Manager is not reachable through the
gateway.

## Bot path

The Discord bot `tibblesbotbig` calls raw ComfyUI routes for `/bkmagine`, so it
does not use this gateway. `comfy-bot.bkmcoding.com` is a separate, Access-gated
host that reaches Caddy on `127.0.0.1:18082`; Caddy allows only the bot's routes
and forwards to `127.0.0.1:8188`. See
[bot-access/README.md](bot-access/README.md). The gateway's own raw routes stay
`404`.

## Layout

| Path | Purpose |
| --- | --- |
| `cmd/gateway` | Listener, key CLI, dependency wiring |
| `cmd/fakecomfy` | Fake ComfyUI used by the test suite and local verification |
| `internal/keys` | SQLite key registry; HMAC-SHA256 hashes and metadata only |
| `internal/workflows` | Server-side templates, typed inputs, warm-up presets |
| `internal/jobs` | Durable job state and per-key output storage |
| `internal/gateway` | HTTP routes, validation, limits, audit writes |
| `internal/comfy` | Bounded ComfyUI client; no redirects or private fallback |
| `internal/audit` | Append-only audit records without prompts or secrets |

## API

All routes require a bearer token unless noted.

| Method | Route | Scope |
| --- | --- | --- |
| `GET` | `/v1/control/status` | `control` |
| `POST` | `/v1/control/preflight` | `control` |
| `POST` | `/v1/control/load` | `control` |
| `POST` | `/v1/control/unload` | `control` |
| `GET` | `/v1/control/jobs/{id}` | `control` |
| `POST` | `/v1/jobs` | `generate` |
| `GET` | `/v1/jobs/{id}` | `generate`, owner only |
| `GET` | `/v1/jobs/{id}/output` | `generate`, owner only |
| `DELETE` | `/v1/jobs/{id}` | `generate`, owner only |
| `POST` | `/v1/keys` | `keys:manage` |
| `GET` | `/v1/keys` | `keys:manage` |
| `DELETE` | `/v1/keys/{id}` | `keys:manage` |
| `GET` | `/health` | none (public) |

No route for `/prompt`, `/upload`, `/history`, `/view`, `/free`, `/ws`, or
`/manager` is registered. Unregistered paths return `404`, including the raw
ComfyUI ones.

`POST /v1/jobs` takes a template ID and typed inputs:

```json
{
  "template": "image.generate",
  "inputs": {
    "prompt": "A red cube on a white table",
    "negative": "text, watermark",
    "width": 512,
    "height": 512,
    "steps": 20,
    "cfg": 7,
    "seed": 42,
    "batch": 1
  }
}
```

Unknown templates, unknown input fields, out-of-range numbers, and oversize
bodies are rejected before ComfyUI is called. Output bytes are stored outside
the ComfyUI tree and served only to the key that owns the job. A different key
gets `404`.

## Limits

- Prompt JSON: 4 MiB (`POST /v1/jobs`).
- Other requests: 8 MiB.
- Per-key request rate and active concurrency.
- Per-key total job budget (`-1` means unlimited).
- Key expiry is required and limited to 366 days.

The gateway enforces these limits itself. An edge rate rule is additional, not
a substitute.

## Build and run

Requirements: Go 1.26 or newer, SQLite through the vendored
`modernc.org/sqlite` driver, and a 32+ character key pepper.

```bash
cd deploy/gateway/comfyui
go test ./...
go vet ./...
go build -o gateway ./cmd/gateway

export COMFYUI_ORIGIN=http://127.0.0.1:8188
export GATEWAY_ALLOW_PRIVATE_ORIGIN=true
export GATEWAY_DATABASE=/var/lib/nulaunchpad-comfyui/gateway.sqlite
export GATEWAY_OUTPUT_DIR=/var/lib/nulaunchpad-comfyui/outputs
export GATEWAY_KEY_PEPPER='replace with 32+ random characters'
./gateway serve
```

`gateway.example.env` lists every setting, including TLS, private-origin opt-in,
checkpoint, retention, and timeout values. The default listener is
`127.0.0.1:8190`. The approved HTTP loopback upstream needs
`GATEWAY_ALLOW_PRIVATE_ORIGIN=true`; that flag permits only the configured
`COMFYUI_ORIGIN`, not client-selected targets. For a test-only TLS listener, set
`GATEWAY_TLS_CERT` and `GATEWAY_TLS_KEY`; production TLS normally terminates at
Cloudflare Tunnel.

Create the Panel control key and a first client key:

```bash
./gateway key create --name panel --scopes control,keys:manage --days 30 --rate 1000 --concurrency 5 --budget -1
./gateway key create --name client --scopes generate --days 30
```

The CLI prints the key ID and the bearer token once. Store only the token in the
Panel's ComfyUI service form; the gateway stores only its hash. The Panel Access
tab can create and revoke client keys through the control key. The HTTP key
route creates `generate` keys only; use the CLI for control keys.

`gateway key list` shows metadata and `gateway key revoke <id>` revokes a key.
Expired and revoked keys return `401`.

## Test with a fake ComfyUI

The Go test suite starts its own fake ComfyUI and covers:

- missing, malformed, expired, and revoked keys;
- scope enforcement;
- each size cap (4 MiB prompt, 8 MiB other);
- per-key rate and concurrency throttling;
- job budget;
- cross-key read, delete, and output denial;
- raw-route and Manager rejection;
- template input validation;
- output ownership and audit writes without secrets;
- redirect and private-origin rejection.

Run it from the extension root with `npm run test:gateway`, or directly:

```bash
cd deploy/gateway/comfyui
go test ./...
go vet ./...
```

`cmd/fakecomfy` is also useful for a local Panel check. It does not call a GPU.
The live Panel verification used this fake server to prove status, load,
unload, and preset preflight through the gateway without queueing real work.

## Panel setup

1. Run the gateway on `127.0.0.1:8190` with `COMFYUI_ORIGIN` pointing at the
   loopback ComfyUI API.
2. Create a control key with `control,keys:manage`.
3. In **Launchpad services → Edit ComfyUI**, set the origin, choose
   **Gateway bearer key**, and save the control key.
4. Open **Access** to create client keys. The Panel sends the control key as
   `Authorization: Bearer`; clients use their own `generate` key.
5. Keep ComfyUI on loopback. Do not publish 8188 or add a tunnel ingress for it.

The Panel's control key is encrypted at rest and is never returned to the
browser. An origin change needs explicit confirmation while a key or credential
is stored.

## Relay policy

No relay is tracked for ComfyUI. The tunnel forwards only to the gateway on
`127.0.0.1:8190`; ComfyUI at `127.0.0.1:8188` is the gateway's upstream only.
If a private relay is added in front of the gateway, forward it to `8190`, keep
it on a private network, and never publish `8188`. See [relay.md](relay.md).

## Secrets

Do not commit tunnel credentials, gateway keys, origin Access/Basic credentials,
or a filled `.env`. Use `gateway.example.env` only as a name list.
