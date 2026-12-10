/**
 * Pure helpers behind the NuCards admin page.
 *
 * Kept out of the component so the parsing and validation rules can be tested
 * without a browser or the Panel's SDK.
 */

import { normalizeGameOverrideValue } from '../gameOverride';
import type { ModpackProvider } from '../modpackTypes';

export type { ModpackProvider } from '../modpackTypes';

export type GameScope = 'server' | 'egg';

export type CurseForgeStatus = 'ready' | 'no-background' | 'missing' | 'unavailable';

/** Every artwork source the panel can enable, including the local preset. */
const ART_SOURCE_ORDER = ['preset', 'steam', 'modrinth', 'curseforge'] as const;
export type ArtSourceName = (typeof ART_SOURCE_ORDER)[number];
export interface AdminServer {
  uuid: string;
  name: string;
  egg: string | null;
  modpack: string | null;
  curseforge: string | null;
  curseforgeStatus: CurseForgeStatus | null;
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

/** CurseForge's numeric loader ids (1 Forge, 4 Fabric, 5 Quilt, 6 NeoForge). */
const CURSEFORGE_LOADERS: Readonly<Record<string, number>> = {
  forge: 1,
  fabric: 4,
  quilt: 5,
  neoforge: 6,
};

/** CurseForge sortField ids: 2 popularity, 3 last updated, 6 total downloads. */
const CURSEFORGE_SORT_FIELDS: Readonly<Record<ModpackSort, number>> = {
  relevance: 2,
  downloads: 6,
  follows: 2,
  newest: 3,
  updated: 3,
};

export function isModpackRef(value: unknown): value is string {
  return typeof value === 'string' && MODPACK_REF.test(value.trim());
}

/** A slug, numeric id, or pasted project URL; returns the bare reference. */
function parseProjectInput(
  value: string,
  host: RegExp,
  pathSegments: readonly string[]
): string | null {
  const raw = value.trim();
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || !host.test(url.hostname)) return null;

      const parts = url.pathname.split('/').filter(Boolean);
      const index = parts.findIndex((part) => pathSegments.includes(part));
      if (index === -1) return null;

      const ref = decodeURIComponent(parts[index + 1] ?? '').trim();
      return isModpackRef(ref) ? ref : null;
    } catch {
      return null;
    }
  }

  return isModpackRef(raw) ? raw : null;
}

/** A Modrinth slug, id, or project URL. */
export function parseModpackInput(value: string): string | null {
  return parseProjectInput(value, /^(www\.)?modrinth\.com$/i, ['modpack', 'project']);
}

/**
 * CurseForge project lookup through the same keyless proxy the cards use.
 * The admin page shows raw results, so no conservative matching is applied.
 */
export function curseforgeSearchUrl(query: string, options: ModpackSearchOptions = {}): string {
  const loader = (options.loader ?? '').trim().toLowerCase();
  const gameVersion = (options.gameVersion ?? '').trim();
  const sort = SORT_INDEXES.has(options.sort ?? '') ? (options.sort as ModpackSort) : 'relevance';
  const limit = Math.min(Math.max(Math.floor(options.limit ?? MODPACK_PAGE_SIZE), 1), 50);
  const offset = Math.max(Math.floor(options.offset ?? 0), 0);

  const params = new URLSearchParams({
    gameId: '432',
    classId: '4471',
    pageSize: String(limit),
    index: String(offset),
    sortField: String(CURSEFORGE_SORT_FIELDS[sort]),
    sortOrder: 'desc',
  });

  if (query.trim()) params.set('searchFilter', query.trim());
  if (gameVersion) params.set('gameVersion', gameVersion);
  if (CURSEFORGE_LOADERS[loader] !== undefined) {
    params.set('modLoaderType', String(CURSEFORGE_LOADERS[loader]));
  }

  return `https://api.curse.tools/v1/mods/search?${params.toString()}`;
}

