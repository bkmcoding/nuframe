/**
 * mcsrvstat.us v3 — Minecraft Java/Bedrock player counts.
 *
 * Verified: unauthenticated, `access-control-allow-origin: *`, returns
 * `players.online` / `players.max`, and caches ~5 minutes upstream
 * (`cachetime` -> `cacheexpire`). We cannot go faster than that, so
 * `playersMaxAge` must never promise more precision than the source has.
 *
 * A browser cannot query a Minecraft server directly (TCP handshake), so this
 * third-party lookup is the only mechanism available to a frontend extension.
 */

export interface PlayerCount {
  online: number;
  max: number | null;
  fetchedAt: number;
}

const CACHE_PREFIX = 'nucards:players:';
const FAILURE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 3000;

const inflight = new Map<string, Promise<PlayerCount | null>>();

interface CacheHit {
  online?: number;
  max?: number | null;
  fetchedAt: number;
  failed?: boolean;
}

function readCache(host: string): CacheHit | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + host);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheHit;
    return typeof parsed?.fetchedAt === 'number' ? parsed : null;
  } catch {
    return null; // storage blocked (private mode, CSP) — treat as a miss
  }
}

function writeCache(host: string, hit: CacheHit): void {
  try {
    sessionStorage.setItem(CACHE_PREFIX + host, JSON.stringify(hit));
  } catch {
    /* non-fatal */
  }
}

async function request(host: string, fetchImpl: typeof fetch): Promise<PlayerCount | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(
      `https://api.mcsrvstat.us/3/${encodeURIComponent(host)}`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    );

    if (!response.ok) return null;

    const data = (await response.json()) as {
      online?: boolean;
      players?: { online?: number; max?: number };
    };

    const online = data?.players?.online;
    if (!data?.online || typeof online !== 'number' || !Number.isFinite(online)) {
      return null;
    }

    return {
      online,
      max: typeof data.players?.max === 'number' ? data.players.max : null,
      fetchedAt: Date.now(),
    };
  } catch {
    return null; // timeout, CORS block, offline — all silent
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns a fresh count, or null. Never throws, never surfaces an error state.
 * Concurrent callers for the same host share one request. `force` ignores a
 * cached or recently failed lookup so an expiry or visibility refresh can ask
 * the source again.
 */
export async function fetchPlayerCount(
  host: string,
  maxAgeMs: number,
  fetchImpl: typeof fetch = fetch,
  force = false
): Promise<PlayerCount | null> {
  const cached = readCache(host);
  const now = Date.now();

  if (!force && cached) {
    if (cached.failed) {
      if (now - cached.fetchedAt < FAILURE_TTL_MS) return null;
    } else if (typeof cached.online === 'number' && now - cached.fetchedAt <= maxAgeMs) {
      return { online: cached.online, max: cached.max ?? null, fetchedAt: cached.fetchedAt };
    }
  }

  const existing = inflight.get(host);
  if (existing) return existing;

  const promise = request(host, fetchImpl).then((result) => {
    inflight.delete(host);
    if (result) {
      writeCache(host, result);
    } else {
      writeCache(host, { failed: true, fetchedAt: Date.now() });
    }
    return result;
  });

  inflight.set(host, promise);
  return promise;
}

/** Test seam. */
export function clearPlayerCache(host?: string): void {
  if (host) {
    inflight.delete(host);
    try {
      sessionStorage.removeItem(CACHE_PREFIX + host);
    } catch {
      /* ignore */
    }
    return;
  }
  inflight.clear();
}
