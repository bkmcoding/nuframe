# @nupanel/nucards

> Enhanced server card replacements with game artwork, a status chip and live resource telemetry for **Pterodactyl 2.0**.

NuCards replaces the default Pterodactyl 2.0 server dashboard card and list views (`dashboard.serverCard`, `dashboard.serverList`) with a responsive card grid: the server name as the card's largest text, a quiet players-or-uptime line, an inset telemetry well, a status chip, and artwork that adapts to the game and to the individual server. Cards sit several to a row on wide screens and collapse to one column on mobile.

Part of the **NuPanel Modular Extension Suite**.

---

## Features

- **Game artwork**: a seeded cover generated per server (unique even when two servers run the same game), Steam key art for supported titles (opt-in), Modrinth pack art, and per-server or per-game custom image URLs.
- **Custom description banners**: server owners can set their own card background with a `[banner: https://...]` tag in the server description — no migrations, no backend.
- **Telemetry at a glance**: status chip (running, starting, stopping, offline, loading or the exact unavailable reason), players online, and CPU / memory / disk with a single meter under memory.
- **Responsive grid**: cards use an intrinsic 320px minimum, so a wide dashboard shows several per row and a phone shows one; hover is a gentle lift with a border highlight and reduced-motion support.
- **Scoped styling**: every class is prefixed `ncd-`, with no Tailwind preflight and no host overrides.
- **Standalone fallbacks**: fully operational whether installed independently or alongside the active `NuFrame` theme.
- **Admin artwork page**: **Admin → NuCards** searches Modrinth and attaches a pack (or a custom background URL) to any server, so packs dragged in by hand get real artwork without typing slugs.

---

## Extension Manifest

- **ID**: `nucards`
- **Type**: View overrides (`dashboard.serverCard`, `dashboard.serverList`) with a component-replacement fallback for older betas
- **Scoped Prefix**: `ncd`
- **Entry**: `dist/client.js`
- **Backend**: `NuCards\NuCardsProvider` (`server/`), PHP 8.3+
- **Admin screen**: `modpacks` at `/panel/nucards`

---

## Card artwork settings

Three optional config keys control where card backgrounds come from. All are read from the extension config at startup; unset keys fall back to each server's seeded cover, so a fresh install needs no configuration at all and no two cards repeat.

The settings are declared by the extension's PHP provider and appear in **Admin → Extensions → NuCards**. Changes reach the cards after a page reload. Two per-server maps (`art` and `modpack`) are also editable from **Admin → NuCards**, which is the easier path when there are more than a couple of servers.

### Admin → NuCards

`/panel/nucards` lists every server with a filter by name, UUID or egg. Each row has two independent actions:

- **Choose pack** searches Modrinth modpacks live and stores the chosen slug in `modpack[<uuid>]`. This is the reliable answer for packs that were installed by hand (dropped in by zip/Java), where no egg or file name identifies them. When search cannot find a renamed pack, the dialog also accepts a Modrinth slug, project id, or a pasted `https://modrinth.com/modpack/…` URL; the project is confirmed before saving so a typo cannot be stored.
- **Set URL** stores an `https://` image in `art[<uuid>]`, previewed before saving, and **Remove** clears it.

Both writes go through `/api/admin/extensions/nucards` and land in the extension settings store, so they apply to everyone who views the dashboard — no migration, no per-card request. The page also shows a one-click **Enable Modrinth artwork** action when `artSource` does not include `modrinth`, because picked packs have no effect until it does.

Only root administrators can open admin screens, so the page is safe to leave enabled on a shared panel.

Both maps are ordinary frontend settings stored as JSON text, so the Panel's own **Admin → Extensions** form shows them as textareas for bulk edits. The NuCards page is the normal way to change one server; the textarea is for pasting a whole map at once.

Artwork is resolved in this order, stopping at the first usable hit:

1. `art[<server uuid>]` — a custom URL for one server
2. `artByEgg[<game key>]` — a custom URL for every server of one game
3. `[banner: https://...]` in the server description — set by the server owner
4. Steam key art — only when `artSource` is `"steam"`
5. Seeded cover — generated from the server UUID, always available

The terminal tier is not one motif per game. Each cover is generated deterministically from the server's UUID: the game selects the palette and composition family, and the seed selects the hue, focal point, shapes and accent. Minecraft and Palworld get a voxel island, Rust a ringed planet, ARK and Valheim layered ridges, and other games aurora ribbons; a seeded sun anchors the upper right of every cover. Two Minecraft servers therefore look related without looking identical. The same server always gets the same cover, there is no network request, and the generated SVG is a data URI that cannot 404.

