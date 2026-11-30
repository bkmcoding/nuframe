/**
 * Shared visual bridge contract.
 *
 * NuCards owns this data shape and the store that carries it. NuNav reads the
 * same global contract without importing NuCards, so either extension can be
 * installed on its own.
 */

export const VISUALS_SCHEMA_VERSION = 1 as const;
export const VISUALS_READY_EVENT = 'nupanel:visuals-ready';
export const VISUALS_TTL_MS = 60_000;
export const VISUALS_NEGATIVE_TTL_MS = 120_000;

export type VisualSource =
  | 'config'
  | 'egg'
  | 'description'
  | 'steam'
  | 'modpack'
  | 'provider';

export type VisualGlyph = 'gamepad' | 'flame' | 'boxes' | 'leaf' | 'sparkles' | 'server';

export interface VisualIdentity {
  label: string;
  glyph: VisualGlyph;
  gameKey: string | null;
}

export interface VisualCandidate {
  url: string;
  source: VisualSource;
}

export interface VisualIcon {
  url: string;
  source: 'modpack' | 'manifest';
}

export type VisualModpackSource = 'config' | 'tag' | 'manifest' | 'catalogue';

/** The pack identity the server resolved, so every card agrees with it. */
export interface VisualModpack {
  provider: 'modrinth' | 'curseforge';
  id: string | null;
  slug: string | null;
  source: VisualModpackSource;
}

export interface PluginIcon {
  projectId: string;
  iconUrl: string;
  name: string;
  verified: boolean;
}

export interface ServerVisual {
  revision: string;
  identity: VisualIdentity;
  background: {
    candidates: VisualCandidate[];
  };
  icon: VisualIcon | null;
  modpack?: VisualModpack | null;
  pluginIcons: PluginIcon[];
  capabilities: {
    plugins: boolean;
  };
}

export interface VisualResponse {
  schemaVersion: typeof VISUALS_SCHEMA_VERSION;
  generatedAt: string;
  servers: Record<string, ServerVisual>;
}

export type BridgeState = 'unknown' | 'available' | 'degraded' | 'unavailable';

export interface VisualSnapshot {
  readonly bridgeState: BridgeState;
  readonly entries: Readonly<Record<string, ServerVisual>>;
  readonly revision: number;
}

export interface NuPanelVisualsV1 {
  version: typeof VISUALS_SCHEMA_VERSION;
  storeId: string;
  ensure(uuids: string[], options?: { force?: boolean }): Promise<void>;
  get(uuid: string): ServerVisual | undefined;
  getSnapshot(): VisualSnapshot;
  subscribe(listener: () => void): () => void;
  invalidate(uuids?: string[]): void;
}

export const EMPTY_VISUAL_SNAPSHOT: VisualSnapshot = Object.freeze({
  bridgeState: 'unknown',
  entries: Object.freeze({}),
  revision: 0,
});

const GLYPHS: readonly VisualGlyph[] = [
  'gamepad',
  'flame',
  'boxes',
  'leaf',
  'sparkles',
  'server',
];

const SOURCES: readonly VisualSource[] = [
  'config',
  'egg',
  'description',
  'steam',
  'modpack',
  // A pack provider's default background: real art for the icon-only packs
  // that publish no screenshot, still behind every manual URL.
  'provider',
];

export function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

/** Only HTTPS image URLs cross the bridge. */
export function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, max = 200): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function parseIdentity(value: unknown): VisualIdentity | null {
  if (!isRecord(value)) return null;
  if (!isNonEmptyString(value.label, 80)) return null;
  if (!GLYPHS.includes(value.glyph as VisualGlyph)) return null;
  if (value.gameKey !== null && typeof value.gameKey !== 'string') return null;

  return {
    label: value.label,
    glyph: value.glyph as VisualGlyph,
    gameKey: (value.gameKey as string | null) ?? null,
  };
}

