# NuPanel Modular Suite for Pterodactyl 2.0

> A modular suite of independent extensions and one optional CSS-only theme for **Pterodactyl 2.0**: global colour presets, enhanced server cards, live console log inspection, and a global server switcher.

---

## Architecture & Suite Philosophy

The NuPanel suite is built on Pterodactyl 2.0's native extension and theme engine, with no core modifications:

- **Native Pterodactyl 2.0**: NuFrame is a CSS-only `type: "theme"` package; NuCards, NuConsole and NuNav are independent client extensions.
- **Zero Core Modifications**: No core file changes, vendor overrides or suite-package database migrations. The standalone NuLaunchpad extension owns its extension table through its own migration. Install, enable, disable or remove packages without touching the panel checkout.
- **Decoupled Cherry-Pick Modularity**: Each package is a separate workspace and `.pteroext` archive. NuFrame can be activated as the panel theme; the companion extensions can be enabled independently.
- **Design Token Hierarchy with Standalone Fallbacks**: NuFrame maps the panel's host tokens globally and exposes the `--nf-*` contract. NuCards, NuConsole and NuNav keep local fallbacks and work with the classic theme.
- **Shared workspace tooling**: The private `@nupanel/workspace` root owns the shared PostCSS setup and release scripts. Package manifests keep only package-local build dependencies.
- **Scoped CSS for Extensions**: Companion bundles use `ncd-`, `nc-` and `nn-` prefixes, scope custom properties to their own root, and disable Tailwind preflight so no host element resets leak in. NuFrame is the deliberate exception: a theme stylesheet overrides host design tokens under `.dark`, without `!important`, `@layer` or host component-class selectors.

---

## Feature Matrix

| Package | Manifest ID | Type / Integration | Prefix | Standalone Capable | Key Highlights |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **[NuFrame](packages/nuframe)** | `nuframe` | Pterodactyl theme (CSS-only) | global host tokens | Yes, as a theme | Five colour presets, five card backdrops, two densities, host surfaces/text/brand/status/charts, terminal/editor/selection/scrollbars, browser-chrome colour. |
| **[NuCards](packages/nucards)** | `nucards` | Component replacement (`dashboard.serverCard`) | `ncd-` | Yes | Responsive server cards, egg artwork, banner tags, telemetry, standalone fallbacks. |
| **[NuConsole](packages/nuconsole)** | `nuconsole` | View layer (`server.terminal`) | `nc-` | Yes | Inline severity-colored live logs, filters, search, configurable follow/timestamps/density, and copyable reports. |
| **[NuNav](packages/nunav)** | `nunav` | Global nav slot (`nav.items.after`) | `nn-` | Yes | Real `Cmd+K` / `Ctrl+K` switcher and sub-route retention. |
| **[NuLaunchpad](extensions/nulaunchpad)** | `nulaunchpad` | Standalone account screen + admin catalog | `nlp` | Yes | Home-lab links, HTTP health, permission-aware server power controls. |

NuFrame must be **enabled and activated** as a theme. Enabling it alone does not change the panel.

NuLaunchpad is distributed from this repository but is **not** a NuPanel suite
package: it has a PHP provider and an extension-owned migration, so it lives in
`extensions/` rather than the client/theme-only `packages/*` workspace. It has
its own lockfile and toolchain and is deliberately excluded from the root
`build:all`, `package:all`, and `verify-all-packages.js` commands.

---

## Suite Packages

### 1. NuFrame (`packages/nuframe`)

Global design system and colour theme. Five presets (rosy, ebony, taupe, indigo,
lavender) remap the panel's surfaces, text, brand, statuses, charts, sidebar,
terminal, editor, selection, scrollbars and browser-chrome colour. Five card
backdrops (wash, grid, weave, glow, none) and two densities (comfortable,
compact) are written by the panel as `data-nf-*` attributes. NuFrame also
defines the `--nf-*` tokens that NuCards consumes.

### 2. NuCards (`packages/nucards`)

Server card replacements with game artwork, banner tags and telemetry. Reads
NuFrame's `data-nf-tone` attribute and uses its `--nf-space-card` density token,
with local fallbacks when the NuFrame theme is not active. NuFrame's
`data-nf-bg` backdrop is applied by the theme stylesheet; with the classic
theme, NuCards keeps its per-egg `ncd-bg-*` backgrounds.

### 3. NuConsole (`packages/nuconsole`)

Inline console log section below the stock terminal. It subscribes to the
panel's existing socket, appends output to a configurable session buffer (500
lines by default), and offers severity-colored lines, filters, search,
follow/pause, timestamps, density, and copy formats. The stock terminal remains
the only command and power surface.

