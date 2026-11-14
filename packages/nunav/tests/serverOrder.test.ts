import { describe, expect, it } from 'vitest';
import {
  buildServerSections,
  isOfflineStatus,
  sortServers,
  splitOfflineServers,
} from '../src/client/serverOrder';
import type { ServerItem } from '../src/client/routeUtils';

const servers: ServerItem[] = [
  { uuid: 'a', identifier: 'atlas', name: 'Atlas', status: 'offline' },
  { uuid: 'b', identifier: 'beta', name: 'Beta', status: 'running' },
  { uuid: 'c', identifier: 'cedar', name: 'Cedar', status: 'unknown' },
];

const options = {
  favorites: [],
  recents: [],
  showFavorites: true,
  showRecents: true,
  recentLimit: 5,
  sortOrder: 'default' as const,
};

describe('serverOrder', () => {
  it('recognises known unavailable statuses but not unknown', () => {
    expect(isOfflineStatus('offline')).toBe(true);
    expect(isOfflineStatus('SUSPENDED')).toBe(true);
    expect(isOfflineStatus('install_failed')).toBe(true);
    expect(isOfflineStatus('unknown')).toBe(false);
    expect(isOfflineStatus(undefined)).toBe(false);
  });

  it('hides known offline servers and counts them', () => {
    expect(splitOfflineServers(servers, true)).toEqual({ servers, hiddenOffline: 0 });
    expect(splitOfflineServers(servers, false)).toMatchObject({
      hiddenOffline: 1,
      servers: [
        { identifier: 'beta' },
        { identifier: 'cedar' },
      ],
    });
  });

  it('sorts by name, status and recency while preserving default order', () => {
    expect(sortServers(servers, 'default').map((server) => server.identifier)).toEqual([
      'atlas',
      'beta',
      'cedar',
    ]);
    expect(sortServers(servers, 'name').map((server) => server.name)).toEqual([
      'Atlas',
      'Beta',
      'Cedar',
    ]);
    expect(sortServers(servers, 'status').map((server) => server.identifier)).toEqual([
      'beta',
      'atlas',
      'cedar',
    ]);
    expect(
      sortServers(servers, 'recent', [
        { identifier: 'cedar', name: 'Cedar', at: 2 },
        { identifier: 'atlas', name: 'Atlas', at: 1 },
      ]).map((server) => server.identifier)
    ).toEqual(['cedar', 'atlas', 'beta']);
  });

  it('builds favorites and recent sections without duplicate rows', () => {
    const sections = buildServerSections(servers, {
      ...options,
      favorites: [{ uuid: 'b', identifier: 'beta', name: 'Beta' }],
      recents: [
        { uuid: 'b', identifier: 'beta', name: 'Beta', at: 3 },
        { uuid: 'c', identifier: 'cedar', name: 'Cedar', at: 2 },
      ],
    });

    expect(sections.map((section) => [section.id, section.label])).toEqual([
      ['favorites', 'Favorites'],
      ['recent', 'Recent'],
      ['all', 'All servers'],
    ]);
    expect(sections[1].servers.map((server) => server.identifier)).toEqual(['cedar']);
    expect(sections[2].servers.map((server) => server.identifier)).toEqual(['atlas']);
  });

  it('preserves the original one-section list when there are no saved rows', () => {
    expect(buildServerSections(servers, options)).toEqual([
      { id: 'all', label: null, servers },
    ]);
  });

  it('can disable favorites and recents independently', () => {
    const sections = buildServerSections(servers, {
      ...options,
      showFavorites: false,
      showRecents: false,
      favorites: [{ uuid: 'b', identifier: 'beta', name: 'Beta' }],
      recents: [{ uuid: 'c', identifier: 'cedar', name: 'Cedar', at: 1 }],
    });

    expect(sections).toEqual([{ id: 'all', label: null, servers }]);
  });

  it('honours the recent limit', () => {
    const sections = buildServerSections(servers, {
      ...options,
      recentLimit: 1,
      recents: [
        { uuid: 'b', identifier: 'beta', name: 'Beta', at: 3 },
        { uuid: 'c', identifier: 'cedar', name: 'Cedar', at: 2 },
      ],
    });

    expect(sections.find((section) => section.id === 'recent')?.servers).toHaveLength(1);
  });
});
