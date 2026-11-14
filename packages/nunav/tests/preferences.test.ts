import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FAVORITES_KEY,
  MAX_RECENTS,
  RECENTS_KEY,
  readFavorites,
  readRecents,
  recordRecent,
  serverKey,
  toggleFavorite,
  writeFavorites,
  writeRecents,
} from '../src/client/preferences';
import type { ServerItem } from '../src/client/routeUtils';

const atlas: ServerItem = {
  uuid: '11111111-1111-4111-8111-111111111111',
  identifier: 'atlas001',
  name: 'Atlas SMP',
};

const rust: ServerItem = {
  identifier: 'rust002',
  name: 'Rust Frontier',
};

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('server preferences', () => {
  it('uses UUIDs when possible and identifiers as a fallback', () => {
    expect(serverKey(atlas)).toBe('u:11111111-1111-4111-8111-111111111111');
    expect(serverKey(rust)).toBe('i:rust002');
  });

  it('adds and removes favorites without duplicates', () => {
    const added = toggleFavorite([], atlas);
    expect(added).toEqual([
      { uuid: atlas.uuid, identifier: 'atlas001', name: 'Atlas SMP' },
    ]);
    expect(toggleFavorite(added, { ...atlas, name: 'Renamed' })).toEqual([]);
    expect(toggleFavorite(toggleFavorite(added, rust), rust)).toEqual(added);
  });

  it('records the newest recent first and caps the stored list', () => {
    const recent = recordRecent([], atlas, 100);
    expect(recent[0]).toMatchObject({ identifier: 'atlas001', at: 100 });

    const moved = recordRecent(recent, atlas, 200);
    expect(moved).toHaveLength(1);
    expect(moved[0].at).toBe(200);

    let rows = moved;
    for (let index = 0; index < MAX_RECENTS + 4; index += 1) {
      rows = recordRecent(
        rows,
        { identifier: `server-${index}`, name: `Server ${index}` },
        index + 1
      );
    }
    expect(rows).toHaveLength(MAX_RECENTS);
  });

  it('reads and writes validated storage', () => {
    writeFavorites(toggleFavorite([], atlas));
    expect(readFavorites()).toEqual([
      { uuid: atlas.uuid, identifier: 'atlas001', name: 'Atlas SMP' },
    ]);

    writeRecents(recordRecent([], rust, 42));
    expect(readRecents()).toEqual([{ identifier: 'rust002', name: 'Rust Frontier', at: 42 }]);

    localStorage.setItem(FAVORITES_KEY, '[{"identifier":"broken"}]');
    expect(readFavorites()).toEqual([]);
    localStorage.setItem(RECENTS_KEY, '{"not":"a list"}');
    expect(readRecents()).toEqual([]);
  });
});
