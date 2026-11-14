/**
 * Last-resort Modrinth lookup for eggs the curated map does not know.
 *
 * Deliberately conservative: a wrong pack tile is worse than no tile, so a
 * result is accepted only when EVERY meaningful word of the query appears in
 * one candidate's title AND no second candidate qualifies the same way.
 * Partial matches, loader-only names ("Fabric"), server platforms ("Paper")
 * and translated duplicates all return null, leaving the seeded cover.
 *
 * Server names are a weaker signal than egg names, so that path is opt-in and
 * additionally rejects a single-word match shorter than seven characters.
 *
 * The curated map in `modpackSlugs.ts` always wins; this runs only after it
 * produced nothing.
 */

import type { ModpackRef } from './modpackSlugs';

interface SearchCandidate {
  id: string;
  slug: string;
  title: string;
}

const CACHE_PREFIX = 'nucards:modpack-search:';
const NAME_CACHE_PREFIX = 'nucards:modpack-name-search:';
const HIT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 3000;
const MIN_QUERY_LENGTH = 4;
const NAME_SINGLE_TOKEN_MIN_LENGTH = 7;

/** Words that identify packaging or a community, not a pack. */
const NOISE = new Set([
  'fabric',
  'forge',
  'neoforge',
  'quilt',
  'modpack',
  'pack',
  'server',
  'edition',
  'official',
  'minecraft',
  'mc',
  'v',
  'version',
  'latest',
  'the',
  'a',
  'an',
  'and',
  'of',
  'for',
  'smp',
  'network',
  'community',
  'survival',
  'modded',
  'hosted',
  'realm',
  'public',
  'private',
  'lobby',
  'hub',
  'gaming',
  'games',
]);

/**
 * Server software and other games. Searching these returns a real Modrinth
 * project often enough to put unrelated art on a Paper or Rust card.
 */
const NOT_A_MODPACK = new Set([
  'paper',
  'spigot',
  'bukkit',
  'purpur',
  'velocity',
  'bungeecord',
  'waterfall',
  'vanilla',
  'bedrock',
  'pocketmine',
  'java',
  'node',
  'python',
  'terraria',
  'valheim',
  'factorio',
  'palworld',
  'rust',
  'ark',
  'csgo',
  'cs2',
  'tf2',
  'squad',
  '7dtd',
]);

/** One in-flight search per normalized query, never one for the whole module. */
const inflight = new Map<string, Promise<ModpackRef | null>>();

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[™®©]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokens(value: string): string[] {
  return normalize(value)
    .split(' ')
    .filter((word) => word.length > 1 && !NOISE.has(word))
    // Drop dotted versions like 1.20.1; keep "9" in "All the Mods 9".
    .filter((word) => !/^\d+(\.\d+)+$/.test(word));
}

export function isSearchableQuery(query: string): boolean {
  const queryTokens = tokens(query);
  if (queryTokens.length === 0) return false;
  if (normalize(query).replace(/\s/g, '').length < MIN_QUERY_LENGTH) return false;
  return !queryTokens.some((token) => NOT_A_MODPACK.has(token));
}

/**
 * Accept only when exactly one candidate contains every query word.
 * An exact title breaks a tie; any other tie is rejected.
 *
 * `singleTokenMinLength` is for weak sources such as a server name: "Atlas"
 * can be a complete server name, but it is not enough evidence to choose art.
 */
export function pickConfidentMatch(
  query: string,
  candidates: readonly SearchCandidate[],
  options: { singleTokenMinLength?: number } = {}
): ModpackRef | null {
  const wanted = tokens(query);
  if (wanted.length === 0) return null;
  if (
    wanted.length === 1 &&
    options.singleTokenMinLength !== undefined &&
    wanted[0].length < options.singleTokenMinLength
  ) {
    return null;
  }

  const full = candidates.filter((candidate) => {
    const have = new Set(tokens(candidate.title));
    return wanted.every((token) => have.has(token));
  });

  if (full.length === 1) return toRef(full[0]);
  if (full.length === 0) return null;

  // Compare whole titles, not token sets: "Better" must not exact-match
  // "Better MC" just because "mc" is noise.
  const exact = full.filter((candidate) => normalize(candidate.title) === normalize(query));
  return exact.length === 1 ? toRef(exact[0]) : null;
}

