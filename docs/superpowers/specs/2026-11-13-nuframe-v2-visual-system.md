# NuFrame v2 — visual system

**Status:** accepted 2026-11-13. Supersedes the glassmorphism section of
`2026-11-12-nupanel-suite-design.md`.

**Why this document exists.** v1 was specified with adjectives ("glassmorphism",
"polished", "modern") and no visual invariants, so review had five behavioural
checks and zero visual ones. Every "this looks AI-generated" round was a missing
rule, not a missing opinion. The rules below are the ones that failed.

**References.** Soft card systems (generous radius, one hero figure per surface,
colour confined to chips) translated to dark, for an audience that runs game
servers. Terminal/distro vocabulary from the first brief is explicitly dropped:
no mono, no uppercase micro-labels, no hairlines as structure.

---

## 1. Tokens

Everything below is a CSS custom property on `:root`, overridden per tone by
`[data-nf-tone="…"]` on `<html>`.

| Token | Value (rosy default) | Rule |
|---|---|---|
| `--nf-surface-1` | `#1b181e` | card background |
| `--nf-surface-2` | `#221e25` | card hover, chips |
| `--nf-surface-3` | `#16131a` | inset wells only |
| `--nf-ink` | `#e9e5df` | names, values |
| `--nf-ink-muted` | `#a29b94` | labels, secondary |
| `--nf-ink-faint` | `#6f6a65` | eyebrow, units |
| `--nf-accent` | `#92828d` | interactive only: focus, hover fill, bar fill |
| `--nf-radius-card` | `16px` | cards |
| `--nf-radius-well` | `12px` | inset wells |
| `--nf-radius-control` | `10px` | buttons, tiles |
| `--nf-space-card` | `20px` | card padding (18px at compact density) |
| `--nf-gap` | `18px` | between card bands |
| `--nf-font` | Geist stack | one family, no mono |

**Status colours are not toneable.** `--nf-status-running #83a888`,
`--nf-status-starting #c2a173`, `--nf-status-stopping #b58585`,
`--nf-status-offline #7b7671`. A tone change must never make "offline" look
healthy.

