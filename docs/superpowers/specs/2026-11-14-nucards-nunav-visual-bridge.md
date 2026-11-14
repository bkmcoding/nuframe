# NuCards ↔ NuNav Phase 1 Visual Bridge — Implementation Spec

> **Status:** implemented locally, 2026-11-14; package and browser verification complete, pending review.
>
> **Scope:** a shared, read-only server visual contract between NuCards and NuNav; a batch-loading client store; a server-side visual resolver; and an installer-manifest path for plugin icons.
>
> **Drift status:** not a verified integration. The public Drift Plugins listing confirms a plugin manager and private plugin endpoints, but not a manifest, install event, supported API, or icon metadata. Phase 1 must remain useful if Drift has no hook.

## 1. Intent and problem

NuCards currently resolves artwork in the browser from a rich card model. NuNav receives a much smaller `/api/client` server-list model: it has names, descriptions, allocations and tags, but no egg image, Docker image or invocation. It therefore renders an initial and has no way to reproduce NuCards' visual chain.

This creates two problems:

1. The two surfaces cannot show the same server icon/background without duplicating resolution logic.
2. Plugin-level icons, which need a server-side manifest and exact file identity, have no shared place to live.

Phase 1 introduces one canonical server visual payload, a client-side batch store, and a manifest reader. It does not scan JARs or depend on Drift.

## 2. Goals and non-goals

### Goals

- One server visual payload consumed by both NuCards and NuNav.
- One batched request per dashboard page, not one per card.
- Same canonical icon/background URLs on both surfaces when a visual exists.
- Installer-written plugin icons from exact hashes, without JAR scanning.
- Independent installation: NuCards-only, NuNav-only, both, or neither.
- Access enforcement on the server, using the same server access source as the panel.
- Deterministic fallbacks; no broken images, empty cards or request storms.

### Non-goals

- Reading, hashing, parsing or executing JARs.
- Scanning plugin directories.
- Installing, updating, enabling or deleting plugins.
- A Java/runtime agent.
- A player-count or plugin-analytics feature.
- Exact parity for generated seeded covers in Phase 1.
- Live cross-tab visual updates.
- Database migrations, core edits, Wings changes or private Drift API/database access.

### Anti-goals

- A per-card fetch, even one hidden behind a shared promise.
- A second artwork resolver in NuNav.
- A hard package dependency between NuCards and NuNav.
- Trusting manifest icon URLs, file paths or display names as identity.
- Falling back to filename search and calling a guessed icon verified.

## 3. Drift integration gate

Phase 1 has a blocking discovery task, but only for Drift-specific behavior.

### Confirmed public facts

- Drift Plugins v1.5 is a free Pterodactyl 2.0 extension for Minecraft: Java Edition.
- It has a plugin browser, plugin manager, admin page and private plugin endpoints.
- Its endpoints return `403` when the current egg is marked unavailable.
- It supports a listed set of plugin eggs and plugin/mod hybrids.

### Not confirmed

- A manifest file, path or schema.
- A plugin install/remove event.
- A stable or documented API.
- Hashes, project IDs, icon URLs or icon-source metadata.
- Any permission or contract for another extension to consume its data.

### Gate D0

Before any Drift-specific code is written:

1. Obtain the v1.5 `.pteroext` archive or an installed copy on the test panel.
2. Inspect it read-only:
   - `extension.json`, routes and provider;
   - PHP controllers/services/models/migrations;
   - client network calls;
   - `file_put_contents`, `Storage`, manifest/export logic;
   - event/listener/webhook registrations;
   - hash, project ID and icon fields.
3. Test one install/remove on a test server and inspect the server filesystem.
4. Record the result in the spec's implementation notes.

### Gate outcomes

| Finding | Phase 1 behavior |
|---|---|
| Documented manifest write with SHA-512 and/or project IDs | Support Drift as a manifest producer |
| Supported API/event with stable contract | Add a narrow adapter that writes/refreshes the manifest |
| Only private endpoints | Do not call them; no Drift integration |
| Only database state | Do not read it; no Drift integration |
| No hook | Generic manifest only; automatic Drift icons out of scope |

No private Drift endpoint shall become a NuCards dependency. The manifest reader is useful without Drift; Drift is one possible producer.

## 4. Architecture

```text
NuCards extension setup
    │
    ├── installs client visual store (window.__nuPanelVisualsV1)
    │
    └── ServerList
          ├── ensure(visible server UUIDs) ──► one batch GET /visuals
          └── ServerCard subscriptions
                                │
NuNav adapter ──────────────────┘
    reads the same store, ensures its current server UUIDs,
    subscribes to the same snapshot, never fetches directly
```

Server side:

```text
GET /api/client/extensions/nucards/visuals?servers[]=…
    -> access filter (accessible servers)
    -> visual resolver (settings + server + cached manifest)
    -> plugin icon resolver (cached Modrinth metadata)
    -> JSON response + ETag
```

Client side:

```text
NuCards module store
    -> per-server visual entries
    -> normalized batch scheduler
    -> in-flight deduplication
    -> in-memory TTL cache
    -> subscribers for cards and NuNav
```

### 4.1 Panel entry loading (confirmed)

The loader assumption behind the shared store is verified against the installed
Pterodactyl `v2.0.0-beta.2` panel:

- `/app/routes/base.php` sends the SPA catch-all `/{react}` to
  `IndexController@index`; both `/server/example` and
  `/server/example/console` match that fallback.
- `IndexController` returns `templates/base.core`.
- `ViewComposerServiceProvider` attaches `AssetComposer` to `*`, and
  `frontendPayload()` includes every enabled UI extension without route
  filtering.