function parseBackground(value: unknown): ServerVisual['background'] | null {
  if (!isRecord(value) || !Array.isArray(value.candidates)) return null;
  if (value.candidates.length > 8) return null;

  const candidates: VisualCandidate[] = [];
  for (const candidate of value.candidates) {
    if (!isRecord(candidate) || !isHttpsUrl(candidate.url)) return null;
    if (!SOURCES.includes(candidate.source as VisualSource)) return null;
    candidates.push({ url: candidate.url, source: candidate.source as VisualSource });
  }

  return { candidates };
}

function parseIcon(value: unknown): ServerVisual['icon'] | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !isHttpsUrl(value.url)) return null;
  if (value.source !== 'modpack' && value.source !== 'manifest') return null;
  return { url: value.url, source: value.source };
}

function parseModpack(value: unknown): VisualModpack | null {
  if (!isRecord(value)) return null;
  if (value.provider !== 'modrinth' && value.provider !== 'curseforge') return null;
  if (value.source !== 'config' && value.source !== 'tag' && value.source !== 'manifest' && value.source !== 'catalogue') {
    return null;
  }

  const id = typeof value.id === 'string' ? value.id.trim() : null;
  const slug = typeof value.slug === 'string' ? value.slug.trim() : null;
  if (!id && !slug) return null;
  if (id) {
    const valid = value.provider === 'curseforge' ? /^\d{1,10}$/.test(id) : /^[A-Za-z0-9]{8}$/.test(id);
    if (!valid) return null;
  }
  if (slug && !/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(slug)) return null;

  return {
    provider: value.provider,
    id,
    slug,
    source: value.source,
  };
}

function parsePluginIcons(value: unknown): PluginIcon[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;

  const icons: PluginIcon[] = [];
  for (const icon of value) {
    if (!isRecord(icon)) return null;
    if (!isNonEmptyString(icon.projectId, 32)) return null;
    if (!isHttpsUrl(icon.iconUrl)) return null;
    if (!isNonEmptyString(icon.name, 120)) return null;
    if (typeof icon.verified !== 'boolean') return null;
    icons.push({
      projectId: icon.projectId,
      iconUrl: icon.iconUrl,
      name: icon.name,
      verified: icon.verified,
    });
  }

  return icons;
}

function parseServerVisual(value: unknown): ServerVisual | null {
  if (!isRecord(value)) return null;
  if (!isNonEmptyString(value.revision, 200)) return null;

  const identity = parseIdentity(value.identity);
  const background = parseBackground(value.background);
  const icon = parseIcon(value.icon);
  const pluginIcons = parsePluginIcons(value.pluginIcons ?? []);
  if (!identity || !background || pluginIcons === null) return null;

  let modpack: VisualModpack | null = null;
  if (value.modpack !== undefined && value.modpack !== null) {
    modpack = parseModpack(value.modpack);
    if (modpack === null) return null;
  }

  const capabilities = isRecord(value.capabilities) ? value.capabilities : null;
  if (!capabilities || typeof capabilities.plugins !== 'boolean') return null;

  return {
    revision: value.revision,
    identity,
    background,
    icon,
    modpack,
    pluginIcons,
    capabilities: { plugins: capabilities.plugins },
  };
}

/**
 * A malformed or unsupported payload is a contract failure, not an empty
 * result: callers must not cache it as "no visuals".
 */
export function parseVisualResponse(value: unknown): VisualResponse | null {
  if (!isRecord(value)) return null;
  if (value.schemaVersion !== VISUALS_SCHEMA_VERSION) return null;
  if (typeof value.generatedAt !== 'string') return null;
  if (!isRecord(value.servers)) return null;

  const servers: Record<string, ServerVisual> = {};
  for (const [uuid, raw] of Object.entries(value.servers)) {
    if (!isUuid(uuid)) return null;
    const visual = parseServerVisual(raw);
    if (!visual) return null;
    servers[uuid.toLowerCase()] = visual;
  }

  return {
    schemaVersion: VISUALS_SCHEMA_VERSION,
    generatedAt: value.generatedAt,
    servers,
  };
}
