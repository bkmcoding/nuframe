/**
 * Pure helpers behind the NuCards admin page.
 *
 * Kept out of the component so the parsing and validation rules can be tested
 * without a browser or the Panel's SDK.
 */

import { normalizeGameOverrideValue } from '../gameOverride';

export type GameScope = 'server' | 'egg';

export interface AdminServer {
  uuid: string;
  name: string;
  egg: string | null;
  modpack: string | null;
  art: string | null;
  /** Effective game / Steam-app override for this row. */
  game: string | null;
  /** Where the override is stored, so Clear removes the right entry. */
  gameScope: GameScope | null;
}

export interface ModpackHit {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  iconUrl: string | null;
  downloads?: number;
  follows?: number;
  versions?: string[];
}

export interface ModpackSearchPage {
  hits: ModpackHit[];
  totalHits: number;
}

export const MODPACK_PAGE_SIZE = 20;

export const MODPACK_LOADER_OPTIONS = [
  { value: '', label: 'Any loader' },
  { value: 'fabric', label: 'Fabric' },
  { value: 'forge', label: 'Forge' },
  { value: 'neoforge', label: 'NeoForge' },
  { value: 'quilt', label: 'Quilt' },
] as const;

export const MODPACK_SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'downloads', label: 'Downloads' },
  { value: 'follows', label: 'Follows' },
  { value: 'newest', label: 'Newest' },
  { value: 'updated', label: 'Recently updated' },
] as const;

export type ModpackSort = (typeof MODPACK_SORT_OPTIONS)[number]['value'];

export interface ModpackSearchOptions {
  loader?: string;
  gameVersion?: string;
  sort?: ModpackSort;
  offset?: number;
  limit?: number;
}

/** A scope alone is not an override, so an unusable value clears it too. */
function parseGameScope(value: Record<string, unknown>): GameScope | null {
  if (normalizeGameOverrideValue(value.game) === null) return null;
  return value.gameScope === 'server' || value.gameScope === 'egg' ? value.gameScope : null;
}

const MODPACK_REF = /^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/;
const LOADER_FACETS = new Set(['fabric', 'forge', 'neoforge', 'quilt']);
const SORT_INDEXES = new Set<string>(MODPACK_SORT_OPTIONS.map((option) => option.value));

export function isModpackRef(value: unknown): value is string {
  return typeof value === 'string' && MODPACK_REF.test(value.trim());
}

/**
 * A slug, a project id, or a pasted Modrinth URL — the fallback when search
 * cannot find a renamed pack. Returns the bare reference, or null.
 */
export function parseModpackInput(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || !/^(www\.)?modrinth\.com$/i.test(url.hostname)) return null;

      const parts = url.pathname.split('/').filter(Boolean);
      const index = parts.findIndex((part) => part === 'modpack' || part === 'project');
      if (index === -1) return null;

      const ref = decodeURIComponent(parts[index + 1] ?? '').trim();
      return isModpackRef(ref) ? ref : null;
    } catch {
      return null;
    }
  }

  return isModpackRef(raw) ? raw : null;
}

/** Only absolute https URLs are ever stored or rendered. */
export function isHttpsImageUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Modrinth search is AND-based, so the admin page sends the typed words as-is. */
export function modpackSearchUrl(query: string, options: ModpackSearchOptions = {}): string {
  const loader = (options.loader ?? '').trim().toLowerCase();
  const gameVersion = (options.gameVersion ?? '').trim();
  const sort = SORT_INDEXES.has(options.sort ?? '') ? options.sort : 'relevance';
  const limit = Math.min(Math.max(Math.floor(options.limit ?? MODPACK_PAGE_SIZE), 1), 100);
  const offset = Math.max(Math.floor(options.offset ?? 0), 0);

  const facets: string[][] = [['project_type:modpack']];
  if (LOADER_FACETS.has(loader)) facets.push([`categories:${loader}`]);
  if (gameVersion) facets.push([`versions:${gameVersion}`]);

  return (
    'https://api.modrinth.com/v2/search' +
    `?query=${encodeURIComponent(query.trim())}` +
    `&limit=${limit}&offset=${offset}&index=${sort}` +
    `&facets=${encodeURIComponent(JSON.stringify(facets))}`
  );
}

