# Admin Game / Steam-App Overrides

> **Status:** implemented 2026-11-23, extends the game catalogue and Steam
> discovery work.

## 1. Problem

Catalogue detection covers 38 games and the warm command covers most remaining
Steam titles, but a provider can rename an egg, hand out a private build, or ship
a repack of a game neither knows. Today the only answer is a background URL,
which fixes the art but leaves the label, glyph and palette on "Server".

## 2. Storage

One settings map, `game`, edited as JSON text like `art`, `artByEgg` and
`modpack`:

```json
{
  "game": {
    "<server uuid>": "factorio",
    "Paper": "minecraft",
    "<server uuid>": "730"
  }
}
```

- Keys are server UUIDs or egg names, matched case-insensitively.
- A UUID entry wins over an egg-name rule.
- Values: a catalogue game key (`factorio`), a bare Steam app id (`730`), or
  `steam:730`. Stored in canonical form (key, or bare id).
- Unknown keys, zero and non-numeric ids are invalid. The admin API rejects
  them with a field error; the card ignores them instead of guessing.
- Because the whole map is part of `VisualSettings::revision()`, any edit
  changes every affected entry's bridge revision and ETag.

## 3. Client resolution (`src/client/gameOverride.ts`)

- `parseGameOverride()` — value → `{ gameKey, steamAppId }` or null.
- `normalizeGameOverrideValue()` — canonical storage value.
- `describeGameOverride()` — the admin table label ("Minecraft", "Steam app 730").
- `resolveGameOverride(config, uuid, eggName)` — UUID first, then egg; the first
  matching entry wins even when its value is unusable, so a broken entry cannot
  silently fall through to a different rule.
- `gameKeyOptions()` — the catalogue as picker options.

Consumed by `theme.ts`, so NuCards keeps working standalone (no bridge):

- `resolveEggIdentity(..., uuid)` returns the overridden game's label, glyph,
  preset and key instead of running detection.
- `resolveArtChain()` uses an overridden app id for the Steam tier and still ends
  on the seeded cover.

## 4. Server resolution

- `GameOverride::parse()` / `::for()` mirror the client rules and are the only
  place a stored value becomes behaviour.
- `VisualSettings::gameOverride()` applies UUID-before-egg precedence.
- `GameIdentity::resolve($server, $override)` uses the overridden key for the
  label, glyph, palette and catalogue Steam id; `hasKey()` validates admin input
  against the catalogue.
- `VisualResolver` uses `$override?->steamAppId` first, then the catalogue id,
  then the cached discovered id. The override is part of the revision.
- `nucards:visuals:warm` skips Steam discovery for an overridden server.

## 5. Admin API (`/api/admin/extensions/nucards`)

`GET /servers` returns, per row:

```json
{ "game": "252490", "gameScope": "egg" }
```

`gameScope` is `server` when a UUID entry exists, `egg` when an egg-name rule
applies, otherwise null. `game` is the effective value, not the raw map entry.

`PUT /servers/{uuid}` accepts:

```json
{ "game": "factorio", "gameScope": "server" }
{ "game": "730", "gameScope": "egg" }
{ "game": null, "gameScope": "server" }
```

- `gameScope` defaults to `server`; `egg` writes the entry under the lowercased
  egg name, and is rejected with a 422 when the server has no egg.
- `game: null` removes the entry at that scope, so clearing a server entry never
  deletes an egg rule (and vice versa).
- Response echoes the canonical `game` and the resulting `gameScope`.

## 6. Admin UI

`Admin → NuCards` gains a **Game** column between Server and Modpack:

- the current value (`Minecraft`, `Steam app 730`) or `Automatic`;
- where it is stored: "This server only" or "Every <egg> server";
- **Set game / Change** opens a dialog with the catalogue select, an app-id
  field (either/or), and the scope select; **Clear** removes the entry at the
  scope it was found.

The dialog validates before saving (catalogue option, 1–8 digit app id) and
disables Save until the value or scope changes.

## 7. Verification

- `tests/gameOverride.test.ts` — parsing, canonical form, labels, precedence,
  invalid values, and end-to-end identity/art-chain behaviour including
  "Steam off means no Steam tier".
- `tests/adminModpacks.test.ts` — `GET /servers` mapping, including canonical
  app-id storage and scope.
- Typecheck, both test suites, `build:all`, `package:all` and
  `verify-all-packages.js`.

## 8. Limits

- PHP cannot be executed in this workspace, so the server half is reviewed and
  archive-verified, not run. Panel check: set a game in **Admin → NuCards**, reload
  the dashboard, confirm label/glyph/art; then clear it and confirm detection
  returns.
- The map is one settings value; very large fleets should still prefer a few
  egg-name rules over hundreds of UUID entries.