- The live payload on a server page includes the NuCards and NuNav entries, and
  the published NuCards `client.js` responds with HTTP 200.

Consequences for this design:

- Pterodactyl loads the NuCards entry on server pages as well as the dashboard,
  so NuCards setup runs where NuNav also runs.
- The shared store must be installed from NuCards `setup`, before any view or
  screen registration branch. `ServerList` only primes it; it is never the
  installation point.
- NuNav can rely on the store being available on server pages when NuCards is
  enabled, while still treating an absent store as a supported fallback.

This closes the former open question about NuNav bundle availability.

## 5. Server-side visual resolver

### 5.1 Inputs

For each requested server:

- UUID, name, description, allocation;
- egg name, Docker image, tags, invocation;
- NuCards settings: `art`, `artByEgg`, `artSource`, `modpack`, `detectByName`;
- cached manifest entries for the server;
- cached Modrinth project metadata.

### 5.2 Resolution order

Background candidates, highest priority first:

1. `art[server UUID]`.
2. `artByEgg[game key]`.
3. `[banner: https://…]` parsed from the description.
4. Steam CDN header URL when `artSource` contains `steam` and the game has an app ID.
5. Modrinth modpack gallery when `artSource` contains `modrinth` and the target is explicit, tagged or in the bundled map.
6. No shared candidate. NuCards may append its existing generated seeded cover locally; NuNav uses its local initial/neutral fallback.

Icon:

1. Modrinth project icon from the resolved modpack target.
2. No shared icon. NuCards uses its existing glyph; NuNav uses its initial.

Plugin icons:

- Only from a validated manifest.
- Resolved through exact SHA-512 matching and/or a hash-verified project ID.
- Maximum eight returned. NuCards renders at most three plus an overflow count; NuNav Phase 1 does not render a plugin strip.

The resolver must not perform Modrinth egg/name search in Phase 1. That remains a client-only NuCards behavior until a later parity phase.

### 5.3 Identity

Return `label`, `glyph` and `gameKey` from the same game-key mapping used by the card. The server resolver and client resolver must share fixture expectations for supported games so a Paper egg becomes `minecraft`, a Rust egg becomes `rust`, and unknown eggs stay unknown.

### 5.4 URL safety

- Background URLs must be HTTPS.
- Steam URLs come from the fixed CDN builder.
- Modrinth icon/gallery URLs come from the fixed Modrinth API response and must use the expected HTTPS host.
- Never return an arbitrary manifest icon URL.
- No data URIs in the bridge payload; seeded covers remain local.

### 5.5 Revision and cache

Each server entry has an opaque `revision` derived from:

- NuCards settings revision;
- relevant server fields (description, egg/image/tags/invocation);
- resolved modpack metadata revision;
- manifest revision;
- plugin icon metadata revision.

Server-side cache may cache base visuals globally, but plugin fields must be filtered per request by the user's permissions. Do not cache a mixed-permission response as a single shared value.

### 5.6 Modpack metadata

- Resolve the modpack target from `config.modpack[uuid]`, `[modpack: …]`, or the bundled map. Do not use egg/name search in Phase 1.
- Prefer the stable project ID; fall back to the slug only when no ID exists.
- A cache/warm job fetches `GET https://api.modrinth.com/v2/project/{id-or-slug}` with a unique User-Agent, a short timeout and a server-side cache; the API reads cached metadata.
- Use `raw_icon_url` when present, otherwise `icon_url`; use the first non-GIF HTTPS gallery entry.
- Allow only the expected Modrinth CDN hosts. Skip external gallery URLs.
- Cache successes for 24 hours and failures for 10–15 minutes; a failure yields no modpack icon/gallery, never a page error.
- `detectByName` is not used by the server resolver in Phase 1; it remains client-only.

### 5.7 Request budget and warming

- The visual endpoint is cache-first. Base visuals resolve locally and must not wait on third-party services.
- Modpack and plugin metadata are read from cache. A cold miss is omitted from the response, not fetched inline once per server.
- A queued warm job fills missing Modrinth metadata after settings/manifest changes. Bound concurrency (for example, four workers) and use short timeouts.
- Phase 1 does not perform third-party lookups inline on the dashboard path. If first-load modpack art is later required, add a bounded fill behind a measured budget; do not add it by default.
- A second request after warming may include the missing modpack/plugin art. The first request must still return promptly and completely for base visuals.
- Cache keys include the manifest revision and project ID/slug so a manifest refresh cannot serve stale plugin icons.

## 6. Installer manifest

### 6.1 Location and ownership

```text
.nucards/plugins.json
```

- The manifest is written by a cooperating installer; NuCards only reads it.
- This is a NuCards-owned optional contract, not a Drift API. Drift is one possible producer.
- NuCards never creates or mutates it in Phase 1.
- The path is fixed; no client-supplied path is accepted.
- The manifest is untrusted server-owner data.

