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

import type { ModpackTarget } from './theme';

export interface ModpackArt {
  iconUrl: string | null;
  galleryUrl: string | null;
  /** Dominant project colour as #rrggbb, when Modrinth provides one. */
  color: string | null;
  fetchedAt: number;
}

const CACHE_PREFIX = 'nucards:modpack:';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 3000;

const inflight = new Map<string, Promise<ModpackArt | null>>();

interface CacheHit extends Partial<ModpackArt> {
  fetchedAt: number;
  failed?: boolean;
}

function readCache(key: string): CacheHit | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheHit;
    return typeof parsed?.fetchedAt === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, hit: CacheHit): void {
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(hit));
  } catch {
    /* non-fatal */
  }
}

/** id first, then slug; duplicates removed; empty entries dropped. */
export function lookupKeys(target: ModpackTarget | string): string[] {
  if (typeof target === 'string') return target.trim() ? [target.trim()] : [];
  return Array.from(
    new Set([target.id, target.slug].filter((value): value is string => Boolean(value?.trim())))
  );
}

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

export async function fetchModpackArt(
  target: ModpackTarget | string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackArt | null> {
  const keys = lookupKeys(target);
  if (keys.length === 0) return null;

  const primary = keys[0];
  const now = Date.now();

  // A cached hit under any key is enough — the keys describe one project.
  for (const key of keys) {
    const cached = readCache(key);
    if (!cached) continue;
    if (cached.failed) {
      if (now - cached.fetchedAt < FAILURE_TTL_MS) return null;
      continue;
    }
    if (now - cached.fetchedAt < CACHE_TTL_MS && (cached.iconUrl || cached.galleryUrl)) {
      return {
        iconUrl: cached.iconUrl ?? null,
        galleryUrl: cached.galleryUrl ?? null,
        color: cached.color ?? null,
        fetchedAt: cached.fetchedAt,
      };
    }
  }

  const existing = inflight.get(primary);
  if (existing) return existing;

  const promise = (async () => {
    // id first (stable), slug second (survives a stale id).
    for (const key of keys) {
      const result = await request(key, fetchImpl);
      if (result) {
        for (const writeKey of keys) writeCache(writeKey, result);
        return result;
      }
    }
    for (const key of keys) writeCache(key, { failed: true, fetchedAt: Date.now() });
    return null;
  })().finally(() => {
    inflight.delete(primary);
  });

  inflight.set(primary, promise);
  return promise;
}

/** Test seam: clears one key, or every cached modpack when no id is given. */
export function clearModpackCache(id?: string): void {
  inflight.clear();
  try {
    if (id) {
      sessionStorage.removeItem(CACHE_PREFIX + id);
      return;
    }
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(CACHE_PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    /* storage unavailable — nothing cached either */
  }
}
