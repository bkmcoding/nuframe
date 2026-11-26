/**
 * CurseForge project artwork through the keyless CurseForge API proxy.
 *
 * CurseForge's own website API is Cloudflare-protected, and the official
 * api.curseforge.com requires an API key that must never reach a browser.
 * curse.tools is a documented drop-in proxy for that API: same response shape,
 * CORS enabled, cache-first, no key. At most one successful lookup per project
 * per day.
 *
 * Numeric ids are stable; slugs are human-readable and survive a stale id.
 * Only images on CurseForge's own CDN are accepted, so a compromised response
 * cannot turn a card background into an arbitrary third-party fetch.
 */

import type { ModpackArt, ModpackTarget } from './modpackTypes';
import { clearProjectArtCache, fetchProjectArt } from './projectArt';

const API = 'https://api.curse.tools/v1';
const CACHE_PREFIX = 'nucards:curseforge:';
const REQUEST_TIMEOUT_MS = 3000;
const ASSET_HOSTS = new Set(['media.forgecdn.net', 'edge.forgecdn.net']);

function assetUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ASSET_HOSTS.has(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

function logoUrl(logo: unknown): string | null {
  if (!logo || typeof logo !== 'object') return null;
  const value = logo as Record<string, unknown>;
  return assetUrl(value.thumbnailUrl) ?? assetUrl(value.url);
}

function galleryUrl(screenshots: unknown): string | null {
  if (!Array.isArray(screenshots)) return null;

  for (const screenshot of screenshots) {
    if (!screenshot || typeof screenshot !== 'object') continue;
    const value = screenshot as Record<string, unknown>;
    const url = assetUrl(value.url) ?? assetUrl(value.thumbnailUrl);
    if (url && !/\.gif(\?|$)/i.test(url)) return url;
  }

  return null;
}

function normalizeProject(raw: unknown): ModpackArt | null {
  if (!raw || typeof raw !== 'object') return null;
  const project = raw as Record<string, unknown>;
  // A numeric id can point at a mod; only modpack artwork belongs on a card.
  if (String(project.classId) !== '4471') return null;

  const iconUrl = logoUrl(project.logo);
  const shot = galleryUrl(project.screenshots);
  if (!iconUrl && !shot) return null;

  return {
    iconUrl,
    galleryUrl: shot,
    color: null,
    fetchedAt: Date.now(),
  };
}

async function request(key: string, fetchImpl: typeof fetch): Promise<ModpackArt | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const numeric = /^\d+$/.test(key);

  const url = numeric
    ? `${API}/mods/${encodeURIComponent(key)}`
    : `${API}/mods/search?gameId=432&classId=4471&slug=${encodeURIComponent(key)}&pageSize=5&sortField=2&sortOrder=desc`;

  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as { data?: unknown };
    // A slug lookup is fuzzy; never attach a different pack's artwork.
    const raw = numeric
      ? payload.data
      : Array.isArray(payload.data)
        ? (payload.data.find((row) => {
            const value = row as Record<string, unknown> | null;
            return typeof value?.slug === 'string' && value.slug.toLowerCase() === key.toLowerCase();
          }) ?? null)
        : null;

    return normalizeProject(raw);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchCurseForgeArt(
  target: Pick<ModpackTarget, 'id' | 'slug'> | string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackArt | null> {
  return fetchProjectArt(CACHE_PREFIX, target, (key) => request(key, fetchImpl));
}

/** Test seam: clears one key, or every cached CurseForge project. */
export function clearCurseForgeCache(id?: string): void {
  clearProjectArtCache(CACHE_PREFIX, id);
}
