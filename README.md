# NuFrame

> A modern frontend styling and UX overhaul for **Pterodactyl 2.0**.

NuFrame redesigns the Pterodactyl 2.0 user experience with elevated visual hierarchy, cleaner layouts, enhanced server dashboard cards, and refined UI controls.

---

## Highlights

- **Zero Core Changes**: Built entirely on Pterodactyl 2.0's official extension architecture and `@pterodactyl/sdk`.
- **One-Click Enable / Disable**: Toggle NuFrame on or off instantly from the **Admin → Extensions** tab or via Artisan (`php artisan p:extension:enable nuframe` / `php artisan p:extension:disable nuframe`). Disabling restores native views immediately upon reload.
- **Scoped Tailwind Prefix**: Uses the `nf` prefix to guarantee 0 CSS conflicts with native Panel styling.
- **Polished UX**: Modern glassmorphism accents, improved typography, streamlined server console metrics, and sleek navigation states.

---

## Extension Structure

```
nuframe/
├── extension.json         # Pterodactyl 2.0 Extension Manifest
├── package.json           # Frontend build and dependencies
├── vite.config.ts         # Bundles client bundle into dist/client.js
├── tailwind.config.ts     # Scoped Tailwind CSS configuration (prefix: nf-)
├── src/
│   └── client/
│       ├── index.tsx      # Extension entry point (definePterodactylExtension)
│       └── styles.css     # Design tokens and theme enhancements
└── dist/
    └── client.js          # Compiled client bundle (published to Panel)
```

---

## Development & Building

```bash
# Install dependencies
npm install

# Typecheck
npm run typecheck

# Build client bundle
npm run build
```

---

## Installation on Pterodactyl 2.0

### Method 1: Admin Web Interface
1. Package the extension (or create a `.pteroext` / `.zip` archive).
2. Go to **Admin → Extensions** in your Pterodactyl 2.0 Panel.
3. Click **Install** and select your `.pteroext` archive.
4. Check **Enable after install** (or toggle it on whenever you wish).

### Method 2: CLI
```bash
# From your Pterodactyl 2.0 installation directory:
php artisan p:extension:install /path/to/nuframe --enable

# Or enable/disable anytime:
php artisan p:extension:enable nuframe
php artisan p:extension:disable nuframe
```

---

## License

MIT
