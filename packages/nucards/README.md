# @nupanel/nucards

> Enhanced server card replacements with game artwork, a status chip and live resource telemetry for **Pterodactyl 2.0**.

NuCards replaces the default Pterodactyl 2.0 server dashboard card and list views (`dashboard.serverCard`, `dashboard.serverList`) with a responsive card grid: the server name as the card's largest text, a quiet players-or-uptime line, an inset telemetry well, a status chip, and artwork that adapts to the game and to the individual server. Cards sit several to a row on wide screens and collapse to one column on mobile.

Part of the **NuPanel Modular Extension Suite**.

---

## Features

- **Game artwork**: a seeded cover generated per server (unique even when two servers run the same game), Steam key art for supported titles (opt-in), Modrinth and CurseForge pack art, and per-server or per-game custom image URLs.
- **Custom description banners**: server owners can set their own card background with a `[banner: https://...]` tag in the server description — no migrations, no backend.
- **Telemetry at a glance**: status chip (running, starting, stopping, offline, loading or the exact unavailable reason), players online, and CPU / memory / disk with a single meter under memory.
- **Responsive grid**: cards use an intrinsic 320px minimum, so a wide dashboard shows several per row and a phone shows one; hover is a gentle lift with a border highlight and reduced-motion support.
- **Scoped styling**: every class is prefixed `ncd-`, with no Tailwind preflight and no host overrides.
- **Standalone fallbacks**: fully operational whether installed independently or alongside the active `NuFrame` theme.
- **Admin artwork page**: **Admin → NuCards** searches Modrinth or CurseForge with loader/version filters, sorting and load-more, then attaches a pack (or a custom background URL) to any server, so packs dragged in by hand get real artwork without typing slugs. Rows without a pack are marked **No pack linked** instead of pretending a lookup is configured.
- **Game overrides**: point one server, or every server with a given egg, at a catalogue game key or a Steam app id from the same admin table — the answer for renamed, private or repackaged eggs.
- **Shared visuals bridge**: publishes a versioned visual store and one batched, cache-first endpoint for NuNav. NuNav can show matching icons and backgrounds without importing NuCards or making its own endpoint request.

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

Optional config keys control where card backgrounds come from. All are read from the extension config at startup; unset keys fall back to each server's seeded cover, so a fresh install needs no configuration at all and no two cards repeat.

The settings are declared by the extension's PHP provider and appear in **Admin → Extensions → NuCards**. Changes reach the cards after a page reload. Three per-server maps (`art`, `modpack` and `curseforge`) are also editable from **Admin → NuCards**, which is the easier path when there are more than a couple of servers.

### Admin → NuCards

`/panel/nucards` lists every server with a filter by name, UUID or egg. Each row has three independent actions:

