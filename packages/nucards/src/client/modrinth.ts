/**
 * Modrinth project metadata — modpack icon, gallery image and dominant colour.
 *
 * Verified: unauthenticated, CORS wildcard documented, no key required.
 * Caveat: Modrinth asks for a uniquely identifying `User-Agent`, which a
 * browser forbids setting. That is why this module makes at most one request
 * per project per day and treats any failure as "no art".
 *
 * Identity: Modrinth documents that slugs can change at any moment while
 * project ids are constant, so bundled entries carry both and lookups are
 * **id first, slug second**. A rename costs one extra request, not the art.
 */

import type { ModpackArt, ModpackTarget } from './modpackTypes';
import { clearProjectArtCache, fetchProjectArt } from './projectArt';

export type { ModpackArt } from './modpackTypes';
export { lookupKeys } from './modpackTypes';

const CACHE_PREFIX = 'nucards:modpack:';
const REQUEST_TIMEOUT_MS = 3000;

function toHexColor(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const clamped = Math.max(0, Math.min(0xffffff, Math.floor(value)));
  return `#${clamped.toString(16).padStart(6, '0')}`;
}

function pickGallery(gallery: unknown): string | null {
  if (!Array.isArray(gallery)) return null;
  for (const entry of gallery) {
    const url = typeof entry === 'string' ? entry : entry?.url;
    if (typeof url !== 'string') continue;
    // A card background must not animate.
    if (/\.gif(\?|$)/i.test(url)) continue;
    if (!/^https:\/\//i.test(url)) continue;
    return url;
  }
  return null;
}

async function request(key: string, fetchImpl: typeof fetch): Promise<ModpackArt | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(
      `https://api.modrinth.com/v2/project/${encodeURIComponent(key)}`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    );
    if (!response.ok) return null;

    const data = (await response.json()) as {
      icon_url?: string;
      raw_icon_url?: string;
      gallery?: unknown;
      color?: number;
    };

    const iconUrl =
      typeof data.raw_icon_url === 'string' && /^https:\/\//i.test(data.raw_icon_url)
        ? data.raw_icon_url
        : typeof data.icon_url === 'string' && /^https:\/\//i.test(data.icon_url)
          ? data.icon_url
          : null;

    const galleryUrl = pickGallery(data.gallery);
    // Nothing usable means "no art", not an empty card.
    if (!iconUrl && !galleryUrl) return null;

    return { iconUrl, galleryUrl, color: toHexColor(data.color), fetchedAt: Date.now() };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchModpackArt(
  target: Pick<ModpackTarget, 'id' | 'slug'> | string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackArt | null> {
  return fetchProjectArt(CACHE_PREFIX, target, (key) => request(key, fetchImpl));
}

/** Test seam: clears one key, or every cached modpack when no id is given. */
export function clearModpackCache(id?: string): void {
  clearProjectArtCache(CACHE_PREFIX, id);
}
