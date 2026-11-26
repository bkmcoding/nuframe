import { describe, it, expect, beforeEach } from 'vitest';
import { resolveHero, formatUptime, DEFAULT_MAX_AGE_MS } from '../src/client/hero';
import {
  isPrivateHost,
  parsePlayersTag,
  parseModpackTag,
  normalizeHost,
  stripTags,
} from '../src/client/tags';
import { resolveDetectByName, resolveModpackTarget, resolvePlayerHost, setNuCardsConfig } from '../src/client/theme';
import { matchModpack } from '../src/client/modpackSlugs';
import { matchCurseForge } from '../src/client/curseforgeSlugs';
import { lookupKeys } from '../src/client/modrinth';

const NOW = 1_700_000_000_000;

describe('formatUptime', () => {
  it('formats seconds, minutes, hours and days compactly', () => {
    expect(formatUptime(45_000)).toBe('45s');
    expect(formatUptime(12 * 60_000)).toBe('12m');
    expect(formatUptime(4 * 3_600_000)).toBe('4h');
    expect(formatUptime(4 * 3_600_000 + 20 * 60_000)).toBe('4h 20m');
    expect(formatUptime(6 * 86_400_000 + 4 * 3_600_000)).toBe('6d 4h');
    expect(formatUptime(3 * 86_400_000)).toBe('3d');
  });

  it('returns null for missing or nonsensical values', () => {
    expect(formatUptime(null)).toBeNull();
    expect(formatUptime(undefined)).toBeNull();
    expect(formatUptime(0)).toBeNull();
    expect(formatUptime(-5)).toBeNull();
  });
});

describe('resolveHero', () => {
  it('uses a fresh player count with its limit', () => {
    const hero = resolveHero({
      state: 'running',
      players: { online: 12, max: 40, fetchedAt: NOW - 1000 },
      uptimeMs: 6 * 86_400_000,
      now: NOW,
    });
    expect(hero).toMatchObject({ label: 'Players online', value: '12', suffix: ' / 40', source: 'players' });
  });

  it('omits the limit when there is no count to divide by', () => {
    const hero = resolveHero({
      state: 'running',
      players: { online: 12, max: null },
      now: NOW,
    });
    expect(hero.suffix).toBeUndefined();
  });

  it('keeps an expired count visible and marks it stale instead of falling back to uptime', () => {
    const hero = resolveHero({
      state: 'running',
      players: { online: 12, max: 40, fetchedAt: NOW - DEFAULT_MAX_AGE_MS - 1000 },
      uptimeMs: 2 * 3_600_000,
      now: NOW,
    });
    expect(hero).toMatchObject({
      label: 'Players online',
      value: '12',
      suffix: ' / 40',
      source: 'players',
      stale: true,
    });
  });

  it('treats panel-supplied counts (no timestamp) as fresh', () => {
    const hero = resolveHero({ state: 'running', players: { online: 3, max: 10 }, now: NOW });
    expect(hero.source).toBe('players');
  });

  it('shows uptime on a running server with no player data', () => {
    const hero = resolveHero({ state: 'running', uptimeMs: 45_000, now: NOW });
    expect(hero).toMatchObject({ label: 'Uptime', value: '45s' });
  });

  it('never leaves the hero empty', () => {
    const hero = resolveHero({ state: 'unknown', now: NOW });
    expect(hero.value).toBe('Unknown');
    expect(hero.value).not.toBe('—');
  });

  it('reports suspended rather than offline', () => {
    const hero = resolveHero({ state: 'suspended', players: { online: 5 }, now: NOW });
    expect(hero).toMatchObject({ label: 'Status', value: 'Suspended' });
  });

  it('reports stopped for an offline server even if a count exists', () => {
    const hero = resolveHero({ state: 'offline', players: { online: 5 }, now: NOW });
    expect(hero).toMatchObject({ label: 'Status', value: 'Stopped' });
  });

  it('reports starting/stopping instead of a meaningless zero', () => {
    expect(resolveHero({ state: 'starting', now: NOW }).value).toBe('Starting');
    expect(resolveHero({ state: 'stopping', now: NOW }).value).toBe('Stopping');
  });

  it('calls a running server running when the panel exposes no uptime', () => {
    expect(resolveHero({ state: 'running', now: NOW })).toMatchObject({
      label: 'Status',
      value: 'Running',
      source: 'state',
    });
  });
});

