import type { ServerItem } from './routeUtils';

export interface ServerRef {
  uuid?: string;
  identifier: string;
  name: string;
}

export interface FavoriteServer extends ServerRef {}

export interface RecentServer extends ServerRef {
  at: number;
}

const FAVORITES_KEY = 'nunav:favorites:v1';
const RECENTS_KEY = 'nunav:recents:v1';
const MAX_RECENTS = 20;
const MAX_FAVORITES = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Stable storage key; UUID survives a renamed identifier. */
export function serverKey(value: Pick<ServerRef, 'uuid' | 'identifier'>): string {
  return value.uuid ? `u:${value.uuid}` : `i:${value.identifier}`;
}

function serverRef(server: Pick<ServerItem, 'uuid' | 'identifier' | 'name'>): ServerRef {
  return {
    ...(server.uuid ? { uuid: server.uuid } : {}),
    identifier: server.identifier,
    name: server.name,
  };
}

function parseRef(value: unknown): ServerRef | null {
  if (!isRecord(value)) return null;
  const identifier = typeof value.identifier === 'string' ? value.identifier : '';
  const name = typeof value.name === 'string' ? value.name : '';
  if (!identifier || !name) return null;

  return {
    ...(typeof value.uuid === 'string' && value.uuid ? { uuid: value.uuid } : {}),
    identifier,
    name,
  };
}

function readJson(key: string): unknown {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be unavailable or full; the in-memory list still works */
  }
}

function dedupeRefs(values: ServerRef[]): ServerRef[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = serverKey(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function readFavorites(): FavoriteServer[] {
  const raw = readJson(FAVORITES_KEY);
  if (!Array.isArray(raw)) return [];
  return dedupeRefs(raw.flatMap((value) => {
    const parsed = parseRef(value);
    return parsed ? [parsed] : [];
  })).slice(0, MAX_FAVORITES);
}

export function writeFavorites(favorites: readonly FavoriteServer[]): void {
  writeJson(FAVORITES_KEY, favorites.slice(0, MAX_FAVORITES));
}

export function toggleFavorite(
  favorites: readonly FavoriteServer[],
  server: Pick<ServerItem, 'uuid' | 'identifier' | 'name'>
): FavoriteServer[] {
  const ref = serverRef(server);
  const key = serverKey(ref);
  if (favorites.some((favorite) => serverKey(favorite) === key)) {
    return favorites.filter((favorite) => serverKey(favorite) !== key);
  }
  return dedupeRefs([ref, ...favorites]).slice(0, MAX_FAVORITES);
}

export function readRecents(): RecentServer[] {
  const raw = readJson(RECENTS_KEY);
  if (!Array.isArray(raw)) return [];

  return raw
    .flatMap((value): RecentServer[] => {
      if (!isRecord(value) || typeof value.at !== 'number' || !Number.isFinite(value.at)) return [];
      const parsed = parseRef(value);
      return parsed ? [{ ...parsed, at: value.at }] : [];
    })
    .sort((a, b) => b.at - a.at)
    .filter((value, index, rows) => rows.findIndex((row) => serverKey(row) === serverKey(value)) === index)
    .slice(0, MAX_RECENTS);
}

export function writeRecents(recents: readonly RecentServer[]): void {
  writeJson(RECENTS_KEY, recents.slice(0, MAX_RECENTS));
}

export function recordRecent(
  recents: readonly RecentServer[],
  server: Pick<ServerItem, 'uuid' | 'identifier' | 'name'>,
  now = Date.now()
): RecentServer[] {
  const ref = serverRef(server);
  const key = serverKey(ref);
  return [
    { ...ref, at: now },
    ...recents.filter((recent) => serverKey(recent) !== key),
  ].slice(0, MAX_RECENTS);
}

export { FAVORITES_KEY, RECENTS_KEY, MAX_RECENTS };
