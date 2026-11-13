/**
 * Adapts the two card models the Panel has handed extensions:
 *
 * - the current view model: `{ identifier, uuid, name, description, address,
 *   state: { kind, ... } }`, plus the raw `server` input on the view;
 * - the older component model, which exposed raw server fields directly.
 *
 * The card itself only needs one shape, so this normalises the current model
 * into the field names the markup already uses. A legacy model passes through.
 */

export type CardModel = Record<string, any>;

export interface ServerInput {
  attributes?: Record<string, any>;
}

const MB = 1024 * 1024;

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Split the Panel's `ip:port` / `[ipv6]:port` address without losing IPv6 colons. */
export function splitAddress(value: string | null | undefined): { ip?: string; port?: number } {
  if (!value) return {};

  const bracketed = /^\[([^\]]+)\]:(\d+)$/.exec(value);
  if (bracketed) return { ip: bracketed[1], port: Number(bracketed[2]) };

  const separator = value.lastIndexOf(':');
  if (separator > 0 && /^\d+$/.test(value.slice(separator + 1))) {
    return { ip: value.slice(0, separator), port: Number(value.slice(separator + 1)) };
  }

  return { ip: value };
}

const UNAVAILABLE_LABELS: Record<string, string> = {
  'connection-error': 'Connection error',
  maintenance: 'Maintenance',
  transferring: 'Transferring',
  installing: 'Installing',
  'restoring-backup': 'Restoring backup',
  unavailable: 'Unavailable',
};

function metricValue(metric: unknown): number {
  return typeof metric === 'number' ? metric : num((metric as { value?: unknown } | null)?.value);
}

function metricLimit(metric: unknown): number {
  return typeof metric === 'number' ? 0 : num((metric as { limit?: unknown } | null)?.limit);
}

export function normalizeCardModel(model: CardModel, server?: ServerInput): CardModel {
  const state = model?.state;
  // The current Panel uses { kind, power, cpu, memory, disk }; accept an early
  // { power, cpu, ... } shape too instead of falling through to raw fields.
  const modern =
    state &&
    typeof state === 'object' &&
    ('kind' in state || 'power' in state || 'cpu' in state || 'memory' in state || 'disk' in state);
  if (!modern) return model;

  const kind = typeof state.kind === 'string' ? state.kind : 'ready';
  // Depending on the Panel version the view input is the JSON:API resource or
  // its attributes object; accept both so egg identity and metrics survive.
  const attributes = (server?.attributes ?? server ?? {}) as Record<string, any>;
  const relationships = attributes.relationships ?? {};
  const ready = kind === 'ready';
  const power = state.power === 'stopped' ? 'offline' : state.power;
  const reason = kind === 'unavailable' ? String(state.reason ?? 'unavailable') : null;

  const rawEgg = relationships.egg ?? attributes.egg;
  const egg = rawEgg?.attributes ?? rawEgg ?? null;
  const eggName = typeof egg === 'string' ? egg : egg?.name;

  const rawAllocation = relationships.allocations?.data?.[0]?.attributes ?? attributes.allocations?.[0]?.attributes;
  const address = splitAddress(typeof model.address === 'string' ? model.address : null);
  const fallbackAddress = rawAllocation
    ? splitAddress(`${rawAllocation.ip_alias || rawAllocation.ip}:${rawAllocation.port}`)
    : {};

  const statusLabel = ready
    ? undefined
    : kind === 'loading'
      ? 'Loading'
      : reason === 'suspended'
        ? 'Suspended'
        : (UNAVAILABLE_LABELS[reason ?? ''] ?? 'Unavailable');

  return {
    ...model,
    id: model.identifier,
    status: ready ? power : reason === 'suspended' ? 'suspended' : 'unknown',
    current_state: ready ? power : 'unknown',
    statusLabel,
    is_suspended: reason === 'suspended' || attributes.is_suspended === true,
    description: model.description ?? attributes.description ?? '',
    egg,
    eggName,
    eggTags: Array.isArray(attributes.egg_tags) ? attributes.egg_tags : [],
    invocation: typeof attributes.invocation === 'string' ? attributes.invocation : '',
    node: typeof attributes.node === 'string' ? attributes.node : attributes.node?.name ?? '',
    dockerImage: attributes.container?.image ?? attributes.docker_image,
    ip: address.ip ?? fallbackAddress.ip,
    port: address.port ?? fallbackAddress.port,
    stats: ready
      ? {
          cpu: metricValue(state.cpu),
          memory: metricValue(state.memory),
          memoryLimit: metricLimit(state.memory) / MB,
          disk: metricValue(state.disk),
          diskLimit: metricLimit(state.disk) / MB,
        }
      : undefined,
  };
}