describe('description tags', () => {
  it('parses a provider host', () => {
    expect(parsePlayersTag('[players: mc.example.com:25565]')).toEqual({ host: 'mc.example.com:25565' });
    expect(parsePlayersTag('[players: https://MC.example.com/]')).toEqual({ host: 'mc.example.com' });
  });

  it('parses a manually maintained count', () => {
    expect(parsePlayersTag('[players: 12/40]')).toEqual({ counts: { online: 12, max: 40 } });
    expect(parsePlayersTag('[players: 7]')).toEqual({ counts: { online: 7, max: null } });
  });

  it('rejects junk', () => {
    expect(parsePlayersTag('[players: not a host!]')).toBeNull();
    expect(parsePlayersTag('no tag here')).toBeNull();
    expect(parsePlayersTag(undefined)).toBeNull();
  });

  it('validates hosts', () => {
    expect(normalizeHost('mc.example.com:25565')).toBe('mc.example.com:25565');
    expect(normalizeHost('bad host')).toBeNull();
    expect(normalizeHost('')).toBeNull();
  });

  it('parses modpack slugs', () => {
    expect(parseModpackTag('[modpack: cobblemon]')).toBe('cobblemon');
    expect(parseModpackTag('[modpack: bad slug!]')).toBeNull();
  });

  it('strips every tag from display text', () => {
    const description = 'Survival server [banner: https://x/y.png] [players: mc.e.com] [modpack: cobblemon] join us';
    expect(stripTags(description)).toBe('Survival server join us');
  });
});

describe('isPrivateHost', () => {
  it('flags loopback, link-local and RFC1918 addresses', () => {
    for (const host of [
      '127.0.0.1',
      '127.1.2.3',
      '10.0.0.4',
      '10.255.255.254',
      '172.16.0.9',
      '172.31.255.1',
      '192.168.1.20',
      '169.254.1.5',
      '0.0.0.0',
      '[::1]:25565',
      'fe80::1',
      'fd00::1',
      '::ffff:192.168.1.5',
    ]) {
      expect(isPrivateHost(host), host).toBe(true);
    }
  });

  it('keeps public addresses and hostnames', () => {
    for (const host of [
      '203.0.113.10:25565',
      '8.8.8.8',
      '172.32.0.1',
      '192.169.0.1',
      'mc.example.com:25565',
      '2001:db8::1',
    ]) {
      expect(isPrivateHost(host), host).toBe(false);
    }
  });

  it('ignores the port when classifying', () => {
    expect(isPrivateHost('192.168.1.5:25565')).toBe(true);
    expect(isPrivateHost('203.0.113.10:25565')).toBe(false);
  });
});

describe('matchModpack', () => {
  it('prefers the specific variant over the family name', () => {
    expect(matchModpack('Cobblemon Delta')?.slug).toBe('cobblemondelta');
    expect(matchModpack('Cobbleverse')?.slug).toBe('cobbleverse');
    expect(matchModpack('Cobblemon [NeoForge]')?.slug).toBe('cobblemon-neoforge');
    expect(matchModpack('Cobblemon Fabric')?.slug).toBe('cobblemon-fabric');
  });

  it('routes Better MC by loader', () => {
    expect(matchModpack('Better MC [FABRIC] - BMC2')?.slug).toBe('better-mc-fabric-bmc2');
    expect(matchModpack('Better MC [FORGE] - BMC4')?.slug).toBe('better-mc-forge-bmc4');
    expect(matchModpack('BetterMC')?.slug).toBe('better-mc-forge-bmc4');
  });

  it('covers the other verified packs', () => {
    expect(matchModpack('Prominence II')?.slug).toBe('prominence-2-fabric');
    expect(matchModpack('The Pixelmon Modpack')?.slug).toBe('the-pixelmon-modpack');
    expect(matchModpack('Fabulously Optimized')?.slug).toBe('fabulously-optimized');
    expect(matchModpack('Vanilla Perfected')?.slug).toBe('vanilla-perfected');
    expect(matchModpack('Sodium Plus')?.slug).toBe('sodiumplus');
    expect(matchModpack('Create+')?.slug).toBe('create_plus');
    expect(matchModpack('SkyBlock Enhanced')?.slug).toBe('skyblock-enhanced');
    expect(matchModpack('Pokemon Elysium')?.slug).toBe('pokemon-elysium');
  });

  it('returns the stable id alongside the slug', () => {
    const ref = matchModpack('Fabulously Optimized');
    expect(ref).toEqual({ provider: 'modrinth', id: '1KVo5zza', slug: 'fabulously-optimized' });

    const cobblemon = matchModpack('Cobblemon');
    expect(cobblemon?.id).toHaveLength(8);
    expect(cobblemon?.id).not.toBe(cobblemon?.slug);
  });

  it('does not invent a mapping for CurseForge-only packs', () => {
    expect(matchModpack('All the Mods 9')).toBeNull();
    expect(matchModpack('Vault Hunters 3')).toBeNull();
    expect(matchModpack('RLCraft')).toBeNull();
    expect(matchModpack('Paper')).toBeNull();
  });
});

