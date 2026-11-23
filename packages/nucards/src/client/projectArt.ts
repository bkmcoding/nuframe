/**
 * Cache-first artwork lookup for a catalogue project.
 *
 * Both providers identify a project by a stable id and a readable slug. The
 * lookup tries the id first, falls back to the slug, shares one in-flight
 * request, and caches hits for a day and misses for ten minutes. Keeping this
 * flow in one place means a provider only supplies its request/parse function.
 */

import type { ModpackArt, ModpackTarget } from './modpackTypes';
import { lookupKeys } from './modpackTypes';

const HIT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;

interface CacheHit extends Partial<ModpackArt> {
  fetchedAt: number;
  failed?: boolean;
}

type RequestArt = (key: string) => Promise<ModpackArt | null>;

const inflight = new Map<string, Promise<ModpackArt | null>>();

function readCache(prefix: string, key: string): CacheHit | null {
  try {
    const raw = sessionStorage.getItem(prefix + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheHit;
    return typeof parsed?.fetchedAt === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(prefix: string, key: string, hit: CacheHit): void {
  try {
    sessionStorage.setItem(prefix + key, JSON.stringify(hit));
  } catch {
    /* non-fatal */
  }
}

export async function fetchProjectArt(
  prefix: string,
  target: Pick<ModpackTarget, 'id' | 'slug'> | string,
  request: RequestArt
): Promise<ModpackArt | null> {
  const keys = lookupKeys(target);
  if (keys.length === 0) return null;

  const primary = prefix + keys[0];
  const now = Date.now();
  const failed = new Set<string>();

  for (const key of keys) {
    const cached = readCache(prefix, key);
    if (!cached) continue;
    if (cached.failed) {
      if (now - cached.fetchedAt < MISS_TTL_MS) failed.add(key);
      continue;
    }
    if (now - cached.fetchedAt < HIT_TTL_MS && (cached.iconUrl || cached.galleryUrl)) {
      return {
        iconUrl: cached.iconUrl ?? null,
        galleryUrl: cached.galleryUrl ?? null,
        color: cached.color ?? null,
        fetchedAt: cached.fetchedAt,
      };
    }
  }

  // Only skip the request when every key failed recently. An id-only failure
  // must not hide a slug that was never tried.
  if (failed.size === keys.length) return null;

  const existing = inflight.get(primary);
  if (existing) return existing;

  const promise = (async () => {
    for (const key of keys) {
      if (failed.has(key)) continue;
      const result = await request(key);
      if (result) {
        // Cache only the key that resolved. A stale secondary slug can point
        // somewhere else, so copying the hit would misattribute another pack.
        writeCache(prefix, key, result);
        return result;
      }
    }
    for (const key of keys) {
      writeCache(prefix, key, { failed: true, fetchedAt: Date.now() });
    }
    return null;
  })().finally(() => {
    inflight.delete(primary);
  });

  inflight.set(primary, promise);
  return promise;
}

/** Test seam: clears one key, or every cached project under a provider. */
export function clearProjectArtCache(prefix: string, id?: string): void {
  for (const key of [...inflight.keys()]) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }

  try {
    if (id) {
      sessionStorage.removeItem(prefix + id);
      return;
    }
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch {
    /* storage unavailable — nothing cached either */
  }
}
