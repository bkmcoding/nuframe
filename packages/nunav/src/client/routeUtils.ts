export interface ServerItem {
  uuid?: string;
  identifier: string;
  name: string;
  description?: string;
  node?: string;
  ip?: string;
  port?: number | string;
  status?: 'running' | 'starting' | 'stopping' | 'offline' | 'suspended' | 'installing' | string;
  eggTags?: string[];
  [key: string]: any;
}

/**
 * Preserves the current sub-route (e.g. /files, /console, /databases) when switching to a different server.
 * Falls back cleanly to /server/:targetServerId for non-server routes.
 */
export function preserveSubRoute(currentPath: string, targetServerId: string): string {
  if (!targetServerId) {
    return currentPath;
  }

  const serverRouteRegex = /^\/server\/([^\/?#]+)(\/?(?:[^?#]*))(\?[^#]*)?(#.*)?$/;
  const match = currentPath.match(serverRouteRegex);

  if (match) {
    const rawSubPath = match[2] || '';
    const query = match[3] || '';
    const hash = match[4] || '';
    const subPath = rawSubPath === '/' ? '' : rawSubPath;
    return `/server/${targetServerId}${subPath}${query}${hash}`;
  }

  return `/server/${targetServerId}`;
}

/** Cycle a selection index by one, staying inside the list even after a refetch. */
export function moveSelection(current: number, delta: 1 | -1, length: number): number {
  if (length <= 0) return 0;
  return (current + delta + length) % length;
}

/**
 * Filters a list of servers by search query across name, description, node, uuid/identifier, IP/port, and status.
 */
export function filterServers(servers: ServerItem[], query: string): ServerItem[] {
  if (!query || !query.trim()) {
    return servers;
  }

  const normalizedQuery = query.trim().toLowerCase();

  return servers.filter((server) => {
    const nameMatch = server.name?.toLowerCase().includes(normalizedQuery);
    const descMatch = server.description?.toLowerCase().includes(normalizedQuery);
    const nodeMatch = server.node?.toLowerCase().includes(normalizedQuery);
    const idMatch =
      server.identifier?.toLowerCase().includes(normalizedQuery) ||
      server.uuid?.toLowerCase().includes(normalizedQuery);
    const ipMatch = server.ip?.toLowerCase().includes(normalizedQuery);
    const portMatch = server.port !== undefined && String(server.port).toLowerCase().includes(normalizedQuery);
    const statusMatch = server.status?.toLowerCase().includes(normalizedQuery);

    return Boolean(
      nameMatch ||
      descMatch ||
      nodeMatch ||
      idMatch ||
      ipMatch ||
      portMatch ||
      statusMatch
    );
  });
}