### 6.2 Schema

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-11-14T12:00:00Z",
  "generatedBy": "drift-plugins/1.5",
  "plugins": [
    {
      "file": "EssentialsX.jar",
      "sha512": "…",
      "projectId": "abcdefgh",
      "versionId": "…",
      "name": "EssentialsX",
      "source": "modrinth"
    }
  ]
}
```

Rules:

- `schemaVersion` must be `1`.
- `plugins` must be an array, maximum 100 entries.
- `file` is a basename ending in `.jar`; no path separators, `..`, null bytes or symlinks.
- `sha512` is lowercase or uppercase hex of exactly 128 characters.
- `projectId` is an optional eight-character alphanumeric Modrinth ID.
- `versionId` is optional metadata, not a trust anchor.
- `name` is display text only; never identity.
- `source` is an allowlist; Phase 1 only resolves Modrinth icons automatically.
- `sha512` is required for an automatic Phase 1 icon.
- Entries without a hash are ignored for icon display. If Drift can only provide project IDs, the Drift gate is not satisfied; do not relax this silently.
- If both hash and project ID exist, the hash lookup must agree with the project ID; a mismatch is discarded.
- Unknown fields are ignored.

### 6.3 Reading

- Use the panel's `ReadsFileContents` contract, not direct filesystem or Wings access.
- Maximum manifest read: 256 KiB.
- Read via a queued job or an explicit refresh, not on every card render.
- Cache parsed entries keyed by server UUID and manifest content hash.
- Negative-cache a missing manifest for a short period.
- Invalidate on server `install`/`reinstall` `OperationCompleted` events.
- Add an explicit administrator/owner refresh path for manifests written after those events.
- Never read JAR contents in Phase 1.

### 6.4 Modrinth resolution

- Resolve manifest hashes in a queued parse/refresh, not per visual request; cache icons by manifest revision.
- Batch SHA-512 lookups through `POST /v2/version_files` with `algorithm: "sha512"`.
- Chunk conservatively at 50–100 hashes. One refresh performs at most one hash batch per chunk and one project-metadata batch per chunk, not one lookup per plugin or per dashboard request.
- Read `project_id` from matched versions and batch project metadata with `GET /v2/projects?ids=[…]`.
- Use a unique `User-Agent`.
- Respect 300 requests/minute; back off on 429/5xx.
- Use `icon_url`, validate HTTPS and the expected CDN host.
- Cache project metadata; negative-cache misses.
- No filename search, no project-name guessing, no unverified project-ID fallback.
- A modified, rebuilt, private or provider-exclusive JAR may not match; it falls back to no icon.

### 6.5 Drift-specific behavior

If Gate D0 finds a supported manifest writer, Drift may write this file after install/remove. If it does not, Phase 1 still supports manifests from other installers or manual tooling but claims no automatic Drift icons.

Do not:
- call Drift's private plugin endpoints;
- read Drift's database;
- infer plugin identity from Drift UI labels;
- assume Pterodactyl's `OperationCompleted` fires for individual Drift plugin installs. It fires for server install/reinstall, not plugin-level events.

## 7. API contract

### 7.1 Route

```text
GET /api/client/extensions/nucards/visuals?servers[]=uuid&servers[]=uuid
```

Mounted by NuCards' existing `registerApiRoutes()` through a new `routes/client.php`.

### 7.2 Authentication and access

- Panel client API auth and 2FA middleware.
- Validate UUID shape; deduplicate; batch maximum 100.
- Filter with the same accessible-server source as `/api/client` — `accessibleServers` or the equivalent owner/subuser query.
- Do not use `can('view', $server)` as the access check; Pterodactyl's policy checks specific subuser abilities, and a generic `view` check would exclude legitimate subusers.
- Return backgrounds/icons for every accessible server.
- Return `pluginIcons` only when the user has `file.read`; set `capabilities.plugins` accordingly.
- Omit inaccessible servers. Do not return per-server 403s that reveal existence.
- Root administrators, owners and subusers follow the same access source as the list endpoint.

### 7.3 Response

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-11-14T12:00:00Z",
  "servers": {
    "uuid": {
      "revision": "opaque",
      "identity": {
        "label": "Minecraft",
        "glyph": "gamepad",
        "gameKey": "minecraft"
      },
      "background": {
        "candidates": [
          {
            "url": "https://cdn.example.com/banner.png",
            "source": "config"
          }
        ]
      },
      "icon": {
        "url": "https://cdn.modrinth.com/....png",
        "source": "modpack"
      },
      "pluginIcons": [
        {
          "projectId": "abcdefgh",
          "iconUrl": "https://cdn.modrinth.com/....png",
          "name": "EssentialsX",
          "verified": true
        }
      ],
      "capabilities": {
        "plugins": true
      }
    }
  }
}
```

Rules:

- `schemaVersion` is required; unknown major versions are unsupported.
- `background.candidates` is ordered; both clients walk it on image error.
- `icon` may be `null`.
- `pluginIcons` may be empty; maximum eight.
- `verified` is true only when the hash lookup validated the project.
- No raw manifest, file path, server description, query host or arbitrary URL is returned.
- Response is read-only and contains no secrets.

### 7.4 Caching and errors

- `ETag` based on the normalized server UUID set and revision data.
- `Cache-Control: private, no-cache`.
- 304 when the client's ETag matches.
- 400 for malformed requests; 404 only when the extension route is unavailable. A 200 response with an empty `servers` map is the valid “no visuals for these accessible servers” result.
- 401/403 means the session/permission check failed; clients treat it as terminal for the page session, not as a per-card miss.
- 429 carries `Retry-After` when available; 5xx and network failures are retryable with backoff.
- Malformed manifest: no icons, not a 5xx.
- Modrinth failures: omit icons, keep backgrounds; no request failure.
- Unknown UUIDs are omitted from `servers`.

## 8. Client store and batch loading

### 8.1 Ownership

The store lives in the NuCards client bundle. The Panel loads that entry on
server pages as well as the dashboard (see 4.1), so `setup` installs the store
once per page before any view registration. `ServerList` must only call
`ensure`; it must never be the installation point. This keeps the store present
on pages where no cards are mounted and lets NuNav bind to it.

