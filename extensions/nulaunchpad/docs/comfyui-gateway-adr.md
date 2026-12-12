# ADR: ComfyUI online gateway

- Status: Accepted and implemented for Phases 2, 3, and 4; the edge rate rule is active.
- Date: 2026-12-11
- Scope: NuLaunchpad, the macOS ComfyUI host, and the public edge.

## Context

ComfyUI listens on the Mac at `127.0.0.1:8188`. The local instance is 0.47.0,
Manager is not on the public path, and no public ComfyUI hostname resolves today.
The Panel can control model load and unload through server-side PHP. Remote
clients need a public API that does not expose raw ComfyUI routes.

The older design had three problems:

1. Access and Basic credentials were global extension settings. A second
   ComfyUI service would have sent the first service's secret to its own origin.
2. The transport could reach private, loopback, and CGNAT targets, accepted HTTP
   for public origins, and did not enforce `api_auth_mode`.
3. Clients received raw ComfyUI endpoints and shared credentials. Cloudflare
   Access service tokens and a shared Caddy Basic secret were treated as the
   client API.

Phase 1 fixed the Panel-side problems. Phase 2 implements the gateway in
`deploy/gateway/comfyui`, and Phase 3 adds Panel gateway mode and key
management. This ADR records the contract those implementations follow.

## Decision

### Location

Run a small Go service on the Mac at `127.0.0.1:8190`. It talks to ComfyUI at
`127.0.0.1:8188`. A Cloudflare Tunnel publishes only the gateway as
`comfy-api.bkmcoding.com`. ComfyUI stays on loopback and is never published.
The gateway is close to the GPU, so it can enforce request sizes, outputs, and
rate limits without shipping files through a Worker.

A Cloudflare Worker with D1/KV/R2 remains a possible later edge layer. It must
keep the same API and must not become a second raw ComfyUI proxy.

### Credentials and keys

- The client credential is a gateway-issued bearer key. A key has an owner, a
  scope, an expiry, a rate/budget limit, and a revoke time.
- Scopes are `control`, `keys:manage`, and `generate`.
- The Panel stores one control key per ComfyUI service. The key is encrypted at
  rest and is never returned to the browser after saving.
- The gateway stores a hashed key registry: only a hash of each key, a key ID,
  and non-secret metadata.
- Cloudflare Access remains optional for human/admin access. It is not the
  client API credential. The bot host uses one Access service token; it is a
  separate path for `/bkmagine`, not this client API.
- Per-service Access and Caddy Basic credentials are used only by the Panel to
  reach the origin. They are not handed to clients.

### Workflows

Clients send a template ID and typed inputs. The gateway validates the input
schema, builds the graph, and queues it. The first approved template is image
generation. New templates need a schema, size limits, and tests.

No raw `/prompt`, `/upload`, `/history`, `/view`, or `/free` passthrough is
allowed. ComfyUI-Manager is not reachable through the gateway. Polling is the
only progress transport in this phase; no WebSocket route is registered.

### Public surface

The gateway hostname resolves publicly. A second, Access-gated host,
`comfy-bot.bkmcoding.com`, serves the bot's `/bkmagine` path. It is not general
client access. The gateway's public routes are:

- `GET /v1/control/status`
- `POST /v1/control/preflight`
- `POST /v1/control/load`
- `POST /v1/control/unload`
- `GET /v1/control/jobs/{id}`
- `POST /v1/jobs`
- `GET /v1/jobs/{id}`
- `GET /v1/jobs/{id}/output`
- `DELETE /v1/jobs/{id}`
- `POST /v1/keys`
- `GET /v1/keys`
- `DELETE /v1/keys/{id}`
- `GET /health` (public, no key)

The tracked tunnel example has two ingresses: `comfy-api.bkmcoding.com` to
`http://127.0.0.1:8190`, and `comfy-bot.bkmcoding.com` to Caddy on
`http://127.0.0.1:18082`. The bot host is a deliberate exception for
`/bkmagine`; Access, the Caddy method/path allowlist, and the Caddy per-client
rate limits gate it. Neither ingress targets
`8188`, and no tracked relay config names a raw ComfyUI target.
No public port 8188 is open. The gateway caps prompt JSON at 4 MiB and other
requests at 8 MiB. It applies per-key concurrency, rate, and budget limits. It
never follows redirects.

### Output retention and tenancy

- Jobs and outputs are owned by the key that created them. A different key gets
  `404`, not a permission error that confirms the job exists.
- Output is served through an authenticated gateway route, not a public
  ComfyUI `/view` URL.
- Default retention is 7 days for outputs and 30 days for audit records. The
  retention values are configuration, not hard-coded promises.
- Start with one tenant and one ComfyUI instance. Per-tenant isolation is a
  later feature and needs a separate gateway instance or a hard namespace
  boundary. A shared queue is not a tenant boundary.