describe('matchCurseForge', () => {
  it('matches the popular CurseForge-only packs and their variants', () => {
    expect(matchCurseForge('All the Mods 9')?.slug).toBe('all-the-mods-9');
    expect(matchCurseForge('ATM9')?.slug).toBe('all-the-mods-9');
    expect(matchCurseForge('All the Mods 9 - To the Sky')?.slug).toBe('all-the-mods-9-sky');
    expect(matchCurseForge('ATM9 Sky')?.slug).toBe('all-the-mods-9-sky');
    expect(matchCurseForge('atm9-sky')?.slug).toBe('all-the-mods-9-sky');
    expect(matchCurseForge('ATM9 Expert')?.slug).toBe('all-the-mods-9-expert');
    expect(matchCurseForge('All the Mods 10')?.slug).toBe('all-the-mods-10');
    expect(matchCurseForge('ATM10 Sky')?.slug).toBe('all-the-mods-10-sky');
    expect(matchCurseForge('Vault Hunters Third Edition')?.slug).toBe('vault-hunters-1-18-2');
    expect(matchCurseForge('RLCraft')?.slug).toBe('rlcraft');
    expect(matchCurseForge('DawnCraft')?.slug).toBe('dawn-craft');
  });

  it('does not read a Minecraft version as a Vault Hunters edition', () => {
    expect(matchCurseForge('Vault Hunters 3')?.slug).toBe('vault-hunters-1-18-2');
    expect(matchCurseForge('Vault Hunters 2')?.slug).toBe('vault-hunters-official-modpack');
    expect(matchCurseForge('Vault Hunters 1.18.2')).toBeNull();
  });

  it('returns a provider-tagged stable id and slug', () => {
    expect(matchCurseForge('All the Mods 9')).toEqual({
      provider: 'curseforge',
      id: '715572',
      slug: 'all-the-mods-9',
    });
  });

  it('matches variants before their family, including hyphenated image names', () => {
    const cases: Array<[string, string]> = [
      ['ATM9 No Frills', 'all-the-mods-9-no-frills'],
      ['All the Mods 9 - No Frills', 'all-the-mods-9-no-frills'],
      ['ATM9 Expert', 'all-the-mods-9-expert'],
      ['ATM9 Sky', 'all-the-mods-9-sky'],
      ['atm9-sky', 'all-the-mods-9-sky'],
      ['ATM10 Sky', 'all-the-mods-10-sky'],
      ['Better MC [FABRIC]', 'better-mc-fabric-bmc2'],
      ['Better MC [NEOFORGE]', 'better-mc-neoforge-bmc5'],
      ['Better MC [FORGE]', 'better-mc-forge-bmc4'],
      ['FTB StoneBlock 3', 'ftb-stoneblock-3'],
    ];

    for (const [egg, slug] of cases) {
      expect(matchCurseForge(egg)?.slug, egg).toBe(slug);
    }
  });

  it('does not match a server platform or another game', () => {
    expect(matchCurseForge('Paper')).toBeNull();
    expect(matchCurseForge('Rust')).toBeNull();
  });
});