If an image fails to load (blocked by CSP, deleted, blocked network), the card drops to the next step in the list. It never renders an empty card. Every image is drawn under a fixed scrim, so contrast does not depend on the artwork.

All URLs must be `https://`. `http://`, `data:` and relative URLs are ignored.

### `artSource` — turn on Steam artwork

`"preset"` (default), `"steam"` or `"modrinth"` — a single value or a list such as `["preset", "steam", "modrinth"]`. Steam and Modrinth are the only options that make requests to a third party, so both are off unless you ask for them.

```json
{ "artSource": "steam" }
```

Enabling it fetches `header.jpg` from Valve's CDN for supported games, which reveals your panel viewers' IP addresses to Valve. Two practical limits:

- **CSP**: if the panel's `img-src` policy blocks `shared.fastly.steamstatic.com`, the cards silently fall back to their seeded covers. Nothing breaks, you just get the bundled art.
- **Coverage**: only titles that exist on Steam have key art — Rust, ARK, Valheim, Palworld, 7 Days to Die, Terraria, Garry's Mod, Project Zomboid, DayZ, Satisfactory, Squad, Counter-Strike 2, Conan Exiles, The Forest, V Rising. Minecraft (Paper, Fabric, Forge, Vanilla), Node.js and Python servers use their seeded covers or your own URLs.

### `art` — one image for one server

Maps a server UUID to an image URL. Use this when a specific community server needs its own art.

```json
{
  "art": {
    "3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88": "https://cdn.example.com/banners/survival.png"
  }
}
```

Find the UUID in the panel URL when viewing the server, or with `php artisan p:server:list`.

### `artByEgg` — one image for a whole game

Maps a game key to an image URL, applied to every server whose egg matches. Useful when you host many servers of the same game and want consistent branding.

```json
{
  "artByEgg": {
    "minecraft": "https://cdn.example.com/banners/minecraft.png",
    "rust": "https://cdn.example.com/banners/rust.png"
  }
}
```

Valid game keys: `minecraft`, `rust`, `ark`, `valheim`, `palworld`, `7dtd`, `terraria`, `gmod`, `zomboid`, `dayz`, `satisfactory`, `squad`, `cs2`, `conan`, `forest`, `vrising`.

Per-server `art` always wins over `artByEgg`. Both are matched case-insensitively against the egg name, Docker image, egg tags and startup invocation, so a `Paper` egg resolves to `minecraft` and SteamCMD games work without an egg name being exposed by the list API.

### `modpack` — Modrinth modpack art

Maps a server UUID to a Modrinth project slug or 8-character project id. The project's icon replaces the generic tile glyph, its first non-animated gallery image can become the card background, and its dominant colour tints the memory bar only.

```json
{
  "artSource": ["preset", "modrinth"],
  "modpack": {
    "3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88": "cobblemon"
  }
}
```

Server owners can set this themselves with `[modpack: cobblemon]` in the description. A configured value always wins over the tag. The easiest way to fill the map is **Admin → NuCards → Choose pack**, which searches Modrinth and writes the slug for you.

**Bundled auto-detection** covers 14 modpacks that are published on Modrinth, matched against the egg name and Docker image:

- **Cobblemon:** Cobblemon Delta, COBBLEVERSE, Cobblemon Official (NeoForge), Cobblemon Official (Fabric)
- **Better MC:** BMC2 (Fabric), BMC4 (Forge)
- **Adventure:** Prominence II: Hasturian Era, The Pixelmon Modpack, Pokemon Elysium
- **Optimisation:** Fabulously Optimized, Vanilla Perfected, Sodium Plus
- **Other:** Create+, SkyBlock Enhanced

Loader-specific names win over family names, so `Better MC [FABRIC]` maps to BMC2 rather than BMC4.

Each entry stores the project's **stable Modrinth id** next to its readable slug, because Modrinth documents that slugs can change at any moment. Lookups try the id first and fall back to the slug, so a rename costs one extra request rather than the artwork.

`npm run verify:modpack-slugs` resolves each entry by id, cross-checks that the slug still points at the same project, and reports drift: a stale slug or a dead id is a warning with the value to replace, while an entry that resolves by neither key — or has lost its icon — fails the run. Re-run it before a release.

**Search fallback:** when an egg matches no bundled entry, the card asks Modrinth's modpack search once (cached for a day, misses for ten minutes) and uses the top result only if **every** meaningful word of the egg name appears in that title and **no other result** matches equally well. Loader words (`Fabric`, `Forge`, `NeoForge`, `Modpack`) and version numbers are ignored when comparing, and server platforms (`Paper`, `Vanilla`, `Rust`, …) are never searched at all.

