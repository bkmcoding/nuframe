# @nupanel/nuframe

> A CSS-only global colour theme for **Pterodactyl 2.0**.

NuFrame is a CSS-only Pterodactyl **theme**. It recolours the dashboard, server
pages, admin area and sign-in screens by remapping the panel's own design tokens.
It also defines the `--nf-*` tokens and declares the `data-nf-*` settings used
by NuCards' documented card hook, so the two packages stay usable independently.

NuFrame must be **enabled and activated** as a theme. Enabling it alone does not
change the panel.

---

## Features

- **Global colour presets**: rosy, ebony, taupe, indigo and lavender. A preset
  changes surfaces and the brand accent across the whole panel.
- **Host-token coverage**: backgrounds, cards, popovers, text, primary/accent,
  status colours, charts, sidebar aliases, terminal palette, editor palette,
  text selection, scrollbars and browser chrome.
- **Card backdrops and density**: five backdrop treatments (`wash`, `grid`,
  `weave`, `glow`, `none`) and two density modes (`comfortable`, `compact`),
  applied through `data-nf-bg` / `data-nf-density` and the `--nf-*` tokens.
- **Server-rendered settings**: the panel writes `data-nf-tone`, `data-nf-bg` and
  `data-nf-density` onto `<html>` before the page renders. No client bundle, no
  provider and no first-paint flash.
- **NuCards contract**: NuCards reads `data-nf-tone` and uses the
  `--nf-space-card` / `--nf-*` tokens. NuFrame's `data-nf-bg` setting drives the
  card backdrop through the documented `.ncd-card` hook, overriding NuCards'
  per-egg `ncd-bg-*` backgrounds; with the classic theme, NuCards keeps those
  per-egg backgrounds and its own fallbacks.
- **Dark only**: NuFrame offers the panel's dark scheme; it does not change the
  light scaffold.

---

## Installation

### Web admin

1. Go to **Admin → Extensions**, install `nuframe.pteroext` and enable it.
2. Go to **Admin → Themes**, choose NuFrame and click **Activate**.
3. Open **Settings** on the NuFrame card to choose a preset.

### Artisan CLI

```bash
php artisan p:extension:install /path/to/nuframe.pteroext --enable
php artisan p:theme:activate nuframe
```

Preview NuFrame without switching every visitor by choosing **Preview for me** on
**Admin → Themes**.

---

## Settings

| Setting | Attribute | Default | Values |
| --- | --- | --- | --- |
| Colour preset | `data-nf-tone` | `rosy` | `rosy`, `ebony`, `taupe`, `indigo`, `lavender` |
| Card backdrop | `data-nf-bg` | `wash` | `wash`, `grid`, `weave`, `glow`, `none` |
| Card density | `data-nf-density` | `comfortable` | `comfortable`, `compact` |

The card backdrop and density settings affect NuCards. While NuFrame is active,
the backdrop setting overrides NuCards' per-egg `ncd-bg-*` presets through the
theme's `.ncd-card` consumer hook; NuCards keeps those presets when used with
the classic theme. The colour preset affects the whole panel.

---

## Building and packaging

The package is plain CSS, built with PostCSS only. There is no client bundle.

```bash
npm run build     # writes dist/theme.css and child-theme inputs
npm run verify    # manifest, token coverage, build and contrast checks
npm run package   # build + verify + nuframe.pteroext
```

The build also writes `dist/theme-source.css`, `dist/classes.txt` and
`dist/theme.json`, matching the artifacts a child theme expects when extending
NuFrame. The archive contains only `extension.json`, `dist/theme.css` plus those
child-theme artifacts, `README.md` and `package.json`.

---

## Theme structure

```
packages/nuframe/
├── extension.json          # theme manifest and server-rendered settings
├── src/theme.css           # the whole theme: tokens, presets and helpers
├── scripts/build-theme.mjs # plain-CSS build to dist/theme.css
├── scripts/verify-theme.mjs
├── dist/theme.css          # built theme stylesheet
└── README.md
```

The stylesheet is loaded after the panel's own CSS. `src/theme.css` keeps its
host overrides in one unlayered `.dark` block, without `!important` and without
restyling host component classes. Tone blocks only replace raw NuFrame values
and each tone's `--theme-color`.

---

## License

MIT © Michael Hannan