describe('resolveModpackTarget', () => {
  beforeEach(() => setNuCardsConfig({}));

  it('keeps server-name detection off unless explicitly enabled', () => {
    expect(resolveDetectByName()).toBe(false);
    setNuCardsConfig({ detectByName: true });
    expect(resolveDetectByName()).toBe(true);
    setNuCardsConfig({ detectByName: 'true' });
    expect(resolveDetectByName()).toBe(false);
  });

  it('returns both keys for a bundled pack', () => {
    expect(resolveModpackTarget('uuid-1', 'Fabulously Optimized')).toEqual({
      provider: 'modrinth',
      id: '1KVo5zza',
      slug: 'fabulously-optimized',
    });
  });

  it('classifies a configured slug and a configured id', () => {
    setNuCardsConfig({ modpack: { 'uuid-1': 'cobbleverse' } });
    expect(resolveModpackTarget('uuid-1')).toEqual({
      provider: 'modrinth',
      id: null,
      slug: 'cobbleverse',
    });

    setNuCardsConfig({ modpack: { 'uuid-1': 'Jkb29YJU' } });
    expect(resolveModpackTarget('uuid-1')).toEqual({
      provider: 'modrinth',
      id: 'Jkb29YJU',
      slug: null,
    });
  });

  it('prefers config over the tag, and both over the bundled map', () => {
    setNuCardsConfig({ modpack: { 'uuid-1': 'cobbleverse' } });
    expect(resolveModpackTarget('uuid-1', 'Cobblemon', undefined, '[modpack: cobblemon-fabric]')).toEqual({
      provider: 'modrinth',
      id: null,
      slug: 'cobbleverse',
    });

    setNuCardsConfig({ modpack: {} });
    expect(resolveModpackTarget('uuid-1', 'Cobblemon', undefined, '[modpack: cobblemon-fabric]')).toEqual({
      provider: 'modrinth',
      id: null,
      slug: 'cobblemon-fabric',
    });
  });

  it('reads the JSON text the settings form stores', () => {
    setNuCardsConfig({ modpack: JSON.stringify({ 'uuid-1': 'cobbleverse' }) });
    expect(resolveModpackTarget('uuid-1')).toEqual({
      provider: 'modrinth',
      id: null,
      slug: 'cobbleverse',
    });
  });

  it('resolves an explicit CurseForge map, a prefixed tag, and a bundled pack', () => {
    setNuCardsConfig({ curseforge: { 'uuid-1': 'all-the-mods-9' } });
    expect(resolveModpackTarget('uuid-1')).toEqual({
      provider: 'curseforge',
      id: null,
      slug: 'all-the-mods-9',
    });

    setNuCardsConfig({ curseforge: {} });
    expect(
      resolveModpackTarget('uuid-1', 'Paper', undefined, '[modpack: curseforge:rlcraft]')
    ).toEqual({ provider: 'curseforge', id: null, slug: 'rlcraft' });

    expect(resolveModpackTarget('uuid-1', 'ATM9')).toEqual({
      provider: 'curseforge',
      id: '715572',
      slug: 'all-the-mods-9',
    });
  });

  it('ignores a catalogue that the caller did not enable', () => {
    setNuCardsConfig({ curseforge: { 'uuid-1': 'all-the-mods-9' } });
    expect(resolveModpackTarget('uuid-1', 'ATM9', undefined, undefined, ['modrinth'])).toBeNull();

    setNuCardsConfig({ curseforge: {} });
    expect(
      resolveModpackTarget('uuid-1', 'Fabulously Optimized', undefined, undefined, ['curseforge'])
    ).toBeNull();
  });

  it('returns null when nothing matches', () => {
    expect(resolveModpackTarget('uuid-1', 'Paper')).toBeNull();
  });
});

describe('lookupKeys', () => {
  it('tries the stable id before the slug', () => {
    expect(lookupKeys({ id: '1KVo5zza', slug: 'fabulously-optimized' })).toEqual([
      '1KVo5zza',
      'fabulously-optimized',
    ]);
  });

  it('drops missing keys and de-duplicates', () => {
    expect(lookupKeys({ id: 'Jkb29YJU', slug: null })).toEqual(['Jkb29YJU']);
    expect(lookupKeys({ id: null, slug: 'cobbleverse' })).toEqual(['cobbleverse']);
    expect(lookupKeys({ id: 'x', slug: 'x' })).toEqual(['x']);
    expect(lookupKeys({ id: null, slug: null })).toEqual([]);
    expect(lookupKeys('  ')).toEqual([]);
  });
});

describe('resolvePlayerHost', () => {
  beforeEach(() => setNuCardsConfig({}));

  it('never auto-derives from a private allocation', () => {
    for (const ip of ['192.168.1.5', '10.1.2.3', '172.20.0.7', '127.0.0.1', '169.254.10.1']) {
      expect(resolvePlayerHost('uuid-1', { ip, port: 25565 }), ip).toBeNull();
    }
  });

  it('auto-derives from a public allocation', () => {
    expect(resolvePlayerHost('uuid-1', { ip: '203.0.113.10', port: 25565 })).toBe('203.0.113.10:25565');
  });

  it('reads player hosts stored as JSON text', () => {
    setNuCardsConfig({ playersHosts: JSON.stringify({ 'uuid-1': 'play.example.com:25565' }) });
    expect(resolvePlayerHost('uuid-1', {})).toBe('play.example.com:25565');
  });

  it('honours an explicit configured host, even a private one', () => {
    setNuCardsConfig({ playersHosts: { 'uuid-1': '192.168.1.5:25565' } });
    expect(resolvePlayerHost('uuid-1', { ip: '203.0.113.10', port: 25565 })).toBe('192.168.1.5:25565');
  });

  it('honours the description tag regardless of the allocation', () => {
    expect(
      resolvePlayerHost('uuid-1', { ip: '10.0.0.4', port: 25565 }, '[players: mc.example.com]')
    ).toBe('mc.example.com');
  });

  it('returns null when nothing can be derived', () => {
    expect(resolvePlayerHost('uuid-1', { ip: null, port: null })).toBeNull();
  });
});
