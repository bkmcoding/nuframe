# @nupanel/nuframe

> Base UI framing, design tokens, and glassmorphism styling for **Pterodactyl 2.0**.

NuFrame is the foundational design token and framing extension for the NuPanel modular suite. It injects root-level CSS custom properties (`--nf-bg-glass`, `--nf-glass-blur`, `--nf-radius-md`, `--nf-radius-lg`, `--nf-border-subtle`, `--nf-accent`) and custom 6px scrollbars (`.nf-scrollbar`), establishing a sleek, elevated dark glass aesthetic across the panel.

---

## Features

- **Root Design Tokens**: Global custom properties for glass backgrounds, blurs, borders, radiuses, and accents.
- **Custom Scrollbars**: Subtle 6px custom scrollbars for terminals, tables, and long lists under `.nf-scrollbar`.
- **Zero Core Changes**: Uses 100% `@pterodactyl/sdk` client-side extension mechanics with zero backend patches or core file mutations.
- **Scoped Prefix**: Scoped styling using `nf-` prefix to eliminate CSS collisions with native panel components.
- **Suite Foundation**: Powers unified styling across companion extensions (`NuCards`, `NuConsole`, `NuNav`) while allowing each to remain fully functional standalone.

---

## Extension Manifest

- **ID**: `nuframe`
- **Type**: Base Theme / UI Framing
- **Scoped Prefix**: `nf`
- **Entry**: `dist/client.js`

---

## Building & Packaging

```bash
# Build client bundle
npm run build

# Typecheck TypeScript
npm run typecheck

# Package into .pteroext distribution archive
npm run package
```

---

## Installation on Pterodactyl 2.0

### Web Admin
1. In Panel Admin → **Extensions** → **Install**, upload `nuframe.pteroext` from the `release/` directory.
2. Toggle **Enable**.

### Artisan CLI
```bash
php artisan p:extension:install /path/to/release/nuframe.pteroext --enable

# Enable or disable anytime
php artisan p:extension:enable nuframe
php artisan p:extension:disable nuframe
```

---

## License

MIT © Michael Hannan
