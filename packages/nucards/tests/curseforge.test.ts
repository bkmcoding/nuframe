import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCurseForgeCache, fetchCurseForgeArt } from '../src/client/curseforge';

const PROJECT = {
  id: 715572,
  classId: 4471,
  name: 'All the Mods 9 - ATM9',
  slug: 'all-the-mods-9',
  logo: {
    thumbnailUrl: 'https://media.forgecdn.net/avatars/thumbnails/902/338/256/256/atm9.png',
    url: 'https://media.forgecdn.net/avatars/902/338/atm9.png',
  },
  screenshots: [
    { url: 'https://media.forgecdn.net/attachments/anim.gif' },
    { url: 'https://media.forgecdn.net/attachments/shot.webp' },
    { url: 'https://evil.example/shot.png' },
  ],
};

function okResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function notFound() {
  return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
}

const TARGET = { id: '715572', slug: 'all-the-mods-9' };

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

beforeEach(() => {
  memoryStorage.clear();
  clearCurseForgeCache();
  vi.stubGlobal('sessionStorage', memoryStorage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchCurseForgeArt', () => {
  it('uses the stable numeric id and returns CurseForge CDN art', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse({ data: PROJECT }));

    const result = await fetchCurseForgeArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/mods/715572');
    expect(result?.iconUrl).toBe(PROJECT.logo.thumbnailUrl);
    // Animated screenshots are skipped, as are non-forgecdn hosts.
    expect(result?.galleryUrl).toBe('https://media.forgecdn.net/attachments/shot.webp');
    expect(result?.color).toBeNull();
  });

  it('falls back to the slug when the id no longer resolves', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(notFound())
      .mockResolvedValueOnce(okResponse({ data: [PROJECT] }));

    const result = await fetchCurseForgeArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/mods/715572');
    expect(String(fetchMock.mock.calls[1][0])).toContain('slug=all-the-mods-9');
    expect(result?.galleryUrl).toBe('https://media.forgecdn.net/attachments/shot.webp');
  });

  it('still tries the slug after a cached id-only failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(notFound())
      .mockResolvedValueOnce(okResponse({ data: [PROJECT] }));

    await fetchCurseForgeArt({ id: '715572', slug: null }, fetchMock as unknown as typeof fetch);
    const result = await fetchCurseForgeArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('slug=all-the-mods-9');
    expect(result?.iconUrl).toBe(PROJECT.logo.thumbnailUrl);
  });

  it('accepts a bare slug for configured or tagged values', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse({ data: [PROJECT] }));

    const result = await fetchCurseForgeArt('all-the-mods-9', fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('slug=all-the-mods-9');
    expect(result?.iconUrl).toBe(PROJECT.logo.thumbnailUrl);
  });

  it('does not fall back to a different project when the slug does not match', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse({
        data: [{ id: 925200, slug: 'all-the-mods-10', name: 'All the Mods 10', logo: PROJECT.logo }],
      })
    );

    const result = await fetchCurseForgeArt(
      { id: null, slug: 'all-the-mods-9' },
      fetchMock as unknown as typeof fetch
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toBeNull();
  });

  it('rejects a numeric project that is a mod, not a modpack', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse({ data: { ...PROJECT, classId: 6 } })
    );

    const result = await fetchCurseForgeArt({ id: '715572', slug: null }, fetchMock as unknown as typeof fetch);

    expect(result).toBeNull();
  });

  it('rejects an image outside the CurseForge CDN instead of loading it', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse({
        data: {
          id: 1,
          slug: 'bad',
          name: 'Bad',
          logo: { thumbnailUrl: 'https://evil.example/icon.png' },
          screenshots: [],
        },
      })
    );

    const result = await fetchCurseForgeArt({ id: '1', slug: 'bad' }, fetchMock as unknown as typeof fetch);

    expect(result).toBeNull();
  });

  it('returns null without calling fetch when no key is given', async () => {
    const fetchMock = vi.fn();

    const result = await fetchCurseForgeArt(
      { id: null, slug: null },
      fetchMock as unknown as typeof fetch
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it('caches a hit for a day, so the second card makes no request', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse({ data: PROJECT }));

    await fetchCurseForgeArt(TARGET, fetchMock as unknown as typeof fetch);
    const again = await fetchCurseForgeArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(again?.iconUrl).toBe(PROJECT.logo.thumbnailUrl);
  });

  it('does not cache a hit under an untried slug that could point elsewhere', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse({ data: PROJECT }));

    await fetchCurseForgeArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(memoryStorage.getItem('nucards:curseforge:715572')).not.toBeNull();
    expect(memoryStorage.getItem('nucards:curseforge:all-the-mods-9')).toBeNull();
  });
});
