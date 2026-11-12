# NuPanel Modular Extension Suite for Pterodactyl 2.0

> A decoupled, modular frontend extension suite providing next-generation glassmorphism design tokens, enhanced server cards, terminal ergonomics, and cross-server fast switching for **Pterodactyl 2.0**.

---

## Architecture & Suite Philosophy

The NuPanel suite is architectured specifically for Pterodactyl 2.0's native extension engine (`@pterodactyl/sdk`), adhering to strict principles of isolation, modularity, and zero core intrusion:

- **100% Native Extension Architecture**: Leverages standard Pterodactyl 2.0 extension manifests (`extension.json`), ES module client bundles (`dist/client.js`), and `.pteroext` distribution archives.
- **Zero Core Modifications**: No core file modifications, vendor overrides, or backend database migrations. Installing, enabling, disabling, or updating extensions leaves host panel installations clean and update-proof.
- **Decoupled Cherry-Pick Modularity**: The suite is not an all-or-nothing monolith. Each extension is developed as an independent npm workspace package and bundled into its own standalone `.pteroext` archive. Server administrators can deploy only the capabilities they need.
- **Design Token Hierarchy with Standalone Fallbacks**: While `NuFrame` establishes global design tokens (`--nf-bg-glass`, `--nf-glass-blur`, `--nf-radius-md`, `--nf-radius-lg`, `--nf-border-subtle`, `--nf-accent`) and custom scrollbars (`.nf-scrollbar`), all companion packages (`NuCards`, `NuConsole`, `NuNav`) define local fallback values. They look best together, but render flawlessly when installed individually.
- **CSS Namespace Isolation**: Every package enforces its own scoped Tailwind CSS prefix (`nf-`, `ncd-`, `nc-`, `nn-`), eliminating class collisions with native Pterodactyl views, administrative dashboards, or third-party extensions.

---

## Feature Matrix

| Package | Manifest ID | Extension Type / Slot | Prefix | Standalone Capable | Key Highlights |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **[NuFrame](packages/nuframe)** | `nuframe` | Base Theme / Design Tokens | `nf-` | Yes | Global CSS custom properties, glassmorphism surface styling, subtle 6px scrollbars (`.nf-scrollbar`). |
| **[NuCards](packages/nucards)** | `nucards` | Component Replacement (`dashboard.serverCard`) | `ncd-` | Yes | Dynamic egg SVG presets (Minecraft, Rust, Ark, Valheim, Palworld, Node, Python, Generic), description banner tags (`[banner: https://...]`), glowing telemetry meters. |
| **[NuConsole](packages/nuconsole)** | `nuconsole` | Slot Augmentation (`server.console.toolbar`) | `nc-` | Yes | Non-destructive terminal overlay, category filtering pills (All, Chat, Warn, Error), one-click quick commands (Restart, Reload, TPS), live log search overlay. |
| **[NuNav](packages/nunav)** | `nunav` | Global UI Navigation | `nn-` | Yes | Global `Cmd+K` / `Ctrl+K` spotlight palette, sub-route context retention across server switches (`/files`, `/console`, etc.), fuzzy multi-attribute search, keyboard navigation. |

---

## Suite Packages

### 1. NuFrame (`packages/nuframe`)
Foundational design system and UI framing. Injects unified CSS custom properties and custom scrollbars to establish an elevated dark-glass aesthetic across the entire panel.

### 2. NuCards (`packages/nucards`)
Overhauls dashboard server cards with visual polish. Features automatic game egg artwork presets, support for custom user banners directly via server descriptions (`[banner: https://...]`), and glowing status telemetry.

### 3. NuConsole (`packages/nuconsole`)
Supercharges the Pterodactyl server terminal without touching core WebSocket streams or xterm instances. Injects an ergonomic toolbar with one-click log category filters, common server commands, and a live search overlay.

