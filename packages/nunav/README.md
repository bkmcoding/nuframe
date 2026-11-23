# @nupanel/nunav

> Global server switcher for **Pterodactyl 2.0**.

NuNav adds one server switcher to the panel shell, not one per server page. It
loads the servers the signed-in account can access, filters them through the
panel API, and keeps the current server sub-route when switching.

Part of the **NuPanel Modular Extension Suite**.

---

## Features

- **Global trigger**: registered at `nav.items.after`, so the switcher is
  available from the dashboard, account pages, and every server page.
- **Configurable shortcut**: defaults to `Cmd+K` / `Ctrl+K`, and accepts a
  panel-wide shortcut such as `mod+shift+p`. `mod` maps to Command on macOS and
  Control elsewhere; the original Ctrl+K also keeps working on macOS.
- **Favorites and recents**: star any result to pin it into a Favorites section.
  Recently opened servers appear in a Recent section. Both are stored in this
  browser only and are only rendered while the server is still accessible.
- **Optional offline results**: hide known offline, suspended and failed-install
  servers. `unknown` stays visible because the list endpoint cannot prove live
  power state.
- **Result ordering**: keep panel order or sort by name, status, or recently
  opened. Favorites render first, then Recent, then All servers.
- **Real accessible-server list**: `GET /api/client?per_page=100`; the panel
  enforces access. NuNav does not add a client-side permission bypass.
- **Server-side search for large fleets**: typing sends the API's `filter[*]`
  query, so a fleet larger than one page is searchable rather than silently
  truncated. The footer says when only the first 100 are shown.
- **Sub-route retention**: switching from `/server/atlas/files/edit?path=…`
  keeps the same page, query, and hash on the target server.
- **Accessible dialog**: dialog/listbox semantics, `aria-activedescendant`,
  arrow/Home/End/Enter handling, focus trap, focus restore, Escape, and an
  overlay click target.
- **NuFrame token layer**: surfaces, ink, status colours, radii, and spacing are
  read as `var(--nf-*, fallback)` inside `.nn-root`. No `:root` overrides, no
  Tailwind preflight, and no host element resets.
- **Optional NuCards visuals**: when NuCards is installed, rows show its game
  glyph and a wash seeded from the matching cover hue. Without that store, or
  until it responds, rows keep their initials.

The list endpoint reports installation and suspension states, not live power
state. The palette therefore does not invent a green “running” dot.

---

## Shared visuals and the initials fallback

NuNav has no NuCards import or package dependency. When NuCards is installed, its
client setup installs a versioned global store:

```ts
window.__nuPanelVisualsV1 // version 1
```

NuNav reads the store's `ensure`, `get` and `subscribe` methods. It never calls
`/api/client/extensions/nucards/visuals` directly; the store owns batching,
deduplication and the request. The server list still comes from
`GET /api/client?per_page=100` and is not changed by this bridge.

While the palette is open, NuNav re-checks the global store and watches
`nupanel:visuals-ready` for a late NuCards install. Closing the palette removes
the listener and store subscription. Opening re-checks the store, so an install
that happened while the palette was closed is still picked up. When a compatible
store exists, NuNav asks it to `ensure` the current server UUIDs; the store may
serve cached values or make one batched request.

Rows use the store when it has data, in this order:

- **Icon**: a canonical image icon when NuCards has one (a linked Modrinth
  pack), otherwise the card's own game glyph — `gamepad`, `flame`, `boxes`,
  `leaf`, `sparkles` or `server` — tinted with the game's accent hue. The
  server-name initial is only used when there is no bridged visual at all, or
  when the bridge sends a glyph this build does not know.
- **Background**: the first usable candidate image as a low-opacity wash. When a
  visual has no image candidate, a seeded wash takes over in the same hue as the
  card's generated cover, so a default install (no custom art, Steam art off)
  still shows a background that matches the card. Both washes fade before the
  server name so row text keeps its contrast.
- If an image icon fails, the row falls back to the glyph; a failed background
  advances to the next candidate and then to the seeded wash.
- Plugin icons are intentionally ignored in Phase 1.

The glyphs, the hue table and the seeded-wash algorithm are NuNav's own copy of
NuCards' identity contract (`src/client/identity.ts`). NuNav still has no
package dependency on NuCards; `tests/identity.test.ts` pins the copied hue table
and seed sequence to the files NuCards owns, so the two cannot drift silently.

The fallback is not an error state:

- The initial is the first character of the server name, uppercased (`?` for an
  empty name). It renders immediately with no spinner.
- If NuCards is disabled, older than the visuals bridge, has no compatible
  store, or its endpoint returns `404`, `401` or `403`, rows stay on initials.
  NuNav does not retry per row or fetch the endpoint itself.
- A missing background does not change row height or remove the server name;
  the visual is additive.

This makes NuNav fully usable on its own. The bridge only replaces the initial
with artwork once the shared store has a visual for that UUID.

---

## Settings

Administrators can change these in **Admin → Extensions → NuNav**. Defaults
preserve the original switcher behavior.

| Setting | Default | What it does |
| --- | --- | --- |
| Show recently opened servers | On | Shows the Recent section. |
| Recent servers to show | 5 | Caps Recent at 3, 5, or 8 rows. |
| Enable favorites | On | Shows row stars and the Favorites section. |
| Show offline servers | On | Keeps known offline / suspended / failed-install rows visible. |
| Result order | Panel default | Panel order, name, status, or recently opened. |
| Keyboard shortcut | `mod+k` | Requires Command/Ctrl/Alt; accepts `mod+shift+p` style tokens. |

Favorites, recents, and the active search scope live in this browser's
`localStorage`. They are not panel-account data and do not sync across devices.

---

## Extension Manifest

- **ID**: `nunav`
- **Type**: Client extension with a PHP settings provider
- **Slot**: `nav.items.after`
- **Scoped Prefix**: `nn`
- **Entry**: `dist/client.js`
- **Provider**: `NuNav\NuNavProvider`
- **Autoload**: `NuNav\` → `server`
- **PHP**: `^8.3`

---

## Building & Testing

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run package
```

`npm run package` writes `nunav.pteroext` in the package directory; the
workspace release step copies it to `release/`.

---

## Installation on Pterodactyl 2.0

### Web Admin

1. In Panel Admin → **Extensions** → **Install**, upload
   `release/nunav.pteroext`.
2. Toggle **Enable**.

### Artisan CLI

```bash
php artisan p:extension:install /path/to/release/nunav.pteroext --enable
php artisan p:extension:enable nunav
php artisan p:extension:disable nunav
```

The extension can be enabled without NuFrame. NuFrame only supplies the shared
visual tokens; NuNav's local fallbacks keep the palette usable.

---

## License

MIT © Michael Hannan