Expose a versioned optional runtime contract:

```ts
interface NuPanelVisualsV1 {
  version: 1;
  storeId: string;
  ensure(uuids: string[], options?: { force?: boolean }): Promise<void>;
  get(uuid: string): ServerVisual | undefined;
  getSnapshot(): VisualSnapshot;
  subscribe(listener: () => void): () => void;
  invalidate(uuids?: string[]): void;
}
```

```ts
window.__nuPanelVisualsV1
```

NuNav checks for this object; it does not import NuCards code.

The store is installed idempotently at the start of `setup`, before any view or screen registration branch. If a compatible store already exists, reuse it and refresh its config without clearing its cache. After installation, setup dispatches:

```text
nupanel:visuals-ready
detail: { version: 1, storeId }
```

`storeId` identifies the store instance. The event lets a late-loading NuNav bind without polling.

### 8.2 Cache

- In-memory `Map` keyed by server UUID.
- Per entry: visual, `fetchedAt`, `status`, `epoch`, `retryAt`, `failures` and LRU access time.
- Entry states: `fresh`, `stale`, `missing`, `error`.
- One last conditional-request context `{ batch key + epochs, ETag }`; a batch reuses it only when its normalized set and epochs are unchanged.
- Bridge states: `unknown`, `available`, `degraded`, `unavailable`.
- A store-wide `storeRetryAt` is used only for a server-provided `Retry-After`; per-batch failures use each entry's `retryAt`.
- TTL: 60 seconds for Phase 1 artwork/icon data.
- Stale-while-revalidate: keep existing entries visible during refresh.
- Negative entries: short TTL (2 minutes).
- Hard cap around 500 entries; prune least-recently-used entries.
- No `localStorage` and no persistent cross-session cache.
- A full reload creates a new store. A logout/session end must discard it; if the panel can switch users without a reload, the store must be reset rather than reused.
- `getSnapshot()` returns the same immutable snapshot object until the next publish; subscribers are notified once per completed batch, invalidation or bridge-state change.

### 8.3 Store state and scheduler invariants

`ensure(uuids, options)` must be safe to call from `ServerList`, individual cards, NuNav and React StrictMode effects.

1. Normalize UUIDs: trim, deduplicate, sort, reject malformed.
2. If `bridgeState` is `unavailable`, return without scheduling a request. If `storeRetryAt` is in the future and the call is not forced, return without scheduling.
3. For each UUID:
   - forced: invalidate the UUID (increment its epoch, mark it stale and clear its retry), clear `storeRetryAt` and the conditional context, and add it to pending. A UUID already in flight stays pending; the flush guard prevents it from overlapping the current batch.
   - already pending or in flight and not forced: skip;
   - fresh and not forced: skip;
   - in backoff before `retryAt` and not forced: skip;
   - stale, missing, or error after `retryAt`: enqueue.
4. Union the requested UUIDs into a single pending set. If a batch is in flight, leave them pending. Otherwise, if no flush is scheduled, schedule one for the next frame/microtask.
5. A flush runs only when no batch is in flight. It takes at most 100 pending UUIDs, marks them in flight, captures their current epochs and ETag context, and sends one request.
6. On completion, clear those UUIDs from in-flight, publish once, and schedule the next flush only if pending UUIDs remain.
7. A response only satisfies the UUIDs covered by its batch. A UUID is never in two in-flight batches; a forced in-flight UUID remains pending until that batch finishes.
8. A batch is not aborted because one card, the palette or a subscriber unmounts. It may still be serving another consumer.

Invariants:

- at most one batch in flight and one scheduled flush at a time;
- one request per normalized batch, with a maximum of 100 UUIDs per request;
- a follow-up never overlaps an in-flight batch;
- no card owns an `AbortController` or calls `fetch` directly;
- `ensure` never rejects; failure is represented in the snapshot and `retryAt`;
- React StrictMode double effects and repeated `ServerList` mounts hit cache/pending state, not a second request;
- notifications are published once per batch, not once per server.

The request key is the normalized UUID set. Repeated `ensure` calls with the same fresh set do not refetch.

### 8.4 NuCards integration

- `ServerList` calls `ensure(model.servers.map(item => item.uuid))` once per normalized UUID set.
- `ServerCard` reads its visual from the store; it does not perform HTTP. If a card is rendered outside `ServerList`, it may call `ensure([uuid])`; the scheduler coalesces it with other pending cards, so this still cannot become one request per card.
- Cards render their existing local artwork immediately while the bridge is pending, then prefer bridge candidates when they arrive.
- Cards append their existing seeded cover/glyph as the final fallback.
- If the endpoint is absent or unsupported, cards use the current local resolver unchanged.
- The bridge data must not change card dimensions or produce a blank card.

### 8.5 NuNav integration and startup ordering

NuNav must work when it loads before NuCards, after NuCards, or while its palette is already open.

