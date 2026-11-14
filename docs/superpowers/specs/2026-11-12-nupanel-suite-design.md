# NuPanel: Modular Pterodactyl 2.0 Suite Design Doc

> **Status:** updated 2026-11-13. NuFrame is now a CSS-only Pterodactyl theme
> (`"type": "theme"`), not a client extension. The authoritative visual and
> manifest details live in
> [`2026-11-13-nuframe-v2-visual-system.md`](./2026-11-13-nuframe-v2-visual-system.md).
> NuCards, NuConsole and NuNav remain independent client extensions.

## 1. Intent & Problem Space

Pterodactyl 2.0 introduces an official extension and theme system
(`@pterodactyl/sdk`) allowing component replacements, slots, screens, styling
and global colour themes. Most themes still treat UI customisation as an
all-or-nothing monolith, forcing administrators into rigid styling and bundled
behaviour.

Inspired by Zen Browser's modular customisation architecture ("Zen Mods"),
**NuPanel** is a suite of focused, independent Pterodactyl 2.0 packages: one
optional CSS-only theme plus three client extensions. Each package lives in a
dedicated workspace, builds into its own `.pteroext` archive, and can be
installed, enabled, disabled or configured independently.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **True Modularity**: Administrators install only what they want — just the
  theme, just the server cards, just the console improvements, or the full suite.
- **Clean Lifecycle & Zero Core Modifications**: NuFrame uses the panel's native
  theme contract and is activated in Admin → Themes. NuCards, NuConsole and
  NuNav use `@pterodactyl/sdk` extension contracts and can be disabled without
  leftovers in core panel files.
- **Global Colour Control**: NuFrame can recolour the whole panel in five tone
  presets, with five card backdrops and two density modes. The panel renders the
  chosen settings as `<html>` attributes before first paint.
- **Egg-Aware Visual Identity**: Automatic high-definition artwork presets and
  colour themes for popular game eggs (Minecraft, Rust, Valheim, Palworld,
  Node.js), plus custom banner image support.
- **Console Ergonomics**: Terminal enhancements including log-level filtering
  (chat versus warnings versus stack traces), quick command triggers, and docked
  telemetry.
- **Fast Keyboard Navigation**: Cross-server quick switcher (`Cmd+K`) preserving
  sub-screen context when hopping between servers.
- **Automated Monorepo Tooling**: One-command root packaging
  (`npm run package:all`) generating individual `.pteroext` bundles for every
  package.

### Non-Goals
- Rewriting Pterodactyl backend daemon logic, Wings communication, or core panel
  routing.
- Creating a proprietary extension loader — NuPanel adheres to Pterodactyl
  2.0's native `.pteroext` standard.

### Anti-Goals
- No global CSS contamination from client extensions: NuCards, NuConsole and
  NuNav enforce their own Tailwind prefix and selector isolation (`ncd-`, `nc-`,
  `nn-`). NuFrame is the deliberate exception: its theme stylesheet remaps host
  design tokens under `.dark` without `!important`, `@layer` or host
  component-class selectors.
- No bundling of duplicate runtime libraries: client extensions externalise
  `react`, `react-dom`, `@pterodactyl/sdk`, and `@tanstack/react-query` to use
  the host panel's shared singleton instances. NuFrame has no JavaScript bundle.

---

## 3. Approaches Considered & Selected

| Approach | Architecture | Trade-offs | Decision |
|---|---|---|---|
| **1. Unified Master Extension** | Single large extension with internal toggle switches in an admin drawer. | Easy single-file install, but forces all code into one bundle and doesn't allow true feature isolation. | Rejected by user |
| **2. Modular Package Suite (NuPanel)** | Monorepo containing isolated packages (`packages/nuframe`, `packages/nucards`, `packages/nuconsole`, `packages/nunav`), each producing its own `.pteroext`. | Highly customisable, clean separation of concerns, zero bloat if users only want specific features. | **Selected by user** |

---

## 4. Architecture & Suite Breakdown

The monorepo is structured under `packages/`:

```
nuframe/
├── package.json                   # Root workspace config (npm workspaces: ["packages/*"])
├── README.md                      # Suite overview, installation and verification guide
├── docs/
│   └── superpowers/specs/
│       ├── 2026-11-12-nupanel-suite-design.md
│       └── 2026-11-13-nuframe-v2-visual-system.md
└── packages/
    ├── nuframe/                   # CSS-only global colour theme
    ├── nucards/                   # Server card replacements & game egg themes
    ├── nuconsole/                 # Console ergonomics & log stream filtering
    └── nunav/                     # Navigation hierarchy & Cmd+K switcher
```

### Package 1: `NuFrame` (CSS-only global theme)

