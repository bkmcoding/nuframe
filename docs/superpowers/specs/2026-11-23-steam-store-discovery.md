# Keyless Steam Store Discovery for `nucards:visuals:warm`

> **Status:** implemented 2026-11-23, extends
> `2026-11-23-nucards-nunav-visual-parity.md`.
>
> **Scope:** automatic Steam key art for eggs outside the bundled catalogue.
> No API key, no dashboard-path request, no new package dependency.

## 1. Why

The bundled catalogue covers 38 games and 33 Steam app ids. Anything else — a
niche SteamCMD title, a regional release, an egg renamed by the hosting
provider — renders our generated cover, because a wrong app id would paint the
wrong game on a card. Valve's public store search is keyless, so it can fill that
gap without shipping a credential to the browser.

## 2. Where it runs

Only in `php artisan nucards:visuals:warm`, and only while `artSource` contains
`steam`:

- the dashboard path (`GET /api/client/extensions/nucards/visuals`) only reads
  the cache through `SteamStore::cachedAppId()`;
- a warm run with forty servers sharing one egg makes one request, because the
  result is cached and also memoised for the process (`--force` included);
- catalogue hits never reach the search: discovery is skipped whenever
  `GameIdentity::resolve()` already returns a key, so known non-Steam titles
  (Minecraft, Bedrock, FiveM, RedM, Vintage Story) are never searched.

## 3. Term extraction (`SteamStore::searchTerm`)

From the egg name only — never the server name, never the startup command:

1. remove bracketed qualifiers (`(Linux)`, `[Docker]`, `{beta}`);
2. remove a trailing `.jar` / `.sh` / `.exe` / `.zip`;
3. remove version tokens (`v1.2.3`, `1.20.4`, `v2`);
4. lowercase and collapse punctuation to single spaces;
5. drop noise words: `server`, `dedicated`, `steamcmd`, `steam`, `cmd`, `linux`,
   `windows`, `docker`, `egg`, `image`, `installer`, `hosting`, `hosted`,
   `instance`, `modded`, `vanilla`, `experimental`, `branch`, `beta`, `alpha`,
   `preview`, `generic`, `custom`;
6. reject a term shorter than three characters.

Examples: `Sunkenland Dedicated Server` → `sunkenland`,
`[Docker] Sunkenland` → `sunkenland`, `Sunkenland v1.2.3` → `sunkenland`,
`7 Days to Die` → `7 days to die`, `SteamCMD Server` → none.

## 4. Acceptance (`SteamStore::matchAppId`)

Strict by construction — an ambiguous result is worth less than our own cover:

- only `type === "app"` results with a positive **integer** id are considered;
- at most 20 results are inspected;
- the title is normalised the same way as the term, and **every** meaningful
  term word must appear in it as a whole word (`\bword\b`), so `Sunken` does
  not match `Sunkenland` and `Sunken Land` does not match `Sunkenland`;
- duplicate ids collapse to one match;
- the result is accepted only when exactly one distinct app id matches. Zero
  results, a tie (two titles containing every word) and any partial match are
  misses.

## 5. Caching

| Value | Key | TTL |
|---|---|---|
| `{ appId, term, reason }` | `nucards:steam:search:sha1(term)` | 30 days on a hit |
| same, `appId: null` | same | 24 hours on a miss or failure |

- HTTP failure, a non-2xx response or an exception is a miss, never an error on
  the page.
- `reason` records `matched`, `no_single_match`, `http_<status>` or `exception`
  for debugging; it is never returned to a client.
- 5 s timeout, unique User-Agent, `l=en`, `cc=us`.
- `--force` repeats the search once per term for the run.

## 6. Response integration

`VisualResolver` builds Steam candidates from the catalogue app id, or — when the
game is unidentified — from the cached discovered id, through the new
`GameIdentity::steamHeaderUrlsForAppId()`. Both header hosts are offered so a CDN
rename degrades instead of failing. The discovered app id is part of the server's
`revision`, so a warm refresh changes the ETag.

## 7. Privacy

- The search sends the cleaned egg name from the panel server to
  `store.steampowered.com`. It never sends viewer IPs (unlike the image loads,
  which the browser makes), server addresses, descriptions or player data.
- Nothing runs unless an administrator enabled `steam` and ran the warm command.
- No API key exists for this endpoint, so there is nothing to leak.
- The endpoint is undocumented by Valve: treat it as best-effort. Failures only
  cost discovered art.

## 8. Verification

- `server/Visuals/fixtures/steam-search.json` holds term cases and match cases:
  single match, packaging words, tie, partial word, different word boundaries,
  non-app result, empty results, short term, duplicated app, wrong id type,
  case/punctuation normalisation.
- `npm run verify:steam-fixtures` executes them through PHP. This workspace has
  no PHP runtime, so the command reports an explicit **skip** rather than a
  pass; run it on a panel or dev host with PHP 8.3.
- `tests/steamFixtures.test.ts` runs in `npm test` and fails if the fixture file
  is malformed, if an expected id is not one of its listed results, or if any
  rejection rule loses its case.

## 9. Non-goals

- Server-name search (too noisy; `detectByName` remains the Modrinth-only,
  opt-in path).
- Custom-name overrides for the store match (an admin `steamApps` map remains a
  possible follow-up).
- Parsing Steam's app list in bulk, or any credentialed API.