/** Search hits say `project_id`; the project endpoint says `id`. */
function readHit(row: unknown, idKey: 'id' | 'project_id'): ModpackHit | null {
  if (!row || typeof row !== 'object') return null;
  const value = row as Record<string, unknown>;
  const rawId = value[idKey];
  const id = typeof rawId === 'string' ? rawId : null;
  const slug = typeof value.slug === 'string' ? value.slug : null;
  const title = typeof value.title === 'string' ? value.title : null;
  if (!id || !slug || !title) return null;
  if (value.project_type !== undefined && value.project_type !== 'modpack') return null;

  const hit: ModpackHit = {
    id,
    slug,
    title,
    author: typeof value.author === 'string' ? value.author : null,
    iconUrl: typeof value.icon_url === 'string' ? value.icon_url : null,
  };

  if (typeof value.downloads === 'number' && Number.isFinite(value.downloads)) {
    hit.downloads = value.downloads;
  }
  if (typeof value.follows === 'number' && Number.isFinite(value.follows)) {
    hit.follows = value.follows;
  }
  if (Array.isArray(value.versions)) {
    const versions = value.versions.filter((version): version is string => typeof version === 'string');
    if (versions.length) hit.versions = versions;
  }

  return hit;
}

/** Map one /v2/search payload into the rows the picker draws. */
export function parseModpackHits(payload: unknown): ModpackHit[] {
  const hits = (payload as { hits?: unknown } | null)?.hits;
  if (!Array.isArray(hits)) return [];

  return hits.flatMap((hit) => {
    const parsed = readHit(hit, 'project_id');
    return parsed ? [parsed] : [];
  });
}

/** Search payload plus the total needed for load-more. */
export function parseModpackSearch(payload: unknown): ModpackSearchPage {
  const hits = parseModpackHits(payload);
  const total = (payload as { total_hits?: unknown } | null)?.total_hits;
  return {
    hits,
    totalHits: typeof total === 'number' && total >= 0 ? total : hits.length,
  };
}

/** Keep load-more stable if Modrinth returns an overlapping page. */
export function mergeModpackHits(current: readonly ModpackHit[], next: readonly ModpackHit[]): ModpackHit[] {
  const seen = new Set(current.map((hit) => hit.id));
  return [...current, ...next.filter((hit) => !seen.has(hit.id))];
}

/** Compact metadata for a result row; the full number stays in the title. */
export function formatDownloadCount(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(value);
}

/** Map a /v2/project response, used to confirm a typed slug or URL. */
export function parseModpackProject(payload: unknown): ModpackHit | null {
  return readHit(payload, 'id');
}

/** Map GET /servers, dropping rows the panel could not have produced. */
export function parseAdminServers(payload: unknown): AdminServer[] {
  const rows = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return [];

  return rows.flatMap((row): AdminServer[] => {
    const value = (row ?? {}) as Record<string, unknown>;
    if (typeof value.uuid !== 'string' || typeof value.name !== 'string') return [];

    return [
      {
        uuid: value.uuid,
        name: value.name,
        egg: typeof value.egg === 'string' ? value.egg : null,
        modpack: isModpackRef(value.modpack) ? value.modpack.trim() : null,
        art: isHttpsImageUrl(value.art) ? value.art : null,
        game: normalizeGameOverrideValue(value.game),
        gameScope: parseGameScope(value),
      },
    ];
  });
}

/** Add Modrinth to the enabled sources without dropping the others. */
export function withModrinth(sources: readonly string[]): string[] {
  const allowed = ['preset', 'steam', 'modrinth'];
  const next = sources.filter((source) => allowed.includes(source));
  return next.includes('modrinth') ? next : [...next, 'modrinth'];
}