- `QuickSwitcherSlot` already has the accessible server list when the palette opens.
- The adapter resolves the global store synchronously first.
- While the palette is open, it registers the `nupanel:visuals-ready` listener **before** re-checking the global. This closes the lost-event window where NuCards installs the store between the first check and listener registration. The watcher helper owns that listener and re-check; closing the palette removes both the listener and the store subscription.
- On the ready event, accept only `version: 1`; bind by `storeId` and ignore duplicate events. A different store identity tears down the old subscription before the new one starts.
- Re-resolve the store whenever the palette opens. A ready event can have fired before the slot mounted, so a one-time mount check is insufficient.
- The ensure effect depends on the normalized server UUID signature and the bound store, never on every render or row.
- If no store exists, render initials immediately and make no bridge request. This is a supported steady state, not an error or loading state: NuCards may be disabled, running an older build, or have its entry blocked. Do not show a spinner, do not retry, and do not fetch NuCards' endpoint directly.
- If the store appears while the palette is open, subscribe and ensure the current server set; rows update in place. If the palette is closed, defer ensure until the next open.
- If the store identity changes (for example a hot-reload replacement), unsubscribe from the old store and bind the new one. Late callbacks from the old subscription must be ignored.
- Cleanup removes the ready listener and store subscription; a late event after unmount or close must not update state.
- NuNav reads the same entries by UUID; it does not maintain a second HTTP cache.
- NuNav Phase 1 renders the canonical server icon and optional background wash, not a plugin strip. `pluginIcons` stays in the payload for a later compact treatment; NuNav must ignore it safely.

### 8.6 Request-count guarantees

| Situation | Requests |
|---|---|
| Dashboard with 50 cards, cold cache | 1 |
| Dashboard with 100 cards | 1 |
| Dashboard with 250 servers across pages | 1 per page of up to 100 |
| NuNav and dashboard ensure the same set in one tick | 1 total |
| NuNav opened after dashboard | 0 while fresh |
| NuNav opened first, then dashboard | 1 total |
| NuNav opened before NuCards exists | 0 until store is ready; then 1 for its current set |
| Pagination/scope with cached UUIDs | 0 for cached; 1 for missing |
| 50 cards mounted independently in one batch window | 1 |
| Invalidation during an in-flight request | 1 discarded response + 1 replacement; no concurrent duplicate |
| Endpoint 404 | 1 probe per page session, then fallback |
| Endpoint 429/5xx | 1 attempt per backoff window; cached data retained |
| Two browser tabs | 1 per tab; no cross-tab sharing in Phase 1 |

No card may issue its own HTTP request. A standalone card may enqueue its UUID through `ensure`, but the shared scheduler owns the request.

### 8.7 Invalidation and response races

- Every entry has an epoch. `invalidate(uuids?)` increments the affected epochs, marks entries stale, clears their batch ETag context, and notifies subscribers without deleting the visible visual.
- A request captures the epoch of every UUID in its batch at send time.
- On a response, apply each UUID independently only if its current epoch still equals the captured epoch. A stale response must not overwrite a newer invalidation, revision or fetchedAt.
- If an invalidated UUID is in flight, leave it pending; it is not sent until the current batch completes. Do not abort the in-flight request; other UUIDs in the batch may still be valid. If it is merely stale and not in flight, the next `ensure` enqueues it.
- `ensure({ force: true })` is equivalent to invalidating the requested UUIDs and then enqueueing them. It must not create a second parallel request.
- ETag is keyed by the normalized batch. Send `If-None-Match` only when the batch set is unchanged and no affected epoch changed since that ETag was stored. Invalidation clears the context, forcing an unconditional request.
- A 304 may refresh `fetchedAt` only when the captured epochs are still current. If an epoch changed, ignore the 304 and request the affected UUIDs without the stale conditional header.
- Publish once after applying a batch, even when some entries are discarded by epoch checks or omitted by the server.
- A successful 200, empty 200 or 304 sets `bridgeState = available` and clears `retryAt` for the covered entries when their epochs still match. A success does not clear an explicit `invalidate` epoch; it only proves the response is current for the captured epoch.

### 8.8 404 and endpoint failure semantics

- A successful response with an empty `servers` map is **not** a 404. It means “no visual for these accessible servers” and is cached as a negative result.
- A 200 response without a supported `schemaVersion`, or with a payload that fails the response shape check, is a contract failure. Use the same generation-barrier/terminal handling as 404: clear entries, pending and in-flight UUIDs; do not turn it into empty/missing entries. A login HTML page returned with 200 must not be cached as artwork data.
- A 404 from the visuals endpoint means the route is unavailable. Set `bridgeState = unavailable`, increment the store generation barrier, clear entries, pending and in-flight UUIDs, ignore all in-flight responses from that store, and make `get()` return nothing. Do not retry on every card, palette open or render. A full page reload or a different `storeId` may recover.
- A 404 from an individual background, icon or plugin image is **not** a bridge 404. It is handled by the UI candidate chain and never changes `bridgeState`.
- A 401/403 from the endpoint is an authentication/authorization failure. Use the same generation-barrier/terminal handling as 404: mark unavailable, clear entries, pending and in-flight UUIDs, and ignore in-flight responses; do not loop. The panel's normal session handling owns the redirect.
- A 429 uses `Retry-After` when present; otherwise back off. A 5xx or network failure uses exponential backoff (for example 15s, 30s, 60s, capped at 5 minutes, with jitter). Keep cached visuals during 429/5xx/network failures.
- On 429/5xx/network failure, set `bridgeState = degraded`, retain cached visuals, and set `retryAt` on the UUIDs in the failed batch. Drop any force that was waiting on that failed batch so it honours the new backoff. `ensure` does not retry those UUIDs before their `retryAt`; unrelated UUIDs may form a new batch. If `Retry-After` is present, apply it to the whole store for that interval. A forced ensure issued after the failure clears the affected backoff and retries once.
- When a 404 or 401/403 wins a race with a late response or queued work, discard both. They must not repopulate the store after the bridge became unavailable.
- A failed request marks only the UUIDs in that batch as `error` with `retryAt`; it must not mark unrelated cached entries as failed and must not trigger per-card retries.

