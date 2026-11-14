/**
 * Pure helpers behind the NuCards admin page.
 *
 * Kept out of the component so the parsing and validation rules can be tested
 * without a browser or the Panel's SDK.
 */

export interface AdminServer {
  uuid: string;
  name: string;
  egg: string | null;
  modpack: string | null;
  art: string | null;
}

export interface ModpackHit {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  iconUrl: string | null;
}

const MODPACK_REF = /^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/;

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
export function modpackSearchUrl(query: string): string {
  return (
    'https://api.modrinth.com/v2/search' +
    `?query=${encodeURIComponent(query.trim())}` +
    '&limit=8&index=relevance' +
    `&facets=${encodeURIComponent(JSON.stringify([['project_type:modpack']]))}`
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

  return {
    id,
    slug,
    title,
    author: typeof value.author === 'string' ? value.author : null,
    iconUrl: typeof value.icon_url === 'string' ? value.icon_url : null,
  };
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