### 4. NuNav (`packages/nunav`)
Provides an instantaneous spotlight search palette triggered by `Cmd+K` or `Ctrl+K`. Carries active sub-routes (such as `/files`, `/console`, `/databases`, `/schedules`) across server switches, allowing fluid multi-server management.

---

## Monorepo Structure

```
nuframe/
├── packages/
│   ├── nuframe/                # Base theme & design tokens (@nupanel/nuframe)
│   ├── nucards/                # Server card replacements (@nupanel/nucards)
│   ├── nuconsole/              # Terminal ergonomics & filters (@nupanel/nuconsole)
│   ├── nunav/                  # Spotlight switcher & route retention (@nupanel/nunav)
│   └── shared/                 # Ambient TypeScript definitions (pterodactyl-sdk.d.ts)
├── scripts/
│   ├── package-all.js          # Builds and collects all .pteroext archives into release/
│   ├── verify-workspaces.js    # Validates monorepo structure and naming conventions
│   └── verify-all-packages.js  # Integration test validating all packages and release bundles
├── release/                    # Generated .pteroext distribution archives
│   ├── nuframe.pteroext
│   ├── nucards.pteroext
│   ├── nuconsole.pteroext
│   └── nunav.pteroext
├── package.json                # Root npm workspaces manifest
└── README.md                   # Suite documentation
```

---

## Building & Packaging

### Prerequisites
- **Node.js**: `≥ 20.0.0`
- **npm**: `≥ 10.0.0`
- **zip** CLI utility (standard on macOS and Linux)

### Monorepo Workflows

```bash
# Install dependencies across all packages
npm install

# Build all packages simultaneously
npm run build:all

# Build and package all extensions into root release/ directory
npm run package:all

# Run monorepo workspace validation
node scripts/verify-workspaces.js

# Run full integration verification
node scripts/verify-all-packages.js
```

### Building an Individual Package

You can develop and package any package individually from its package directory:

```bash
cd packages/nucards

# Typecheck
npm run typecheck

# Run unit tests
npx vitest run

# Build and package archive
npm run package
```

---

## Installation on Pterodactyl 2.0

All packaged archives are located in the `release/` directory as standard `.pteroext` files:
- `release/nuframe.pteroext`
- `release/nucards.pteroext`
- `release/nuconsole.pteroext`
- `release/nunav.pteroext`

### Method 1: Admin Web Interface
1. Log in to your Pterodactyl 2.0 Panel as an administrator.
2. Navigate to **Admin → Extensions**.
3. Click **Install** and select any `.pteroext` archive from `release/`.
4. Check **Enable after install** (or toggle it on when desired).

### Method 2: Artisan CLI

Install any or all extensions directly using the official Pterodactyl 2.0 Artisan commands:

```bash
# Install and enable NuFrame
php artisan p:extension:install /path/to/release/nuframe.pteroext --enable

# Install and enable NuCards
php artisan p:extension:install /path/to/release/nucards.pteroext --enable

# Install and enable NuConsole
php artisan p:extension:install /path/to/release/nuconsole.pteroext --enable

# Install and enable NuNav
php artisan p:extension:install /path/to/release/nunav.pteroext --enable
```

### Managing Extensions

Extensions can be toggled on or off instantly without rebuilding the panel:

```bash
# Enable an extension
php artisan p:extension:enable nuframe
php artisan p:extension:enable nucards

# Disable an extension
php artisan p:extension:disable nuconsole
php artisan p:extension:disable nunav
```

### Local Development Watch Mode

To link and hot-reload changes against a local Pterodactyl 2.0 panel during development:

```bash
php artisan p:extension:dev /path/to/nuframe/packages/nuframe --watch
```

---

## Verification & Testing

Run the comprehensive suite test suite to verify all workspaces, manifests, author constraints, client builds, and release archives:

```bash
# Verify workspace configuration
node scripts/verify-workspaces.js

# Verify all 4 packages, manifests, author metadata, and release archives
node scripts/verify-all-packages.js
```

---

## License

MIT © [Michael Hannan](https://github.com/bkmcoding)
