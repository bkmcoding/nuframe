# AGENTS.md — NuPanel / nuframe

Project instructions for agents working in this repository. Read this before editing anything.

## What this is

**NuPanel** is a modular suite for **Pterodactyl 2.0**, distributed as `.pteroext`
archives and installed through the panel's native extension engine. The repo
directory is still named `nuframe` for historical reasons.

NuFrame is a **CSS-only Pterodactyl theme**: it recolours the whole panel through
host design tokens. It must be enabled in **Admin → Extensions** and then
**activated** in **Admin → Themes**; enabling it alone changes nothing. NuCards,
NuConsole and NuNav remain independent client extensions. The suite is not an
all-or-nothing product: the theme can be activated on its own, and every
companion extension works with the classic theme.

| Package | Extension ID | Type | CSS scope | Role |
|---|---|---|---|---|
| `packages/nuframe` | `nuframe` | theme (CSS-only) | global host tokens | Five tone presets, five card backdrops, two densities, surfaces, terminal/editor/selection/scrollbars |
| `packages/nucards` | `nucards` | extension | `ncd-` | Replaces `dashboard.serverCard`; egg artwork + banner tags |
| `packages/nuconsole` | `nuconsole` | extension | `nc-` | Wraps `server.terminal`; live log bar + session log inspector |
| `packages/nunav` | `nunav` | extension | `nn-` | `nav.items.after` switcher; sub-route retention |
| `packages/shared` | — | ambient types | — | `@pterodactyl/sdk` declarations only (no build output) |

### Standalone extension: NuLaunchpad

`extensions/nulaunchpad` is a standalone Pterodactyl extension, not a NuPanel
suite package. It ships a PHP provider and owns the
`ext_nulaunchpad_services` table through its own migration, which the suite's
client/theme-only `packages/*` workspace cannot accommodate. It has its own
`package.json`, `package-lock.json`, Tailwind 4 Vite setup and PHP tests;
the root workspace does not include it, and `build:all`, `package:all` and
`verify-all-packages.js` deliberately skip it. Build and verify it from its own
directory with the commands in its README.

## Non-negotiable constraints

1. **Zero core modifications.** No edits to Pterodactyl core PHP, no vendor overrides, no Wings/daemon changes. Suite packages (`packages/nuframe`, `packages/nucards`, `packages/nuconsole`, `packages/nunav`) do not add database migrations. The standalone NuLaunchpad extension owns its extension table through its own migration, installed by the Panel's extension engine; that is outside the suite and must never become a core edit. Everything uses the panel's extension/theme APIs and `extension.json`.
2. **Scoped CSS for extensions; tokens for the theme.** `nucards`, `nuconsole` and `nunav` must never emit an unprefixed global selector or restyle host panel classes. `packages/nuframe` is the deliberate exception: its theme stylesheet may override host design tokens under `.dark`, but must keep those rules in `src/theme.css`, must not use `!important` or `@layer`, and must not target host component classes. The one component hook is NuCards' documented `.ncd-card` layer, used only to make the theme's card-backdrop setting override its per-egg backgrounds.
3. **Externalize host singletons.** Every JavaScript package's Vite config keeps `react`, `react-dom`, `react/jsx-runtime`, `@pterodactyl/sdk` and `@tanstack/react-query` in `rollupOptions.external`. NuFrame is CSS-only and has no client bundle.
4. **Standalone fallbacks.** `nucards`, `nuconsole` and `nunav` must render correctly with NuFrame inactive — always write `var(--nf-token, <fallback>)`, never a bare `var(--nf-token)`.
5. **Author identity is fixed.** Manifests, `package.json` files and commits use `Michael Hannan <116211644+bkmcoding@users.noreply.github.com>`. Do not introduce other authors or agent metadata.
6. **Do not merge packages.** NuFrame stays the one theme; the companion packages stay independent extensions. One broken package must not make the others unusable.

## Commands

Requires Node ≥ 20, npm ≥ 10, and the `zip` CLI.

```bash
npm install
npm run build:all      # build every package
npm run package:all    # build + collect all .pteroext into release/
npm run typecheck      # TypeScript check
node scripts/verify-workspaces.js
node scripts/verify-all-packages.js
```

Per package (`cd packages/<pkg>`):

```bash
# NuFrame (CSS-only theme)
npm run build          # writes dist/theme.css
npm run verify         # manifest, token coverage and WCAG audit
npm run package        # build + verify + nuframe.pteroext

# Client extensions (nucards, nuconsole, nunav)
npm run typecheck
npm run build          # writes dist/client.js
npm run package

# Standalone extension
cd extensions/nulaunchpad
npm install
npm run check          # typecheck, tests, build
npm run package        # writes nulaunchpad.pteroext
```

A suite `.pteroext` archive contains only `extension.json`, `dist/`, `README.md`
and `package.json` (plus `server/` and `routes/` for NuCards). Never
`node_modules`, tests, `.DS_Store` or source maps. The standalone NuLaunchpad
archive additionally carries its PHP provider, routes, migration and PHP source.

