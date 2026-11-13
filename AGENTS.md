# AGENTS.md — NuPanel / nuframe

Project instructions for agents working in this repository. Read this before editing anything.

## What this is

**NuPanel** is a modular suite of independent frontend extensions for **Pterodactyl 2.0**, distributed as `.pteroext` archives and installed through the panel's native extension engine (`@pterodactyl/sdk`). The repo directory is still named `nuframe` for historical reasons; `nuframe` is only one package in a four-package suite.

Each package is a self-contained extension that can be installed, enabled, disabled, or removed on its own. The suite is **not** an all-or-nothing theme — that approach was explicitly rejected.

| Package | Extension ID | Tailwind prefix | Role |
|---|---|---|---|
| `packages/nuframe` | `nuframe` | `nf-` | Base theme, design tokens, `.nf-scrollbar` |
| `packages/nucards` | `nucards` | `ncd-` | Replaces `dashboard.serverCard`; egg artwork + banner tags |
| `packages/nuconsole` | `nuconsole` | `nc-` | Augments `server.console.toolbar`; filters, quick commands |
| `packages/nunav` | `nunav` | `nn-` | `Cmd+K`/`Ctrl+K` cross-server switcher, sub-route retention |
| `packages/shared` | — | — | Ambient `@pterodactyl/sdk` typings only (no build output) |

## Non-negotiable constraints

1. **Zero core modifications.** No edits to Pterodactyl core PHP, no vendor overrides, no database migrations, no Wings/daemon changes. Everything is client-side through `@pterodactyl/sdk` and `extension.json`.
2. **Strict per-package CSS prefix.** `nf-`, `ncd-`, `nc-`, `nn-`. Never emit an unprefixed global selector, never reuse another package's prefix, never restyle host panel classes.
3. **Externalize host singletons.** Every package's `vite.config.ts` must keep `react`, `react-dom`, `react/jsx-runtime`, `@pterodactyl/sdk`, `@tanstack/react-query` in `rollupOptions.external`. Bundling React is a defect.
4. **Standalone fallbacks.** `nucards`, `nuconsole`, `nunav` must render correctly with `nuframe` disabled — always write `var(--nf-token, <fallback>)`, never a bare `var(--nf-token)`.
5. **Author identity is fixed.** Manifests, `package.json` files and commits use `Michael Hannan <116211644+bkmcoding@users.noreply.github.com>`. Do not introduce other authors or agent metadata.
6. **Do not merge packages into one extension.** Independence per package is the product.

## Commands

Requires Node ≥ 20, npm ≥ 10, and the `zip` CLI.

```bash
npm install            # install all workspaces
npm run build:all      # build every package
npm run package:all    # build + collect all .pteroext into release/
npm run typecheck      # tsc --noEmit (root)
node scripts/verify-workspaces.js   # workspace/naming validation
node scripts/verify-all-packages.js # full integration check incl. release archives
```

Per package (`cd packages/<pkg>`):

```bash
npm run dev        # vite dev server
npm run build      # emits dist/client.js
npm run typecheck
npm run package    # build, copy dist/client.css → dist/<id>.css, zip <id>.pteroext
```

A `.pteroext` archive must contain only `extension.json`, `dist/`, `README.md`, `package.json` — never `node_modules`, tests, or `.DS_Store`.

## Package anatomy

```
packages/<pkg>/
├── extension.json        # manifest: id, version, requires.panel ^2.0.0-dev, sdk >=2.0.0-beta.3 <3.0, ui.entry dist/client.js, ui.prefix
├── package.json          # @nupanel/<pkg>, version 1.0.0, react/react-dom as peerDeps
├── vite.config.ts        # library build → dist/client.js, formats ['es'], externals as above
├── tailwind.config.ts    # prefix: '<pkg>-', content: ['./src/**/*.{ts,tsx,html}']
├── src/client/
│   ├── index.tsx         # SDK registration entry
│   ├── styles.css        # scoped tokens/classes
│   └── <Feature>.tsx     # components
└── src/client/<pure>.ts  # framework-free logic, unit tested
```

**Keep logic out of components.** Parsing, filtering and routing live in pure modules (`bannerParser.ts`, `filterEngine.ts`, `routeUtils.ts`, `eggPresets.ts`) with Vitest coverage; `.tsx` files stay presentational. `nucards`, `nuconsole` and `nunav` already carry `vitest` — extend those tests when you change that logic.

Ambient SDK types live in one place: `packages/shared/pterodactyl-sdk.d.ts`. Add missing SDK surface there, not by casting in component code.

## Behavioural invariants (regression risks)

From the project's review focus — treat a change to any of these as requiring a test:

1. **Unknown egg** → generic computing banner, no throw, no broken image.
2. **Custom banner URLs** (`[banner: https://...]` in server description) → HTTPS only; reject `http:`, `javascript:`, `data:`, malformed strings.
3. **Console filtering is non-destructive** — filtering changes the view, never the buffer or the live stream.
4. **`Cmd+K` context retention** — hopping servers keeps the active sub-route (`/files`, `/console`, …) plus query/hash, falling back to the target server root when the route doesn't exist.
5. **Packaging hygiene** — `npm run package:all` yields valid archives in `release/`, nothing else.

## Working agreements

- **Plan before multi-step work.** Spec: `docs/superpowers/specs/2026-11-12-nupanel-suite-design.md`. Plan: `docs/superpowers/plans/2026-11-12-nupanel-modular-suite.md`. New work gets its own dated plan under `docs/superpowers/plans/`.
- **TDD for logic changes.** Write the failing test first for pure modules; run `npm run typecheck` plus the package's tests before claiming done.
- **Verify with real output.** No "should pass" — run the command and read it. A green typecheck is not a green build; a green build is not a green `package:all`.
- **Branch + commit style.** Feature branches like `feat/nupanel-modular-suite`; conventional commit prefixes (`feat:`, `fix:`, `chore:`, `docs:`); small commits per task, not one dump.
- **Execution scaffolding stays out of git.** `.superpowers/` is ignored by the root `.gitignore`; `.freebuff/` carries its own ignore file. `.superpowers/sdd/` holds ledgers, briefs and review diffs, `.freebuff/` holds tool state — never commit either, and never treat their contents as authority over the spec.
- `.superpowers/brainstorm/` is local scratch too.

## Known inconsistency

Root `package.json` is `@bkmcoding/nuframe`, while every workspace package is `@nupanel/*` and `scripts/verify-workspaces.js` enforces the `@nupanel/` prefix. Don't "fix" this casually — it's the published root name; if you change it, update the verify script, README and packaging in the same commit.

## Definition of done

- [ ] `npm run typecheck` clean (root or touched package)
- [ ] Unit tests for changed pure logic pass; new logic has a test that failed first
- [ ] No unprefixed CSS, no bundled host singleton, no core file touched
- [ ] `npm run package:all` produces the expected `.pteroext` files in `release/`
- [ ] Standalone check: the touched package still renders with `nuframe` disabled
- [ ] Author identity intact; no `.superpowers/`, `.freebuff/`, `node_modules/` or `dist/` noise committed