A partial, tied or weak match is discarded, and the card keeps its game glyph and seeded cover — a wrong pack's artwork is worse than no artwork. This tier never overrides the bundled map, `modpack` or `[modpack: …]`.

**Reality check:** several very popular packs — ATM9, ATM10, Vault Hunters, RLCraft, and the CurseForge editions of Better MC — are CurseForge-only (or named differently) on Modrinth, so no automatic mapping exists for them. For those, set `modpack` explicitly if the pack exists on Modrinth under another name, or use `art` / `artByEgg` with your own image.

---

## Player counts (Minecraft)

Pterodactyl's server resources expose `current_state`, CPU, memory, disk, network and `uptime` — **never a player count**. Player numbers require querying the game server, which a browser cannot do (Minecraft uses a TCP handshake), so NuCards supports an optional third-party lookup instead.

```json
{
  "playersProvider": "mcsrvstat",
  "playersHosts": { "3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88": "mc.example.com:25565" },
  "playersMaxAge": 300
}
```

- `playersProvider`: `"none"` (default) or `"mcsrvstat"`. Only [mcsrvstat.us](https://mcsrvstat.us) is supported because it is the only tested provider that works without an API key.
- `playersHosts`: optional. Without it, the host comes from `[players: mc.example.com:25565]` in the description, then from the server's allocation address.

  The allocation address is only used when it is publicly routable. Loopback, link-local and RFC1918 addresses (`127.*`, `169.254.*`, `10.*`, `172.16–31.*`, `192.168.*`, plus CGNAT and IPv6 ULA) are skipped — a node's internal address must never be sent to mcsrvstat, and it could not answer anyway. On those panels, set `playersHosts` or the description tag explicitly.
- `playersMaxAge`: seconds a reading stays usable, default `300`. mcsrvstat caches for about five minutes upstream, so a lower value only adds requests, not accuracy.

**What the card does with it:** a fresh count becomes the activity line (`12 / 40 players`, plus uptime when the panel supplies it). If the count is stale, unavailable or the server is offline, the line falls back to **uptime**; if neither is meaningful it is omitted rather than filled with a status word. The status chip already says Running, Starting, Stopped or Suspended. A stale number is never presented as live. Offline and suspended servers make no requests at all, and non-Minecraft eggs are never queried.

**Privacy:** enabling this sends the server hostname to mcsrvstat.us on each cache miss, from the viewer's browser. Leave it `"none"` if that is not acceptable.

**Rust, ARK and other games:** not supported. BattleMetrics requires an API token, which would be readable by every panel user.

**Manually maintained counts:** with `readPlayersTag: true`, `[players: 12/40]` in the description is used when no provider is configured. It is only as accurate as whoever updates it.

### Full example

```json
{
  "artSource": "steam",
  "artByEgg": {
    "minecraft": "https://cdn.example.com/banners/minecraft.png"
  },
  "art": {
    "3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88": "https://cdn.example.com/banners/community.png"
  }
}
```

In that configuration Steam art is used for Rust, ARK and the other Steam titles; Minecraft servers use your uploaded banner; the one listed server uses its own image regardless of game; and anything unmatched keeps its seeded cover.

---

## Related settings

These live in the same config and are usually set once, panel-wide:

| Key | Values | Default |
|---|---|---|
| `tone` | `rosy`, `ebony`, `taupe`, `indigo`, `lavender` | `rosy` |
| `showAddress` | `true` / `false` | `false` |

`tone` is a NuCards fallback: the active NuFrame theme's `data-nf-tone` wins, and NuCards uses its own config value when the theme is inactive. Card backdrop and density are NuFrame-only settings; the panel writes `data-nf-bg` and `data-nf-density` onto `<html>` before first paint, the theme stylesheet applies the backdrop to `.ncd-card`, and NuCards consumes the density-derived `--nf-space-card` and spacing tokens. NuCards does not define duplicate background or density settings. While NuFrame is active, its backdrop setting overrides the per-egg `ncd-bg-*` presets; with the classic theme, those per-egg backgrounds remain in effect.

---

## Building & Testing

```bash
# Run unit tests
npx vitest run

# Typecheck TypeScript
npm run typecheck

# Build client bundle
npm run build

# Package into .pteroext distribution archive
npm run package
```

---

## Installation on Pterodactyl 2.0

### Web Admin
1. In Panel Admin → **Extensions** → **Install**, upload `nucards.pteroext` from the `release/` directory.
2. Toggle **Enable**.

### Artisan CLI
```bash
php artisan p:extension:install /path/to/release/nucards.pteroext --enable

# Enable or disable anytime
php artisan p:extension:enable nucards
php artisan p:extension:disable nucards
```

---

## License

MIT © Michael Hannan
