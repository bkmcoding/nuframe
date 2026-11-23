import { describe, it, expect } from 'vitest';
import {
  MODPACK_PAGE_SIZE,
  formatDownloadCount,
  isHttpsImageUrl,
  isModpackRef,
  mergeModpackHits,
  modpackSearchUrl,
  parseAdminServers,
  parseModpackHits,
  parseModpackInput,
  parseModpackProject,
  parseModpackSearch,
  withModrinth,
} from '../src/client/admin/modpacks';

describe('isHttpsImageUrl', () => {
  it('accepts absolute https URLs', () => {
    expect(isHttpsImageUrl('https://cdn.example.com/banner.png')).toBe(true);
  });

  it('rejects http, data, relative and whitespace URLs', () => {
    expect(isHttpsImageUrl('http://cdn.example.com/banner.png')).toBe(false);
    expect(isHttpsImageUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isHttpsImageUrl('/banners/local.png')).toBe(false);
    expect(isHttpsImageUrl('https://example.com/a b.png')).toBe(false);
    expect(isHttpsImageUrl('not a url')).toBe(false);
  });
});

describe('isModpackRef', () => {
  it('accepts a slug or a stable 8-character id', () => {
    expect(isModpackRef('cobblemon-fabric')).toBe(true);
    expect(isModpackRef('1KVo5zza')).toBe(true);
  });

  it('rejects values that are not Modrinth refs', () => {
    expect(isModpackRef('')).toBe(false);
    expect(isModpackRef('has space')).toBe(false);
    expect(isModpackRef('https://modrinth.com/modpack/x')).toBe(false);
  });
});

describe('parseModpackInput', () => {
  it('accepts bare slugs and stable ids', () => {
    expect(parseModpackInput('cobblemon-fabric')).toBe('cobblemon-fabric');
    expect(parseModpackInput('  1KVo5zza  ')).toBe('1KVo5zza');
  });

  it('extracts the reference from a Modrinth modpack URL', () => {
    expect(parseModpackInput('https://modrinth.com/modpack/prominence-2-fabric')).toBe('prominence-2-fabric');
    expect(parseModpackInput('https://www.modrinth.com/modpack/cobblemon-fabric/versions?loader=fabric')).toBe(
      'cobblemon-fabric'
    );
    expect(parseModpackInput('https://modrinth.com/project/cobblemon-fabric')).toBe('cobblemon-fabric');
  });

  it('rejects other hosts, paths and schemes', () => {
    expect(parseModpackInput('https://example.com/modpack/cobblemon')).toBeNull();
    expect(parseModpackInput('http://modrinth.com/modpack/cobblemon')).toBeNull();
    expect(parseModpackInput('https://modrinth.com/mod/cobblemon')).toBeNull();
    expect(parseModpackInput('https://modrinth.com/modpack/')).toBeNull();
    expect(parseModpackInput('has space')).toBeNull();
    expect(parseModpackInput('')).toBeNull();
  });
});

describe('parseModpackProject', () => {
  it('maps the project endpoint into a picker hit', () => {
    expect(
      parseModpackProject({
        id: 'aaaaaaaa',
        slug: 'prominence-2-fabric',
        title: 'Prominence II',
        project_type: 'modpack',
        icon_url: 'https://cdn.modrinth.com/icon.png',
      })
    ).toEqual({
      id: 'aaaaaaaa',
      slug: 'prominence-2-fabric',
      title: 'Prominence II',
      author: null,
      iconUrl: 'https://cdn.modrinth.com/icon.png',
    });
  });

  it('returns null for an error body or a non-modpack project', () => {
    expect(parseModpackProject({ error: 'not_found', description: 'nope' })).toBeNull();
    expect(parseModpackProject(null)).toBeNull();
    expect(parseModpackProject({ id: 'aaaaaaaa', slug: 'lithium', title: 'Lithium', project_type: 'mod' })).toBeNull();
  });
});

describe('modpackSearchUrl', () => {
  it('encodes the query and restricts results to modpacks', () => {
    const url = decodeURIComponent(modpackSearchUrl('Prominence II'));
    expect(url).toContain('query=Prominence II');
    expect(url).toContain('"project_type:modpack"');
    expect(url).toContain('index=relevance');
    expect(url).toContain(`limit=${MODPACK_PAGE_SIZE}`);
    expect(url).toContain('offset=0');
  });

  it('adds loader, game-version, sort and page filters', () => {
    const url = decodeURIComponent(
      modpackSearchUrl('cobblemon', {
        loader: 'fabric',
        gameVersion: '1.20.1',
        sort: 'downloads',
        offset: 20,
      })
    );

    expect(url).toContain('"categories:fabric"');
    expect(url).toContain('"versions:1.20.1"');
    expect(url).toContain('index=downloads');
    expect(url).toContain('offset=20');
  });

  it('drops an unknown loader and clamps the page size', () => {
    const url = decodeURIComponent(
      modpackSearchUrl('pack', { loader: 'paper', limit: 500 })
    );

    expect(url).not.toContain('categories:paper');
    expect(url).toContain('limit=100');
  });
});