### 4. NuNav (`packages/nunav`)

Global server switcher. The palette loads the servers the account can access
from `/api/client`, searches large fleets on the server, and preserves the
current sub-route when switching. It is mounted from `nav.items.after` and does
not wrap or reimplement the panel layout.

---

## Monorepo Structure

```
nuframe/
├── packages/
│   ├── nuframe/                # CSS-only theme (@nupanel/nuframe)
│   ├── nucards/                # Server card replacements (@nupanel/nucards)
│   ├── nuconsole/              # Console log observability (@nupanel/nuconsole)
│   ├── nunav/                  # Spotlight switcher (@nupanel/nunav)
│   └── shared/                 # Ambient TypeScript SDK types
├── extensions/
│   └── nulaunchpad/            # Standalone PHP + client launchpad extension
├── scripts/
│   ├── package-all.js          # Builds and collects suite .pteroext archives
│   ├── verify-workspaces.js    # Workspace and naming checks
│   └── verify-all-packages.js  # Manifest, build and archive checks
├── release/                    # Generated distribution archives
└── README.md
```

`extensions/nulaunchpad` is intentionally outside `packages/*` and the root
workspace. It has its own `package-lock.json`, Tailwind 4 Vite setup and PHP
tests; see its [README](extensions/nulaunchpad/README.md) for commands.

---

## Building & Packaging

### Prerequisites

- **Node.js**: `≥ 20.0.0`
- **npm**: `≥ 10.0.0`
- **zip** CLI utility

### Monorepo workflows

```bash
npm install
npm run typecheck      # all workspaces
npm test               # all package unit tests
npm run build:all      # build every package
npm run package:all    # build and collect archives into release/
node scripts/verify-workspaces.js
node scripts/verify-all-packages.js
```

### Individual packages

```bash
# CSS-only theme
cd packages/nuframe
npm run build          # writes dist/theme.css
npm run verify         # manifest, tokens, presets and contrast audit
npm run package        # build + verify + nuframe.pteroext

# Client extensions
cd packages/nucards    # or nuconsole / nunav
npm run typecheck
npm run test
npm run build          # writes dist/client.js
npm run package

# Standalone extension
cd extensions/nulaunchpad
npm install
npm run check          # typecheck, tests, build
npm run package        # writes nulaunchpad.pteroext
```

---

## Installation on Pterodactyl 2.0

Archives live in `release/`: `nuframe.pteroext`, `nucards.pteroext`,
`nuconsole.pteroext`, `nunav.pteroext` and `nulaunchpad.pteroext`.

### Method 1: Admin web interface

1. Log in as an administrator.
2. Go to **Admin → Extensions** and install the desired archives.
3. Enable the packages you want.
4. For NuFrame, go to **Admin → Themes**, select NuFrame and click **Activate**.
5. Choose **Settings** on the NuFrame card to select a colour preset.

### Method 2: Artisan CLI

```bash
# Install and enable the theme, then activate it
php artisan p:extension:install /path/to/release/nuframe.pteroext --enable
php artisan p:theme:activate nuframe

# Companion extensions
php artisan p:extension:install /path/to/release/nucards.pteroext --enable
php artisan p:extension:install /path/to/release/nuconsole.pteroext --enable
php artisan p:extension:install /path/to/release/nunav.pteroext --enable

# Standalone extension
php artisan p:extension:install /path/to/release/nulaunchpad.pteroext --enable
```

To return the panel to classic, run `php artisan p:theme:activate classic` or
activate another theme in **Admin → Themes**.

### Local development

```bash
# NuFrame is plain CSS: rebuild it after editing src/theme.css.
npm --prefix packages/nuframe run build
php artisan p:extension:dev /path/to/nuframe/packages/nuframe --watch
```

The extension dev watcher does not run NuFrame's PostCSS build. Rerun
`npm run build` in `packages/nuframe` after each theme CSS change.

---

## Verification

```bash
npm test                            # unit tests across the suite workspace
node scripts/verify-workspaces.js   # workspace shell and naming
node scripts/verify-all-packages.js # suite manifests, built output and release archives

# Standalone extension (not covered by the suite commands above)
cd extensions/nulaunchpad
npm run check
```

NuFrame's own verifier runs as part of `npm run package` and checks the manifest
(`type: "theme"`, `dist/theme.css`, parent `classic`, dark scheme), the three
server-rendered settings, all five exact tone values, all five backdrops, both
densities, the required host-token map, browser-chrome colour, the documented
`.ncd-card` backdrop hook, absence of a client bundle/`!important`/`@layer`, and
WCAG contrast.

---

## License

MIT © [Michael Hannan](https://github.com/bkmcoding)
