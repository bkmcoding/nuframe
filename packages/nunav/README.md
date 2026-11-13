# @nupanel/nunav

> Fast server switcher palette (`Cmd+K` / `Ctrl+K`) and cross-server hierarchy navigation for **Pterodactyl 2.0**.

NuNav provides instant cross-server navigation across your entire Pterodactyl 2.0 fleet. With a global spotlight modal, keyboard shortcuts, fuzzy multi-attribute search, and intelligent sub-route preservation, administrators and users can switch between servers in milliseconds without losing their place.

Part of the **NuPanel Modular Extension Suite**.

---

## Features

- **Global Spotlight Palette (`Cmd+K` / `Ctrl+K`)**: Instant server search modal accessible anywhere across the panel.
- **Sub-Route Context Retention**: Seamlessly transitions between servers while preserving active tabs (e.g. jumping from `/server/123/files` to `/server/456/files`, `/console`, `/databases`, `/schedules`, `/users`, `/backups`, `/network`, `/startup`, `/settings`, `/activity`) including query and hash parameters.
- **Multi-Attribute Search**: Rapidly filters servers by name, description, node, UUID/identifier, IP, port, and operational status.
- **Keyboard Driven Navigation**: Full keyboard control with `ArrowUp`/`ArrowDown` item cycling, `Enter` to navigate, and `Escape` to dismiss.
- **Visual Status Telemetry**: Glowing status badges (`running`, `starting`, `stopping`, `offline`) and quick-context pills.
- **Scoped Tailwind Prefix**: Scoped under `nn-` to guarantee zero style leakage into panel views.
- **Standalone Fallbacks**: Full independent CSS custom property fallbacks ensure complete styling fidelity even if the NuFrame theme is not installed or active.

---

## Extension Manifest

- **ID**: `nunav`
- **Type**: Global UI Navigation Extension
- **Scoped Prefix**: `nn`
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
1. In Panel Admin → **Extensions** → **Install**, upload `nunav.pteroext` from the `release/` directory.
2. Toggle **Enable**.

### Artisan CLI
```bash
php artisan p:extension:install /path/to/release/nunav.pteroext --enable

# Enable or disable anytime
php artisan p:extension:enable nunav
php artisan p:extension:disable nunav
```

---

## License

MIT © Michael Hannan