### 8.9 Concurrency invariants

| Race | Required result |
|---|---|
| `ServerList` and NuNav ensure the same UUIDs before a flush | One pending set, one request |
| A new UUID arrives while a request is in flight | Add it to pending; one follow-up after the current batch |
| NuNav requests a subset of an in-flight dashboard batch | No request; the in-flight batch covers it |
| NuCards is not loaded when NuNav starts | NuNav binds on the ready event or a later global re-check; initials until then |
| Ready event fires before NuNav registers its listener | The post-registration re-check finds the store; no lost state |
| Force/invalidate while a request is in flight | Old response discarded by epoch; one replacement request |
| 404 arrives while a follow-up is queued or an old response is unwinding | Bridge becomes unavailable; pending work and late responses are discarded; no retries |
| One card unmounts | Batch continues; other consumers still receive it |
| Two `ensure` calls with the same stale set | One pending batch, not two |
| A 304 arrives after invalidation | Ignore it; request the invalidated UUIDs unconditionally |
| Palette closes while waiting for NuCards | Listener and subscription are removed; no late state update |
| Account/session changes without reload | Reset the store; never serve the previous user's entries |

## 9. Fallbacks

| Situation | NuCards | NuNav |
|---|---|---|
| NuCards disabled / no endpoint | Existing local artwork | Initial mark |
| NuNav disabled | Normal card artwork | Not applicable |
| No shared visual | Existing seeded cover/glyph | Initial / neutral row |
| Bridge request pending | Existing local artwork, then swap | Initial, then swap |
| Background URL fails | Next candidate, then local seed | Next candidate, then no backdrop |
| Icon URL fails | Existing glyph | Initial |
| Plugin permission missing | Background/icon only | Background/icon only |
| Unknown schema | Ignore bridge | Initial |
| Broken image | One fallback, no loop | One fallback, no loop |
| CSP blocks image | Silent fallback | Silent fallback |

The generated seeded cover is not shared in Phase 1. That is an explicit scope boundary; exact seeded parity requires a shared cover renderer or server-generated cover endpoint in a later phase.

## 10. Refresh and invalidation

- Dashboard mount/page change: `ensure` for the visible UUID set.
- NuNav open: `ensure` for the loaded server set; no force refresh.
- Client TTL: 60 seconds; stale entries remain visible while refreshing.
- Server ETag: 304 refreshes freshness without replacing entries.
- Manifest read: after server install/reinstall, after explicit admin refresh, or on a short negative-cache expiry.
- Settings/art changes: visible after the existing page reload; no live settings push.
- Modrinth metadata: 24-hour cache; failures 10–15 minutes.
- No polling while NuNav is closed.
- No cross-tab live update in Phase 1. Each tab has its own store; this is documented.
- A missing bridge is memoized for the page session so cards and palette opens do not retry indefinitely.

## 11. Security and privacy

- Treat all server-side files, descriptions, eggs and manifests as untrusted input.
- Never execute, load or classload a JAR.
- Never accept a manifest path from the client.
- Reject path traversal, absolute paths, symlinks and non-`.jar` basenames.
- Enforce `https:` on returned image URLs; use fixed hosts for Steam/Modrinth.
- Never server-side fetch an icon URL supplied by a manifest.
- Filter every batch by the signed-in user's accessible servers.
- Gate plugin metadata by `file.read`; do not leak plugin inventory to users who cannot list files.
- Do not cache a mixed-permission response for all users.
- Do not expose query credentials, raw server descriptions or private filesystem paths.
- Explain in docs that plugin hashes/names may be sent to Modrinth when a manifest is present.
- No private Drift endpoints or database reads.
- No `localStorage` cache, so an account change cannot inherit another user's visuals.

## 12. Implementation tasks

No source code is part of this spec. The implementation should proceed in this order.

### T0 — Drift audit

- Obtain archive or installed copy.
- Execute Gate D0.
- Record the outcome and whether hashes/project IDs are available.
- Block all Drift-specific work until this is complete.

### T1 — Contract and fixtures

- Add shared visual/manifest types in the NuCards client and PHP layers.
- Add JSON fixtures for:
  - explicit art;
  - egg art;
  - description banner;
  - Steam;
  - explicit/bundled Modrinth modpack;
  - no visual;
  - plugin manifest with valid hash;
  - malformed manifest;
  - hash/project ID mismatch.
- Define `schemaVersion` and revision rules.

### T2 — Server visual resolver

- Add a PHP resolver for identity, URL-backed background candidates, icon and revision.
- Port the game-key/banner/modpack rules needed for parity.
- Keep generated seeded covers client-side in Phase 1.
- Add URL validation and source labels.

### T3 — Manifest reader and plugin icons

- Add the manifest parser/validator.
- Add `ReadsFileContents` read with limits.
- Add cache, negative cache, event invalidation and explicit refresh.
- Add Modrinth SHA-512 batching, project metadata cache and icon allowlist.
- Add a warm job/budget so the visual endpoint never fans out into per-server or per-plugin Modrinth requests.
- Never add JAR scanning.

### T4 — API and access

- Add `routes/client.php`.
- Add the visuals controller.
- Implement batch validation, `accessibleServers` filtering and `file.read` plugin gating.
- Add ETag/304, response limits and error behavior, including the distinction between a 200 empty map and a 404 route miss.
- Add access, 401/403, 429 and 5xx tests.

### T5 — Client store

