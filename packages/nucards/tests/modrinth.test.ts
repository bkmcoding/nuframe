import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fetchModpackArt, lookupKeys, clearModpackCache } from '../src/client/modrinth';

const ART = {
  raw_icon_url: 'https://cdn.modrinth.com/data/x/icon.png',
  icon_url: 'https://cdn.modrinth.com/data/x/icon_96.webp',
  gallery: [
    { url: 'https://cdn.modrinth.com/data/x/images/animated.gif' },
    { url: 'https://cdn.modrinth.com/data/x/images/shot.webp' },
  ],
  color: 0x7fae94,
};

function okResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function notFound() {
  return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
}

const TARGET = { id: 'STABLEID', slug: 'renamed-slug' };

describe('lookupKeys order', () => {
  it('is id-first for bundled entries', () => {
    expect(lookupKeys(TARGET)[0]).toBe('STABLEID');
  });
});

describe('fetchModpackArt', () => {
  beforeEach(() => {
    clearModpackCache();
    vi.restoreAllMocks();
  });

  it('falls back to the slug when the id no longer resolves', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(notFound()) // id: stale
      .mockResolvedValueOnce(okResponse(ART)); // slug: still valid

    const result = await fetchModpackArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('STABLEID');
    expect(String(fetchMock.mock.calls[1][0])).toContain('renamed-slug');
    expect(result?.iconUrl).toBe(ART.raw_icon_url);
    // Animated gallery entries are skipped in favour of the static one.
    expect(result?.galleryUrl).toBe('https://cdn.modrinth.com/data/x/images/shot.webp');
    expect(result?.color).toBe('#7fae94');
  });

  it('uses the id alone when it resolves, making no slug request', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse(ART));

    const result = await fetchModpackArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result?.iconUrl).toBe(ART.raw_icon_url);
  });

  it('returns null when both keys fail', async () => {
    const fetchMock = vi.fn().mockResolvedValue(notFound());

    const result = await fetchModpackArt(TARGET, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result).toBeNull();
  });

  it('accepts a bare slug for configured or tagged values', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse(ART));

    const result = await fetchModpackArt('cobbleverse', fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('cobbleverse');
    expect(result?.iconUrl).toBe(ART.raw_icon_url);
  });

  it('returns null without calling fetch when no key is given', async () => {
    const fetchMock = vi.fn();

    const result = await fetchModpackArt({ id: null, slug: null }, fetchMock as unknown as typeof fetch);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });
});
