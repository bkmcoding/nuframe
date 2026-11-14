import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findModpackByEgg,
  findModpackByName,
  isSearchableQuery,
  pickConfidentMatch,
  clearModpackSearchCache,
} from '../src/client/modpackSearch';

/** Shape returned by /v2/search. */
const API_HITS = [
  { project_id: 'aaaaaaaa', slug: 'prominence-2-fabric', title: 'Prominence II: Hasturian Era' },
  { project_id: 'bbbbbbbb', slug: 'prominence-other', title: 'Prominence Adventures' },
];

/** Shape used by pickConfidentMatch. */
const CANDIDATES = [
  { id: 'aaaaaaaa', slug: 'prominence-2-fabric', title: 'Prominence II: Hasturian Era' },
  { id: 'bbbbbbbb', slug: 'prominence-other', title: 'Prominence Adventures' },
];

const storageValues = new Map<string, string>();
const memoryStorage: Storage = {
  get length() {
    return storageValues.size;
  },
  clear: () => storageValues.clear(),
  getItem: (key) => storageValues.get(key) ?? null,
  key: (index) => [...storageValues.keys()][index] ?? null,
  removeItem: (key) => {
    storageValues.delete(key);
  },
  setItem: (key, value) => {
    storageValues.set(key, value);
  },
};

// CI runs Node 20, which has no browser storage globals.
beforeEach(() => {
  memoryStorage.clear();
  vi.stubGlobal('sessionStorage', memoryStorage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function okResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function notFound() {
  return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
}

describe('pickConfidentMatch', () => {
  it('accepts a single candidate containing every query word', () => {
    const match = pickConfidentMatch('Prominence II', [
      CANDIDATES[0],
      { id: 'cccccccc', slug: 'other', title: 'Something Else' },
    ]);
    expect(match).toEqual({ id: 'aaaaaaaa', slug: 'prominence-2-fabric' });
  });

  it('rejects when two packs share every word', () => {
    expect(
      pickConfidentMatch('Better', [
        { id: 'a', slug: 'a', title: 'Better MC' },
        { id: 'b', slug: 'b', title: 'Better Adventures' },
      ])
    ).toBeNull();
  });

  it('lets an exact title break an otherwise ambiguous tie', () => {
    const match = pickConfidentMatch('Skyblock Enhanced', [
      { id: 'a', slug: 'a', title: 'SkyBlock Enhanced' },
      { id: 'b', slug: 'b', title: 'Skyblock Enhanced Deluxe' },
    ]);
    expect(match?.id).toBe('a');
  });

  it('rejects a candidate missing one of the query words', () => {
    expect(
      pickConfidentMatch('Ancient Realms', [
        { id: 'b', slug: 'b', title: 'Ancient Worlds' },
      ])
    ).toBeNull();
  });

  it('accepts a longer title that still contains every word', () => {
    expect(
      pickConfidentMatch('Ancient Realms', [
        { id: 'a', slug: 'a', title: 'Ancient Realms Reborn' },
      ])?.slug
    ).toBe('a');
  });

  it('ignores loader and packaging words in the query', () => {
    const match = pickConfidentMatch('Cobbleverse [Fabric] Modpack', [
      { id: 'a', slug: 'cobbleverse', title: 'COBBLEVERSE - Pokemon Adventure' },
    ]);
    expect(match?.slug).toBe('cobbleverse');
  });

  it('returns null when the query has no meaningful words', () => {
    expect(pickConfidentMatch('Fabric 1.20.1', CANDIDATES)).toBeNull();
    expect(pickConfidentMatch('', CANDIDATES)).toBeNull();
  });

  it('can require a distinctive single word for weaker sources such as server names', () => {
    expect(
      pickConfidentMatch(
        'Atlas',
        [{ id: 'a', slug: 'atlas', title: 'Atlas' }],
        { singleTokenMinLength: 7 }
      )
    ).toBeNull();
    expect(
      pickConfidentMatch(
        'Cobblemon',
        [{ id: 'c', slug: 'cobblemon-fabric', title: 'Cobblemon' }],
        { singleTokenMinLength: 7 }
      )?.slug
    ).toBe('cobblemon-fabric');
  });
});

describe('isSearchableQuery', () => {
  it('excludes server platforms and other games', () => {
    for (const name of ['Paper', 'Vanilla', 'Fabric', 'Rust', 'Ark: Survival Evolved']) {
      expect(isSearchableQuery(name), name).toBe(false);
    }
  });

  it('accepts a distinctive pack name', () => {
    expect(isSearchableQuery('Prominence II')).toBe(true);
    expect(isSearchableQuery('Cobbleverse')).toBe(true);
  });

  it('rejects names that are too short or all noise', () => {
    expect(isSearchableQuery('mc')).toBe(false);
    expect(isSearchableQuery('Modpack Fabric')).toBe(false);
    expect(isSearchableQuery('Survival SMP')).toBe(false);
  });
});

describe('findModpackByEgg', () => {
  beforeEach(() => {
    clearModpackSearchCache();
    vi.restoreAllMocks();
  });

  it('queries modpack search and returns a confident hit', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse({ hits: API_HITS }));

    const result = await findModpackByEgg('Prominence II', fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('/v2/search');
    expect(url).toContain('project_type%3Amodpack');
    expect(result).toEqual({ id: 'aaaaaaaa', slug: 'prominence-2-fabric' });
  });

  it('searches with the meaningful words, not the raw egg label', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse({ hits: API_HITS }));

    await findModpackByEgg('Prominence II [Fabric] 1.20.1 Modpack', fetchMock as unknown as typeof fetch);

    const url = decodeURIComponent(String(fetchMock.mock.calls[0][0]));
    expect(url).toContain('query=prominence ii');
    expect(url).not.toContain('Fabric');
    expect(url).not.toContain('1.20.1');
  });

  it('keeps concurrent searches for different eggs separate', async () => {
    const fetchMock = vi.fn((input: unknown) => {
      const url = String(input);
      if (url.includes('zombie')) {
        return Promise.resolve(
          okResponse({
            hits: [
              {
                project_id: 'zzzzzzzz',
                slug: 'zombie-invade-100-days',
                title: 'Zombie Invade 100 Days',
              },
            ],
          })
        );
      }
      return Promise.resolve(
        okResponse({
          hits: [
            { project_id: 'ssssssss', slug: 'slimes-adventure', title: 'Slimes Adventure' },
          ],
        })
      );
    });

    const [zombie, slimes] = await Promise.all([
      findModpackByEgg('Zombie Invade 100 Days', fetchMock as unknown as typeof fetch),
      findModpackByEgg('Slimes Adventure', fetchMock as unknown as typeof fetch),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(zombie).toEqual({ id: 'zzzzzzzz', slug: 'zombie-invade-100-days' });
    expect(slimes).toEqual({ id: 'ssssssss', slug: 'slimes-adventure' });
  });

  it('shares one request between concurrent cards asking the same thing', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ hits: API_HITS }));

    const [first, second] = await Promise.all([
      findModpackByEgg('Prominence II', fetchMock as unknown as typeof fetch),
      findModpackByEgg('Prominence II', fetchMock as unknown as typeof fetch),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
  });

  it('caches a hit for a day, so the second card makes no request', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse({ hits: API_HITS }));

    await findModpackByEgg('Prominence II', fetchMock as unknown as typeof fetch);
    const again = await findModpackByEgg('Prominence II', fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(again?.id).toBe('aaaaaaaa');
  });

  it('caches a weak match as a miss and never returns art', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse({ hits: [{ project_id: 'a', slug: 'a', title: 'Ancient Worlds' }] })
    );

    const result = await findModpackByEgg('Ancient Realms', fetchMock as unknown as typeof fetch);
    const second = await findModpackByEgg('Ancient Realms', fetchMock as unknown as typeof fetch);

    expect(result).toBeNull();
    expect(second).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never calls Modrinth for a server platform egg', async () => {
    const fetchMock = vi.fn();

    const result = await findModpackByEgg('Paper', fetchMock as unknown as typeof fetch);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it('returns null on a non-OK response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(notFound());

    const result = await findModpackByEgg('Prominence II', fetchMock as unknown as typeof fetch);

    expect(result).toBeNull();
  });
});

