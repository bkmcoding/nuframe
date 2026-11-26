/**
 * Last-resort modpack lookup for eggs and names the curated maps do not know.
 *
 * Deliberately conservative: a wrong pack tile is worse than no tile, so a
 * result is accepted only when EVERY meaningful word of the query appears in
 * one candidate's title AND no second candidate qualifies the same way.
 * Partial matches, loader-only names ("Fabric"), server platforms ("Paper")
 * and translated duplicates all return null, leaving the seeded cover.
 *
 * CurseForge search is fuzzier than Modrinth's and ranks by downloads, so its
 * path also requires a distinctive single word and rejects ties between
 * variants. The bundled map still wins, and the admin picker remains the exact
 * path for an unusual pack.
 *
 * Server names are a weaker signal than egg names, so that path is opt-in and
 * additionally rejects a single-word match shorter than seven characters.
 *
 * The curated maps in `modpackSlugs.ts` and `curseforgeSlugs.ts` always win;
 * this runs only after they produced nothing.
 */

import type { ModpackProvider, ModpackRef } from './modpackTypes';

interface SearchCandidate {
  id: string;
  slug: string;
  title: string;
}

const MODRINTH_CACHE_PREFIX = 'nucards:modpack-search:';
const MODRINTH_NAME_CACHE_PREFIX = 'nucards:modpack-name-search:';
const CURSEFORGE_CACHE_PREFIX = 'nucards:curseforge-search:';
const CURSEFORGE_NAME_CACHE_PREFIX = 'nucards:curseforge-name-search:';
const HIT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 3000;
const CURSEFORGE_TIMEOUT_MS = 6000;
const MIN_QUERY_LENGTH = 4;
const NAME_SINGLE_TOKEN_MIN_LENGTH = 7;
const CURSEFORGE_API = 'https://api.curse.tools/v1';
const CURSEFORGE_PAGE_SIZE = 50;
/** CurseForge sortField: total downloads, so the base pack precedes variants. */
const CURSEFORGE_SORT_DOWNLOADS = 6;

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
 * Server software and other games. Searching these returns a real project
 * often enough to put unrelated art on a Paper or Rust card.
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

/**
 * "Vault Hunters 3" and "Vault Hunters Third Edition" describe the same pack.
 * Canonicalising digits keeps the token comparison honest without accepting
 * a different edition's number.
 */
const NUMBER_WORDS: Readonly<Record<string, string>> = {
  '1': 'first',
  '2': 'second',
  '3': 'third',
  '4': 'fourth',
  '5': 'fifth',
  '6': 'sixth',
  '7': 'seventh',
  '8': 'eighth',
  '9': 'ninth',
  '10': 'tenth',
};

/** One in-flight search per normalized query, never one for the whole module. */
const inflight = new Map<string, Promise<ModpackRef | null>>();

type SearchFn = (query: string, fetchImpl: typeof fetch) => Promise<ModpackRef | null>;

function stripVersions(value: string): string {
  return value.replace(/\b\d+(?:\.\d+)+\b/g, ' ');
}

function normalize(value: string): string {
  return stripVersions(value)
    .toLowerCase()
    .replace(/[™®©]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokens(value: string): string[] {
  return normalize(value)
    .split(' ')
    // Keep a single digit: "All the Mods 9" must not collapse to "All the Mods",
    // which would make every ATM edition look identical.
    .filter((word) => (word.length > 1 || /^\d$/.test(word)) && !NOISE.has(word))
    .map((word) => NUMBER_WORDS[word] ?? word);
}

/**
 * Text sent to a provider's search endpoint. Numbers stay numeric: the API
 * should see "all mods 9", not "all mods ninth". Noise and dotted versions are
 * removed because both providers rank partial word matches unpredictably.
 */
function searchTerms(value: string): string {
  return normalize(value)
    .split(' ')
    .filter((word) => (word.length > 1 || /^\d$/.test(word)) && !NOISE.has(word))
    .join(' ');
}

export function isSearchableQuery(query: string): boolean {
  const queryTokens = tokens(query);
  if (queryTokens.length === 0) return false;
  if (normalize(query).replace(/\s/g, '').length < MIN_QUERY_LENGTH) return false;
  return !queryTokens.some((token) => NOT_A_MODPACK.has(token));
}

/** A single generic word is not enough evidence for a weaker source. */
function isDistinctive(query: string): boolean {
  const queryTokens = tokens(query);
  return queryTokens.length > 1 || (queryTokens[0]?.length ?? 0) >= NAME_SINGLE_TOKEN_MIN_LENGTH;
}

/**
 * Accept only when exactly one candidate contains every query word.
 * An exact title breaks a tie; every other tie is rejected.
 */
export function pickConfidentMatch(
  query: string,
  candidates: readonly SearchCandidate[],
  provider: ModpackProvider = 'modrinth'
): ModpackRef | null {
  const wanted = tokens(query);
  if (wanted.length === 0) return null;

  const full = candidates.filter((candidate) => {
    const have = new Set(tokens(candidate.title));
    return wanted.every((token) => have.has(token));
  });

  if (full.length === 1) return toRef(full[0], provider);
  if (full.length === 0) return null;

  // Compare whole titles, not token sets: "Better" must not exact-match
  // "Better MC" just because "mc" is noise.
  const exact = full.filter((candidate) => normalize(candidate.title) === normalize(query));
  return exact.length === 1 ? toRef(exact[0], provider) : null;
}

function toRef(candidate: SearchCandidate, provider: ModpackProvider): ModpackRef {
  return { provider, id: candidate.id, slug: candidate.slug };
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

function abortTimer(timeoutMs = REQUEST_TIMEOUT_MS): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer),
  };
}

