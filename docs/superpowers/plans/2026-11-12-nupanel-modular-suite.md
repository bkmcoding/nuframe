# NuPanel Modular Pterodactyl 2.0 Extension Suite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the monolithic NuFrame repository into the NuPanel modular monorepo containing four independent, toggleable Pterodactyl 2.0 extensions (`NuFrame`, `NuCards`, `NuConsole`, `NuNav`), each building to its own isolated `.pteroext` archive with root-level automated build and release scripts.

**Architecture:** A lightweight npm workspaces monorepo (`packages/*`) with shared TypeScript typing for `@pterodactyl/sdk`. Each extension maintains its own scoped Tailwind configuration (`nf-`, `ncd-`, `nc-`, `nn-`), manifest (`extension.json`), Vite library build, and packaging script, completely decoupled from panel core PHP files.

**Tech Stack:** React 19, TypeScript 5.8, Tailwind CSS, Vite 6, `@pterodactyl/sdk`, Lucide React icons.

**Spec:** [docs/superpowers/specs/2026-11-12-nupanel-suite-design.md](file:///Users/bkmac/Documents/github/nuframe/docs/superpowers/specs/2026-11-12-nupanel-suite-design.md)

## Global Constraints
- Author metadata in all manifests, package.json files, and git commits must strictly remain `Michael Hannan <116211644+bkmcoding@users.noreply.github.com>`.
- Zero modifications to Pterodactyl core files or backend daemon logic; 100% client-side `@pterodactyl/sdk` integration.
- Strict CSS prefix isolation per package (`nf-`, `ncd-`, `nc-`, `nn-`) to prevent collisions with host panel and sibling extensions.
- All extensions externalize `react`, `react-dom`, `@pterodactyl/sdk`, and `@tanstack/react-query` to ensure singletons with host panel.
- Standalone token fallback: `NuCards`, `NuConsole`, and `NuNav` must provide fallback CSS custom properties so they render cleanly even if `NuFrame` is disabled.

## Review Focus
1. **Unregistered Egg Fallback**: A server card whose egg is not recognized or missing must fall back gracefully to a generic computing banner without throwing or rendering broken image placeholders.
2. **Custom Banner URL Sanitization**: If a user supplies a custom banner URL via server description (`[banner: http://...]`), invalid or non-https URLs must not break the card layout or violate CSP.
3. **Console Filter Buffer Preservation**: Switching between console filter pills (`Chat`, `Warnings`, `Errors`) must filter the existing buffer non-destructively without clearing historical log lines or desyncing new incoming lines.
4. **Cmd+K Context Retention**: Navigating from Server A's sub-screen (e.g. `/server/:id/files`) to Server B via `Cmd+K` must route directly to Server B's matching sub-screen (`/server/:new_id/files`) if valid, or fall back to Server B's dashboard if not.
5. **Isolated Package Build Hygiene**: Running `npm run package:all` from the root must generate valid `.pteroext` archives in `release/` containing only the required manifest, client assets, and docs without test artifacts or node_modules.

---

### Task 1: Monorepo Workspace Scaffolding & Root Packaging Tooling

**Files:**
- Modify: `package.json:1-40`
- Create: `scripts/package-all.js`
- Create: `packages/shared/pterodactyl-sdk.d.ts`
- Modify: `.gitignore:1-25`

**Interfaces:**
- Consumes: Existing root repository structure.
- Produces: Root npm workspaces (`packages/*`), `npm run build:all`, `npm run package:all`, and central ambient `@pterodactyl/sdk` definitions.

- [ ] **Step 1: Write verification script for workspace configuration**

Create `scripts/verify-workspaces.js` that checks for `packages/*` resolution and verifies all workspace package names have prefix `@nupanel/`.

- [ ] **Step 2: Run verification script to confirm it fails**

Run: `node scripts/verify-workspaces.js`
Expected: FAIL with missing packages directory or workspace config.

- [ ] **Step 3: Implement root workspaces and build scripts in `package.json`**

Configure `workspaces: ["packages/*"]`, add root scripts `"build:all": "npm run --workspaces --if-present build"`, `"package:all": "node scripts/package-all.js"`. Create `scripts/package-all.js` to create `release/` directory and invoke `npm run package` in each package, copying resulting `.pteroext` files to `release/`. Move shared types to `packages/shared/pterodactyl-sdk.d.ts`.

- [ ] **Step 4: Run verification script to confirm it passes**

Run: `node scripts/verify-workspaces.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json scripts/ .gitignore packages/shared/
git commit -m "chore: initialize monorepo workspaces and root packaging tooling"
```

---

### Task 2: Migrate & Refine `NuFrame` (Base Framing & Tokens)

**Files:**
- Move/Create: `packages/nuframe/extension.json`
- Move/Create: `packages/nuframe/package.json`
- Move/Create: `packages/nuframe/vite.config.ts`
- Move/Create: `packages/nuframe/tailwind.config.ts`
- Move/Create: `packages/nuframe/src/client/index.tsx`
- Move/Create: `packages/nuframe/src/client/styles.css`
- Create: `packages/nuframe/README.md`

**Interfaces:**
- Consumes: `@nupanel/shared/pterodactyl-sdk.d.ts`.
- Produces: `packages/nuframe/dist/client.js`, `release/nuframe.pteroext`, root CSS variables (`--nf-glass-blur`, `--nf-radius-lg`, `--nf-accent`).

- [ ] **Step 1: Configure `packages/nuframe/package.json` and `extension.json`**

Set package name `@nupanel/nuframe`, ID `nuframe`, version `1.0.0`, author `Michael Hannan`.

- [ ] **Step 2: Implement scoped CSS custom properties and styles in `packages/nuframe/src/client/styles.css`**

Define base tokens on `:root`: `--nf-bg-glass: rgba(18, 24, 38, 0.75);`, `--nf-glass-blur: 16px;`, `--nf-radius-md: 8px;`, `--nf-radius-lg: 12px;`, `--nf-border-subtle: rgba(255, 255, 255, 0.08);`. Implement custom 6px scrollbars under `.nf-scrollbar`.

- [ ] **Step 3: Setup Vite build and extension entry in `packages/nuframe/src/client/index.tsx`**

Register `NuFrame` extension with `definePterodactylExtension`, importing `styles.css`.

- [ ] **Step 4: Build and package NuFrame**

Run: `cd packages/nuframe && npm run typecheck && npm run build && npm run package`
Expected: PASS, produces `nuframe.pteroext` (~10-25 KB).

- [ ] **Step 5: Commit**

```bash
git add packages/nuframe/
git commit -m "feat(nuframe): migrate base framing extension into package"
```

---

### Task 3: Implement `NuCards` (Server Identity & Egg Banners)

**Files:**
- Create: `packages/nucards/extension.json`
- Create: `packages/nucards/package.json`
- Create: `packages/nucards/vite.config.ts`
- Create: `packages/nucards/tailwind.config.ts`
- Create: `packages/nucards/src/client/index.tsx`
- Create: `packages/nucards/src/client/ServerCard.tsx`
- Create: `packages/nucards/src/client/eggPresets.ts`
- Create: `packages/nucards/src/client/bannerParser.ts`
- Create: `packages/nucards/src/client/styles.css`
- Create: `packages/nucards/tests/bannerParser.test.ts`

**Interfaces:**
- Consumes: `dashboard.serverCard` component replacement slot from `@pterodactyl/sdk`.
- Produces: `packages/nucards/dist/client.js`, `release/nucards.pteroext`.

- [ ] **Step 1: Write test for custom banner parser and egg matching in `bannerParser.test.ts`**

Test parsing `[banner: https://example.com/banner.jpg]` from server description, and fallback to egg preset when banner tag is absent.

- [ ] **Step 2: Run test to confirm it fails**

Run: `cd packages/nucards && npx vitest run tests/bannerParser.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `bannerParser.ts` and `eggPresets.ts`**

Export `parseServerBanner(description?: string): string | null` and `resolveEggPreset(eggName?: string, dockerImage?: string): EggThemePreset`. Include presets for Minecraft (Paper/Fabric/Forge), Rust, Ark, Valheim, Palworld, and Generic Node/Python.

- [ ] **Step 4: Implement `ServerCard.tsx` with glowing status pills and resource metrics**

Build `ServerCard` component with scoped Tailwind (`ncd-` prefix). Include subtle background banner image with dark gradient overlay, responsive memory/cpu progress bars, IP/port badge, and glowing status indicator.

- [ ] **Step 5: Run tests and verify build**

Run: `cd packages/nucards && npx vitest run && npm run typecheck && npm run build && npm run package`
Expected: PASS, generates `nucards.pteroext`.

- [ ] **Step 6: Commit**

```bash
git add packages/nucards/
git commit -m "feat(nucards): implement server card replacements with egg banners"
```

---

### Task 4: Implement `NuConsole` (Terminal Ergonomics & Filtering Overlay)

**Files:**
- Create: `packages/nuconsole/extension.json`
- Create: `packages/nuconsole/package.json`
- Create: `packages/nuconsole/vite.config.ts`
- Create: `packages/nuconsole/tailwind.config.ts`
- Create: `packages/nuconsole/src/client/index.tsx`
- Create: `packages/nuconsole/src/client/ConsoleToolbar.tsx`
- Create: `packages/nuconsole/src/client/filterEngine.ts`
- Create: `packages/nuconsole/src/client/styles.css`
- Create: `packages/nuconsole/tests/filterEngine.test.ts`

**Interfaces:**
- Consumes: Console extension slot or DOM container overlay.
- Produces: `packages/nuconsole/dist/client.js`, `release/nuconsole.pteroext`.

- [ ] **Step 1: Write test for log line classification in `filterEngine.test.ts`**

Test classification of lines into `all`, `chat`, `warn`, `error` (e.g. matching `[Server thread/WARN]`, `Exception in thread`, `[Chat] <User>`, etc.).

- [ ] **Step 2: Run test to confirm it fails**

Run: `cd packages/nuconsole && npx vitest run tests/filterEngine.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `filterEngine.ts`**

Export `classifyLine(text: string): LogCategory` and `shouldDisplayLine(category: LogCategory, activeFilter: string): boolean`.

- [ ] **Step 4: Implement `ConsoleToolbar.tsx`**

Render toolbar with category filter pills (`All`, `Chat`, `Warnings`, `Errors`), quick command buttons (`Restart`, `Reload`, `TPS`), and log search input with count matches.

- [ ] **Step 5: Run tests, build, and package**

Run: `cd packages/nuconsole && npx vitest run && npm run typecheck && npm run build && npm run package`
Expected: PASS, generates `nuconsole.pteroext`.

- [ ] **Step 6: Commit**

```bash
git add packages/nuconsole/
git commit -m "feat(nuconsole): implement console ergonomics and log filtering"
```

---

### Task 5: Implement `NuNav` (Cross-Server Fast Switcher & Hierarchy)

**Files:**
- Create: `packages/nunav/extension.json`
- Create: `packages/nunav/package.json`
- Create: `packages/nunav/vite.config.ts`
- Create: `packages/nunav/tailwind.config.ts`
- Create: `packages/nunav/src/client/index.tsx`
- Create: `packages/nunav/src/client/QuickSwitcher.tsx`
- Create: `packages/nunav/src/client/routeUtils.ts`
- Create: `packages/nunav/src/client/styles.css`
- Create: `packages/nunav/tests/routeUtils.test.ts`

**Interfaces:**
- Consumes: Global header slot / DOM mount, browser history / window navigation.
- Produces: `packages/nunav/dist/client.js`, `release/nunav.pteroext`.

- [ ] **Step 1: Write test for cross-server route preservation in `routeUtils.test.ts`**

Test `preserveSubRoute('/server/1234abcd/files', '5678efgh')` returns `/server/5678efgh/files` and falls back cleanly for non-server routes.

- [ ] **Step 2: Run test to confirm it fails**

Run: `cd packages/nunav && npx vitest run tests/routeUtils.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `routeUtils.ts`**

Export `preserveSubRoute(currentPath: string, targetServerId: string): string` and `filterServers(servers: ServerItem[], query: string): ServerItem[]`.

- [ ] **Step 4: Implement `QuickSwitcher.tsx` modal**

Create spotlight popup activated on `Cmd+K` / `Ctrl+K` or clicking search icon. Render fuzzy search input, keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`), and server status list.

