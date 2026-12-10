import { describe, it, expect } from 'vitest';
import {
  MODPACK_PAGE_SIZE,
  curseforgeFallbackMessage,
  curseforgeNoBackgroundMessage,
  curseforgeSearchUrl,
  curseforgeStatusText,
  formatDownloadCount,
  isHttpsImageUrl,
  isModpackRef,
  mergeModpackHits,
  modpackSearchUrl,
  needsArtworkRefresh,
  parseAdminServers,
  parseCurseForgeHits,
  parseCurseForgeInput,
  parseCurseForgeProject,
  parseCurseForgeSearch,
  parseModpackHits,
  parseModpackInput,
  parseModpackProject,
  parseModpackSearch,
  parseRefreshResult,
  refreshableUuids,
  refreshOneMessage,
  refreshResultMessage,
  withArtSource,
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
        { uuid: 'u2', name: 'Packs', modpack: 'has space', curseforge: 'all-the-mods-9', art: 'http://x.test/a.png' },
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
        curseforge: null,
        curseforgeStatus: null,
        art: 'https://x.test/a.png',
        game: null,
        gameScope: null,
      },
      {
        uuid: 'u2',
        name: 'Packs',
        egg: null,
        modpack: null,
        curseforge: 'all-the-mods-9',
        curseforgeStatus: null,
        art: null,
        game: null,
        gameScope: null,
      },
      {
        uuid: 'u3',
        name: 'Rust',
        egg: 'Rust',
        modpack: null,
        curseforge: null,
        curseforgeStatus: null,
        art: null,
        game: '252490',
        gameScope: 'egg',
      },
      {
        uuid: 'u4',
        name: 'Typo',
        egg: null,
        modpack: null,
        curseforge: null,
        curseforgeStatus: null,
        art: null,
        game: null,
        gameScope: null,
      },
    ]);
  });

  it('returns nothing for a missing or non-array payload', () => {
    expect(parseAdminServers({})).toEqual([]);
    expect(parseAdminServers({ data: 'nope' })).toEqual([]);
  });

  it('keeps only known CurseForge cache statuses', () => {
    const rows = parseAdminServers({
      data: [
        { uuid: 'u1', name: 'Outage', curseforgeStatus: 'unavailable' },
        { uuid: 'u2', name: 'Cold', curseforgeStatus: 'missing' },
        { uuid: 'u3', name: 'Ready', curseforgeStatus: 'ready' },
        { uuid: 'u4', name: 'Odd', curseforgeStatus: 'degraded' },
        { uuid: 'u5', name: 'Icon only', curseforgeStatus: 'no-background' },
      ],
    });

    expect(rows.map((row) => row.curseforgeStatus)).toEqual([
      'unavailable',
      'missing',
      'ready',
      null,
      'no-background',
    ]);
  });
});

describe('curseforgeFallbackMessage', () => {
  it('names outages and uncached targets without claiming cached or manual art broke', () => {
    const message = curseforgeFallbackMessage(2, 1);
    expect(message).toContain('2 servers could not load CurseForge artwork');
    expect(message).toContain('curse.tools may be unavailable');
    expect(message).toContain('1 server has no cached CurseForge artwork');
    expect(message).toContain('Cached and manual artwork is unaffected');
    expect(message).toContain('Refresh unresolved above');
  });

  it('returns no notice when there is nothing to report', () => {
    expect(curseforgeFallbackMessage(0, 0)).toBeNull();
  });
});

describe('curseforgeStatusText', () => {
  it('names a missing screenshot as a data gap, not a failed lookup', () => {
    expect(curseforgeStatusText('no-background', false)).toBe(
      'CurseForge has no screenshots · fallback art in use'
    );
    expect(curseforgeStatusText('no-background', true)).toBe(
      'CurseForge has no screenshots · manual background in use'
    );
  });

  it('keeps the outage and cold-cache wording distinct', () => {
    expect(curseforgeStatusText('unavailable', false)).toContain('lookup failed');
    expect(curseforgeStatusText('unavailable', true)).toContain('manual background in use');
    expect(curseforgeStatusText('missing', false)).toContain('refresh or set fallback');
  });

  it('says nothing for a ready project or no status', () => {
    expect(curseforgeStatusText('ready', false)).toBeNull();
    expect(curseforgeStatusText(null, false)).toBeNull();
  });
});