function toRef(candidate: SearchCandidate): ModpackRef {
  return { id: candidate.id, slug: candidate.slug };
}

/** `ref: null` records a miss; its shorter TTL is chosen at read time. */
interface CacheEntry {
  ref: ModpackRef | null;
  fetchedAt: number;
}

function readCache(key: string): CacheEntry | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    return typeof parsed?.fetchedAt === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, entry: CacheEntry): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {
    /* non-fatal */
  }
}

async function search(
  query: string,
  fetchImpl: typeof fetch,
  options: { singleTokenMinLength?: number } = {}
): Promise<ModpackRef | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    // Modrinth's search is AND-based: "Prominence II [Fabric] Modpack" returns
    // zero hits while "Prominence II" returns the pack. Search the meaningful
    // words only, and compare the same words in pickConfidentMatch.
    const searchTerms = tokens(query).join(' ') || query;
    const url =
      'https://api.modrinth.com/v2/search' +
      `?query=${encodeURIComponent(searchTerms)}` +
      '&limit=5&index=relevance' +
      `&facets=${encodeURIComponent(JSON.stringify([['project_type:modpack']]))}`;

    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const data = (await response.json()) as { hits?: unknown };
    const hits = Array.isArray(data.hits) ? data.hits : [];

    const candidates = hits.flatMap((hit): SearchCandidate[] => {
      const { project_id: id, slug, title } = (hit ?? {}) as Record<string, unknown>;
      if (typeof id !== 'string' || typeof slug !== 'string' || typeof title !== 'string') return [];
      return [{ id, slug, title }];
    });

    return pickConfidentMatch(query, candidates, options);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface LookupOptions {
  cachePrefix: string;
  singleTokenMinLength?: number;
}

/**
 * Cached search: a hit lasts a day, a miss ten minutes so a newly published
 * pack can appear without hammering Modrinth. Egg and server-name searches use
 * separate cache prefixes so the weaker source can never reuse a looser hit.
 */
async function findModpack(
  query: string,
  fetchImpl: typeof fetch,
  options: LookupOptions
): Promise<ModpackRef | null> {
  const key = options.cachePrefix + normalize(query);
  const cached = readCache(key);
  if (cached) {
    const ttl = cached.ref ? HIT_TTL_MS : MISS_TTL_MS;
    if (Date.now() - cached.fetchedAt < ttl) return cached.ref;
  }

  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = (async () => {
    const match = await search(query, fetchImpl, options);
    writeCache(key, { ref: match, fetchedAt: Date.now() });
    return match;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}

export async function findModpackByEgg(
  eggName?: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackRef | null> {
  const query = eggName?.trim() ?? '';
  if (!isSearchableQuery(query)) return null;
  return findModpack(query, fetchImpl, { cachePrefix: CACHE_PREFIX });
}

/**
 * Opt-in fallback for a server name after config, tags, bundled map and egg
 * search have all failed. Weak single words are rejected by design.
 */
export async function findModpackByName(
  serverName?: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackRef | null> {
  const query = serverName?.trim() ?? '';
  if (!isSearchableQuery(query)) return null;

  // Reject before the request: a short single word such as "Atlas" is not
  // evidence even if Modrinth happens to return exactly one project.
  const queryTokens = tokens(query);
  if (queryTokens.length === 1 && queryTokens[0].length < NAME_SINGLE_TOKEN_MIN_LENGTH) {
    return null;
  }

  return findModpack(query, fetchImpl, {
    cachePrefix: NAME_CACHE_PREFIX,
    singleTokenMinLength: NAME_SINGLE_TOKEN_MIN_LENGTH,
  });
}

/** Test seam: clears every cached search outcome. */
export function clearModpackSearchCache(): void {
  inflight.clear();
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(CACHE_PREFIX) || key?.startsWith(NAME_CACHE_PREFIX)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    /* storage unavailable */
  }
}