- Add store, scheduler, pending/in-flight coverage, TTL, negative cache and subscriptions.
- Add the bridge state machine, per-entry epochs, 404/degraded/backoff handling and ETag invalidation.
- Expose `window.__nuPanelVisualsV1` with `storeId`; install idempotently in `setup`.
- Dispatch `nupanel:visuals-ready` with the store identity.
- Add scheduler, race, invalidation, 404 and StrictMode tests.

### T6 — NuCards integration

- Prefetch from `ServerList` using the normalized UUID set.
- Replace per-card bridge fetch with store subscription.
- Prefer bridge background/icon; append local seed fallback.
- Add plugin icon strip with display cap and `onError` fallback.
- Add scoped CSS and accessible labels.

### T7 — NuNav integration

- Add optional store adapter with listener-before-recheck, open-time recheck and `storeId` rebinding.
- Ensure current server UUIDs when the palette opens; defer if either the store or server list is not ready.
- Render canonical icon and optional background wash.
- Preserve initials when bridge is absent; never fetch the endpoint directly.
- Clean up listeners/subscriptions on close/unmount and ignore late callbacks.
- Add no NuCards package dependency.

### T8 — Tests, docs, packaging

- Add unit, API/access and browser/network tests, including the race/startup matrix.
- Document manifest, Drift gate, fallback, cache and refresh behavior in both package READMEs and the root README.
- Run root `npm run typecheck`, `npm test`, `npm run build:all`, `npm run package:all`, and `node scripts/verify-all-packages.js`.

## 13. Acceptance tests

### 13.1 Store and batching

- [ ] 50 calls to `ensure` with distinct UUIDs produce one fetch.
- [ ] 50 cards mounting in one batch window produce one fetch.
- [ ] Repeated `ensure` with the same fresh UUID set produces zero fetches.
- [ ] A new UUID set produces one fetch for only missing/stale UUIDs.
- [ ] More than 100 UUIDs are chunked, not fetched per card.
- [ ] A request in flight is not duplicated; a follow-up contains only uncovered UUIDs.
- [ ] React StrictMode double effects still produce one request.
- [ ] Two overlapping ensure sets in one batch window produce one request, not two.
- [ ] Subscribers are notified once per batch, not once per server.
- [ ] In-memory cache survives card remounts within the page session.
- [ ] Cache does not survive a full reload or use `localStorage`.
- [ ] A 404 marks the bridge unavailable and does not retry per card/open.
- [ ] A 5xx/network failure retains existing entries and backs off.
- [ ] A 304 keeps existing entries and refreshes freshness.

### 13.2 Server resolver

- [ ] Resolution order matches the contract for config, egg, banner, Steam and explicit modpack art.
- [ ] Disabled `steam`/`modrinth` sources do not contribute candidates.
- [ ] Only HTTPS URLs are returned.
- [ ] Unknown eggs have no shared visual and a neutral identity.
- [ ] The server and client fixtures agree for supported game keys.
- [ ] Seeded covers are not serialized into the bridge response.
- [ ] Server entries include a stable revision for unchanged inputs.
- [ ] Changing art/settings/server fields changes the revision.
- [ ] A cold batch of 100 distinct modpack targets does not issue 100 inline Modrinth requests; unresolved art is omitted and a later warm request resolves it.

### 13.3 Manifest

- [ ] Valid manifest with a known hash produces a verified plugin icon.
- [ ] Renamed but unmodified JAR matches by hash.
- [ ] Modified/rebuilt JAR does not inherit the original icon.
- [ ] Project-ID-only entries are ignored for automatic icons.
- [ ] Hash/project-ID mismatch is discarded.
- [ ] Missing manifest produces no icons and no errors.
- [ ] Malformed/oversized manifests produce no icons and no 5xx.
- [ ] Path traversal, absolute paths, non-JAR names and duplicate entries are rejected.
- [ ] More than 100 entries are rejected or truncated explicitly; no unbounded parse.
- [ ] A 50-plugin manifest refresh produces one hash batch and one project-metadata batch per chunk, not 50 lookups.
- [ ] Unmatched plugins fall back without a guessed icon.
- [ ] Manifest data is not read from a client-supplied path.
- [ ] No JAR content is read or executed in Phase 1.
- [ ] Drift Gate D0 outcome is documented; no unsupported Drift integration is claimed.

### 13.4 API and access

- [ ] Owner receives their accessible server visuals.
- [ ] Subuser with `file.read` receives plugin icons.
- [ ] Subuser without `file.read` receives background/icon but no plugin icons.
- [ ] Root admin receives expected results.
- [ ] An unrelated user receives no entries for inaccessible UUIDs.
- [ ] Inaccessible UUIDs are omitted, not returned as per-server 403s.
- [ ] The API rejects a single batch larger than 100; the client chunks larger sets before sending.
- [ ] Malformed UUIDs are ignored.
- [ ] ETag returns 304 for unchanged data.
- [ ] NuCards disabled returns a clean 404 and clients fall back.
- [ ] No raw paths, descriptions, credentials or manifest content appear in responses.

### 13.5 NuCards UI

- [ ] A dashboard with 50 cards makes one visual request.
- [ ] Cards render shared background/icon when available.
- [ ] The NuCards plugin strip shows at most three icons plus a `+N` count and exposes names accessibly.
- [ ] A failed image advances once and then uses the local fallback.
- [ ] No layout shift when bridge data arrives or an image fails.
- [ ] Card works with NuFrame active and inactive.
- [ ] Card works with bridge absent and with local seeded cover.
- [ ] Scoped `ncd-` CSS remains intact.

### 13.6 NuNav UI