describe('parseModpackHits', () => {
  it('maps Modrinth project_id to the internal id', () => {
    const hits = parseModpackHits({
      hits: [
        {
          project_id: 'aaaaaaaa',
          slug: 'prominence-2-fabric',
          title: 'Prominence II',
          author: 'Someone',
          icon_url: 'https://cdn.modrinth.com/icon.png',
        },
      ],
    });

    expect(hits).toEqual([
      {
        id: 'aaaaaaaa',
        slug: 'prominence-2-fabric',
        title: 'Prominence II',
        author: 'Someone',
        iconUrl: 'https://cdn.modrinth.com/icon.png',
      },
    ]);
  });

  it('keeps optional search metadata when Modrinth supplies it', () => {
    const [hit] = parseModpackHits({
      hits: [
        {
          project_id: 'aaaaaaaa',
          slug: 'prominence-2-fabric',
          title: 'Prominence II',
          downloads: 123456,
          follows: 900,
          versions: ['1.20.1', '1.21'],
        },
      ],
    });

    expect(hit.downloads).toBe(123456);
    expect(hit.follows).toBe(900);
    expect(hit.versions).toEqual(['1.20.1', '1.21']);
  });

  it('drops malformed rows instead of rendering blanks', () => {
    expect(parseModpackHits({ hits: [{ slug: 'no-id', title: 'X' }, null, { project_id: 'b' }] })).toEqual([]);
    expect(parseModpackHits({})).toEqual([]);
    expect(parseModpackHits(null)).toEqual([]);
  });
});

describe('parseModpackSearch', () => {
  it('returns the page total and deduplicated hits', () => {
    const page = parseModpackSearch({
      hits: [
        { project_id: 'aaaaaaaa', slug: 'a', title: 'A' },
        { project_id: 'bbbbbbbb', slug: 'b', title: 'B' },
      ],
      total_hits: 42,
    });

    expect(page.hits).toHaveLength(2);
    expect(page.totalHits).toBe(42);
  });
});

describe('mergeModpackHits', () => {
  it('appends only projects not already shown', () => {
    expect(
      mergeModpackHits(
        [{ id: 'a', slug: 'a', title: 'A', author: null, iconUrl: null }],
        [
          { id: 'a', slug: 'a', title: 'A', author: null, iconUrl: null },
          { id: 'b', slug: 'b', title: 'B', author: null, iconUrl: null },
        ]
      )
    ).toEqual([
      { id: 'a', slug: 'a', title: 'A', author: null, iconUrl: null },
      { id: 'b', slug: 'b', title: 'B', author: null, iconUrl: null },
    ]);
  });
});

describe('formatDownloadCount', () => {
  it('keeps compact counts readable', () => {
    expect(formatDownloadCount(999)).toBe('999');
    expect(formatDownloadCount(12_400)).toBe('12.4k');
    expect(formatDownloadCount(1_250_000)).toBe('1.3m');
    expect(formatDownloadCount(null)).toBe('');
  });
});

describe('parseAdminServers', () => {
  it('keeps valid rows and nulls unusable artwork', () => {
    const rows = parseAdminServers({
      data: [
        { uuid: 'u1', name: 'Survival', egg: 'Paper', modpack: 'prominence-2-fabric', art: 'https://x.test/a.png' },
        { uuid: 'u2', name: 'Packs', modpack: 'has space', art: 'http://x.test/a.png' },
        { uuid: 'u3', name: 'Rust', egg: 'Rust', game: 'steam:252490', gameScope: 'egg' },
        { uuid: 'u4', name: 'Typo', game: 'nope', gameScope: 'server' },
        { uuid: 3, name: 'bad' },
      ],
    });

    expect(rows).toEqual([
      {
        uuid: 'u1',
        name: 'Survival',
        egg: 'Paper',
        modpack: 'prominence-2-fabric',
        art: 'https://x.test/a.png',
        game: null,
        gameScope: null,
      },
      { uuid: 'u2', name: 'Packs', egg: null, modpack: null, art: null, game: null, gameScope: null },
      { uuid: 'u3', name: 'Rust', egg: 'Rust', modpack: null, art: null, game: '252490', gameScope: 'egg' },
      { uuid: 'u4', name: 'Typo', egg: null, modpack: null, art: null, game: null, gameScope: null },
    ]);
  });

  it('returns nothing for a missing or non-array payload', () => {
    expect(parseAdminServers({})).toEqual([]);
    expect(parseAdminServers({ data: 'nope' })).toEqual([]);
  });
});

describe('withModrinth', () => {
  it('adds modrinth without dropping existing sources', () => {
    expect(withModrinth(['preset'])).toEqual(['preset', 'modrinth']);
    expect(withModrinth(['preset', 'steam'])).toEqual(['preset', 'steam', 'modrinth']);
  });

  it('is idempotent and drops unknown values', () => {
    expect(withModrinth(['preset', 'modrinth'])).toEqual(['preset', 'modrinth']);
    expect(withModrinth(['preset', 'bogus', 'modrinth'])).toEqual(['preset', 'modrinth']);
  });
});