/** A CurseForge slug, numeric id, or modpack URL. */
export function parseCurseForgeInput(value: string): string | null {
  return parseProjectInput(value, /^(www\.)?curseforge\.com$/i, ['modpacks']);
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

function readCurseForgeHit(row: unknown): ModpackHit | null {
  if (!row || typeof row !== 'object') return null;
  const value = row as Record<string, unknown>;
  const rawId = value.id;
  const id =
    typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId > 0
      ? String(rawId)
      : typeof rawId === 'string' && /^\d{1,10}$/.test(rawId)
        ? rawId
        : null;
  const slug = typeof value.slug === 'string' ? value.slug : null;
  const title = typeof value.name === 'string' ? value.name : null;
  if (!id || !slug || !title) return null;
  // A project id can point at a mod; the picker only stores modpacks.
  if (String(value.classId) !== '4471') return null;

  const authors = Array.isArray(value.authors) ? value.authors : [];
  const firstAuthor = authors[0] as Record<string, unknown> | undefined;
  const logo = value.logo as Record<string, unknown> | undefined;
  const rawIcon =
    typeof logo?.thumbnailUrl === 'string'
      ? logo.thumbnailUrl
      : typeof logo?.url === 'string'
        ? logo.url
        : null;

  const hit: ModpackHit = {
    id,
    slug,
    title,
    author: typeof firstAuthor?.name === 'string' ? firstAuthor.name : null,
    iconUrl: rawIcon && isHttpsImageUrl(rawIcon) ? rawIcon : null,
  };

  if (typeof value.downloadCount === 'number' && Number.isFinite(value.downloadCount)) {
    hit.downloads = value.downloadCount;
  }

  return hit;
}

/** Map one CurseForge search page into the rows the picker draws. */
export function parseCurseForgeHits(payload: unknown): ModpackHit[] {
  const rows = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return [];

  return rows.flatMap((row) => {
    const hit = readCurseForgeHit(row);
    return hit ? [hit] : [];
  });
}

/** CurseForge search payload plus the total needed for load-more. */
export function parseCurseForgeSearch(payload: unknown): ModpackSearchPage {
  const hits = parseCurseForgeHits(payload);
  const pagination = (payload as { pagination?: unknown } | null)?.pagination;
  const total =
    pagination && typeof pagination === 'object'
      ? (pagination as { totalCount?: unknown }).totalCount
      : undefined;

  return {
    hits,
    totalHits: typeof total === 'number' && total >= 0 ? total : hits.length,
  };
}

/** Map GET /v1/mods/{id}, used to confirm a typed id or slug. */
export function parseCurseForgeProject(payload: unknown): ModpackHit | null {
  return readCurseForgeHit((payload as { data?: unknown } | null)?.data);
}

/** Every cache state the backend can report; anything else is unknown. */
const CURSEFORGE_STATUSES = new Set<string>(['ready', 'no-background', 'missing', 'unavailable']);

function readCurseForgeStatus(value: unknown): CurseForgeStatus | null {
  return typeof value === 'string' && CURSEFORGE_STATUSES.has(value)
    ? (value as CurseForgeStatus)
    : null;
}

/** Map GET /servers, dropping rows the panel could not have produced. */
export function parseAdminServers(payload: unknown): AdminServer[] {
  const rows = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return [];

  return rows.flatMap((row): AdminServer[] => {
    const value = (row ?? {}) as Record<string, unknown>;
    if (typeof value.uuid !== 'string' || typeof value.name !== 'string') return [];

    const curseforgeStatus = readCurseForgeStatus(value.curseforgeStatus);

    return [
      {
        uuid: value.uuid,
        name: value.name,
        egg: typeof value.egg === 'string' ? value.egg : null,
        modpack: isModpackRef(value.modpack) ? value.modpack.trim() : null,
        curseforge: isModpackRef(value.curseforge) ? value.curseforge.trim() : null,
        curseforgeStatus,
        art: isHttpsImageUrl(value.art) ? value.art : null,
        game: normalizeGameOverrideValue(value.game),
        gameScope: parseGameScope(value),
      },
    ];
  });
}

/**
 * One sentence for the admin notice. Rows with a manual background are
 * excluded by the caller because that fallback is already working.
 */
export function curseforgeFallbackMessage(unavailable: number, missing: number): string | null {
  const parts: string[] = [];

  if (unavailable > 0) {
    parts.push(
      `${unavailable} ${unavailable === 1 ? 'server could' : 'servers could'} not load CurseForge artwork; curse.tools may be unavailable.`
    );
  }

  if (missing > 0) {
    parts.push(
      `${missing} ${missing === 1 ? 'server has' : 'servers have'} no cached CurseForge artwork yet.`
    );
  }

  if (parts.length === 0) return null;

  return `${parts.join(' ')} Cached and manual artwork is unaffected. Use Refresh unresolved above, or set a fallback image.`;
}

/**
 * One sentence for the aggregate notice. A dozen rows labelled "no
 * screenshots" bury the signal, so the count is stated once above the table.
 * The caller excludes rows with a manual background, which is already working.
 */
export function curseforgeNoBackgroundMessage(count: number): string | null {
  const total = Math.floor(count);
  if (!(total > 0)) return null;

  return total === 1
    ? '1 server in this view uses a CurseForge pack that publishes no screenshots, so its card uses the provider default or the generated cover.'
    : `${total} servers in this view use CurseForge packs that publish no screenshots, so their cards use the provider default or the generated cover.`;
}

/** Add one source to the enabled list without dropping the others. */
export function withArtSource(sources: readonly string[], source: ArtSourceName): string[] {
  const next = sources.filter((value): value is ArtSourceName =>
    ART_SOURCE_ORDER.some((known) => known === value)
  );
  return next.includes(source) ? next : [...next, source];
}

/**
 * One phrase per cache state. `no-background` is not a failure: the project is
 * cached and its icon renders, but CurseForge publishes no screenshot, so the
 * card uses the provider default or the generated cover.
 */
const CURSEFORGE_STATUS_COPY: Record<
  Exclude<CurseForgeStatus, 'ready'>,
  { cause: string; withoutArt: string }
> = {
  unavailable: {
    cause: 'CurseForge unavailable',
    withoutArt: 'CurseForge lookup failed · preset artwork in use',
  },
  missing: {
    cause: 'CurseForge art not cached',
    withoutArt: 'CurseForge art not cached · refresh or set fallback',
  },
  'no-background': {
    cause: 'CurseForge has no screenshots',
    withoutArt: 'CurseForge has no screenshots · fallback art in use',
  },
};

/** Row copy for one cache state; null keeps a ready or unknown row quiet. */
export function curseforgeStatusText(
  status: CurseForgeStatus | null,
  hasManualArt: boolean
): string | null {
  if (status === null || status === 'ready') return null;

  const { cause, withoutArt } = CURSEFORGE_STATUS_COPY[status];
  return hasManualArt ? `${cause} · manual background in use` : withoutArt;
}

/**
 * Whether an in-page refresh can change this row. A cold cache and a failed
 * lookup can both be retried. `ready` already has artwork, and
 * `no-background` means the pack author uploaded no screenshot at all, so
 * re-resolving either one would cost a request and change nothing.
 */
export function needsArtworkRefresh(status: CurseForgeStatus | null): boolean {
  return status === 'missing' || status === 'unavailable';
}

/** The rows in the current view whose artwork is still waiting on a lookup. */
export function refreshableUuids(rows: readonly AdminServer[]): string[] {
  return rows
    .filter((row) => needsArtworkRefresh(row.curseforgeStatus))
    .map((row) => row.uuid);
}

export interface RefreshResult {
  /** Cache state after the warm, per row that was actually visited. */
  rows: { uuid: string; curseforgeStatus: CurseForgeStatus | null }[];
  /** Rows the server left for the next click because its time budget ran out. */
  remaining: number;
}

/** Map POST /refresh, dropping rows the backend could not have produced. */
export function parseRefreshResult(payload: unknown): RefreshResult {
  const rows = (payload as { data?: unknown } | null)?.data;
  const remaining = (payload as { remaining?: unknown } | null)?.remaining;

  return {
    rows: Array.isArray(rows)
      ? rows.flatMap((row) => {
          const value = (row ?? {}) as Record<string, unknown>;
          if (typeof value.uuid !== 'string') return [];
          return [
            {
              uuid: value.uuid,
              curseforgeStatus: readCurseForgeStatus(value.curseforgeStatus),
            },
          ];
        })
      : [],
    remaining:
      typeof remaining === 'number' && Number.isFinite(remaining) && remaining > 0
        ? Math.floor(remaining)
        : 0,
  };
}

/**
 * Report what a view refresh actually did. A row the backend visited can still
 * be unresolved, so a count of visited rows is not a success count.
 */
export function refreshResultMessage(result: RefreshResult): string {
  const visited = result.rows.length;
  const unresolved =
    result.rows.filter((row) => needsArtworkRefresh(row.curseforgeStatus)).length +
    result.remaining;

  if (unresolved === 0) {
    return visited === 0
      ? 'Nothing needed refreshing.'
      : `Artwork refreshed for ${visited} ${visited === 1 ? 'server' : 'servers'}.`;
  }

  const left = `${unresolved} ${
    unresolved === 1 ? 'server is' : 'servers are'
  } still unresolved — refresh again to continue.`;

  return visited === 0
    ? `Refresh finished. ${left}`
    : `Refresh finished for ${visited} ${visited === 1 ? 'server' : 'servers'}. ${left}`;
}

/** One row can finish a refresh and still have no cached artwork. */
export function refreshOneMessage(name: string, status: CurseForgeStatus | null): string {
  if (status === 'missing') {
    return `Refresh finished for ${name} — CurseForge art is still not cached.`;
  }
  if (status === 'unavailable') {
    return `Refresh finished for ${name} — CurseForge is still unavailable.`;
  }
  if (status === 'no-background') {
    return `Refresh finished for ${name} — CurseForge has no screenshots.`;
  }
  if (status === 'ready') {
    return `Artwork refreshed for ${name}.`;
  }

  return `Refresh finished for ${name}.`;
}
