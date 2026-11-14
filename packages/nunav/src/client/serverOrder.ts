import type { FavoriteServer, RecentServer } from './preferences';
import { serverKey } from './preferences';
import type { ServerItem } from './routeUtils';
import type { NuNavSortOrder } from './settings';

export interface ServerSection {
  id: 'favorites' | 'recent' | 'all';
  label: string | null;
  servers: ServerItem[];
}

export interface ServerSectionsOptions {
  favorites: readonly FavoriteServer[];
  recents: readonly RecentServer[];
  showFavorites: boolean;
  showRecents: boolean;
  recentLimit: number;
  sortOrder: NuNavSortOrder;
}

const OFFLINE_STATUSES = new Set(['offline', 'suspended', 'install_failed', 'reinstall_failed']);

/** `unknown` is deliberately not offline: the list endpoint cannot prove it. */
export function isOfflineStatus(status: string | undefined): boolean {
  return typeof status === 'string' && OFFLINE_STATUSES.has(status.toLowerCase());
}

export function splitOfflineServers(
  servers: readonly ServerItem[],
  showOffline: boolean
): { servers: ServerItem[]; hiddenOffline: number } {
  if (showOffline) return { servers: [...servers], hiddenOffline: 0 };

  const visible: ServerItem[] = [];
  let hiddenOffline = 0;
  for (const server of servers) {
    if (isOfflineStatus(server.status)) hiddenOffline += 1;
    else visible.push(server);
  }
  return { servers: visible, hiddenOffline };
}

const STATUS_RANK: Record<string, number> = {
  running: 0,
  starting: 1,
  stopping: 2,
  installing: 3,
  restoring_backup: 3,
  offline: 4,
  suspended: 5,
  install_failed: 6,
  reinstall_failed: 6,
};

function statusRank(status: string | undefined): number {
  return STATUS_RANK[status?.toLowerCase() ?? ''] ?? 7;
}

function nameCompare(a: ServerItem, b: ServerItem): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
}

/**
 * Sort a single list. Default preserves the API order; favorites/recents
 * sections are ordered before this runs.
 */
export function sortServers(
  servers: readonly ServerItem[],
  sortOrder: NuNavSortOrder,
  recents: readonly RecentServer[] = []
): ServerItem[] {
  const base = new Map(servers.map((server, index) => [serverKey(server), index]));
  const recentRank = new Map<string, number>();
  recents.forEach((recent, index) => {
    recentRank.set(serverKey(recent), index);
    // Stored rows without a UUID can still match a server by identifier.
    const identifierKey = `i:${recent.identifier}`;
    if (!recentRank.has(identifierKey)) recentRank.set(identifierKey, index);
  });

  return [...servers].sort((a, b) => {
    if (sortOrder === 'name') {
      return nameCompare(a, b) || (base.get(serverKey(a)) ?? 0) - (base.get(serverKey(b)) ?? 0);
    }
    if (sortOrder === 'status') {
      return (
        statusRank(a.status) - statusRank(b.status) ||
        nameCompare(a, b) ||
        (base.get(serverKey(a)) ?? 0) - (base.get(serverKey(b)) ?? 0)
      );
    }
    if (sortOrder === 'recent') {
      const rank = (server: ServerItem) =>
        recentRank.get(serverKey(server)) ??
        recentRank.get(`i:${server.identifier}`) ??
        Number.POSITIVE_INFINITY;
      return (
        rank(a) - rank(b) ||
        (base.get(serverKey(a)) ?? 0) - (base.get(serverKey(b)) ?? 0)
      );
    }
    return (base.get(serverKey(a)) ?? 0) - (base.get(serverKey(b)) ?? 0);
  });
}

function resolveRef(
  ref: FavoriteServer | RecentServer,
  byKey: ReadonlyMap<string, ServerItem>,
  byIdentifier: ReadonlyMap<string, ServerItem>
): ServerItem | undefined {
  return byKey.get(serverKey(ref)) ?? byIdentifier.get(ref.identifier);
}

/**
 * Build visible sections without inventing rows for deleted or inaccessible
 * servers. Stored refs are only shown when the current API result contains them.
 */
export function buildServerSections(
  servers: readonly ServerItem[],
  options: ServerSectionsOptions
): ServerSection[] {
  const byKey = new Map(servers.map((server) => [serverKey(server), server]));
  const byIdentifier = new Map(servers.map((server) => [server.identifier, server]));

  const favoriteServers: ServerItem[] = [];
  const favoriteKeys = new Set<string>();
  if (options.showFavorites) {
    for (const favorite of options.favorites) {
      const server = resolveRef(favorite, byKey, byIdentifier);
      const key = server ? serverKey(server) : null;
      if (server && key && !favoriteKeys.has(key)) {
        favoriteKeys.add(key);
        favoriteServers.push(server);
      }
    }
  }

  const recentServers: ServerItem[] = [];
  const recentKeys = new Set<string>();
  if (options.showRecents) {
    const limit = Math.max(1, Math.min(20, Math.floor(options.recentLimit)));
    for (const recent of options.recents) {
      if (recentServers.length >= limit) break;
      const server = resolveRef(recent, byKey, byIdentifier);
      const key = server ? serverKey(server) : null;
      if (server && key && !favoriteKeys.has(key) && !recentKeys.has(key)) {
        recentKeys.add(key);
        recentServers.push(server);
      }
    }
  }

  const rest = servers.filter((server) => {
    const key = serverKey(server);
    return !favoriteKeys.has(key) && !recentKeys.has(key);
  });

  const sections: ServerSection[] = [];
  if (favoriteServers.length) {
    sections.push({
      id: 'favorites',
      label: 'Favorites',
      servers: sortServers(favoriteServers, options.sortOrder, options.recents),
    });
  }
  if (recentServers.length) {
    sections.push({ id: 'recent', label: 'Recent', servers: recentServers });
  }
  if (rest.length || sections.length === 0) {
    sections.push({
      id: 'all',
      label: sections.length ? 'All servers' : null,
      servers: sortServers(rest, options.sortOrder, options.recents),
    });
  }

  return sections;
}