async function searchModrinth(query: string, fetchImpl: typeof fetch): Promise<ModpackRef | null> {
  const request = abortTimer();

  try {
    // Modrinth's search is AND-based: "Prominence II [Fabric] Modpack" returns
    // zero hits while "Prominence II" returns the pack. Search the meaningful
    // words only, and compare the same words in pickConfidentMatch.
    const terms = searchTerms(query) || query;
    const url =
      'https://api.modrinth.com/v2/search' +
      `?query=${encodeURIComponent(terms)}` +
      '&limit=5&index=relevance' +
      `&facets=${encodeURIComponent(JSON.stringify([['project_type:modpack']]))}`;

    const response = await fetchImpl(url, {
      signal: request.signal,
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

    return pickConfidentMatch(query, candidates, 'modrinth');
  } catch {
    return null;
  } finally {
    request.clear();
  }
}

async function searchCurseForge(query: string, fetchImpl: typeof fetch): Promise<ModpackRef | null> {
  const request = abortTimer(CURSEFORGE_TIMEOUT_MS);

  try {
    // The keyless CurseForge proxy has the official response shape. Sorting by
    // total downloads keeps the base pack above its forks and add-on packs,
    // which matters for the ATM/Vault Hunters families.
    const terms = searchTerms(query) || query;
    const url =
      `${CURSEFORGE_API}/mods/search` +
      '?gameId=432&classId=4471' +
      `&searchFilter=${encodeURIComponent(terms)}` +
      `&pageSize=${CURSEFORGE_PAGE_SIZE}&index=0` +
      `&sortField=${CURSEFORGE_SORT_DOWNLOADS}&sortOrder=desc`;

    const response = await fetchImpl(url, {
      signal: request.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as { data?: unknown };
    const rows = Array.isArray(payload.data) ? payload.data : [];

    const candidates = rows.flatMap((row): SearchCandidate[] => {
      const value = (row ?? {}) as Record<string, unknown>;
      const rawId = value.id;
      const id =
        typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId > 0
          ? String(rawId)
          : typeof rawId === 'string' && /^\d{1,10}$/.test(rawId)
            ? rawId
            : null;
      if (!id || typeof value.slug !== 'string' || typeof value.name !== 'string') return [];
      return [{ id, slug: value.slug, title: value.name }];
    });

    return pickConfidentMatch(query, candidates, 'curseforge');
  } catch {
    return null;
  } finally {
    request.clear();
  }
}

interface LookupOptions {
  cachePrefix: string;
  search: SearchFn;
}

/**
 * Cached search: a hit lasts a day, a miss ten minutes so a newly published
 * pack can appear without hammering the provider. Egg and server-name searches
 * use separate cache prefixes so the weaker source can never reuse a looser
 * hit, and each provider is separated too.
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
    if (Date.now() - cached.fetchedAt < ttl) {
      // Session caches written before providers existed have no `provider`.
      // They can only have come from the Modrinth path.
      return cached.ref ? { ...cached.ref, provider: cached.ref.provider ?? 'modrinth' } : null;
    }
  }

  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = (async () => {
    const match = await options.search(query, fetchImpl);
    writeCache(key, { ref: match, fetchedAt: Date.now() });
    return match;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}

function findQuery(
  value: string | undefined,
  fetchImpl: typeof fetch,
  cachePrefix: string,
  search: SearchFn,
  distinctive: boolean
): Promise<ModpackRef | null> {
  const query = value?.trim() ?? '';
  if (!isSearchableQuery(query) || (distinctive && !isDistinctive(query))) {
    return Promise.resolve(null);
  }

  return findModpack(query, fetchImpl, { cachePrefix, search });
}

export function findModpackByEgg(
  eggName?: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackRef | null> {
  return findQuery(eggName, fetchImpl, MODRINTH_CACHE_PREFIX, searchModrinth, false);
}

export function findCurseForgeByEgg(
  eggName?: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackRef | null> {
  // Bundled entries (ATM9, RLCraft, …) are matched before this path runs.
  return findQuery(eggName, fetchImpl, CURSEFORGE_CACHE_PREFIX, searchCurseForge, true);
}

/**
 * Opt-in fallback for a server name after config, tags, bundled maps and egg
 * search have all failed. Weak single words are rejected by design.
 */
export function findModpackByName(
  serverName?: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackRef | null> {
  return findQuery(serverName, fetchImpl, MODRINTH_NAME_CACHE_PREFIX, searchModrinth, true);
}

export function findCurseForgeByName(
  serverName?: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModpackRef | null> {
  return findQuery(serverName, fetchImpl, CURSEFORGE_NAME_CACHE_PREFIX, searchCurseForge, true);
}

/** Test seam: clears every cached search outcome. */
export function clearModpackSearchCache(): void {
  inflight.clear();
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (
        key?.startsWith(MODRINTH_CACHE_PREFIX) ||
        key?.startsWith(MODRINTH_NAME_CACHE_PREFIX) ||
        key?.startsWith(CURSEFORGE_CACHE_PREFIX) ||
        key?.startsWith(CURSEFORGE_NAME_CACHE_PREFIX)
      ) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    /* storage unavailable */
  }
}
