# @nupanel/nucards

> Enhanced server card replacements with custom egg banners and telemetry indicators for **Pterodactyl 2.0**.

NuCards replaces the default Pterodactyl 2.0 server dashboard card component (`dashboard.serverCard`) with rich visual cues, customizable banner backgrounds, dynamic game egg themes, and live resource telemetry meters.

Part of the **NuPanel Modular Extension Suite**.

---

## Features

- **Dynamic Egg Artwork Presets**: Built-in SVG/CSS game themes for Minecraft, Rust, Ark, Valheim, Palworld, Node.js, Python, and generic servers based on egg/docker image detection.
- **Custom Description Banners**: Server owners can customize their card banner simply by adding a `[banner: https://...]` tag to their server description — zero backend migrations required.
- **Resource Telemetry Meters**: Visual glowing status dots (running, starting, stopping, offline) and progress indicators for CPU, RAM, and disk utilization.
- **Scoped Tailwind Prefix**: Scoped under `ncd-` to guarantee zero interference with panel styling.
- **Standalone Fallbacks**: Fully operational whether installed independently or alongside `NuFrame`.

---

## Extension Manifest

- **ID**: `nucards`
- **Type**: Component Replacement (`dashboard.serverCard`)
- **Scoped Prefix**: `ncd`
- **Entry**: `dist/client.js`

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