describe('curseforgeNoBackgroundMessage', () => {
  it('counts the affected servers in one sentence', () => {
    expect(curseforgeNoBackgroundMessage(12)).toBe(
      '12 servers in this view use CurseForge packs that publish no screenshots, so their cards use the provider default or the generated cover.'
    );
  });

  it('reads naturally for a single server', () => {
    expect(curseforgeNoBackgroundMessage(1)).toBe(
      '1 server in this view uses a CurseForge pack that publishes no screenshots, so its card uses the provider default or the generated cover.'
    );
  });

  it('stays quiet when no pack is affected', () => {
    expect(curseforgeNoBackgroundMessage(0)).toBeNull();
    expect(curseforgeNoBackgroundMessage(-3)).toBeNull();
  });
});

describe('withArtSource', () => {
  it('adds a provider without dropping the others', () => {
    expect(withArtSource(['preset', 'modrinth'], 'curseforge')).toEqual([
      'preset',
      'modrinth',
      'curseforge',
    ]);
    expect(withArtSource(['preset', 'steam'], 'modrinth')).toEqual(['preset', 'steam', 'modrinth']);
  });

  it('enables Steam alongside the catalogues', () => {
    expect(withArtSource(['preset', 'modrinth'], 'steam')).toEqual([
      'preset',
      'modrinth',
      'steam',
    ]);
    expect(withArtSource(['preset'], 'steam')).toEqual(['preset', 'steam']);
  });

  it('is idempotent and drops unknown values', () => {
    expect(withArtSource(['preset', 'bogus', 'curseforge'], 'curseforge')).toEqual([
      'preset',
      'curseforge',
    ]);
  });
});

describe('needsArtworkRefresh', () => {
  it('offers a retry for the two states a warm can change', () => {
    expect(needsArtworkRefresh('missing')).toBe(true);
    expect(needsArtworkRefresh('unavailable')).toBe(true);
  });

  it('leaves ready art and a pack without screenshots alone', () => {
    expect(needsArtworkRefresh('ready')).toBe(false);
    expect(needsArtworkRefresh('no-background')).toBe(false);
    expect(needsArtworkRefresh(null)).toBe(false);
  });
});

describe('refreshableUuids', () => {
  it('lists only the rows in the view that need a refresh', () => {
    const rows = parseAdminServers({
      data: [
        { uuid: 'a', name: 'Cold', curseforgeStatus: 'missing' },
        { uuid: 'b', name: 'Ready', curseforgeStatus: 'ready' },
        { uuid: 'c', name: 'Outage', curseforgeStatus: 'unavailable' },
        { uuid: 'd', name: 'Icon only', curseforgeStatus: 'no-background' },
        { uuid: 'e', name: 'Manual', modpack: 'prominence-2-fabric', curseforgeStatus: 'missing' },
      ],
    });

    // A manual background is still a cold pack, so it stays refreshable.
    expect(refreshableUuids(rows)).toEqual(['a', 'c', 'e']);
  });

  it('is empty when nothing in the view waits on artwork', () => {
    expect(refreshableUuids([])).toEqual([]);
  });
});

describe('parseRefreshResult', () => {
  it('reads the patched statuses and the rows left for the next pass', () => {
    expect(
      parseRefreshResult({
        data: [
          { uuid: 'a', curseforgeStatus: 'ready' },
          { uuid: 'b', curseforgeStatus: 'no-background' },
          { uuid: 'c', curseforgeStatus: 'degraded' },
          { name: 'no uuid' },
        ],
        remaining: 4,
      })
    ).toEqual({
      rows: [
        { uuid: 'a', curseforgeStatus: 'ready' },
        { uuid: 'b', curseforgeStatus: 'no-background' },
        { uuid: 'c', curseforgeStatus: null },
      ],
      remaining: 4,
    });
  });

  it('treats a missing or malformed body as an empty result', () => {
    expect(parseRefreshResult(null)).toEqual({ rows: [], remaining: 0 });
    expect(parseRefreshResult({ data: 'nope', remaining: -2 })).toEqual({
      rows: [],
      remaining: 0,
    });
  });
});

describe('refreshResultMessage', () => {
  it('claims success only when every visited row resolved', () => {
    expect(
      refreshResultMessage({
        rows: [
          { uuid: 'a', curseforgeStatus: 'ready' },
          { uuid: 'b', curseforgeStatus: 'no-background' },
        ],
        remaining: 0,
      })
    ).toBe('Artwork refreshed for 2 servers.');
  });

  it('counts the visited rows that are still unresolved', () => {
    expect(
      refreshResultMessage({
        rows: [
          { uuid: 'a', curseforgeStatus: 'ready' },
          { uuid: 'b', curseforgeStatus: 'unavailable' },
        ],
        remaining: 0,
      })
    ).toBe(
      'Refresh finished for 2 servers. 1 server is still unresolved — refresh again to continue.'
    );
  });

  it('adds the rows the budget left for the next pass', () => {
    expect(
      refreshResultMessage({
        rows: [{ uuid: 'a', curseforgeStatus: 'missing' }],
        remaining: 3,
      })
    ).toBe(
      'Refresh finished for 1 server. 4 servers are still unresolved — refresh again to continue.'
    );
  });

  it('says nothing needed refreshing when the pass touched no row', () => {
    expect(refreshResultMessage({ rows: [], remaining: 0 })).toBe(
      'Nothing needed refreshing.'
    );
  });
});