- **Set game** stores a `game` entry for this server, or for every server using its egg, as a catalogue game key (which sets label, glyph, palette and cover) or a Steam app id (which adds key art only). **Clear** removes the entry. See [`game` — override the detected game](#game--override-the-detected-game).
- **Choose pack** opens a picker with **Modrinth** and **CurseForge** tabs. The Modrinth tab stores a slug in `modpack[<uuid>]`; the CurseForge tab stores a slug or numeric project id in `curseforge[<uuid>]`. Both tabs return 20 results at a time with **Load more**, and filter by loader and Minecraft version with relevance/downloads/newest/updated sorting. This is the reliable answer for packs that were installed by hand (dropped in by zip/Java), where no egg or file name identifies them. When search cannot find a renamed pack, the dialog also accepts a slug, project id, or a pasted project URL; the project is confirmed before saving so a typo cannot be stored.
- **Set URL** stores an `https://` image in `art[<uuid>]`, previewed before saving, and **Remove** clears it. If CurseForge artwork is missing or the keyless lookup is failing, this button is labelled **Set fallback** so the existing manual background path is one click away.

Every write goes through `/api/admin/extensions/nucards` and lands in the extension settings store, so it applies to everyone who views the dashboard — no migration, no per-card request. The page also shows a one-click **Enable Modrinth artwork** or **Enable CurseForge artwork** action when `artSource` does not include that provider, because picked packs have no effect until it does.

When either catalogue is on, rows with no explicit pack mapping say **No pack linked**; automatic egg detection may still supply artwork. A note above the table counts those rows in the current view and explains whether server-name detection is available; it does not invent a pack for a server that has none.

The page also reports the cached CurseForge state for every server that resolves to a CurseForge pack. **CurseForge lookup failed** means a recent warm attempt could not reach `curse.tools`; **CurseForge art not cached** means the pack has not been warmed yet. Cached CurseForge artwork and the manual `art` background continue to render, and affected rows offer **Set fallback** through the same background-URL dialog. This status is read from the extension cache, so loading the page never makes a third-party request; the explicit **Refresh** actions below are the only exception.

When a row is waiting on artwork, **Refresh art** on that row runs the same warm work as `nucards:visuals:warm` — the same target resolution and the same caches — and then reports the cache state again; **Refresh N unresolved** in the header does it for every such row in the current view. That is the in-page answer to “I just linked this pack”, with no shell needed. Two states are deliberately left out: **CurseForge has no screenshots** cannot change, because the pack author uploaded none, and `ready` already has artwork. A refresh also retries a lookup that failed inside its 12-minute failure window, which is usually exactly why someone is clicking it. Refreshes are capped at 12 requests a minute, and a view refresh starts no new lookup after 20 seconds; a lookup already in flight finishes. It says how many rows are still queued, so one pass cannot hold a PHP worker or the tab through a whole fleet. The cached manifest target lives for 15 minutes and plugin icons stay command-only, so a pack you just replaced still wants `nucards:visuals:warm --force`.

Only root administrators can open admin screens, so the page is safe to leave enabled on a shared panel.

All three maps are ordinary frontend settings stored as JSON text, so the Panel's own **Admin → Extensions** form shows them as textareas for bulk edits. The NuCards page is the normal way to change one server; the textarea is for pasting a whole map at once.

Artwork is resolved in this order, stopping at the first usable hit:

1. `art[<server uuid>]` — a custom URL for one server
2. `artByEgg[<game key>]` — a custom URL for every server of one game
3. `[banner: https://...]` in the server description — set by the server owner
4. Steam key art — only when `artSource` is `"steam"`
5. The linked pack's own gallery image, from Modrinth or CurseForge
6. `providerArt[<provider>]` — that provider's default background, when the pack has no usable screenshot
7. Seeded cover — generated from the server UUID, always available

The terminal tier is not one motif per game. Each cover is generated deterministically from the server's UUID: the game selects the palette and composition family, and the seed selects the hue, focal point, shapes and accent. Minecraft and Palworld get a voxel island, Rust a ringed planet, ARK and Valheim layered ridges, and other games aurora ribbons; a seeded sun anchors the upper right of every cover. Two Minecraft servers therefore look related without looking identical. The same server always gets the same cover, there is no network request, and the generated SVG is a data URI that cannot 404.

If an image fails to load (blocked by CSP, deleted, blocked network), the card drops to the next step in the list. It never renders an empty card. Every image is drawn under a fixed scrim, so contrast does not depend on the artwork.

All URLs must be `https://`. `http://`, `data:` and relative URLs are ignored.

### `artSource` — turn on third-party artwork

`"preset"` (default), `"steam"`, `"modrinth"` or `"curseforge"` — a single value or a list such as `["preset", "steam", "modrinth", "curseforge"]`. Steam, Modrinth and CurseForge are the only options that make requests to a third party, so all three are off unless you ask for them.

Enabling CurseForge fetches project metadata through the keyless `api.curse.tools` proxy and images from `media.forgecdn.net` or `edge.forgecdn.net`. That reveals viewers' IP addresses to those hosts. If the panel's CSP blocks either host, cards fall back to their seeded covers instead of breaking.

```json
{ "artSource": "steam" }
```

Enabling Steam art fetches `header.jpg` from Valve's CDN for supported games, which reveals your panel viewers' IP addresses to Valve. Two practical limits:

- **CSP**: if the panel's `img-src` policy blocks `shared.fastly.steamstatic.com`, the cards silently fall back to their seeded covers. Nothing breaks, you just get the bundled art.
- **Coverage**: Steam publishes wide key art only — a 460×215 `header.jpg` and a wide wordmark logo, never a square icon — so Steam can back a card's background but can never fill its 34px identity tile. The catalogue below supplies key art for 33 titles (Rust, ARK, Valheim, Palworld, 7 Days to Die, Terraria, Garry's Mod, Project Zomboid, DayZ, Satisfactory, Squad, Counter-Strike 2, Conan Exiles, The Forest, V Rising, Team Fortress 2, Left 4 Dead 2, Unturned, Arma 3, Space Engineers, Barotrauma, Factorio, RimWorld, Don't Starve Together, Starbound, Astroneer, No Man's Sky, Enshrouded, Grounded, Icarus, Eco, Stationeers, Core Keeper). Everything else keeps our own generated art — see [Game identity and our own artwork](#game-identity-and-our-own-artwork).

Steam art is only pushed when `artSource` includes `steam`. **Admin → NuCards** has an **Enable Steam artwork** action for that, next to the two catalogue buttons; the raw multiselect under **Admin → Extensions → NuCards** does the same. Eggs the catalogue does not know need `php artisan nucards:visuals:warm` to have discovered an app id first, because the dashboard never asks Valve itself.

### Game identity and our own artwork

One catalogue (`src/client/gameCatalog.ts`, mirrored for the backend in `server/Visuals/GameIdentity.php`) is matched against the egg name, Docker image, egg tags, startup command and server name. It drives four things that therefore always agree:

- the eyebrow label (`Minecraft`, `Factorio`, `FiveM`, …) and its glyph (`gamepad`, `flame`, `boxes`, `leaf`, `sparkles`, `server`);
- the Steam app id used by the `steam` art source;
- the seeded cover's palette hue and composition family;
- the identity the shared bridge gives NuNav.

38 games are catalogued. Games with no Steam store page — Minecraft, Minecraft Bedrock, FiveM, RedM, Vintage Story — still get their own palette, composition family and glyph, so their cards never fall back to the generic aurora. Egg names outside the catalogue stay on the neutral `server` glyph, the generic cover and the label `Server` rather than guessing a game.

Because Steam has no square icon, the card's identity tile is our own: a linked Modrinth pack icon when one exists, otherwise the catalogue glyph. The same glyph and a wash in the seeded cover's hue are what NuNav draws for the matching row, so the two surfaces agree with no extra request.

The catalogue is mirrored in PHP; `tests/gameCatalog.parity.test.ts` fails if the two copies drift in key, order, pattern, label, glyph or app id.

**Eggs outside the catalogue.** While `artSource` includes `steam`, `php artisan nucards:visuals:warm` asks Valve's keyless store search for an egg the catalogue cannot identify, so uncommon titles still get key art without a code change. Acceptance is strict, because a wrong app id paints the wrong game on a card:

- every meaningful word of the cleaned egg name must appear as a whole word in the result title, so `Sunken` never matches `Sunkenland`;
- packaging words (`dedicated`, `server`, `steamcmd`, `linux`, `docker`, …), bracketed qualifiers and version tokens are removed before searching;
- only `type: app` results with a positive integer id count, and **exactly one** may match — zero results or a tie is a miss, never a guess;
- terms shorter than three characters are never searched.

A hit is cached for 30 days and a miss for one day, so a fleet running the same egg costs one request. The dashboard never waits on Valve: the endpoint only reads the cache. Nothing is fetched unless `steam` is enabled, no API key exists to leak, and the search sends the egg name — not viewer IPs or server addresses — from your panel server to `store.steampowered.com`. `--force` repeats the search. The matcher's fixtures live in `server/Visuals/fixtures/steam-search.json`; `npm run verify:steam-fixtures` executes them on a host with PHP 8.3 and reports a skip where PHP is unavailable.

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

### `game` — override the detected game

Maps a **server UUID or egg name** to a catalogue game key, or to a Steam app id. Use it when the egg name says nothing useful: a provider-renamed egg, a private build, a repackaged server.

```json
{
  "game": {
    "3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88": "factorio",
    "Paper": "minecraft",
    "7 Days to Die": "251570"
  }
}
```

| Value | Effect |
|---|---|
| `factorio` (any catalogue key) | Sets the label, glyph, palette, seeded cover and the catalogue's Steam art |
| `730` or `steam:730` | Adds Steam key art only; the label stays whatever detection produced |

A server UUID entry wins over an egg-name rule. Keys and values are case-insensitive, unknown game keys and non-positive ids are rejected by the admin API and ignored by the card — never guessed. An override replaces automatic detection completely, and a Steam app id override replaces the catalogue id.

**Admin → NuCards** has a **Game** column that writes this map: pick a game from the catalogue or type an app id, then choose *This server only* or *Every <egg> server*. *Clear* removes the entry. The map is also a normal settings textarea in **Admin → Extensions → NuCards**, which is the bulk path.

An override also stops explicit warm work from searching Valve's store for that server: an explicit choice is not second-guessed.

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

Valid game keys: `rust`, `ark`, `valheim`, `palworld`, `7dtd`, `terraria`, `gmod`, `zomboid`, `dayz`, `satisfactory`, `squad`, `cs2`, `conan`, `forest`, `vrising`, `tf2`, `l4d2`, `unturned`, `arma3`, `spaceengineers`, `barotrauma`, `factorio`, `rimworld`, `dst`, `starbound`, `astroneer`, `nomanssky`, `enshrouded`, `grounded`, `icarus`, `eco`, `stationeers`, `corekeeper`, `vintagestory`, `fivem`, `redm`, `bedrock`, `minecraft`.

Per-server `art` always wins over `artByEgg`. Both are matched case-insensitively against the egg name, Docker image, egg tags and startup invocation, so a `Paper` egg resolves to `minecraft` and SteamCMD games work without an egg name being exposed by the list API.

### `providerArt` — one fallback background per provider

Maps a pack provider to the image every card should use when that provider's pack has no usable screenshot. It sits between the pack's own gallery image and the generated cover, so a real screenshot still wins, and a manual background is never overridden.

```json
{
  "providerArt": {
    "curseforge": "https://cdn.example.com/banners/curseforge-pack.png",
    "modrinth": "https://cdn.example.com/banners/modrinth-pack.png"
  }
}
```

This is the direct fix for the CurseForge packs that publish no screenshots at all (the 13 listed under [`curseforge`](#curseforge--curseforge-modpack-art)): one entry gives every one of them real art instead of the generated cover, while **Admin → NuCards** keeps labelling them **CurseForge has no screenshots** and offering a per-server **Set fallback**.

Only `modrinth` and `curseforge` keys are read; anything else is ignored, and the URL must be `https://` like every other background. A server whose pack has not been warmed yet is left alone, because the card's own lookup may still find a screenshot. It is a `textarea` setting in **Admin → Extensions → NuCards**, like the other maps.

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

**Modrinth search fallback:** when an egg matches no bundled entry, the card asks Modrinth's modpack search once (cached for a day, misses for ten minutes) and uses the top result only if **every** meaningful word of the egg name appears in that title and **no other result** matches equally well. Loader words (`Fabric`, `Forge`, `NeoForge`, `Modpack`) and version numbers are ignored when comparing, and server platforms (`Paper`, `Vanilla`, `Rust`, …) are never searched at all.

A partial, tied or weak match is discarded, and the card keeps its game glyph and seeded cover — a wrong pack's artwork is worse than no artwork. This tier never overrides the bundled map, `modpack` or `[modpack: …]`.

### `curseforge` — CurseForge modpack art

Maps a server UUID to a CurseForge project slug or numeric project id. This is the counterpart to `modpack` for the many packs that are published only on CurseForge: ATM9, ATM10, Vault Hunters, RLCraft, DawnCraft, the CurseForge Better MC editions and the rest of the bundled catalogue below.

```json
{
  "artSource": ["preset", "curseforge"],
  "curseforge": {
    "3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88": "all-the-mods-9"
  }
}
```

Server owners can set this themselves with `[modpack: curseforge:all-the-mods-9]` in the description; the unprefixed tag remains Modrinth. A configured value always wins over the tag, and the explicit CurseForge map wins over every other tier when CurseForge is enabled.

**Manifest-first detection.** When CurseForge is enabled, `nucards:visuals:warm` (or an **Admin → NuCards** refresh) reads `manifest.json` (at the server root or under `modpack/`) through Wings. If the manifest exposes the parent pack `projectID`, that numeric id is used directly and verified as a modpack. Standard CurseForge manifests usually list only child mod project ids, so the command then resolves the manifest’s real `name` with a strict exact-title or exact-slug match; near matches are rejected rather than guessed. The CurseForge app’s `minecraftinstance.json` `installedModpack.projectID` is used when present. The resolved identity is cached and sent to the card by the visual bridge, so the browser does not re-search a pack the manifest already identified.

**Fallback auto-detection** covers 27 verified CurseForge packs, matched against the egg name and Docker image. It runs only when no explicit mapping, tag, or manifest target won:

- **All the Mods:** ATM6, ATM8, ATM9, ATM9 Sky, ATM9 Expert, ATM9 No Frills, ATM10, ATM10 Sky, ATM11
- **Vault Hunters:** Third Edition, Second Edition
- **Adventure:** RLCraft, RLCraft Dregora, DawnCraft, Better MC (Forge BMC4, Fabric BMC2, NeoForge BMC5), The Pixelmon Modpack
- **Create:** Create Astral, Create: Above and Beyond, Create: Arcane Engineering
- **Skyblock / progression:** SkyFactory 4, SevTech: Ages, MeatballCraft, GreedyCraft, FTB Skies, FTB StoneBlock 3

Specific variants are checked before their base pack, so `All the Mods 9 - To the Sky` maps to ATM9 Sky rather than ATM9.

The project's icon replaces the tile glyph. Its **largest non-animated screenshot at least 960 px wide** can become the card background: curse.tools reports no dimensions, so a warm run measures the first four images' headers with a 32 KB range request each, keeps the largest at or above the minimum, and falls back to the widest measured one when the whole gallery is smaller. Ties go to the wider image, then the taller, then the API's own order, so the same payload always yields the same URL. A pack that has no screenshot (ATM9, for example) still gets its icon. Measuring touches only `media.forgecdn.net`, at most four images per project, and only when that project's 24-hour cache is cold or forced.

CurseForge backgrounds therefore depend on what the pack author uploaded. ATM9, ATM11, ATM6, RLCraft, Vault Hunters 2, The Pixelmon Modpack, Create: Above and Beyond, SkyFactory 4, SevTech, MeatballCraft, FTB Skies, FTB StoneBlock 3 and Better MC (NeoForge) publish no screenshots at all, so their cards use [`providerArt.curseforge`](#providerart--one-fallback-background-per-provider) when it is set and the generated cover otherwise. **Admin → NuCards** labels that state **CurseForge has no screenshots · fallback art in use** and offers **Set fallback**, rather than leaving it to look like a failed lookup. CurseForge project ids are stable, so each entry stores the numeric id next to its slug. Lookups try the id first and fall back to the slug. The browser cache holds hits for a day and misses for ten minutes per key.

A standard CurseForge manifest is not a reliable parent-pack identity: its `files[].projectID` entries identify child mods, not the pack itself. NuCards therefore promotes only an explicit parent id from the manifest or CurseForge instance metadata; otherwise it resolves the manifest’s pack name and keeps the catalogue as the final fallback. Run `php artisan nucards:visuals:warm --force` after adding or replacing a server pack.

**Search fallback:** when an egg matches no bundled entry, the card asks CurseForge's modpack search once, sorted by downloads. CurseForge search is fuzzier than Modrinth's, so the fallback is stricter: every meaningful word of the query must appear in a candidate title, a single-word query must be at least seven characters, and any tie is rejected. The bundled map resolves common variant families; use the admin picker for an unbundled variant. Number words are compared as numbers, so `Vault Hunters 3` matches `Vault Hunters Third Edition`.

A partial or weak match is discarded, and the card keeps its game glyph and seeded cover — a wrong pack's artwork is worse than no artwork. This tier never overrides the bundled map, `curseforge` or `[modpack: curseforge: …]`.

**Limitation:** the official CurseForge API requires an API key and cannot be used from a browser, so NuCards uses the keyless `api.curse.tools` proxy. If that proxy is unavailable, cards keep any cached CurseForge art and otherwise use their seeded covers; the admin picker reports the failed search instead of storing a guess, and **Admin → NuCards** marks servers whose CurseForge metadata could not be cached. **Refresh art** on such a row retries the lookup immediately once the proxy is back, and a fallback background URL can be set without waiting at all. Bundled CurseForge slugs are verified by hand against the live API; `npm run verify:modpack-slugs` covers only the Modrinth catalogue.

### `detectByName` — opt-in server-name fallback

Off by default. When enabled, a card that still has no pack after config, description tags, the bundled maps and the egg search may search the enabled catalogues using meaningful words from the **server name**. It is deliberately stricter than the egg fallback:

- It still requires every meaningful word to appear in exactly one candidate title; ties and partial matches are rejected.
- A single-word match must be at least seven characters, so a server called `Atlas` cannot inherit a pack tile while `Cobblemon` or `RLCraft` can.
- Server noise such as `SMP`, `Network`, `Community`, `Survival`, `Modded` and loader words is removed before searching.
- It only runs for Minecraft or unidentified eggs; a Rust server briefly named after a pack cannot inherit Minecraft art.

```json
{ "artSource": ["preset", "modrinth", "curseforge"], "detectByName": true }
```

Name results have their own cache, so a loose egg match is never reused as a name match. If no strong result exists, the preset cover remains and the tile title says that no modpack is linked.

**Reality check:** bundled detection and the keyless CurseForge search now cover the most common CurseForge-only packs, but catalogue search is not a guarantee. A renamed pack, a private pack or one missing from both catalogues still needs an explicit `modpack` / `curseforge` entry, or `art` / `artByEgg` with your own image.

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
- `playersMaxAge`: seconds a reading stays fresh, default `300` and effective minimum `300`. At expiry NuCards refetches; returning to the tab also triggers a refresh because background timers are throttled. mcsrvstat caches each lookup for about five minutes upstream, so a shorter interval returns the same reading and only adds requests. A value below 300 saved by an older version is left untouched and treated as 300; it is not rewritten.

**What the card does with it:** a fresh count becomes the activity line (`12 / 40 players`, plus uptime when the panel supplies it). When a reading passes `playersMaxAge`, it is refetched; if that refresh fails, the last count stays visible with a `stale` marker instead of being silently replaced by uptime. If no count has loaded, or the server is offline, the line falls back to **uptime**; if neither is meaningful it is omitted rather than filled with a status word. The status chip already says Running, Starting, Stopped or Suspended. A stale number is marked stale and is never presented as live. Offline and suspended servers make no requests at all, and non-Minecraft eggs are never queried.

**Privacy:** enabling this sends the server hostname to mcsrvstat.us for the initial lookup and each refresh, from the viewer's browser; mcsrvstat caches upstream for about five minutes. Leave it `"none"` if that is not acceptable.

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

## Shared visuals bridge (Phase 1)

NuCards owns the visual data; NuNav only reads it. The dashboard request never
performs a third-party catalogue lookup.

### Client store

NuCards installs one versioned store during `setup`, before registering the
dashboard views:

```ts
window.__nuPanelVisualsV1
```

It is version `1`, keyed by server UUID, and exposes `ensure`, `get`,
`getSnapshot`, `subscribe` and `invalidate`. `ServerList` primes the visible
server set with one `ensure` call; each card subscribes to the store rather than
fetching its own visual. Calls are normalized and deduplicated into batches of
at most 100 UUIDs.

After installation, setup dispatches `nupanel:visuals-ready` with
`{ version: 1, storeId }`. A NuNav bundle that loads later can bind to the same
store without polling. When NuCards is not installed, NuNav keeps its initials
fallback.

### `GET /api/client/extensions/nucards/visuals`

```text
GET /api/client/extensions/nucards/visuals?servers[]=<uuid>&servers[]=<uuid>
```

This is a panel client API route. It uses the signed-in user's session, the
normal client API middleware and the standard client throttle. UUIDs are
filtered through the user's accessible servers; unknown or inaccessible UUIDs
are omitted rather than returning a per-server `403`, so the endpoint cannot be
used to probe another account's servers.

- `servers` must be an array and may contain at most 100 entries; a larger
  request returns `400`. Malformed UUIDs are ignored.
- A successful response always has `schemaVersion: 1`, `generatedAt`, and a
  `servers` object keyed by UUID. An empty `servers` object means no requested
  server had a visual; it is not an error.
- The server builds background candidates from local config, the server
  description's banner tag, optional Steam art and cached Modrinth metadata.
  It also publishes the resolved `modpack` identity (including
  `source: "manifest"`), so the card does not fall back to a different local
  match when Wings supplied a manifest target. It reads no JAR files and makes
  no third-party request while serving the endpoint.
- `pluginIcons` contains entries only when the user has `file.read` permission
  for that server; otherwise it is empty and `capabilities.plugins` is `false`.

Example response:

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-11-14T12:00:00Z",
  "servers": {
    "3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88": {
      "revision": "…",
      "identity": {
        "label": "Minecraft",
        "glyph": "gamepad",
        "gameKey": "minecraft"
      },
      "background": {
        "candidates": [
          { "url": "https://cdn.example.com/banner.png", "source": "config" }
        ]
      },
      "icon": null,
      "modpack": {
        "provider": "curseforge",
        "id": "715572",
        "slug": null,
        "source": "manifest"
      },
      "pluginIcons": [],
      "capabilities": { "plugins": true }
    }
  }
}
```

Responses carry `Cache-Control: private, no-cache` and an `ETag`. A matching
`If-None-Match` returns `304`, so the client can refresh freshness without
re-downloading unchanged artwork. Either a `404` (for example, an older NuCards
backend without this route) or a `401`/`403` makes the client store terminal for
that page session; cards keep their local artwork and NuNav keeps its initials.
Image failures are handled separately by the UI candidate chain and do not
disable the bridge.

### Warming caches with `nucards:visuals:warm`

Because the endpoint is cache-first, third-party metadata is warmed explicitly. **Admin → NuCards** can do the same artwork work without a shell — per row, or for the unresolved rows in the current view. The command remains the way to warm a whole fleet, rotate plugin icons and use `--force`:

```bash
# Warm every server
php artisan nucards:visuals:warm

# Warm one server by UUID, short identifier, or exact name
php artisan nucards:visuals:warm 3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88
php artisan nucards:visuals:warm "Atlas SMP"

# Re-read the plugin manifest instead of using its short cache
php artisan nucards:visuals:warm atlas --force
```

For each selected server the command:

1. resolves a configured, manifest-derived, or fallback-detected Modrinth or
   CurseForge modpack, when present, and caches its project metadata (icon,
   gallery image and title);
2. when the egg is not in the game catalogue and `steam` is enabled, searches
   Valve's store for one unambiguous app id and caches the hit or miss;
3. reads `.nucards/plugins.json` through Wings, if present; and
4. resolves the manifest's SHA-512 hashes through Modrinth and caches up to
   eight verified plugin icons.

Run it after changing a pack mapping, installing or updating plugins, or writing
a plugin manifest. It never scans JARs. `--force` bypasses the manifest cache,
re-resolves the server's pack metadata and refreshes the plugin-icon cache
immediately, so a replaced pack is measured again. A missing or invalid
manifest clears that server's cached plugin icons. Per-server failures are
reported and the command continues with the next server.

The manifest is optional and lives at `.nucards/plugins.json` in the server
directory. It is untrusted input and must use this shape:

```json
{
  "schemaVersion": 1,
  "plugins": {
    "worldguard": {
      "file": "worldguard-bukkit-7.0.9.jar",
      "sha512": "<128 hexadecimal characters>",
      "projectId": "9hx3g0l2",
      "name": "WorldGuard"
    }
  }
}
```

`file` is a plain `.jar` filename used for display, `sha512` is required for an
automatic icon, and `projectId` and `name` are optional. The hash must match a
Modrinth version for the icon to be treated as verified.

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
