# NuCards per-provider default backgrounds

> **Status:** implemented 2026-11-30.

**Goal:** give each modpack provider one default card background, used when a
resolved pack has no usable screenshot, so the 13 bundled CurseForge packs that
publish no screenshots show real art instead of the generated cover.

**Constraints:** manual `art`, `artByEgg` and owner banner URLs still win; the
pack's own gallery still wins; the generated cover stays the terminal tier; no
core edits and no new dependency.

## Decisions

- **One map setting, `providerArt`.** `{"curseforge": "https://…",
  "modrinth": "https://…"}` declared as a `jsonMap` like `art`/`artByEgg`, so
  the Panel's textarea form edits it and `VisualSettings` parses it once per
  request. A separate scalar setting per provider would need a text field type
  the extension does not otherwise use.
- **Placement is resolver-only.** `VisualResolver` pushes the provider default
  after the gallery, and only when the project is cached. A cold cache is
  skipped so the browser's own lookup is not pre-empted, and a project whose
  gallery image 404s still falls through to the default rather than the motif.
- **Bridge contract gains a `provider` candidate source.** The client's
  `parseVisualResponse` rejects unknown sources, so the union and its allow-list
  were extended; the card already renders bridge candidates generically.
- **Admin copy stays true.** The `no-background` row label and aggregate notice
  now say "fallback art in use" / "provider default or the generated cover"
  instead of promising the generated cover, which a configured default replaces.
  The notice points at the new setting.

## Tasks

- [x] `server/NuCardsProvider.php` — `providerArt` setting.
- [x] `server/Visuals/VisualSettings.php` — `providerArt()` with trim/blank handling.
- [x] `server/Visuals/VisualResolver.php` — provider tier after the gallery, cached projects only.
- [x] `src/client/visuals/types.ts` — `provider` candidate source.
- [x] `src/client/admin/modpacks.ts` — honest no-screenshot copy.
- [x] `src/client/admin/ModpacksScreen.tsx` — notice points at the setting.
- [x] `tests/providerArt.test.php`, `tests/visualsTypes.test.ts`,
      `tests/adminModpacks.test.ts` — coverage for the new tier and copy.
- [x] `README.md` — resolution order, new setting section, CurseForge section.

## Verification

- [x] `npx tsc --noEmit`
- [x] `npx vitest run tests/adminModpacks.test.ts tests/visualsTypes.test.ts`
- [x] `php -l` on changed PHP files; `tests/providerArt.test.php` and the
      existing PHP tests
- [x] `npm run package`
- [ ] Panel check (manual): set `providerArt.curseforge`, warm ATM9, and confirm
      the card shows that image instead of the generated cover.
