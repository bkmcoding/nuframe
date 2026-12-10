# NuCards CurseForge gallery quality

> **Status:** implemented 2026-11-30.

**Goal:** stop picking a pack's first non-GIF screenshot when it is a
low-resolution title card; choose the best screenshot instead, deterministically.

**Constraint discovered first:** `api.curse.tools/v1/mods/{id}` reports no
`screenshot.width`/`height`, and every `thumbnailUrl` is the same 310×172. A
ranking that only reads the payload would therefore never change a live result.
The range request `bytes=0-32767` against `media.forgecdn.net` does work (HTTP
206), and PNG/JPEG/WebP headers carry the real size, so the warm path measures
instead of guessing.

## Decisions

- **Measure, then rank.** `gallery()` builds candidates in API order (CDN host
  only, animated GIFs skipped), measures at most four of them through
  `ImageSize::fromBytes()`, then calls `pickGallery()`.
- **Rule:** candidates at least 960 px wide are preferred; the largest area
  wins, then width, then height, then the API's position. If nothing reaches the
  minimum, the largest measured screenshot is still better than the generated
  cover. If nothing can be measured, the first candidate is used, which is
  exactly the old behaviour.
- **Bounded cost.** Four probes per project, 32 KB each, a 2-second timeout, and
  only while the project's 24-hour cache is cold or forced. A probe failure is a
  miss, never an error.
- **No browser mirror.** The bridge is authoritative and `bridgeArtComplete`
  short-circuits the browser fetch once the warmed gallery exists; the browser's
  own first-non-GIF fallback only runs for a cold cache.

## Tasks

- [x] `server/Visuals/ImageSize.php` — PNG IHDR, JPEG SOF, WebP VP8/VP8L/VP8X.
- [x] `server/Visuals/CurseForgeClient.php` — `galleryCandidates()`,
      `pickGallery()`, bounded `gallerySize()` probing.
- [x] `server/Visuals/fixtures/curseforge-gallery.json` — eight ranking cases.
- [x] `tests/curseforgeGallery.test.php` — fixture-driven selection tests.
- [x] `tests/imageSize.test.php` — header parsing, truncation, zero size.
- [x] `README.md` — selection rule and probe cost.

## Verification

- [x] `php -l` on changed files
- [x] `tests/curseforgeGallery.test.php`, `tests/imageSize.test.php`, existing
      PHP tests
- [x] Real CDN headers parsed with `ImageSize` (ATM10 `2560×1440` PNG)
- [x] `npm run package`
- [ ] Panel check (manual): warm a pack whose first screenshot is small and
      confirm the card uses the larger one.
