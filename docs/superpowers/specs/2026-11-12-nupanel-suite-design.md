# NuPanel: Modular Pterodactyl 2.0 Extension Suite Design Doc

## 1. Intent & Problem Space

Pterodactyl 2.0 introduces an official extension system (`@pterodactyl/sdk`) allowing component replacements, slots, screens, and styling. However, most themes historically treated UI customization as an all-or-nothing monolith—forcing server administrators into rigid styling and bundled behaviors.

Inspired by Zen Browser's modular customization architecture ("Zen Mods"), **NuPanel** is a suite of focused, independent Pterodactyl 2.0 extensions. Each extension lives in a dedicated package within the `nupanel` monorepo, builds into its own `.pteroext` archive, and can be enabled, disabled, or configured independently in Pterodactyl's Admin → Extensions tab.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **True Modularity**: Administrators install only what they want—whether just the server cards, just the console improvements, or the full suite.
- **Clean Lifecycle & Zero Core Modifications**: Every extension operates strictly through `@pterodactyl/sdk` and Pterodactyl 2.0 manifest contracts. Disabling any extension instantly unmounts its component replacements and stylesheets with zero leftovers in core panel files.
- **Egg-Aware Visual Identity**: Automatic high-definition artwork presets and color themes for popular game eggs (Minecraft, Rust, Valheim, Palworld, Node.js), plus custom banner image support.
- **Console Ergonomics**: Terminal enhancements including log-level filtering (chat vs. warnings vs. stack traces), quick command triggers, and docked telemetry.
- **Fast Keyboard Navigation**: Cross-server quick switcher (`Cmd+K`) preserving sub-screen context when hopping between servers.
- **Automated Monorepo Tooling**: One-command root packaging (`npm run package:all`) generating individual `.pteroext` bundles for each package.

### Non-Goals
- Rewriting Pterodactyl backend daemon logic, Wings communication, or core panel routing.
- Creating a proprietary extension loader—NuPanel adheres 100% to Pterodactyl 2.0's native `.pteroext` standard.

### Anti-Goals
- No global CSS contamination: Every package must enforce its own strict Tailwind prefix and selector isolation (e.g. `nf-`, `ncd-`, `nc-`, `nn-`).
- No bundling of duplicate runtime libraries: All extensions externalize `react`, `react-dom`, `@pterodactyl/sdk`, and `@tanstack/react-query` to utilize the host panel's shared singleton instances.

---

## 3. Approaches Considered & Selected

| Approach | Architecture | Trade-offs | Decision |
|---|---|---|---||
| **1. Unified Master Extension** | Single large extension with internal toggle switches in an admin drawer. | Easy single-file install, but forces all code into one bundle and doesn't allow true feature isolation. | Rejected by user |
| **2. Modular Micro-Extension Suite (NuPanel)** | Monorepo containing isolated subfolder packages (`packages/nuframe`, `packages/nucards`, `packages/nuconsole`, `packages/nunav`), each compiling to its own `.pteroext`. | Highly customizable, clean separation of concerns, zero bloat if users only want specific features. | **Selected by user** |

---

## 4. Extension Architecture & Suite Breakdown

The monorepo is structured under `packages/`:

```
nupanel/
├── package.json                   # Root workspace config (npm workspaces: ["packages/*"])
├── README.md                      # Suite overview, showcase, and installation guide
├── docs/
│   └── superpowers/specs/
│       └── 2026-11-12-nupanel-suite-design.md
└── packages/
    ├── nuframe/                   # Base UI framing & design tokens
    ├── nucards/                   # Server card replacements & game egg themes
    ├── nuconsole/                 # Console ergonomics & log stream filtering
    └── nunav/                     # Navigation hierarchy & Cmd+K switcher
```

### Package 1: `NuFrame` (Base Framing & Tokens)
- **ID**: `nuframe` | **Prefix**: `nf`
- **Target**: Global panel framing, refined typography, translucent card containers, custom 6px scrollbars, subtle elevation tokens.
- **Entry**: `dist/client.js` with `styles.css`.

### Package 2: `NuCards` (Server Identity & Egg Banners)
- **ID**: `nucards` | **Prefix**: `ncd`
- **Target**: Replaces `dashboard.serverCard`.
- **Features**:
  - Default game artwork based on server Egg (built-in SVG/WebP assets for Paper/Fabric/Forge Minecraft, Rust, Ark, Valheim, Palworld, Node/Python/Java generic).
  - Custom Banners: 100% frontend. Supports curated built-in game presets, extension settings mapping, or per-server image URLs via server description tag (e.g. `[banner: https://...]`). No database migrations or backend daemon changes required.
  - Fallback Token Isolation: Embeds fallback variables (`var(--nf-glass-blur, 16px)`) so it functions standalone if NuFrame is disabled.
  - Redesigned metrics layout (CPU, RAM, Disk, Uptime) and glowing status indicators.

### Package 3: `NuConsole` (Terminal & Telemetry Ergonomics)
- **ID**: `nuconsole` | **Prefix**: `nc`
- **Target**: Replaces or augments server console.
- **Features**:
  - Log stream category filters (Tabs or pills: `All`, `Chat`, `Warnings`, `Errors/Crashes`).
  - Collapsible Java/Rust stack traces.
  - Real-time search inside console buffer.
  - Quick-action command buttons (e.g. reload, tps, status).

### Package 4: `NuNav` (Navigation & Fast Server Switcher)
- **ID**: `nunav` | **Prefix**: `nn`
- **Target**: Navigation slots & `Cmd+K` palette.
- **Features**:
  - Persistent quick switcher popup (`Cmd+K` / `Ctrl+K`) to jump between servers in under 1 second without leaving current screen.
  - Retains view context (e.g. jumping from Server 1's File Manager switches directly to Server 2's File Manager).

---

## 5. Build, Packaging & Distribution

Each package contains its own `extension.json`, `vite.config.ts`, and `package.json`.

### Commands
- **`npm run dev`** (in any package): Runs package-level preview/dev.
- **`npm run build`** (in any package): Builds `dist/client.js` for that extension.
- **`npm run package`** (in any package): Packages the extension into `<id>.pteroext`.
- **`npm run build:all`** (root): Runs build across all workspace packages.
- **`npm run package:all`** (root): Packages all 4 `.pteroext` archives into a root `dist/` or `release/` folder for instant distribution.

---

## 6. Migration Plan for Existing Repo

1. Move the current initial styling files into `packages/nuframe/`.
2. Initialize `packages/nucards/`, `packages/nuconsole/`, and `packages/nunav/` scaffolds.
3. Configure root npm workspaces (`"workspaces": ["packages/*"]`).
4. Update root README with suite documentation, screenshots/demos, and individual package installation guides.