describe('findModpackByName', () => {
  beforeEach(() => {
    clearModpackSearchCache();
    vi.restoreAllMocks();
  });

  it('accepts a distinctive pack word from a server label', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse({
        hits: [
          {
            project_id: 'cccccccc',
            slug: 'cobblemon-fabric',
            title: 'Cobblemon [Fabric]',
          },
        ],
      })
    );

    const result = await findModpackByName('Cobblemon Forge SMP', fetchMock as unknown as typeof fetch);

    expect(result).toEqual({ id: 'cccccccc', slug: 'cobblemon-fabric' });
    const url = decodeURIComponent(String(fetchMock.mock.calls[0][0]));
    expect(url).toContain('query=cobblemon');
    expect(url).not.toContain('SMP');
  });

  it('rejects a short single-word server name without asking Modrinth', async () => {
    const fetchMock = vi.fn();

    const result = await findModpackByName('Atlas SMP', fetchMock as unknown as typeof fetch);

    expect(result).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a name that matches two packs equally well', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse({
        hits: [
          { project_id: 'aaaaaaaa', slug: 'cobblemon-a', title: 'Cobblemon A' },
          { project_id: 'bbbbbbbb', slug: 'cobblemon-b', title: 'Cobblemon B' },
        ],
      })
    );

    const result = await findModpackByName('Cobblemon', fetchMock as unknown as typeof fetch);

    expect(result).toBeNull();
  });

  it('rejects a name with no pack words without asking Modrinth', async () => {
    const fetchMock = vi.fn();

    const result = await findModpackByName('Survival SMP', fetchMock as unknown as typeof fetch);

    expect(result).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps name caches separate from egg caches', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        okResponse({
          hits: [{ project_id: 'aaaaaaaa', slug: 'prominence-2-fabric', title: 'Prominence II' }],
        })
      )
      .mockResolvedValueOnce(
        okResponse({
          hits: [{ project_id: 'bbbbbbbb', slug: 'prominence-name', title: 'Prominence II' }],
        })
      );

    await findModpackByEgg('Prominence II', fetchMock as unknown as typeof fetch);
    const named = await findModpackByName('Prominence II', fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(named).toEqual({ id: 'bbbbbbbb', slug: 'prominence-name' });
  });
});
