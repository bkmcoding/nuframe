# @nupanel/nuconsole

> Terminal ergonomics, category filtering, quick commands, and search overlay for **Pterodactyl 2.0**.

NuConsole enhances the Pterodactyl 2.0 server terminal through non-invasive slot augmentation (`server.console.toolbar`). Rather than replacing the complex core terminal component — which risks breaking native Wings WebSocket streams and token lifecycles — NuConsole injects a reactive overlay and toolbar directly above the console.

Part of the **NuPanel Modular Extension Suite**.

---

## Features

- **Category Filter Pills**: Filter terminal logs on the fly between All, Chat, Warnings, and Errors with live indicators.
- **Quick Command Buttons**: Send common admin/maintenance commands (e.g. Restart, Reload, TPS) with a single click.
- **Log Search & Match Count**: Real-time log searching with instant match count badges and navigation.
- **Non-Destructive Slot Injection**: Injects into `server.console.toolbar` without replacing or interrupting native Wings WebSocket telemetry.
- **Scoped Tailwind Prefix**: Scoped under `nc-` to eliminate CSS conflicts.
- **Standalone Fallbacks**: Fully styled with independent fallback custom properties, ensuring flawless operation even when the NuFrame theme is not active.

---

## Extension Manifest

- **ID**: `nuconsole`
- **Type**: Slot Extension (`server.console.toolbar`)
- **Scoped Prefix**: `nc`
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
1. In Panel Admin → **Extensions** → **Install**, upload `nuconsole.pteroext` from the `release/` directory.
2. Toggle **Enable**.

### Artisan CLI
```bash
php artisan p:extension:install /path/to/release/nuconsole.pteroext --enable

# Enable or disable anytime
php artisan p:extension:enable nuconsole
php artisan p:extension:disable nuconsole
```

---

## License

MIT © Michael Hannan
