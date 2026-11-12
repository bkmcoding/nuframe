# NuFrame (@nupanel/nuframe)

> Base UI framing, design tokens, and glassmorphism styling for **Pterodactyl 2.0**.

NuFrame is the foundational design token and framing extension for the NuPanel modular suite. It injects root-level CSS custom properties (`--nf-bg-glass`, `--nf-glass-blur`, `--nf-radius-md`, `--nf-radius-lg`, `--nf-border-subtle`, `--nf-accent`) and custom 6px scrollbars (`.nf-scrollbar`), establishing a sleek, elevated dark glass aesthetic across the panel.

---

## Features

- **Root Design Tokens**: Global custom properties for glass backgrounds, blurs, borders, radiuses, and accents.
- **Custom Scrollbar**: Subtle 6px custom scrollbars for terminals, tables, and long lists under `.nf-scrollbar`.
- **Zero Core Changes**: Uses 100% `@pterodactyl/sdk` client-side extension mechanics.
- **Scoped Prefix**: Scoped styling using `nf-` prefix to eliminate CSS collisions.

---

## Installation

1. Package the extension:
   ```bash
   npm run package
   ```
2. Upload `nuframe.pteroext` to **Admin → Extensions** in your Pterodactyl 2.0 Panel.
3. Enable the extension via web interface or Artisan:
   ```bash
   php artisan p:extension:enable nuframe
   ```