### Audit

Every control and job action records the actor, key ID, service, job, action,
result, and timestamp. Secrets, raw prompts, and output bytes are never
recorded. Audit writes must not turn a completed job into an error.

## Phase 2 changes in this tree

- `deploy/gateway/comfyui` is a Go module with a SQLite key registry that stores
  only HMAC-SHA256 key hashes and non-secret metadata.
- Keys carry scopes (`control`, `keys:manage`, `generate`), expiry, per-key rate,
  concurrency, and job budget. Key creation, listing, and revocation have CLI and
  `keys:manage` HTTP routes.
- The workflow registry has one typed template, `image.generate`, with bounded
  prompt, negative, dimensions, steps, cfg, seed, and batch fields. Unknown
  templates or fields are rejected before ComfyUI sees a graph.
- Control routes cover status, preflight, load, unload, and control job lookup.
  Job routes create, poll, delete, and fetch owned outputs.
- Prompt JSON is capped at 4 MiB and other requests at 8 MiB. Per-key rate, concurrency, and budget are enforced server-side.
- Outputs are stored outside the ComfyUI tree. A key that does not own a job gets
  `404` for its state, deletion, and output.
- No raw `/prompt`, `/upload`, `/history`, `/view`, `/free`, WebSocket, or
  Manager route is registered. Unregistered paths return `404`.
- Audit rows record key ID, action, job, result, and a bounded detail. They do
  not record secrets, raw prompts, or output bytes.
- The Go tests drive a fake ComfyUI and cover auth, expiry, scope, each size cap,
  rate, concurrency, budget, cross-key denial, raw routes, template validation,
  redirects, private origins, and audit secrecy.

## Phase 1 changes in this tree

- Per-service `comfyui_access_client_id`, encrypted Access secret,
  `comfyui_basic_user`, and encrypted Basic password on
  `ext_nulaunchpad_services`.
- `ComfyUiConfig::fromService()` reads only that service. Global
  `comfyui_cf_access_*` and `comfyui_basic_*` settings are removed.
- The transport builds headers only for `cloudflare_access_caddy_basic`. It
  refuses HTTP for public origins and for any origin with credentials.
- Private, loopback, and CGNAT targets need the per-service `allow_private`
  option. Link-local/metadata, unspecified, multicast, and reserved addresses
  are always blocked. Public ports are limited to 80, 443, and 8190.
- An origin change on a service with stored credentials needs
  `confirm_origin_change`; otherwise the API returns
  `409 origin_change_confirmation_required`.
- API handoff details (`api_base_url`, `api_auth_mode`) are root-admin only.
- New Cloudflare Access keys have a finite expiry. The API rejects a missing or
  unsupported duration.
- ComfyUI actions write to `ext_nulaunchpad_comfyui_events`.
- The action lock has an owner token and a 60-second TTL; a stale owner cannot
  release a newer lock.

## Consequences

- A ComfyUI service can no longer silently inherit another service's secret or
  origin.
- A private local setup still works, but only after an explicit per-service
  opt-in.
- Remote clients use a gateway client key and approved templates, not a raw
  public ComfyUI origin or port 8188. The Discord bot is the exception: it uses
  the Access-gated bot host for `/bkmagine`, with only the bot's raw routes
  allowed.
- Gateway mode replaces the Cloudflare Access key UI with gateway key
  management. The Cloudflare Access section remains only for a service that
  explicitly uses direct `cloudflare_access_caddy_basic` mode.
- The gateway owns the key registry, workflow registry, quotas, output store,
  and audit storage. Client-side limits are not treated as enforcement.
- Edge deployment (DNS, tunnel, canary, rollback) is live at
  `comfy-api.bkmcoding.com`. The edge rate rule allows 200 requests per
  10 seconds per IP, then blocks for 10 seconds; the gateway's own limits are
  active. The local code and fake-ComfyUI verification alone did not prove the
  public deployment.

## Alternatives considered

- **Cloudflare Worker only:** good for edge scale, but output handling and GPU
  proximity are harder. Keep it as a later option with the same API.
- **Caddy/Cloudflare Access only:** hides ComfyUI but still exposes raw routes
  and shared credentials. It does not meet the client-key or output-isolation
  requirements.
- **Per-client Cloudflare Access tokens:** still exposes raw ComfyUI and makes
  rotation and scopes hard. It remains optional for admin access, not clients.

## Approval and next gate

The phase order and decisions above come from the approved plan. Phases 2, 3,
and 4 are deployed and verified on the target host. The host agent exposes a
health-only `comfyui` service, and the Panel maps a `ComfyUI` service to the
gateway. Its health, status, and load controls are verified. Do not expose port
8188 or ComfyUI-Manager at any stage.