**Tones:** `rosy` (#92828D), `ebony` (#545C52), `taupe` (#6C6061),
`indigo` (#2E294E, accent lightened to `#a79fd6`), `lavender` (#7D869C).
Tone changes surfaces only.

## 2. The two-object rule

A server card resolves into exactly **two** objects:

1. **Hero** — identity row plus one large figure (players online), 32px/600
   against a 12px/400 label. Ratio ≥ 2.5:1 is mandatory.
2. **Well** — one inset panel (`--nf-surface-3`, 12px radius) holding the
   remaining metrics as `label — value` rows.

Anything else (a third band, a two-column metric grid, a divider per row) breaks
the rule. The card must never read as a list of equal bands.

## 3. Identity ladder and artwork

| Level | What | Cost |
|---|---|---|
| L0 | eyebrow: `Paper 1.20.4 · EU-1` above the title | zero |
| base | tone preset from the accent (`wash`, `grid`, `weave`, `glow`, `none`) | zero, CSS only |
| L1 | procedural game motif, bundled data URI | zero, no network |
| L2 | admin URL — `config.art[uuid]`, then `config.artByEgg[gameKey]` | remote fetch |
| L2b | description tag `[banner: https://…]` | remote fetch |
| L2e | Steam CDN header art, `artSource: "steam"` only | third-party request |

**Resolution is an ordered chain, and every tier is a real `<img>`**, so an
error advances to the next candidate instead of leaving a hole:

```
art[uuid] → artByEgg[key] → description tag → steam header (opt-in) → motif
```

The tone preset is always painted underneath, so exhausting the chain still
leaves a composed card, never an empty one. The motif is the terminal tier: a
data URI cannot 404, needs no network and raises no licensing question.

**Rejected sources, and why:** bundling real key art is copyright infringement
in an MIT-licensed bundle; runtime lookup APIs (SteamGridDB and similar) require
a key, and `ExtensionConfig` is serialised into the page — the key would be
readable by every panel user and is a credential leak, not a feature.

**Scrim is mandatory** on every image tier:
`linear-gradient(to bottom, surface@45%, surface@78%, surface@94%, surface)` so
contrast never depends on the artwork.

**Steam is opt-in** (`artSource` defaults to `preset`). Enabling it makes the
panel fetch images from Valve's CDN, which reveals viewers' IPs to a third
party; the panel's own `img-src` CSP may also block it, in which case the chain
degrades to the motif. Minecraft, Paper, Fabric, Node and Python have no Steam
presence and rely on the motif or an admin URL. Uploads remain out of scope: the
SDK exposes `meta` and `config` only — no asset storage, no database.

## 3b. The hero is adaptive, because Pterodactyl has no player counts

Verified against the API: a server's resources are `current_state`,
`is_suspended`, `memory_bytes`, `cpu_absolute`, `disk_bytes`,
`network_rx_bytes`, `network_tx_bytes`, `uptime`. There is no player count, and
a browser cannot query a game server directly (Minecraft needs a TCP handshake).

So the hero resolves in this order and is **never empty**:

```
fresh player count → uptime → state (Stopped / Suspended / Starting / Unknown)
```

- A count older than `playersMaxAge` is not shown. A stale number presented as
  live is worse than uptime.
- A limit is never rendered without a count.
- `is_suspended` is a distinct state, not "offline".

### Providers

| Provider | Key | Works from browser |
|---|---|---|
| mcsrvstat.us v3 | none | yes — `access-control-allow-origin: *`, `players.online/max`, ~5 min upstream cache |
| BattleMetrics / Steam Web API | token / key | no — rejected, keys would be readable by every panel user |

Minecraft only. Opt-in (`playersProvider: "none"` by default) because it sends
the server hostname to a third party from the viewer's browser.

## 3c. Modpack art (Modrinth)

Same rule as every other art source: opt-in, cached, and failure is invisible.

- Icon: `raw_icon_url` in the 30px identity tile, replacing the glyph.
- Background: first non-`.gif` gallery image, above the motif and below any
  admin/banner URL, under the mandatory scrim.
- Colour: project `color` sets `--ncd-modpack`, consumed by the memory bar only.
  Chip, status colours and scrim never take the tint.
- One request per project per 24h, `sessionStorage`, failures cached 10 min.
- Modrinth asks for a unique `User-Agent`, which browsers forbid setting. That
  is the reason for the request budget, and the reason the feature is opt-in.

Most popular packs are CurseForge-only, so the bundled map ships only slugs
verified by `npm run verify:modpack-slugs`; everything else is explicit config
or a tag.

## 3d. Description tags are the per-server settings mechanism

The SDK exposes panel-wide `config` only — there is no per-server settings
storage — so per-server overrides live in the description:

| Tag | Effect |
|---|---|
| `[banner: https://…]` | background image |
| `[players: mc.example.com:25565]` | provider host |
| `[players: 12/40]` | manual count, only with `readPlayersTag: true` |
| `[modpack: cobblemon]` | Modrinth project |

Tags are user-editable, which is why anything derived from them is opt-in and
why `stripTags()` runs before the description is rendered.

## 4. Anti-list

Each of these shipped in v1 and each was called out as AI-generated:

- `backdrop-filter` / glass surfaces / any glow or `box-shadow` on status
- `!important` overrides keyed on host Tailwind class substrings
- monospace for prose, labels, buttons or statuses
- uppercase 11px micro-labels with letter-spacing
- icons above every metric (the "icon + label + bar" triple)
- a progress bar per metric (bars imply a shared axis; keep one, on memory)
- `transition: all`; pills at `9999px` except status chips
- equal-width button pairs; a kebab orphaned in the footer

## 5. Cross-extension contract

`nuframe` and `nucards` ship as separate bundles with no shared module. They
communicate through the DOM only:

- `nuframe` sets `data-nf-tone` and `data-nf-bg` on `<html>` from `config`.
- `nucards` reads those attributes, falling back to `rosy` / `wash`.
- Every token `nucards` consumes is read as `var(--nf-x, <standalone fallback>)`
  so disabling `nuframe` degrades rather than breaks.

## 6. Settings schema (`ExtensionConfig`)

```jsonc
{
  "tone": "rosy",              // rosy | ebony | taupe | indigo | lavender
  "background": "wash",        // wash | grid | weave | glow | none
  "density": "comfortable",    // comfortable | compact
  "artSource": ["preset", "steam", "modrinth"],   // any subset; default ["preset"]
  "art": { "<uuid>": "https://…" },
  "artByEgg": { "rust": "https://…", "minecraft": "https://…" },
  "modpack": { "<uuid>": "cobblemon" },            // Modrinth slug or project id
  "playersProvider": "none",                       // none | mcsrvstat
  "playersHosts": { "<uuid>": "mc.example.com:25565" },
  "playersMaxAge": 300,                            // seconds
  "readPlayersTag": false,                         // honour [players: 12/40]
  "showAddress": false
}
```

`config` is `Record<string, unknown>` — validate every field, fall back
silently, never throw during `setup()`.

## 7. Acceptance criteria

A card ships only if all six hold:

1. Six cards read as six distinct servers, not one repeated stamp.
2. Each card resolves into two objects (hero, well) at a glance.
3. Status survives greyscale — chip text and dot only, no colour-only signal.
4. `42%` and `11.6 of 12 GB` are distinguishable without a legend; a value at
   its limit is obvious.
5. No element closer than 14px to a card edge; one radius per tier.
6. Changing the tone changes surfaces only — status colours never shift.
