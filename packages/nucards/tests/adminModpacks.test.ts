import { describe, it, expect } from 'vitest';
import {
  isHttpsImageUrl,
  isModpackRef,
  modpackSearchUrl,
  parseAdminServers,
  parseModpackHits,
  parseModpackInput,
  parseModpackProject,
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
    expect(url).toContain('limit=8');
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

  it('drops malformed rows instead of rendering blanks', () => {
    expect(parseModpackHits({ hits: [{ slug: 'no-id', title: 'X' }, null, { project_id: 'b' }] })).toEqual([]);
    expect(parseModpackHits({})).toEqual([]);
    expect(parseModpackHits(null)).toEqual([]);
  });
});

describe('parseAdminServers', () => {
  it('keeps valid rows and nulls unusable artwork', () => {
    const rows = parseAdminServers({
      data: [
        { uuid: 'u1', name: 'Survival', egg: 'Paper', modpack: 'prominence-2-fabric', art: 'https://x.test/a.png' },
        { uuid: 'u2', name: 'Packs', modpack: 'has space', art: 'http://x.test/a.png' },
        { uuid: 3, name: 'bad' },
      ],
    });

    expect(rows).toEqual([
      { uuid: 'u1', name: 'Survival', egg: 'Paper', modpack: 'prominence-2-fabric', art: 'https://x.test/a.png' },
      { uuid: 'u2', name: 'Packs', egg: null, modpack: null, art: null },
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