- [ ] **Step 5: Run tests, build, and package**

Run: `cd packages/nunav && npx vitest run && npm run typecheck && npm run build && npm run package`
Expected: PASS, generates `nunav.pteroext`.

- [ ] **Step 6: Commit**

```bash
git add packages/nunav/
git commit -m "feat(nunav): implement Cmd+K quick switcher with route context retention"
```

---

### Task 6: Suite Documentation, Showcase & Full Release Packaging

**Files:**
- Modify: `README.md:1-80`
- Modify: `packages/nuframe/README.md`
- Modify: `packages/nucards/README.md`
- Modify: `packages/nuconsole/README.md`
- Modify: `packages/nunav/README.md`

**Interfaces:**
- Consumes: All 4 packages and root packaging scripts.
- Produces: Verified `release/` folder with all 4 `.pteroext` archives, comprehensive documentation, and installation instructions.

- [ ] **Step 1: Run root build and packaging across entire workspace**

Run: `npm run build:all && npm run package:all`
Expected: `release/` directory contains `nuframe.pteroext`, `nucards.pteroext`, `nuconsole.pteroext`, and `nunav.pteroext`.

- [ ] **Step 2: Update root `README.md`**

Document the NuPanel suite philosophy, individual package details, commands (`npm run build:all`, `npm run package:all`), and installation guide via `php artisan p:extension:install`.

- [ ] **Step 3: Commit and push**

```bash
git add README.md packages/*/README.md release/
git commit -m "docs: update NuPanel suite documentation and release instructions"
git push origin main
```
