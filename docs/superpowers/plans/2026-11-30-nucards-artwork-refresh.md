# NuCards in-page artwork refresh

> **Status:** implemented 2026-11-30. Kept as the decision record for the
> admin refresh action.

**Goal:** let an administrator re-resolve a server's artwork from
**Admin → NuCards** — one row, or every unresolved row in the current view —
instead of opening a shell for `nucards:visuals:warm`.

**Constraints:** no core edits; the dashboard list request stays cache-only;
the existing resolver, clients and caches are reused rather than duplicated;
the existing CurseForge cache states stay truthful.

## Decisions

- **One warm path.** `NuCards\Visuals\VisualsWarmer::warmArtwork()` now holds the
  artwork half of the command (target resolution → project metadata → Steam
  store search), and `WarmVisualsCommand` calls it. Plugin icons and `--force`
  stay in the command because they are not artwork.
- **Refresh = warm without `--force`, plus a failure retry.** A row that reads
  `unavailable` has a 12-minute failure marker; the page passes
  `retryFailures` so the button does what the label promises. The command keeps
  the window so a fleet of servers costs one request per outage.
  `CachedProjectClient::warmProject()` and `CurseForgeClient::warmByName()`
  take the flag, and a success now clears the marker.
- **Two routes, one allowance.** `POST /servers/{server:uuid}/refresh` and
  `POST /refresh`, both `throttle:12,1`. The view route takes the UUIDs the
  page is showing (max 50) so the refreshed set is the visible set, and starts
  no new lookup after a 20-second budget; the call in flight finishes. It
  returns `remaining` for the next click instead of holding a PHP worker
  through a fleet.
- **States stay honest.** A refresh response carries the cache-only
  `curseforgeStatus` the row already displays, so the page patches statuses
  rather than guessing. `ready` and `no-background` rows are not offered a
  refresh: neither can change, and `no-background` is a CurseForge data gap,
  not a failed lookup.

## Tasks

- [x] `server/Visuals/VisualsWarmer.php` — shared artwork warm, returns command notes.
- [x] `server/Console/WarmVisualsCommand.php` — delegate artwork; keep plugins and `--force`.
- [x] `server/Visuals/CachedProjectClient.php` — `warmProject($target, $retryFailure)`.
- [x] `server/Visuals/CurseForgeClient.php` — `warmByName($name, $retryFailure)`.
- [x] `server/Visuals/CurseForgeManifestReader.php` — propagate the retry flag.
- [x] `routes/admin.php` — refresh routes with `throttle:12,1`.
- [x] `server/Http/Controllers/ArtworkController.php` — `refresh()` and
      `refreshMany()` with the time budget.
- [x] `src/client/admin/modpacks.ts` — `needsArtworkRefresh`, `refreshableUuids`,
      `parseRefreshResult`, `refreshResultMessage`.
- [x] `src/client/admin/ModpacksScreen.tsx` — row button, header action, status patch.
- [x] `src/client/styles.css` — `.ncd-admin-head-tools`.
- [x] `tests/adminModpacks.test.ts` — new helper coverage; updated copy assertions.
- [x] `README.md` — refresh behaviour, throttle, budget and limits.

## Verification

- [x] `npx tsc --noEmit`
- [x] `npx vitest run tests/adminModpacks.test.ts`
- [x] `php -l` on every changed PHP file, plus the existing pure PHP tests
- [x] `npm run package` so the archived extension matches the source
- [ ] Panel check (manual): enable CurseForge, open **Admin → NuCards**, use
      **Refresh art** on a cold row and **Refresh N unresolved** for the view.
