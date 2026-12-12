# NuLaunchpad

NuLaunchpad is a Pterodactyl 2.0 extension that adds a small home-lab launchpad to the account area and a root-admin services workspace.

It is the **canonical source for the extension**. It lives at
`extensions/nulaunchpad` in the nuframe repository. The extension root is the
package root: the PHP provider, database migrations, and the SDK-native
frontend are installed and packaged from this directory. The macOS host agent
and the public edge Worker are separate components; their source is not in this
tree.

## Publishing

```bash
npm run publish -- --target oracle            # guard + package, stops before upload
npm run publish -- --target oracle --upload   # guard + package + POST to the panel
npm run publish -- --target oracle --force    # allow an explicitly intended downgrade
npm run publish -- --target oracle --upload --archive build/old.pteroext
                                              # skip packaging, send that archive as-is
```

The guard asks the target panel's own API (`GET /api/admin/extensions`) which
NuLaunchpad version it has installed and refuses when this tree's
`extension.json` version is older, so a stale checkout cannot roll a panel back
(the guard compares the panel's reported version with this tree's `extension.json`). It also refuses when
the panel cannot be inspected at all, when what it reports is not a version the
gate can order (an unreadable version fails closed rather than counting as "not
older"), and when a request to it goes unanswered for 30 s. It warns when the
versions are equal, because that publish is a reinstall.

A signed-in panel session is required, passed only in the environment, as the
whole `Cookie` header. The `XSRF-TOKEN` cookie must be included: the panel treats
a request with the session cookie as stateful and rejects the upload without
the matching CSRF token.

```bash
PANEL_ORACLE_COOKIE='pterodactyl_session=...; XSRF-TOKEN=...' npm run publish -- --target oracle
```

An API key will not do — the install route accepts a panel session only.
`--upload` posts the archive as multipart to `/api/admin/extensions` under the
`package` field, with `replace=true` so an already-installed copy is overwritten
(the panel answers 409 for a duplicate id without it); `--field` overrides the
part name for a panel build that renames it. After a successful upload it
re-reads the panel and fails unless the reported version is the one just sent, so
"accepted" is not mistaken for "installed". `--archive <path>` sends an existing
archive instead of running `npm run package`, which is how the upload path is
tested and how a retry avoids rebuilding. Uploading by hand in the browser still
bypasses this guard.

## Drift check

```bash
npm run drift    # read-only; deploys nothing
```

Compares this tree with what is actually installed: each panel's NuLaunchpad
version and served `client.js`/chunk set against `dist/`, and the deployed edge
Worker against a local `wrangler deploy --dry-run` bundle. Exit code is 1 on any
mismatch, 0 when everything matches or is unknown.

- The local panel's version comes from its own `extension.json` on disk
  (`PANEL_LOCAL_EXTENSIONS_DIR` overrides the default under `.local/`).
- A remote panel only exposes versions on `/panel/extensions`, which needs a
  session: set `PANEL_ORACLE_COOKIE` (or `PANEL_LOCAL_COOKIE`) to read it,
  otherwise the version reports as unknown while the asset check still runs.
- The edge check needs `CLOUDFLARE_API_TOKEN`/`CF_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID`.

## Repository layout

`src/client/` holds the React client and `vite.config.ts` builds it into `dist/`.
`npm run build` (and so `npm run package`) compiles the client from source. If
the sources or config are removed, the build checks the prebuilt `dist/client.js`
instead of failing on an app-style entry lookup.

```text
src/                 PHP provider, models, controllers, services
src/client/          React client source (built into dist/)
routes/              Panel client and admin routes
database/            Extension migrations
tests/               Docs, publish, package and framework-free PHP tests
deploy/gateway/      Tracked ComfyUI Go gateway source, tests, and deployment examples
deploy/llm/          Tracked LiteLLM and LM Studio launch files
deploy/macos/        Host keep-awake thermal guard and LaunchAgent
docs/                Gateway decisions and deployment/verification plans
types/               Local Panel SDK ambient contract for typechecking
dist/                Built native frontend (ignored)
```

The macOS host agent and the public edge Worker are separate components. Their
source is not in this tree.

It is deliberately narrow in what it can change:

- **Read-only** for catalog links, health checks, Pterodactyl state, and resource usage.
- **Explicit writes only** for `start` and `stop` power signals on existing Pterodactyl servers, or `start`/`stop` of allowlisted per-user macOS LaunchAgents through the optional host agent.
- No server creation/deletion, deployment, console commands, file changes, backups, orchestration, or host metrics. The host agent cannot create plists, run arbitrary commands, deploy service code, or change public routing.
- The native dashboard card is a shortcut and compact quick-link strip, not a second full dashboard.

## Screens

| Screen | Path | Access | Purpose |
| --- | --- | --- | --- |
| Native dashboard section | `dashboard.after` slot | Signed-in users | Compact shortcuts |
| Launchpad | `/account/launchpad` | Signed-in users | Grouped service overview |
| Launchpad service | `/account/launchpad/$service` | Signed-in users | One viewer-facing service |
| Launchpad services | `/panel/launchpad-links` | Root administrators | Services list and management entry point |
| Launchpad service workspace | `/panel/launchpad-links/$service` | Root administrators | Overview, Gateway, Models, Access, Connect, and a hidden-entry Preview tab |
| Add/edit Launchpad service | `/panel/launchpad-service/$service` | Root administrators | Full-page form; `$service` is `new` or an ID |

Only the Launchpad and Launchpad services screens have sidebar navigation entries. Service pages and the add/edit form are routable but hidden from the sidebar.

The account screen groups curated external links, Pterodactyl servers, and host-agent services, shows HTTP health, and displays Pterodactyl CPU/memory/disk/uptime. Pterodactyl Start/Stop controls appear when the signed-in user has `control.start` or `control.stop`. LaunchAgent controls appear only for root administrators when host-agent control is enabled and the agent advertises the action. Start and Stop remain visible with a disabled reason when the current state or an unresolved operation prevents an action.

The normal Panel dashboard gets a compact **Launchpad** card in its `dashboard.after` slot. It shows up to four visible shortcuts and links straight to the full Launchpad; root administrators also get a direct Manage link. The card keeps the shortcut visible when no services are configured.

Power controls use a confirmation dialog and the signed-in user's Panel session through the SDK `http` client. There is no service-account key. The Panel enforces permissions again and records the action in its activity log.

## Catalog model

Catalog rows live in `ext_nulaunchpad_services`:

- `link`: label, URL, optional public application API base URL, per-entry API authentication mode, and an optional encrypted API key, plus optional icon/group/sort order, optional health URL and expected HTTP status.
- `pterodactyl`: label/icon and a server UUID. The URL and health are derived from the Panel server.
- `agent`: label/icon and an `agent_service_id` discovered from the private host agent. The agent mapping is unique, requires `agent_enabled`, and has no power fields. Advertised `health`, `start`, and `stop` actions come from the agent allowlist; the browser never receives the agent URL, label, plist path, or key. For root administrators, an optional application API base URL can be attached to expose copyable endpoints: LiteLLM/OpenAI-compatible paths for other agent services, or gateway control/job paths for a `comfyui` entry. It is not returned to a signed-in viewer, is not the private agent URL, and must not contain credentials or a query string. Each entry also has an API authentication mode. Setting it to **Gateway bearer key** stores one encrypted control key and sends it to the tracked gateway; setting it to **Cloudflare Access + Caddy Basic** adds the `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers plus Caddy Basic authentication to a direct origin; setting it to **LiteLLM Bearer key** instead shows `Authorization: Bearer <LiteLLM virtual key>` with a `LITELLM_API_KEY` environment line and no Access or Basic headers. The LiteLLM entry points at the public edge hostname (`https://llm-api.bkmcoding.com/v1`) and uses the Bearer mode. An endpoint that really is behind both Cloudflare Access and a Caddy `basic_auth` layer, such as a ComfyUI origin configured that way, still uses the Cloudflare Access + Caddy Basic mode. No hostname is special-cased. Entries left on the default endpoint-specific mode show generic guidance without assuming an auth scheme. The Panel's own Cloudflare Access and Caddy Basic credentials are stored encrypted on the ComfyUI service; the copy examples use placeholders. Client-side access keys remain separate. The credential layers and what each `401`/`403` means are documented under [Public gateway credentials](#public-gateway-credentials).

The optional API key is stored as ciphertext using the Panel's `APP_KEY`; the database never stores the plaintext. The admin API exposes only `api_key_set` and the fixed mask `••••••••`, never the raw key after saving. Leaving the key field blank while editing keeps the stored key; **Remove stored API key** deletes it. The key is used only by the server-side read-only LiteLLM gateway request (`GET /v1/models`) for an agent entry mapped to `litellm`; it is never sent to the browser, logged, or used for provisioning or power actions. Access-key management uses a separate, scoped LiteLLM management credential from the extension settings; it is never reused as a client key or exposed through this API.

Regular users see all visible external links, but only Pterodactyl entries for servers they can access as owner, subuser, or root administrator. Unavailable/server-deleted entries are filtered out by the backend.

Every card opens a dedicated service page instead of an overloaded dialog. The account page shows sanitized metadata, the latest health result, Pterodactyl resource state, host-agent state and operation information, and, for root administrators only, the copyable connection block when an application API base URL exists. A signed-in viewer does not receive the connection block or its origin; the public Launchpad never requests admin-only gateway, model, or access-key data. A missing, hidden, deleted, or inaccessible service renders a clear not-found page with a back link.

Root administrators manage entries from **Launchpad services**, a full-width list with Add, Open, Edit, and Delete actions. Real link and agent health results show their relative last-checked age and whether the result came from NuLaunchpad or the host agent's last report. Delete remains a confirmation dialog; when active keys would block removal, the dialog lists the blocking LiteLLM or access-key counts and links to the service's Access tab. The service workspace uses deep-linkable tabs (`?tab=overview`, `gateway`, `models`, `access`, `connect`, or `preview`); unavailable tabs fall back to Overview, and only the active tab's queries run. The **Overview** tab shows metadata, health, the masked API key when stored, server resources or host-agent controls, and the same confirmed Start/Stop controls as the Launchpad. **Gateway** shows LiteLLM readiness, aliases, the alias-to-upstream map, and the root-only Admin UI link. **Models** shows the LM Studio inventory and routing coverage, or the ComfyUI server memory, queue, and Load/Unload controls. **Access** manages LiteLLM keys, Cloudflare Access keys for a direct ComfyUI origin, or gateway client keys in `gateway_bearer` mode. **Connect** is root-admin only and shows the copyable endpoint examples. Hidden entries also get a root-admin-only **Preview** tab that renders the viewer-facing service page with a clear admin-preview banner; previewing does not change visibility or add the entry to the account Launchpad. The public Launchpad never receives admin data or either access-key section.

The add/edit form is a separate full page with Basics, Target, Presentation, Health, and API handoff sections, including the per-service ComfyUI credentials and private-target opt-in, and a sticky action bar. Saving returns to the saved service's workspace; validation and one-time secret reveal behavior are unchanged. If a type or host-agent mapping change would be blocked by active keys, the sticky action bar shows the blocking counts and a link to revoke them before saving.

## LiteLLM details

The LiteLLM gateway section is available only in the root-admin service workspace for an `agent` entry whose `agent_service_id` is `litellm`. Its gateway summary is read-only: it does not create services, send chat requests, or change process start/stop behavior. The separate **Access keys** section can create and revoke LiteLLM virtual keys as described below.

- The server calls the configured `litellm_base_url` at `/v1/models` with the decrypted stored key as a Bearer token; that call decides gateway readiness. The model names it lists come from LiteLLM's management API (`/model/info`, via `litellm_management_key`), which reports every name LiteLLM routes: the config aliases clients ask for (`local-llm`) and any passthrough model ids. Without that setting it falls back to the `/v1/models` ids, which a wildcard deployment reports as upstream ids only.
- LiteLLM's unauthenticated `/health/readiness` and `/ui` routes are not called server-side. The Admin UI link is returned as a browser-only URL to root administrators; the stored key is never included in it.
- A 2xx model list with usable IDs is `up`; 401/403, 404/405, 429, redirects, and other 4xx responses are `degraded`; 5xx responses are `down`; transport, DNS, timeout, TLS, and malformed-response failures are `unknown`. A missing or unreadable stored key is `unknown` and no outbound request is made.
- When a base URL and stored key are present, opening the Gateway tab performs one authenticated read-only request. The **Refresh** action in the section header repeats that same request without leaving the page, so readiness and model aliases can be rechecked on demand. A failed recheck keeps the previous result visible alongside the failure and its original check time. Responses are private and `no-store`; no model data or key is cached server-side.
- The base URL must be an HTTP(S) origin with no path, credentials, query, or fragment. The resolved address is pinned for the request; unspecified, link-local, multicast, and broadcast addresses are rejected. Private/LAN targets are allowed because the default local LiteLLM listener is private, but the setting is administrator-controlled.
- The default base `http://host.docker.internal:4000` is reachable from the local nuframe Panel container. A remote Panel must use an origin it can actually reach. The default Admin UI link `http://127.0.0.1:4000/ui` is opened by the administrator's browser, not by the Panel.
- The LM Studio model inventory is read server-side. When `agent_lmstudio_service_id` is set the Panel calls the signed host agent, whose `models` action reads only the configured `/api/v0/models` path; otherwise the Panel calls `lmstudio_base_url` directly. The agent sends no credential, so LM Studio's server must stay unauthenticated. Only `id`, `type`, `state`, and `quantization` reach the browser. The Models tab also cross-checks the inventory against LiteLLM's alias-to-upstream map, separating downloaded-and-routed models from downloaded models with no route and routes whose upstream model is not downloaded. Downloaded embedding models without a route are listed in the inventory but excluded from the gap count, since they are often used directly by local apps. Routes to other providers, such as TTS or cloud models, appear as informational entries rather than missing local files.

### Local smoke test

`npm run test:llm` checks the live stack layer by layer: LM Studio has a model, LiteLLM readiness is 200, the `local-llm` alias is published, and, when `LITELLM_KEY` and the Access token in `EDGE_ENV_FILE` are set, the public edge answers `/v1/models` and a chat request. It skips the layers that need credentials. It does not change the stack.

## Public gateway credentials

`https://llm.bkmcoding.com/v1` is published through the `nulaunchpad-llm` Cloudflare
Tunnel and gated by Cloudflare Access. The tunnel points at LiteLLM on the Mac
(`127.0.0.1:4000`) with no Caddy hop in this path, so a request carries two
independent credentials:

| Layer | Credential | Headers |
| --- | --- | --- |
| Cloudflare Access | Access service token | `CF-Access-Client-Id: <token id>.access` and `CF-Access-Client-Secret: <token secret>` |
| LiteLLM | LiteLLM virtual key (`sk-...`) | `Authorization: Bearer <key>` |

Neither credential replaces the other, and NuLaunchpad stores neither: it shows a
minted key once, and the Access service token lives in Zero Trust.

```bash
read -rsp 'CF-Access-Client-Id: '     CF_ACCESS_CLIENT_ID; echo
read -rsp 'CF-Access-Client-Secret: ' CF_ACCESS_CLIENT_SECRET; echo
read -rsp 'LiteLLM key: '             LITELLM_KEY; echo

curl -sS https://llm.bkmcoding.com/v1/models \
  -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" \
  -H "Authorization: Bearer $LITELLM_KEY"
```

- The service token is created in **Zero Trust → Access → Service Auth** and must be listed in a **Service Auth** policy on the gateway's Access application. An identity policy (email, SSO, one-time PIN) does not admit service tokens, and the client ID must be sent with its `.access` suffix.
- The LiteLLM key is what **Access keys** mints for the LiteLLM service, or any virtual key from the LiteLLM UI. Its model allowlist, budget, expiry and rate limits apply to every request.
- `https://llm-api.bkmcoding.com/v1` is the key-only edge hostname for clients that can only set a base URL and an API key. It accepts the LiteLLM key as `Authorization: Bearer` and adds the Access service token itself, so one key works on both hostnames. The edge Worker source is not tracked in this extension tree.

### Reading a rejection

| Response | Layer that rejected the request | Meaning |
| --- | --- | --- |
| `403` with `cf-access-domain` / `cf-access-aud` response headers | Cloudflare Access | The service token is missing, invalid or expired, or no Service Auth policy on this application allows it. |
| `403` with an HTML body and no `cf-access-*` headers | Cloudflare edge | A WAF or firewall rule blocked the request before the Access application. |
| `401` with `token_not_found_in_db`, or `Invalid API key provided` | LiteLLM | Access passed; the key is unknown, revoked or expired. |
| `401` with `LiteLLM Virtual Key expected ... expected to start with 'sk-'` | LiteLLM | A non-Bearer or malformed `Authorization` reached LiteLLM, such as a `Basic` header. |
| `401` with `missing_api_key` | Edge Worker | Only the `llm-api` hostname does this: no Bearer header was sent. |
| `403` with a JSON body | LiteLLM | Access passed and LiteLLM refused the request. |
| `404` | Gateway routing | The path is not published. |
| `429` | LiteLLM | The key's rate limit or budget was reached. |

`/health` is LiteLLM's own route and needs a key too, so the isolation step is:
a `403` carrying `cf-access-*` headers means Access is the blocker, while a `401`
with a JSON body means Access passed and the key is the problem.

> **Caddy is not in this path.** The `cloudflare_access_caddy_basic` auth mode and
> its copy examples remain available for an endpoint that really is behind both
> Cloudflare Access and a Caddy `basic_auth` layer, but the LiteLLM gateway is not
> one: it accepts a Bearer LiteLLM key directly, which is why the LiteLLM entry
> uses the **LiteLLM Bearer key** mode.

## LiteLLM access keys

The **Access keys** section appears only on the root-admin service page's Access tab for the mapped LiteLLM agent entry. It lists keys recorded by NuLaunchpad, creates keys with a model allowlist and optional expiry and budget, reveals the plaintext secret exactly once, and revokes keys after confirmation. The model list labels every name: a **config alias** such as `local-llm` is the name a client such as Open WebUI sends, while a **passthrough id** such as `qwen/qwen3.8-27b` is the upstream model name itself. Both are accepted, but an alias survives an upstream rename. Existing keys are never revealed. Rotation is create-new then revoke-old; editing a key is not supported.

These are LiteLLM virtual keys (`llm_api` type): they authenticate LiteLLM itself. They work against the LiteLLM base, the tailnet proxy, and the public edge hostname (`https://llm-api.bkmcoding.com/v1`), where the edge Worker adds the Cloudflare Access service token for the caller. The origin hostname `llm.bkmcoding.com` still rejects a key sent without that Access service token, so hand clients the edge hostname. A client must also send a `model` the key allows: `GET /v1/models` with that key lists exactly those names, and anything else is refused with `403 key_model_access_denied` after Access has already passed. Creating a key needs `litellm_management_key`; without it the section shows its setup state and creation returns `model_list_unavailable`. The service's stored LiteLLM key only feeds the gateway's own `/v1/models` probe.

- Add a dedicated LiteLLM management key in the extension setting `litellm_management_key`. A **Management**-type key owned by a `proxy_admin` user is the supported setup: it receives LiteLLM's management route set, which is sufficient for `/key/list`, `/key/generate`, `/key/delete`, and the read-only `/model/info` map shown on the Gateway tab. LiteLLM's Admin UI has no per-key `allowed_routes` field; where per-key narrowing is available through the API, it can be used, but it is optional. Do not use the LiteLLM master key. The value is encrypted at rest and is never returned to the browser.
- To create the key, open the LiteLLM Admin UI, create or select a `proxy_admin` user, then use **Virtual Keys → Create New Key** and choose the **Management** key type. Save the key as `litellm_management_key` in **NuLaunchpad Settings** (Admin → Extensions → NuLaunchpad → Settings). The Access keys section shows these steps in-app when the credential is missing, rejected, or insufficient.
- When the management credential is missing, rejected, or lacks key-management permission, Access keys shows a setup state with those exact steps instead of a generic failure. A valid Management key is accepted even though it has more management routes than NuLaunchpad calls.

### Management key: broader fallback or scoped API recipe

LiteLLM's Admin UI does not expose per-key `allowed_routes`. Both of these are supported:

1. **Management key (easiest):** create a key owned by a `proxy_admin` user and choose the **Management** key type. This receives LiteLLM's full management route set, including `/key/list`, `/key/generate`, `/key/delete`, and `/model/info`. NuLaunchpad accepts this broader key as the documented fallback.
2. **Scoped key via API:** create a temporary Management key, then use it to mint a key with explicit routes. Do not send `key_type: management` in this request because LiteLLM replaces `allowed_routes` with its full management preset.

```bash
curl -sS "$LITELLM_URL/key/generate" \
  -H "Authorization: Bearer $LITELLM_TEMP_MANAGEMENT_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "key_alias": "nulaunchpad-management",
    "user_id": "<proxy_admin_user_id>",
    "allowed_routes": ["/key/list", "/key/generate", "/key/delete", "/model/info"]
  }'
```

The response contains the new key once. Save it as `litellm_management_key`, then revoke the temporary Management key. The `user_id` must belong to a `proxy_admin` user; an admin-created key with no owner inherits no management permissions.
- Keys are created with aliases prefixed `nulaunchpad-<service-id>-<label>-<random>` and use LiteLLM's `llm_api` key type, so they are limited to LLM API routes. Only rows with that service prefix and matching local index row can be listed or revoked through NuLaunchpad. The diagnostic key used by the gateway summary is separate and is not revocable from this UI.
- The admin-only local index `ext_nulaunchpad_litellm_keys` records the alias, label, model scope, duration, expiry, budget, creator, and revocation time. It never stores plaintext keys or key hashes used for authentication. LiteLLM remains the authority for the actual key; the index provides ownership and audit history if the remote list is unavailable.
- The management credential is preflighted when the Access tab opens. Missing credentials, rejected permissions, and LiteLLM deployments without database-backed key management produce an explicit setup or unavailable state instead of a generic failure.
- Key responses are private and `no-store`. Plaintext is returned only in the successful create response and is not included in list responses, activity text, logs, or error messages.
- The create request validates that every selected model is currently advertised by the configured gateway; this requires the diagnostic key stored for the service. Missing or unreadable diagnostic credentials therefore block model-scoped key creation even if the management key is valid.
- Removing a service, or changing its `kind` or `agent_service_id`, is refused with a 409 `active_litellm_keys` while it has active managed keys. Delete confirmations and mapping changes show the blocking key count before submission, and the editor's error state still shows **Revoke access keys first** if the server rejects the change. Open the service page's Access tab, revoke the managed keys, then retry. Label-only and other non-mapping edits remain allowed. Once every key is revoked, mapping changes and deletion are allowed; revoked-key history is removed with the service.
- A forced service restore is refused for the same reason while any managed access key is active: replacing rows would delete their local tracking and leave remote keys unmanageable. Revoke the keys before restoring.

The outbound management requests use the same SSRF policy as the read-only gateway probe: HTTP(S) origin only, no credentials in the URL, DNS result pinned with `CURLOPT_RESOLVE`, redirects rejected, short timeouts, and a 2 MiB response cap. The larger cap accommodates LiteLLM's full `/model/info` deployment entries while still bounding the response.

## ComfyUI gateway and access keys

The tracked gateway in `deploy/gateway/comfyui` is the public client path. In **Gateway bearer key** mode, the service stores the gateway origin and one encrypted control key with `control,keys:manage` scope. Status, load, unload, and preset preflight go through `/v1/control/*`. The **Access** tab creates and revokes gateway client keys with scope `generate`, finite expiry, rate, concurrency, and job budget; the token is shown once. No raw `/prompt`, `/upload`, `/history`, `/view`, or `/free` route is exposed. See [the gateway README](deploy/gateway/comfyui/README.md).

The generic **Cloudflare Access keys** section is available only for a direct origin whose API authentication mode is **Cloudflare Access + Caddy Basic**. It provisions a Cloudflare Access service token and a dedicated non-identity policy on the configured ComfyUI Access application, lists the local ownership record, reveals the client ID and client secret exactly once, revokes the service token after confirmation, and removes its policy as best-effort cleanup. The LiteLLM flow above is unchanged.

- Key creation requires the service's API authentication mode to be **Cloudflare Access + Caddy Basic**. If the mode differs, the section explains the requirement and disables **Create key**, while existing keys remain listed and revocable. The server rejects create requests with `access_auth_mode_required` (422).
- Open **Admin → Extensions → NuLaunchpad → Settings** and save `cloudflare_api_token`, `cloudflare_account_id`, and `cloudflare_access_app_id`. The API token needs **Access: Apps and Policies: Edit** and **Access: Service Tokens: Edit** for the account that owns the ComfyUI application. The token is encrypted at rest and is never returned to the browser. The `PATCH /api/admin/extensions/nulaunchpad/settings` API remains available for automation.
- The application ID is the Cloudflare Access application for a legacy direct ComfyUI origin, not the zone or tunnel ID. This section is only for a service in **Cloudflare Access + Caddy Basic** mode; gateway services use gateway keys. Do not create a public raw ComfyUI hostname for the gateway path.
- Each key creates one service token named `nulaunchpad-<service-id>-<label>-<random>` and one app policy with decision `non_identity` and an `include` rule for that token. Deleting the token revokes access; the dedicated policy is removed afterward as best-effort cleanup, so a policy-cleanup failure does not fail the revocation.
- The client receives `CF-Access-Client-Id` and `CF-Access-Client-Secret`. If that origin also enforces a Caddy Basic layer, save its user and password on the ComfyUI service. They are encrypted at rest and never returned; they are separate from the per-client Access key.
- The admin-only local index `ext_nulaunchpad_access_keys` records the service, provider, Cloudflare account ID, Access application ID, external token ID, policy ID, non-secret client ID, label, expiry, creator, and revocation time. It never stores the client secret or the Cloudflare API token.
- Revocation always uses the account and application recorded when the key was created, so changing `cloudflare_account_id` or `cloudflare_access_app_id` does not redirect a revoke to a different application. The service token is deleted first, then its policy is removed as best-effort cleanup. If Cloudflare does not find the token in the recorded account, the key stays active and the request fails with `access_key_not_found` (409) instead of claiming it was revoked.
- Responses are private and `no-store`. The client secret appears only in the successful create response and is never included in list responses, activity text, logs, or error messages.
- Every key has a finite expiry: 1 day (`24h`), 7 days (`168h`), 30 days (`720h`), 90 days (`2160h`), or 1 year (`8760h`). The API rejects a missing or unsupported expiry; there is no never-expires option.
- A key whose expiry has passed is shown as **Expired**, not **Active**, and remains revocable. Expiry does not remove the Cloudflare token, policy, or local ownership row, so expired keys still count as active for the `active_access_keys` mapping, deletion, and forced-restore guards until they are revoked. This is deliberate: the remote objects still exist and the local row is what lets NuLaunchpad revoke them.
- Removing a service, or changing its `kind` or `agent_service_id`, is refused with a 409 `active_access_keys` while it has unrevoked generic access keys, including expired keys. Delete confirmations and mapping changes show the blocking count (and note that expired keys still block) before submission; revoke them on the service page's Access tab first. A forced restore is refused with the same code while any generic key is unrevoked.
- The Cloudflare API requests use HTTPS only to `api.cloudflare.com`, pin the resolved IPv4 address with `CURLOPT_RESOLVE`, reject redirects, use a 4-second timeout, and cap the response at 64 KiB.
- The root-admin Connect tab includes either a **ComfyUI gateway access** block or a direct **ComfyUI API access** block. Gateway mode lists the control status/load/unload/preflight routes and the job API, and states that raw routes are absent. Direct mode lists the configured base URL, `/upload/image`, `/prompt`, and the `/ws` WebSocket URL, plus placeholder Access/Basic headers when that auth mode is selected. Neither block renders a stored secret. A signed-in viewer does not receive the origin or this block. If no application API base URL is configured, the admin Overview tab shows the existing setup hint instead.

## ComfyUI models

The **Models** tab is also available on a root-admin `agent` entry mapped to `comfyui`. It shows the server state, RAM and VRAM, the queue, the last action NuLaunchpad recorded, and three load targets. Load and Unload are refused while ComfyUI has a running or waiting job, so a draw is never interrupted.

- ComfyUI has no load-model endpoint and does not report which weights it holds. A load queues a one-step 64 px warm-up draw, the same approach tibblesbotbig uses: every loader runs, ComfyUI keeps the weights, and the picture is discarded. The Panel returns `202` at once and follows `GET /history/{prompt_id}` on later refreshes, so no PHP request waits for a cold load.
- The targets are **Qwen-Image 2.1 Lightning** (`qwen_image_2.1_bf16.safetensors` with `qwen3vl_8b_bf16.safetensors`, `qwen_image_2.1_vae_bf16.safetensors`, and `qwen21_lightning_v2rl_4step_lora.safetensors`), **FLUX.2 Klein** (`flux-2-klein-4b.safetensors`, `qwen_3_4b.safetensors`, `flux2-vae.safetensors`), and one installed checkpoint chosen from `/object_info/CheckpointLoaderSimple`. The graphs are fixed: no request supplies a node, class, or file name.
- Before a load is queued, the Panel checks each fixed preset file against ComfyUI's `UNETLoader`, `CLIPLoader`, `VAELoader`, and `LoraLoaderModelOnly` lists. A missing file stops the load, and the error names it.
- **Unload** sends `POST /free` with `unload_models` and `free_memory`. ComfyUI applies the flag on its queue thread, so the tab labels the result **requested** and reads the memory again on its next refresh instead of holding the request open.
- **Dismiss note** clears a pending load note from the tab without contacting ComfyUI. It records **outcome unknown** with a message that says ComfyUI was not asked to stop. A note whose start time cannot be read is treated as a lost load, so it cannot hold the tab for days.
- The last action is the Panel's own note. ComfyUI can load a model for a draw at any time, so the line is not a guarantee of what ComfyUI holds.
- Each Load, Unload, or Dismiss writes a private row in `ext_nulaunchpad_comfyui_events` with the actor, service, action, preset or checkpoint, HTTP status, and error code. The row never contains a stored Access or Basic secret.
- The Panel needs a route to each ComfyUI service. Set the **ComfyUI origin** in that service's entry; the origin is that service's application API base URL. The old global `comfyui_base_url` setting is no longer read, so move its value to each ComfyUI service. If that origin is behind Cloudflare Access, save the service token client ID and secret on that service, then allow it in a **Service Auth** policy on the ComfyUI application. If the origin also has a Caddy `basic_auth` layer, save that user and password on the same service. These values are encrypted at rest; the admin API returns only whether each secret is set.
- Changing a ComfyUI origin while that service has stored Access or Basic credentials requires an explicit confirmation. Without it the API returns `409 origin_change_confirmation_required`, so a stolen admin session cannot silently redirect a stored secret to another host.
- Panel requests are HTTP(S) origin only, pin the resolved IPv4 address with `CURLOPT_RESOLVE`, reject redirects, use a 5-second timeout, and cap the response at 2 MiB. Access and Basic headers are sent only when both halves of a pair are set and the service uses the **Cloudflare Access + Caddy Basic** auth mode. Unspecified, link-local, multicast, broadcast, and metadata addresses are refused. Private, loopback, and CGNAT targets are refused unless the per-service private-target option is enabled. HTTP is refused for a public origin and for any origin with credentials; a private HTTP target is allowed only with the option and no credentials. Public origins are limited to ports 443, 80, and 8190.
- Other devices do not call these Panel routes. In gateway mode, give each client its own gateway bearer key on the **Access** tab and send it to the gateway as `Authorization: Bearer`; the client sends only a template ID and typed inputs. Direct mode is for a local, admin-controlled device only: set `COMFYUI_URL`, `COMFYUI_CF_ACCESS_CLIENT_ID`, `COMFYUI_CF_ACCESS_CLIENT_SECRET`, and, when the origin needs it, `COMFYUI_BASIC_USER` and `COMFYUI_BASIC_PASSWORD` on that device. It is not a consumer, tunnel, or relay path; do not give remote clients a raw ComfyUI URL or direct-origin credentials, and do not forward any tracked tunnel or relay to `8188`. Recreate its container after changing the environment. A LiteLLM virtual key authenticates LiteLLM only; it does not authenticate ComfyUI, and a ComfyUI key does not authenticate LiteLLM.

The gateway is deployed on the Mac at `127.0.0.1:8190`, behind the `nulaunchpad-comfyui` Cloudflare Tunnel at `comfy-api.bkmcoding.com`. A local smoke and a public canary on 2026-12-11 returned `401` without a key, `200` with a control key, and `404` for raw routes. The canary generated a 512×512 image; another key got `404` for the job and output; a DNS rollback removed and restored the public record. The edge rate rule allows 200 requests per 10 seconds per IP, then blocks for 10 seconds. The gateway's own rate, concurrency, and budget limits are active. The host agent exposes a health-only `comfyui` service. The Panel maps a `ComfyUI` service to `https://comfy-api.bkmcoding.com` with a gateway bearer control key. Its health check returned `up`; its status returned `reachable` with queue `0/0`; a checkpoint load returned `202` and finished `succeeded`. Keep ComfyUI on a private interface, do not publish port 8188, and do not put ComfyUI-Manager on a public path. The tracked decisions, deployment guide, and verification gates are in [the ADR](docs/comfyui-gateway-adr.md), [the deployment guide](docs/gateway-deployment.md), and [the verification guide](docs/gateway-verification-plan.md).

## Health checks

Health probes are backend-only. The browser never supplies an arbitrary URL.

- HTTP and HTTPS only; credentials in health URLs are rejected.
- 3-second default timeout (configurable 500–10000 ms), no redirects.
- Configured expected status, otherwise 2xx is `up`, 3xx/4xx (and 1xx) is `degraded`, and 5xx is `down`.
- Results are cached for 30 seconds by default with a 10-request pool concurrency cap.
- At most 50 visible link services are probed per refresh. Successive refreshes rotate the batch through all health-enabled links using a server-side cursor, so services beyond the first 50 are checked on later refreshes; links omitted from the current batch are returned as explicit `unknown` results, not dropped from the response.
- A server-side batch lock admits one probe pool at a time. Concurrent requests return the last completed probe results, or per-target cached results when no snapshot exists, instead of starting a duplicate pool. The probing request still observes the same refresh deadline.
- Loopback, link-local/metadata, unspecified, multicast, and reserved addresses are always blocked.
- Private/ULA targets require **both** the global `allow_private_targets` setting and the per-entry `allow_private` opt-in.
- Health probes require PHP's cURL extension and use a cURL-only transport. The resolved address is pinned with `CURLOPT_RESOLVE`, Guzzle's stream transport is disabled, and fallback probes use Guzzle's `CurlHandler`. If cURL, `CURLOPT_RESOLVE`, or `curl_exec` is unavailable, affected services are reported as `unknown` and no probe is sent.
- DNS failures, timeouts, TLS verification failures, and blocked targets are `unknown`, not `down`; connection refused, resets, and 5xx responses are `down`.
- If the HTTP pool fails or returns a partial batch, missing targets are retried individually only within a bounded fallback window: at most one probe timeout, capped at 3 seconds, and never past the refresh deadline. Targets that cannot be retried are returned individually as `unknown`, not collapsed into one result or marked `down`.
- Health refresh work is bounded by the configured frontend refresh interval minus one second, with a 20-second hard deadline; pooled request timeouts are reduced when needed to reserve the fallback window.
- The Panel runtime image includes PHP cURL. Custom deployments must provide it; the extension refuses to install without the cURL extension.
- If the Panel host cannot route to a LAN target, the result is reported as `unknown` with a diagnostic message; that is the point where a host agent would be needed.

The status list above is the contract: DNS, TLS, timeout, and blocked-target failures are `unknown`; connection refused, resets, and 5xx responses are `down`.

## Settings

Extension settings are registered by the provider and can be changed in **Admin → Extensions → NuLaunchpad → Settings**. The `PATCH /api/admin/extensions/nulaunchpad/settings` API remains available for automation using a `settings` object:

There is no global ComfyUI origin. Each ComfyUI service uses the application API base URL saved on that service.

| Setting | Default | Purpose |
| --- | --- | --- |
| `health_timeout_ms` | `3000` | Health probe timeout |
| `health_cache_seconds` | `30` | Health result cache |
| `refresh_seconds` | `30` | Frontend refresh interval |
| `allow_private_targets` | `false` | Global private-target gate |
| `litellm_base_url` | `http://host.docker.internal:4000` | Server-side LiteLLM origin for the read-only gateway |
| `litellm_admin_url` | `http://127.0.0.1:4000/ui` | Root-admin-only LiteLLM Admin UI link; opened by the browser |
| `litellm_management_key` | empty | LiteLLM Management key or scoped proxy-admin key for `/key/list`, `/key/generate`, `/key/delete`, and `/model/info`; encrypted at rest and never sent to the frontend |
| `lmstudio_base_url` | `http://host.docker.internal:1234` | Direct server-side LM Studio origin for the read-only inventory, used only when `agent_lmstudio_service_id` is empty |
| `agent_lmstudio_service_id` | empty | Host agent service ID for the signed read-only inventory. When set, the Panel reads through the agent and LM Studio can stay on `127.0.0.1` |
| `cloudflare_api_token` | empty | Cloudflare API token for ComfyUI access-key provisioning; encrypted at rest and never sent to the frontend |
| `cloudflare_account_id` | empty | Cloudflare account that owns the ComfyUI Access application |
| `cloudflare_access_app_id` | empty | Cloudflare Access application ID for the ComfyUI hostname |
| `agent_enabled` | `false` | Enable signed agent discovery, health, and operation polling |
| `agent_control_enabled` | `false` | Allow root-admin LaunchAgent start/stop |
| `agent_base_url` | empty | Private HTTPS origin, no path or credentials |
| `agent_key_id` | empty | Active HMAC key ID |
| `agent_key_secret` | empty | Base64url HMAC secret; server-side only and never sent to the frontend |
| `agent_ca_certificate` | empty | Optional readable CA bundle path; empty uses system trust |
| `agent_public_key_pin` | empty | Optional 64-character lowercase hex SPKI pin |
| `agent_timeout_ms` | `5000` | Signed agent request timeout, 1000–10000 ms |
| `agent_control_lease_ms` | `15000` | Dispatch lease, 10000–30000 ms and at least timeout + 2000 ms |
| `agent_max_response_bytes` | `65536` | Agent response cap, 1 KiB–1 MiB |

Each link entry also has its own private-target opt-in and expected-status field. A ComfyUI agent entry has the private-target opt-in for its origin. Agent entries never receive the agent URL, key ID, secret, label, plist path, or target command; the browser only sees the catalog label and the health result.

## Backend routes

Client:

- `GET /api/client/extensions/nulaunchpad/services`
- `POST /api/client/extensions/nulaunchpad/health/refresh`
- `POST /api/client/extensions/nulaunchpad/services/{service}/action` (root admin only; `{"action":"start"}` or `{"action":"stop"}`)
- `GET /api/client/extensions/nulaunchpad/operations/{publicId}` (root admin only)

Admin (root only):

- `GET /api/admin/extensions/nulaunchpad/services`
- `GET /api/admin/extensions/nulaunchpad/services/{service}/litellm` (read-only models/readiness for the mapped LiteLLM agent)
- `GET /api/admin/extensions/nulaunchpad/services/{service}/model-map` (read-only alias-to-upstream map, root-admin only, loaded separately by the Gateway and Models tabs)
- `GET /api/admin/extensions/nulaunchpad/services/{service}/lmstudio-models` (read-only LM Studio downloaded-model inventory with load state, root-admin only)
- `GET /api/admin/extensions/nulaunchpad/services/{service}/comfyui` (read-only ComfyUI state, memory, queue, installed checkpoints, and the last recorded model action, root-admin only)
- `POST /api/admin/extensions/nulaunchpad/services/{service}/comfyui/load` (queue a one-step warm-up for `{"preset":"qwen"|"klein"|"checkpoint","checkpoint":"<name>"}`; returns `202` with the pending prompt)
- `POST /api/admin/extensions/nulaunchpad/services/{service}/comfyui/unload` (ask ComfyUI to free all models; refused while the queue is not empty)
- `POST /api/admin/extensions/nulaunchpad/services/{service}/comfyui/dismiss` (clear a stuck pending note; does not contact ComfyUI)
- `GET /api/admin/extensions/nulaunchpad/services/{service}/keys` (NuLaunchpad-managed keys for the mapped LiteLLM agent)
- `POST /api/admin/extensions/nulaunchpad/services/{service}/keys` (create a model-scoped key; returns the plaintext once)
- `DELETE /api/admin/extensions/nulaunchpad/services/{service}/keys/{alias}` (revoke a managed key)
- `GET /api/admin/extensions/nulaunchpad/services/{service}/access-keys` (NuLaunchpad-managed generic access keys and provider readiness)
- `POST /api/admin/extensions/nulaunchpad/services/{service}/access-keys` (create a Cloudflare Access service token; returns the client secret once)
- `DELETE /api/admin/extensions/nulaunchpad/services/{service}/access-keys/{accessKey}` (revoke a managed access key)
- `GET /api/admin/extensions/nulaunchpad/services/{service}/gateway-keys` (gateway client-key metadata for a `gateway_bearer` ComfyUI service)
- `POST /api/admin/extensions/nulaunchpad/services/{service}/gateway-keys` (create a gateway client key; returns the token once)
- `DELETE /api/admin/extensions/nulaunchpad/services/{service}/gateway-keys/{key}` (revoke a gateway client key)
- `POST /api/admin/extensions/nulaunchpad/services`
- `POST /api/admin/extensions/nulaunchpad/services/{service}/health` (targeted read-only health for any configured service, including hidden entries)
- `PUT /api/admin/extensions/nulaunchpad/services/{service}`
- `DELETE /api/admin/extensions/nulaunchpad/services/{service}`
- `GET /api/admin/extensions/nulaunchpad/agent/runtime` (sanitized catalog runtime state and latest operation)
- `POST /api/admin/extensions/nulaunchpad/agent/discover` (read-only agent discovery)
- `POST /api/admin/extensions/nulaunchpad/operations/{publicId}/acknowledge` (acknowledge a terminal unknown)

Client routes use the Panel's client API middleware. Admin routes use its admin API middleware. Power signals go to the native `POST /api/client/servers/{uuid}/power` endpoint, not through an extension-specific bypass.

## Build and test

The frontend is an SDK-native extension with a Tailwind prefix `nlp`. It is its
own npm project with its own lockfile. Build and test with Node.js 24 or newer.

```bash
npm install
npm run typecheck
npm test
npm run test:docs
npm run test:publish
npm run test:gateway
npm run build
```

`npm run test:publish` drives the gate against a stand-in panel. Its equal-version
and `--force` cases decide just before packaging, so they run the real
`npm run package` and rebuild `nulaunchpad.pteroext` when the suite runs.

`npm run check` is the aggregate entrypoint. It runs the typecheck, frontend
tests, documentation tests, the publish gate's refusal, accept, upload and
verification paths, the gateway suite (`go test ./...`, `go vet ./...`, and the
Python contract test), and the build. The gateway is part of this path, not a
separate opt-in. `npm run check:all` adds the PHP checks and `test:go` when those
toolchains are installed; if `host-agent/` is absent, `test:go` prints a skip
for it and still runs the gateway suite. This tree has no NuLaunchpad GitHub
workflow; run the commands locally. With PHP 8.3+ and the cURL extension
available, run the PHP checks locally with:

```bash
npm run test:php
```

That command runs the five ComfyUI PHP checks: config, model service,
controller, transport, and the shared ComfyUI test. They can also be run
individually:

```bash
php tests/php/comfyui_config_test.php
php tests/php/comfyui_model_service_test.php
php tests/php/comfyui_controller_test.php
php tests/php/comfyui_transport_test.php
php tests/php/comfyui_test.php
```

The ComfyUI controller test uses request and response doubles, and the transport
test starts a loopback PHP server. None needs a Panel runtime, a live agent, or
a live ComfyUI. The Go host-agent tests are separate and are not part of the
extension archive; `npm run test:go` skips them when `host-agent/` is absent and
still runs the gateway suite.

The SDK is not installed from npm. TypeScript resolves it through the repository-local
ambient declaration file, `types/pterodactyl-sdk.d.ts`, and the
Vite build externalizes `@pterodactyl/sdk`, React, React DOM, the JSX runtime and
React Query. The built `dist/client.js` and lazy screen chunks therefore load the
Panel's own instances from its import map; they are not bundled. The local
`src/client/panel-theme.css` mirrors the SDK's `theme-tokens.css` so the prefixed
Tailwind utilities can resolve Panel tokens without the SDK package on disk.

This repository uses Tailwind 4 through `@tailwindcss/vite` and disables
inherited PostCSS processing in its Vite config. The CSS remains scoped by the
`nlp` prefix.

## Packaging

Build first, then package only runtime files:

```bash
npm run package
# builds, writes nulaunchpad.pteroext, and audits its contents
npm run test:package
# audits an already-built archive without rebuilding
npm run test:package-audit
# runs the package-content regression cases
```

The archive contains `extension.json`, `composer.json`, `routes/`, `database/`,
the PHP source under `src/Models`, `src/Http`, `src/Services` and the provider,
the built `dist/` directory, `README.md`, and `package.json`. Frontend source,
`node_modules`, tests, source maps, and local env files stay out. To install from
the repository root release directory, copy the archive to
`release/nulaunchpad.pteroext` (that directory is gitignored).

`scripts/check-package-contents.sh` runs as part of `npm run package` and again
in the Node and release CI workflows. It fails on database dumps, `.env` files,
host-agent or TOML configuration, TLS/private keys, seed/fixture/backup data,
and secret-like contents such as provider tokens or private-key blocks. JSON
service-row detection handles both compact and pretty-printed/multiline rows,
including `label` and `kind` in either order. It also rejects unsafe archive
paths and symlinks. Findings name only the offending file or category, never the
matching secret value. `npm run test:package-audit` exercises the compact,
pretty-printed, and reverse-order regression cases.

The macOS host agent is packaged separately and is never included in
`nulaunchpad.pteroext`. Its source and packaging scripts are not in this tree.

## Releases

This tree has no release workflow. To release, run `npm run check`, then
`npm run package`, and attach `nulaunchpad.pteroext` to a tag. Keep
`extension.json` and `package.json` on the same version.

After enabling the extension, the Panel runs the migration automatically. The account screen is available to signed-in users and the services workspace is available to root administrators.

## Host agent control

The optional host agent covers services the Panel host cannot reach and can start/stop **existing, allowlisted per-user LaunchAgents**. It is a separate macOS component; its source and tests are not in this tree. It exposes signed `GET /v1/host`, `GET /v1/services`, `POST /v1/services/{id}/health`, `GET /v1/services/{id}/models`, `POST /v1/services/{id}/start`, `POST /v1/services/{id}/stop`, and `GET /v1/operations/{id}`. The opt-in `models` action reads only the configured `/api/v0/models` path and returns allowlisted fields. Start/stop require a UUIDv4 `Idempotency-Key`, are limited to configured `launchd` services, and return queued operations that are persisted in `operation_file` and audited before dispatch.

Before control, the agent re-reads `launchctl print`, validates that the plist is a regular non-symlink file directly under `~/Library/LaunchAgents`, owned by the agent user, not group/world writable, and contains the configured `Label`. It never writes a plist, runs a shell, uses `sudo`, or accepts a target from a request. A running operation that is interrupted by restart becomes terminal `unknown`; it is never re-dispatched. Operations and idempotency claims are retained for at least 7 days.

The Panel side signs every request with HMAC-SHA256 contract 1.1 / wire revision 2, verifies the request-ID echo, and stores its own durable audit/operation rows in `ext_nulaunchpad_agent_actions`. Root-admin actions are gated by both agent switches, deduplicated per service, bounded by a dispatch lease and a 60-second absolute deadline, and poll the agent operation to a terminal state. Expired or ambiguous rows are recovered lazily on status or a new control request; an unresolved outcome must be acknowledged before another action.

Deployment and public exposure remain separate: the agent controls launchd lifecycle only, and neither the agent nor this extension deploys service code or changes public routes.

### Host agent unavailable

The root-admin **Launchpad services** screen shows a **Host agent unavailable** warning when the catalog contains an agent entry and the Panel cannot use the host agent. It appears when `agent_enabled` is on but `agent_base_url` is blank or is not a private HTTPS origin without a path, when the key ID or secret is missing or invalid, or when the agent is unreachable. The line below the title names the specific configuration problem.

Clear it by setting `agent_base_url` to the private HTTPS origin, such as `https://mac-mini.tailnet:9443`, entering the matching `agent_key_id` and `agent_key_secret`, and running Discover. A local Docker Panel cannot reach an agent bound only to `127.0.0.1`; bind the agent to an address the Panel can reach. If you do not run the host agent, turn `agent_enabled` off instead: agent entries then stay read-only and the screen shows a neutral disabled note rather than the warning.

## Online setup runbook

Current hosted Panel: `https://oracle.bkmcoding.com` (admin screen: `/panel/launchpad-links`). Both the Panel and the Mac must be on the same tailnet. The values below are non-secret deployment settings; the agent secret and LiteLLM key are entered in the Panel and encrypted at rest, never in this file.

| Setting | Value |
| --- | --- |
| `agent_base_url` | `https://bkmacs-macbook-pro.tail6bde1b.ts.net:9443` |
| `agent_key_id` | `nlp-local-1` |
| `agent_enabled` / `agent_control_enabled` | `true` / `true` |
| `litellm_base_url` | `https://bkmacs-macbook-pro.tail6bde1b.ts.net` |
| `litellm_admin_url` | `https://bkmacs-macbook-pro.tail6bde1b.ts.net/ui` |
| `litellm_management_key` | LiteLLM Management key or scoped proxy-admin key; enter it in Panel settings, never in this file |
| `agent_lmstudio_service_id` | `lmstudio-inventory` — reads the inventory through the signed agent; LM Studio stays bound to `127.0.0.1` |
| `cloudflare_api_token` / `cloudflare_account_id` / `cloudflare_access_app_id` | Optional ComfyUI access-key provisioning: a Cloudflare API token with Access: Apps and Policies Edit and Access: Service Tokens Edit, the account ID, and the ComfyUI Access application ID; enter the token in Panel settings, never in this file |

Set the `agent_*`, `litellm_*`, and `lmstudio_*` settings in **Admin → Extensions → NuLaunchpad → Settings**. The `PATCH /api/admin/extensions/nulaunchpad/settings` API remains available for automation with a `settings` object. Create the management key in LiteLLM with access to `/key/list`, `/key/generate`, `/key/delete`, and `/model/info`; do not use the LiteLLM master key. The private `litellm_base_url` is for the server-side gateway check; the catalog entry keeps its public `https://llm-api.bkmcoding.com/v1` base for app handoff. That is the key-only edge hostname, so an app configured from the copy block needs nothing but its LiteLLM key — no Access service token, no `.env` entries, no restart. Pointing the catalog entry at `https://llm.bkmcoding.com/v1` instead sends every app through Cloudflare Access, which no stock OpenAI client can pass.

On the Mac, with LiteLLM listening on `127.0.0.1:4000`, expose it to the tailnet:

```bash
tailscale serve --bg 4000
tailscale serve status
```

The proxy is `https://bkmacs-macbook-pro.tail6bde1b.ts.net` (tailnet only); the agent remains on `:9443`. Reload Launchpad services (agent discovery runs on load) and use **Refresh** on the service's Gateway tab.

Add a read-only LM Studio inventory entry to the host agent config. Service IDs must be unique, so use a distinct ID such as `lmstudio-inventory`: on the current Mac the launchd entry already uses `lmstudio`. The entry can be models-only — a `[services.health]` block is required only when the service also lists the `health` action. The agent calls the fixed `/api/v0/models` path over loopback and returns only `id`, `type`, `state`, and `quantization`; LM Studio stays bound to `127.0.0.1` and nothing new is exposed to the tailnet:

```toml
[[services]]
id = "lmstudio-inventory"
name = "LM Studio inventory"
kind = "http"
actions = ["models"]

[services.models]
url = "http://127.0.0.1:1234/api/v0/models"
```

To probe readiness as well, use `actions = ["health", "models"]` and add a `[services.health]` block pointing at `http://127.0.0.1:1234/v1/models`.

Restart the agent with `launchctl kickstart -k gui/$(id -u)/com.nulaunchpad.agent`. `GET /v1/host` advertises `inventory.http` once the entry is valid. Set `agent_lmstudio_service_id` to the inventory service ID (`lmstudio-inventory` above); the **LM Studio models** section then reads through the signed agent. Leave it empty to call `lmstudio_base_url` directly, which only works when the Panel can already reach LM Studio. An agent older than the Panel shows an update message rather than a transport error.

### Context length and concurrency

The tracked source for these settings is [`deploy/llm/`](deploy/llm/) — `litellm.yaml`, both launch scripts and the LaunchAgents — and `deploy/llm/install.sh` reinstalls them. The rest of this section explains the numbers.

`qwen/qwen3.8-27b` accepts 262,144 tokens, but LM Studio loads it at its 8K default and shares that window across four slots, so a panel- or client-triggered load leaves each request only a slice of it. Load it at 32K over two slots instead:

```bash
lms load qwen/qwen3.8-27b --context-length 32768 --parallel 2 --ttl 3600
```

NuLaunchpad never loads a model itself: it reads the inventory and reports load state, and LM Studio loads on demand when the first request arrives. A just-in-time load uses the model's saved per-model default, not this command, so set 32768 there too (**My Models → ⚙**). Otherwise the setting lasts only until the TTL unloads the instance, and the next request comes back at 8K with four slots.

Two slots cover a conversation plus a completion or tool call. The 32K is a single unified KV pool, so one request may still use all of it while the other slot is idle. Only 16 of the model's 64 layers keep a KV cache, at 64 KiB per token, so 32K adds roughly 2 GiB on top of the 19.4 GB of 5-bit weights.

`qwen4-35b-a3b-heretic` is the long-context alternative: a 56.8B MoE in a 30.9 GB three-bit GGUF, where only 10 of 40 layers cache, so context is cheap. `lms load ... --estimate-only` reports 30.71 GiB at 32K and 33.89 GiB at 128K with two slots, about 34 KiB per token, so 131072 is the sensible ceiling for it and still leaves room for the rest of the machine. The full 1M window extrapolates to roughly 64 GiB and does not fit here, and the two models together are 50 GB of weights, so expect LM Studio to evict one before it loads the other. LiteLLM routes it as `local-qwen4-35b` (upstream `openai/qwen4-35b-a3b-heretic`), so a key minted with that model in its allowlist reaches it; `local-llm` still maps to the 27B.

### Rotation

- **Agent key:** add a new `[[keys]]` entry in `~/Library/Application Support/NuLaunchpad/agent/config.toml` pointing to a new mode-`0600` file in `~/Library/Application Support/NuLaunchpad/agent/keys/` (unpadded base64url, no trailing newline, at least 32 decoded bytes); restart with `launchctl kickstart -k gui/$(id -u)/com.nulaunchpad.agent`. Keep the old key, update `agent_key_id`/`agent_key_secret` (the new file's contents) in the Panel, and reload Launchpad services to trigger discovery. After the new key works, remove the old entry and restart again.
- **LiteLLM key:** the current key is **All Proxy Models**, so it already includes every registered model; `local-tts` will appear automatically once the TTS upstream is registered, without editing or replacing the key. If the key is later narrowed, include both `local-llm` and `local-tts`. To rotate the key, create a new virtual key with model-list access in the admin UI at `https://bkmacs-macbook-pro.tail6bde1b.ts.net/ui`, replace the LiteLLM entry's API key in Launchpad services, save, and click **Refresh** on the service's Gateway tab. Revoke the old key after the new one shows **Up**.

### Disable

- Set `agent_control_enabled` off to remove start/stop. Set `agent_enabled` off to make agent entries read-only and show the neutral disabled note.
- Remove the Tailscale proxy with `tailscale serve reset` (this clears all Tailscale Serve config; the current setup uses only the LiteLLM proxy).
- Optional: stop the agent with `launchctl bootout gui/$(id -u)/com.nulaunchpad.agent`; re-enable it with `launchctl bootstrap gui/$(id -u) "$HOME/Library/LaunchAgents/com.nulaunchpad.agent.plist"`.
- If decommissioning rather than pausing, remove the stored API key in the LiteLLM entry and revoke the virtual key in LiteLLM.

## Public AI gateway templates

The public gateway templates are separate from the extension archive and the host agent. [`deploy/gateway/comfyui/`](deploy/gateway/comfyui/) tracks the implemented ComfyUI gateway: gateway-issued bearer keys, approved workflow templates, per-key limits, owned outputs, and no raw ComfyUI routes. Its tunnel example sends `comfy-api.bkmcoding.com` to `http://127.0.0.1:8190` and the Access-gated `comfy-bot.bkmcoding.com` to Caddy on `18082`; the live `nulaunchpad-comfyui` tunnel does the same, and ComfyUI stays on `127.0.0.1:8188` as the gateway upstream. No tracked relay or tunnel forwards to `8188`. The edge rate rule allows 200 requests per 10 seconds per IP, then blocks for 10 seconds; the gateway's own limits are active. The LiteLLM edge Worker is separate; its source is not tracked in this tree, and its client contract is under [Public gateway credentials](#public-gateway-credentials). See [the ADR](docs/comfyui-gateway-adr.md) and [the deployment plan](docs/gateway-deployment.md).

Do not enable public routing through the host agent. The agent controls local LaunchAgents only. The full provisioning, acceptance-test, key-rotation, and rollback sequence is in [docs/gateway-deployment.md](docs/gateway-deployment.md), and the concrete public-route failure matrix is in [docs/gateway-verification-plan.md](docs/gateway-verification-plan.md).

## Updating an installed extension

The Panel serves `dist/` from a hashed copy under `public/assets/extensions/nulaunchpad/`, taken when the extension is installed or enabled. Editing `dist` in place changes nothing in the browser until it is republished: run `php artisan p:extension:enable nulaunchpad` (or `php artisan p:extension:dev <path>` while developing) and reload. Confirm the served file, not just the one in `dist/`, when checking a frontend change.

Replacing the extension with `p:extension:install --replace --enable` preserves the existing extension tables and `extension_settings`, but take an explicit encrypted snapshot before an upgrade so a failed or partial replacement is recoverable. The backup includes the service rows, every row from `ext_nulaunchpad_access_keys` (account ID, application ID, external token and policy IDs, non-secret client ID, label, expiry, creator, and revocation time), and the complete NuLaunchpad settings set, including encrypted secret values, encrypted again with the Panel's `APP_KEY`; no secret or access-key client secret is printed. NuLaunchpad chooses to preserve this access-key metadata rather than refusing backups while active keys exist, so a reinstall can still revoke the remote Cloudflare tokens. The LiteLLM key table is not included; its existing flow is unchanged.

Run these commands as the Panel runtime user from the Panel checkout:

```bash
php artisan nulaunchpad:backup --path=/tmp/nulaunchpad-before-reinstall.enc
php artisan p:extension:install /path/to/nulaunchpad.pteroext --replace --enable
php artisan nulaunchpad:restore --path=/tmp/nulaunchpad-before-reinstall.enc
```

Restore is conservative: it only fills an empty service table or an empty NuLaunchpad settings set. Use `--force` only when you explicitly want the snapshot to replace current data. Access-key rows are restored with the service rows; when existing services are kept, access-key rows are left untouched. A service restore is refused with `active_litellm_keys` or `active_access_keys` while managed access keys are unrevoked (for ComfyUI, expired keys still count), because replacing service rows would orphan the remote keys; revoke them first. Backups written before access-key metadata was included have no `access_keys` section and restore with no access-key rows. The repository wrapper performs the same sequence and keeps the snapshot if installation fails:

```bash
PANEL_DIR=/var/www/pterodactyl scripts/reinstall-extension.sh /path/to/nulaunchpad.pteroext
```

## Limitations

- `p:extension:doctor` has not been run here; use it in the target Panel checkout before installing.
- Health latency is measured around the pooled request and can include time waiting for a pool slot.
- The health refresh lock requires a cache store with atomic lock support, and the rotation cursor and stale snapshot require that cache to persist between requests.
- `control.restart`, `control.kill`, console commands, file operations, backups, deployment, public routing, and system LaunchDaemons are intentionally out of scope.
- The host agent is a separate component; its tests are not in this tree. It has no live Panel-to-agent TLS test here and no mTLS/source-IP enforcement. The agent must be reachable only over loopback or a private VPN.
- The Panel control path is framework-tested only through syntax checks and framework-free client tests in this workspace; no live Panel queue worker, live HMAC control request, or real LaunchAgent has been exercised here. Recovery is lazy and does not require a queue worker, but the UI polls the status route while a browser is open.