## Package anatomy

### NuFrame (theme)

```
packages/nuframe/
├── extension.json          # id, version, type: theme, theme.settings
├── package.json
├── src/theme.css           # unlayered global token map + five presets
├── scripts/build-theme.mjs # plain-CSS build -> dist/theme.css
├── scripts/verify-theme.mjs
├── dist/theme.css          # shipped stylesheet, plus child-theme artifacts
└── README.md
```

NuFrame has no `ui.entry`, no provider and no PHP. Theme settings are rendered by
the panel as `<html>` attributes before the page renders:

- `tone` → `data-nf-tone`
- `background` → `data-nf-bg`
- `density` → `data-nf-density`

### Client extensions

```
packages/<pkg>/
├── extension.json        # ui.entry dist/client.js, ui.prefix
├── package.json
├── vite.config.ts        # library build, shared externals
├── tailwind.config.ts     # only when the package emits Tailwind utilities
├── src/client/
│   ├── index.tsx         # SDK registration entry
│   ├── styles.css        # scoped tokens/classes
│   └── <Feature>.tsx
└── src/client/<pure>.ts  # framework-free logic, unit tested
```

Keep logic out of components. Parsing, filtering, streaming and routing live in
pure modules (`bannerParser.ts`, `logEngine.ts`, `logStream.ts`,
`routeUtils.ts`, `eggPresets.ts`) with Vitest coverage. `nucards`, `nuconsole` and `nunav` carry `vitest`; extend those
tests when changing their logic.

The root `postcss.config.js` is the only PostCSS configuration for suite
packages. Vite resolves it upward for every `packages/*` build; do not add
package-local copies there. NuCards is plain CSS and has no Tailwind config or
Tailwind dependency. The standalone NuLaunchpad package uses Tailwind 4's Vite
plugin and disables inherited PostCSS processing because the root workspace uses
Tailwind 3.

Ambient SDK types live in one place: `packages/shared/pterodactyl-sdk.d.ts`. Add
missing SDK surface there, not by casting in component code.

## Behavioural invariants (regression risks)

Treat a change to any of these as requiring a test or an explicit verifier:

1. **Unknown egg** → generic banner, no throw, no broken image.
2. **Custom banner URLs** (`[banner: https://...]` in server descriptions) → HTTPS only; reject `http:`, `javascript:`, `data:`, malformed strings.
3. **Console logs stay observational** — NuConsole never sends commands or power actions; the stock terminal is the only control surface. The configurable session buffer (500-line default) is session-only, resets on server change, and is never described as durable history.
4. **`Cmd+K` context retention** — hopping servers keeps the active sub-route plus query/hash, falling back to the target server root.
5. **Packaging hygiene** — `npm run package:all` yields valid archives in `release/`, nothing else.
6. **NuFrame theme contract** — five tone presets, all five background presets, both density modes, all required host tokens, no `!important`/`@layer`, no stale `client.js`, and `--theme-color` equals that preset's surface-3. `npm run verify` in `packages/nuframe` enforces this.

## Working agreements

- **Plan before multi-step work.** Specs live in `docs/superpowers/specs/`; plans in `docs/superpowers/plans/`.
- **TDD for logic changes.** Write the failing test first for pure modules; run the package's typecheck and tests before claiming done.
- **Verify with real output.** No "should pass" — run the command and read it. A green typecheck is not a green build; a green build is not a green `package:all`.
- **Branch + commit style.** Feature branches like `feat/nupanel-modular-suite`; conventional commit prefixes (`feat:`, `fix:`, `chore:`, `docs:`); small commits per task.
- **Execution scaffolding stays out of git.** `.superpowers/` and `.freebuff/` are local scratch and are ignored; never commit them or treat their contents as authority over the spec.

## Workspace shell

Root `package.json` is the private `@nupanel/workspace` shell. It owns the
shared PostCSS setup, the release scripts and the three root dev dependencies;
it is not packaged by `npm run package:all`. Use `packages/nuframe` as the
authoritative NuFrame 2.0 package.
`scripts/verify-workspaces.js` enforces the shell name, private flag, scripts and
exact dependency set.

## Definition of done

- [ ] NuFrame: `npm run build && npm run verify` passes
- [ ] Client extensions: typecheck and affected unit tests pass
- [ ] No unprefixed CSS outside `packages/nuframe/src/theme.css`; no host component-class restyling
- [ ] No bundled host singleton, no core file touched
- [ ] `npm run package:all` produces the expected `.pteroext` files in `release/`
- [ ] `node scripts/verify-all-packages.js` passes, including the theme archive check
- [ ] Standalone check: a companion package still renders with NuFrame inactive
- [ ] NuLaunchpad: `npm run check` in `extensions/nulaunchpad` passes; PHP lint/policy/controller tests pass when the PHP backend changes
- [ ] Author identity intact; no `.superpowers/`, `.freebuff/`, `node_modules/` or `dist/` noise committed
