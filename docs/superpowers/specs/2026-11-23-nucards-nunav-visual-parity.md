# NuCards ↔ NuNav Visual Parity (Phase 1.1)

> **Status:** implemented 2026-11-23 on top of the Phase 1 bridge spec
> (`2026-11-14-nucards-nunav-visual-bridge.md`).
>
> **Scope:** close the three Phase 1 boundaries that made the two surfaces
> disagree in a default install — an icon tier, a background tier, and game
> coverage. No bridge schema change, no new third-party request.

## 1. Problems

| Symptom | Cause |
|---|---|
| NuNav rows only ever show initials | `icon` in the bridge is only a Modrinth modpack icon; `identity.glyph` was sent but never read |
| NuNav rows never show a background with default settings | `background.candidates` holds explicit URLs only; the cover every card draws is a client-side `data:` URI the bridge excludes |
| Steam art appears for a handful of servers | 15 hardcoded titles in two duplicated tables, narrow patterns, and the client weighed the server name while the server did not |

## 2. Identity icon (no contract change)

The bridge already carries `identity.label`, `identity.glyph` and
`identity.gameKey`. Phase 1.1 makes that glyph the icon tier:

1. `icon.url` image (Modrinth pack icon) when present;
2. otherwise the card's game glyph, drawn locally by NuNav from the six-key
   vocabulary (`gamepad`, `flame`, `boxes`, `leaf`, `sparkles`, `server`);
3. otherwise the server-name initial.

NuNav never fetches an icon URL of its own and never calls the NuCards endpoint.
A glyph it does not recognise falls back to the initial. Steam is not an icon
source: its CDN publishes a wide header and wordmark logo, never a square icon.

## 3. Seeded wash (no contract change)

The card cover is generated from `hash(uuid|gameKey|nucards-cover-v2)` and its
first two draws are the accent hue. NuNav mirrors that seed sequence and the
catalogue hue table in `src/client/identity.ts`, so a row wash is the same hue as
the cover on the matching card:

1. first usable `background.candidates` image (unchanged Phase 1 chain);
2. otherwise a seeded radial wash in the cover's hue;
3. otherwise nothing (no store bound).

The wash is drawn on the same absolutely-positioned layer as an image wash, so
hover/active row backgrounds still compose, and it fades before the copy so the
server name keeps its contrast. It is decorative: `aria-hidden`, no layout
effect, no height change.

## 4. One catalogue, mirrored

`packages/nucards/src/client/gameCatalog.ts` is the only place a game is
described: key, label, glyph, background preset, match pattern, cover palette
hue/saturation/lightness, composition families and optional Steam app id.
`gameArt.ts`, `theme.ts` and `patterns.ts` derive from it, so a game cannot have
a label in one place and a different palette in another.

`server/Visuals/GameIdentity.php` mirrors the patterns, labels, glyphs and app
ids as data only. `tests/gameCatalog.parity.test.ts` reads the PHP file and fails
on any drift (key, order, pattern text, label, glyph, app id). PHP is not
executable in this workspace, which is why the mirror is enforced by a fixture
read rather than a PHP unit test.

The server haystack now includes the server name, matching the card detector, and
the entry revision includes it so a rename refreshes the identity.

## 5. Art where Steam has nothing

Every catalogued game has a palette and at least one composition family, so a
non-Steam title (Minecraft, Bedrock, FiveM, RedM, Vintage Story) gets its own
seeded artwork instead of the generic aurora. Games outside the catalogue keep
the neutral `server` glyph, the generic cover and the `Server` label — no guess.

Steam's two header hosts remain the only third-party art tier and stay behind
`artSource`; a broken or blocked header advances to the seeded cover, which is
the terminal tier and cannot fail.

## 6. Non-goals

- Keyless Steam app-id discovery (`store.steampowered.com/api/storesearch`) for
  eggs outside the catalogue.
- An admin `steamApps` / `game` override map for the long tail.
- Sharing the SVG cover renderer itself; only the accent hue is shared.
- Any NuCards ↔ NuNav package dependency: `src/client/identity.ts` is a copy
  guarded by tests, not an import.

## 7. Acceptance

- [x] A bridged server with no image icon renders the game glyph in NuNav.
- [x] A bridged server with no background candidate renders the seeded wash.
- [x] An unknown glyph falls back to the initial.
- [x] No store bound still renders initials and makes no request.
- [x] NuNav's hue table and seed sequence reproduce the card cover accent
      exactly (`tests/identity.test.ts`).
- [x] TS and PHP catalogues match (`tests/gameCatalog.parity.test.ts`).
- [x] Every catalogued game has a deterministic, distinct seeded cover.
- [x] Steam art for a newly catalogued title still ends on the seeded cover, and
      titles without a store page never offer a Steam tier.