- **ID**: `nuframe` | **Version**: `2.0.0` | **Type**: `theme`
- **Stylesheet**: `dist/theme.css`, loaded after the panel's own stylesheet
- **Parent theme**: `classic` | **Schemes**: `dark`
- **Activation**: installed and enabled in **Admin → Extensions**, then
  **activated** in **Admin → Themes**. Enabling alone does not change the panel.
- **Artifacts**: `dist/theme.css` plus child-theme inputs
  (`theme-source.css`, `classes.txt`, `theme.json`). No `dist/client.js`, no
  provider, no PHP.
- **Settings** (server-rendered as `<html>` attributes before first paint):

| Key | Attribute | Default | Values |
|---|---|---|---|
| `tone` | `data-nf-tone` | `rosy` | `rosy`, `ebony`, `taupe`, `indigo`, `lavender` |
| `background` | `data-nf-bg` | `wash` | `wash`, `grid`, `weave`, `glow`, `none` |
| `density` | `data-nf-density` | `comfortable` | `comfortable`, `compact` |

NuFrame's stylesheet maps host tokens for surfaces, text, brand, statuses,
charts, sidebar, terminal, editor, selection, scrollbars and browser chrome.
The five tone blocks change only raw NuFrame values and `--theme-color`; the
host-token map stays shared. `--nf-*` tokens and `nf-*` helper classes remain.

### Package 2: `NuCards` (Server Identity & Egg Banners)

- **ID**: `nucards` | **Prefix**: `ncd` | **Type**: client extension
- **Target**: replaces `dashboard.serverCard` (and list views where supported).
- **Features**:
  - Default game artwork based on server egg (built-in SVG/WebP assets for
    Paper/Fabric/Forge Minecraft, Rust, Ark, Valheim, Palworld, and generic
    Node/Python/Java).
  - Custom banners: 100% frontend. Supports curated built-in game presets,
    extension settings mapping, or per-server image URLs via a server
    description tag (e.g. `[banner: https://...]`). No database migrations or
    backend daemon changes required.
  - Fallback token isolation: embeds fallback variables so it renders
    standalone when the NuFrame theme is not active.
  - While NuFrame is active, the theme's backdrop setting overrides NuCards'
    per-egg `ncd-bg-*` presets through the documented `.ncd-card` hook. With the
    classic theme, the per-egg backgrounds remain in effect.
  - Redesigned metrics layout (CPU, RAM, disk, uptime) and glowing status
    indicators.

### Package 3: `NuConsole` (Terminal & Telemetry Ergonomics)

- **ID**: `nuconsole` | **Prefix**: `nc` | **Type**: client extension
- **Target**: augments `server.console.toolbar`.
- **Features**:
  - Log stream category filters (All, Chat, Warnings, Errors/Crashes).
  - Collapsible Java/Rust stack traces.
  - Real-time search inside the console buffer.
  - Quick-action command buttons (e.g. reload, tps, status).

### Package 4: `NuNav` (Navigation & Fast Server Switcher)

- **ID**: `nunav` | **Prefix**: `nn` | **Type**: client extension
- **Target**: navigation slots and the `Cmd+K` palette.
- **Features**:
  - Persistent quick switcher popup (`Cmd+K` / `Ctrl+K`) to jump between
    servers without leaving the current screen.
  - Retains view context (for example, Server A's file manager to Server B's
    file manager) including query/hash where valid.

---

## 5. Build, Packaging & Distribution

Every workspace package contains its own `extension.json` and `package.json`.
NuCards, NuConsole and NuNav carry `vite.config.ts`; NuCards uses plain scoped
CSS, while NuConsole and NuNav also carry `tailwind.config.ts`. NuFrame is plain
CSS built with PostCSS and has no Vite config or client entry.

### Commands
- **`npm run build`** (in `packages/nuframe`): writes `dist/theme.css` and the
  child-theme artifacts.
- **`npm run build`** (in a client extension): writes `dist/client.js`.
- **`npm run verify`** (in `packages/nuframe`): checks the theme manifest,
  token map, presets, densities, consumer hook and contrast.
- **`npm run package`** (in any package): packages that package's
  `<id>.pteroext`.
- **`npm run build:all`** (root): runs each workspace package's build.
- **`npm run package:all`** (root): builds and collects all `.pteroext`
  archives in `release/`.

---

## 6. Migration Plan for Existing Repo

1. Move the global colour work into `packages/nuframe/` as `src/theme.css` with
   a theme manifest and plain-CSS build.
2. Initialize `packages/nucards/`, `packages/nuconsole/`, and
   `packages/nunav/` as independent client extensions.
3. Configure root npm workspaces (`"workspaces": ["packages/*"]`).
4. Update the root README and package READMEs with installation, activation,
   settings, standalone fallbacks and verification instructions.
