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

export function normalizeCardModel(model: CardModel, server?: ServerInput): CardModel {
  const state = model?.state;
  const modern = state && typeof state === 'object' && 'kind' in state;
  if (!modern) return model;

  const attributes = server?.attributes ?? {};
  const relationships = attributes.relationships ?? {};
  const ready = state.kind === 'ready';
  const reason = state.kind === 'unavailable' ? state.reason : null;

  const rawEgg = relationships.egg ?? attributes.egg;
  const egg = rawEgg?.attributes ?? rawEgg ?? null;

  const rawAllocation = relationships.allocations?.data?.[0]?.attributes ?? attributes.allocations?.[0]?.attributes;
  const address = splitAddress(typeof model.address === 'string' ? model.address : null);
  const fallbackAddress = rawAllocation
    ? splitAddress(`${rawAllocation.ip_alias || rawAllocation.ip}:${rawAllocation.port}`)
    : {};

  return {
    ...model,
    id: model.identifier,
    status: ready ? state.power : reason === 'suspended' ? 'suspended' : 'unknown',
    current_state: ready ? state.power : 'unknown',
    is_suspended: reason === 'suspended' || attributes.is_suspended === true,
    description: model.description ?? attributes.description ?? '',
    egg,
    eggName: egg?.name,
    node: attributes.node ?? '',
    dockerImage: attributes.container?.image ?? attributes.docker_image,
    ip: address.ip ?? fallbackAddress.ip,
    port: address.port ?? fallbackAddress.port,
    stats: ready
      ? {
          cpu: num(state.cpu?.value),
          memory: num(state.memory?.value),
          memoryLimit: num(state.memory?.limit) / MB,
          disk: num(state.disk?.value),
          diskLimit: num(state.disk?.limit) / MB,
        }
      : undefined,
  };
}
