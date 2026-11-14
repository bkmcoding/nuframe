import type { ServerItem } from './routeUtils';

export const SERVER_PAGE_SIZE = 100;

export function serverListParams(search: string): Record<string, unknown> {
  const params: Record<string, unknown> = { per_page: SERVER_PAGE_SIZE };
  const trimmed = search.trim();
  if (trimmed) params['filter[*]'] = trimmed;
  return params;
}

export interface ServerListPage {
  servers: ServerItem[];
  total: number;
  count: number;
  page: number;
  totalPages: number;
  perPage: number;
}

export interface PrimaryAllocation {
  ip: string | null;
  port: number | null;
  label: string | null;
}

export type StatusTone =
  | 'running'
  | 'starting'
  | 'stopping'
  | 'offline'
  | 'suspended'
  | 'neutral';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const asString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function allocationFrom(value: unknown): PrimaryAllocation {
  if (!isRecord(value)) return { ip: null, port: null, label: null };

  const attributes = isRecord(value.attributes) ? value.attributes : value;
  const ip = asString(attributes.ip_alias) ?? asString(attributes.ip);
  const port = asNumber(attributes.port);

  return {
    ip,
    port,
    label: ip && port !== null ? `${ip}:${port}` : null,
  };
}

/** Map one /api/client row into the shape the switcher draws. */
export function parseServerResource(value: unknown): ServerItem | null {
  if (!isRecord(value)) return null;

  const attributes = isRecord(value.attributes) ? value.attributes : value;
  const uuid = asString(attributes.uuid);
  const identifier =
    asString(attributes.identifier) ??
    asString(attributes.__deprecated_uuid_short) ??
    asString(attributes.server_identifier);
  const name = asString(attributes.name);

  if (!uuid || !identifier || !name) return null;

  const allocation = isRecord(attributes.relationships)
    ? allocationFrom(
        (() => {
          const allocations = attributes.relationships.allocations;
          if (!isRecord(allocations)) return null;
          const rows = allocations.data;
          if (!Array.isArray(rows) || rows.length === 0) return null;
          return (
            rows.find((row) => isRecord(row) && isRecord(row.attributes) && row.attributes.is_default === true) ??
            rows[0]
          );
        })()
      )
    : { ip: null, port: null, label: null };

  // The list endpoint reports installation/suspension flags, not live power
  // state. Prefer an explicit status, then the flags the API actually sends;
  // otherwise "unknown" is honest. Never infer offline from a missing value.
  const status =
    asString(attributes.status) ??
    (attributes.is_suspended === true
      ? 'suspended'
      : attributes.is_installing === true
        ? 'installing'
        : 'unknown');

  return {
    uuid,
    identifier,
    name,
    description: asString(attributes.description) ?? undefined,
    node: asString(attributes.node) ?? undefined,
    ip: allocation.ip ?? undefined,
    port: allocation.port ?? undefined,
    status,
    eggTags: Array.isArray(attributes.egg_tags)
      ? attributes.egg_tags.filter((tag): tag is string => typeof tag === 'string')
      : [],
  };
}

export function parseServerPage(payload: unknown): ServerListPage {
  const root = isRecord(payload) ? payload : {};
  const rows = Array.isArray(root.data) ? root.data : [];
  const meta = isRecord(root.meta) && isRecord(root.meta.pagination) ? root.meta.pagination : {};

  const total = asNumber(meta.total) ?? rows.length;
  const count = asNumber(meta.count) ?? rows.length;
  const page = asNumber(meta.current_page) ?? 1;
  const perPage = asNumber(meta.per_page) ?? rows.length;
  const totalPages = asNumber(meta.total_pages) ?? 1;

  return {
    servers: rows.flatMap((row) => {
      const parsed = parseServerResource(row);
      return parsed ? [parsed] : [];
    }),
    total,
    count,
    page,
    totalPages,
    perPage,
  };
}

export function statusTone(status: string | undefined): StatusTone {
  switch (status) {
    case 'running':
      return 'running';
    case 'starting':
      return 'starting';
    case 'stopping':
      return 'stopping';
    case 'offline':
      return 'offline';
    case 'suspended':
      return 'suspended';
    default:
      return 'neutral';
  }
}

export function contextInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}