- [ ] Row uses the same canonical icon URL as the card.
- [ ] Optional background wash does not compromise text contrast.
- [ ] NuNav ignores `pluginIcons` safely in Phase 1 and renders no plugin strip.
- [ ] Missing icon/background falls back to the current initial.
- [ ] NuNav opened after dashboard makes zero visual requests while fresh.
- [ ] NuNav opened first primes the store; dashboard reuses it.
- [ ] NuNav loaded before NuCards renders initials, then binds when the ready event arrives.
- [ ] A ready event fired before NuNav's listener is caught by the post-registration re-check.
- [ ] Direct server-page open can fetch once if the NuCards bundle is loaded.
- [ ] NuNav without NuCards makes no bridge request and still works.
- [ ] A store that appears while the palette is open updates rows without a duplicate request.
- [ ] Closing the palette while waiting removes the listener and ignores later events.
- [ ] Broken image does not change row height or produce a broken-image glyph.
- [ ] Keyboard navigation, focus, search and favorites tests remain green.

### 13.7 Independence and packaging

- [ ] NuCards-only works.
- [ ] NuNav-only works with initials.
- [ ] Both installed works and shares the store.
- [ ] Neither installed leaves the stock panel.
- [ ] Old NuCards without the endpoint does not break NuNav.
- [ ] Old NuNav without the bridge does not break NuCards.
- [ ] No `requires` dependency is added between the packages.
- [ ] `npm run typecheck`, `npm test`, `npm run build:all` and `npm run package:all` pass.
- [ ] `node scripts/verify-all-packages.js` passes.
- [ ] A local install test covers both packages separately and together.

### 13.8 Refresh

- [ ] A settings/art change appears after page reload.
- [ ] A manifest invalidation after install/reinstall appears on the next fetch.
- [ ] Explicit refresh updates one server without scanning all jars.
- [ ] Modrinth rate-limit/backoff does not break the page.
- [ ] No live-update claim is made; no polling loop exists.
- [ ] Stale cached artwork remains visible during a failed refresh.

### 13.9 Race and startup matrix

- [ ] NuCards `setup` called twice reuses one store, emits the same `storeId`, and does not clear the cache.
- [ ] `ensure` during an in-flight batch adds only a follow-up; no UUID is sent in two concurrent batches.
- [ ] A `force` or `invalidate` during a request discards the old response by epoch and issues one replacement, not a concurrent duplicate.
- [ ] A force aimed at an in-flight UUID stays in pending once and is not sent until that batch finishes.
- [ ] A response that arrives after invalidation cannot overwrite the newer entry, freshness or revision.
- [ ] A 304 after invalidation does not preserve stale data; the affected UUIDs are requested unconditionally.
- [ ] A 404 while a follow-up is queued or an old response is unwinding marks the bridge unavailable, clears entries and pending work, and discards the late response.
- [ ] A 404 from a background/icon image does not mark the bridge unavailable or change the endpoint state.
- [ ] A 200 response with an empty `servers` map is cached as a negative result, not treated as a 404.
- [ ] A 200 login page or malformed `schemaVersion` is treated as a contract failure, not as empty artwork data.
- [ ] A 429 or 5xx retains cached visuals and backs off; reopening cards or the palette does not retry per consumer.
- [ ] A `Retry-After` cooldown blocks non-forced requests; one forced refresh can bypass it once.
- [ ] A 404 does not retry when cards remount, the palette opens, or `ServerList` rerenders.
- [ ] NuNav starts before NuCards, the ready event fires before its listener, and the post-listener re-check still binds the store.
- [ ] NuNav opens after the ready event has already fired and binds on the open-time re-check.
- [ ] NuNav closes while waiting for NuCards; the listener and subscription are removed and no late state update occurs.
- [ ] A replacement store (`storeId` change) unbinds the old store and ignores its late callbacks.
- [ ] A session/account reset clears entries, epochs and ETags; no previous-user visual remains.
- [ ] Two tabs each make their own request; no Phase 1 code claims cross-tab sharing.

## 14. Risks and open questions

- **Drift evidence:** the biggest unknown is whether Drift can supply SHA-512 hashes. If it cannot, automatic Drift icons are not Phase 1. Gate D0 must be closed first.
- **Manifest path:** `.nucards/plugins.json` is proposed; confirm it does not collide with installer cleanup or reinstall behavior.
- **Exact seeded-cover parity:** deliberately deferred. If required, add a shared cover renderer or server-generated cover URL later.
- **Plugin icon licensing:** review Modrinth asset usage/hotlinking before shipping icons.
- **Modrinth coverage:** provider-only, premium and modified plugins will not match. Manual overrides remain a future/fallback mechanism.
- **Permission model:** `file.read` is the proposed plugin display gate; confirm this matches the intended privacy boundary.
- **No database:** all cache/inventory state is in cache or files; a cache clear may temporarily remove icons.

### Closed questions

- **NuNav bundle availability (closed 2026-11-14):** Pterodactyl loads the
  NuCards entry on server pages through the SPA catch-all and the global asset
  payload, so NuCards `setup` installs the store wherever NuNav runs. The store
  must be installed from `setup`; NuNav still renders initials when the store is
  absent. See 4.1 for the verified loader behavior.

## 15. Definition of done

Phase 1 is complete when the shared visual contract, server resolver, manifest reader, batch store and NuNav consumer are implemented, both packages remain independently installable, and all acceptance tests above pass. Drift-specific behavior is complete only if Gate D0 produced evidence for it; otherwise the documentation must state that automatic Drift icons are not supported and the manifest remains a generic contract.