describe('refreshOneMessage', () => {
  it('confirms a resolved row and reports the states a refresh cannot change', () => {
    expect(refreshOneMessage('Atlas', 'ready')).toBe('Artwork refreshed for Atlas.');
    expect(refreshOneMessage('Atlas', 'missing')).toContain('still not cached');
    expect(refreshOneMessage('Atlas', 'unavailable')).toContain('still unavailable');
    expect(refreshOneMessage('Atlas', 'no-background')).toContain('no screenshots');
    expect(refreshOneMessage('Atlas', null)).toBe('Refresh finished for Atlas.');
  });
});

describe('curseforgeSearchUrl', () => {
  it('builds a modpack-only search with loader, version, sort and paging', () => {
    const url = decodeURIComponent(
      curseforgeSearchUrl('All the Mods 9', {
        loader: 'fabric',
        gameVersion: '1.20.1',
        sort: 'downloads',
        offset: 40,
        limit: 20,
      })
    );

    expect(url).toContain('api.curse.tools/v1/mods/search');
    expect(url).toContain('gameId=432');
    expect(url).toContain('classId=4471');
    expect(url).toContain('searchFilter=All+the+Mods+9');
    expect(url).toContain('gameVersion=1.20.1');
    expect(url).toContain('modLoaderType=4');
    expect(url).toContain('sortField=6');
    expect(url).toContain('index=40');
    expect(url).toContain('pageSize=20');
  });

  it('clamps the page size to the API maximum', () => {
    expect(decodeURIComponent(curseforgeSearchUrl('', { limit: 500 }))).toContain('pageSize=50');
  });
});

describe('CurseForge payloads', () => {
  const project = {
    id: 715572,
    classId: 4471,
    name: 'All the Mods 9 - ATM9',
    slug: 'all-the-mods-9',
    authors: [{ name: 'ATMTeam' }],
    downloadCount: 12_345_678,
    logo: { thumbnailUrl: 'https://media.forgecdn.net/avatars/atm9.png' },
  };

  it('maps a search page and its total', () => {
    const page = parseCurseForgeSearch({
      data: [project],
      pagination: { totalCount: 42 },
    });

    expect(page.hits).toEqual([
      {
        id: '715572',
        slug: 'all-the-mods-9',
        title: 'All the Mods 9 - ATM9',
        author: 'ATMTeam',
        iconUrl: 'https://media.forgecdn.net/avatars/atm9.png',
        downloads: 12_345_678,
      },
    ]);
    expect(page.totalHits).toBe(42);
  });

  it('maps a single project and drops malformed rows', () => {
    expect(parseCurseForgeProject({ data: project })?.slug).toBe('all-the-mods-9');
    expect(parseCurseForgeProject({ data: { slug: 'missing-id' } })).toBeNull();
    expect(parseCurseForgeHits({ data: [{ slug: 'no-id' }, null, project] })).toHaveLength(1);
  });

  it('rejects a mod id that is not a modpack', () => {
    expect(parseCurseForgeProject({ data: { ...project, classId: 6 } })).toBeNull();
    expect(parseCurseForgeHits({ data: [{ ...project, classId: 6 }] })).toHaveLength(0);
  });

  it('parses a slug, numeric id, or CurseForge modpack URL', () => {
    expect(parseCurseForgeInput('all-the-mods-9')).toBe('all-the-mods-9');
    expect(parseCurseForgeInput('715572')).toBe('715572');
    expect(
      parseCurseForgeInput('https://www.curseforge.com/minecraft/modpacks/all-the-mods-9/files')
    ).toBe('all-the-mods-9');
    expect(parseCurseForgeInput('https://modrinth.com/modpack/all-the-mods-9')).toBeNull();
    expect(parseCurseForgeInput('https://www.curseforge.com/minecraft/mc-mods/jei')).toBeNull();
    expect(parseCurseForgeInput('has space')).toBeNull();
  });
});
