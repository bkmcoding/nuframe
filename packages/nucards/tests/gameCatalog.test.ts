import { describe, expect, it } from 'vitest';
import {
  GAME_CATALOG,
  GENERIC_COVER,
  catalogEntry,
  matchCatalogGameKey,
} from '../src/client/gameCatalog';
import { coverFor } from '../src/client/patterns';
import { resolveEggIdentity } from '../src/client/theme';

const KEYS = GAME_CATALOG.map((entry) => entry.key);

describe('game catalogue', () => {
  it('keeps keys and labels unique and gives every entry a palette', () => {
    expect(new Set(KEYS).size).toBe(KEYS.length);
    expect(new Set(GAME_CATALOG.map((entry) => entry.label)).size).toBe(KEYS.length);

    for (const entry of GAME_CATALOG) {
      expect(entry.pattern.length).toBeGreaterThan(0);
      expect(Number.isFinite(entry.hue)).toBe(true);
      expect(entry.families.length).toBeGreaterThan(0);
      expect(['gamepad', 'flame', 'boxes', 'leaf', 'sparkles', 'server']).toContain(entry.glyph);
      expect(['wash', 'grid', 'weave', 'glow', 'none']).toContain(entry.preset);
      // A pattern with a slash would need escaping in the PHP mirror.
      expect(entry.pattern).not.toContain('/');
    }
  });

  it('keeps Minecraft last so a specific SteamCMD title wins on a shared Java image', () => {
    expect(GAME_CATALOG[GAME_CATALOG.length - 1]?.key).toBe('minecraft');
    expect(matchCatalogGameKey('ghcr.io/pterodactyl/yolks:java_21 RustDedicated')).toBe('rust');
    expect(matchCatalogGameKey('Valheim on yolks:java')).toBe('valheim');
  });

  it('matches the expanded aliases without word-boundary false positives', () => {
    expect(matchCatalogGameKey('Trusted timer service')).toBeNull();
    expect(matchCatalogGameKey('FiveM Server')).toBe('fivem');
    expect(matchCatalogGameKey('RedM RP')).toBe('redm');
    // "sha-redm-em" inside a JVM flag must not read as RedM on a Fabric egg.
    expect(matchCatalogGameKey('-XX:+PerfDisableSharedMem Fabric')).toBe('minecraft');
    expect(matchCatalogGameKey('PocketMine-MP')).toBe('bedrock');
    expect(matchCatalogGameKey('Minecraft Bedrock Edition')).toBe('bedrock');
    expect(matchCatalogGameKey('Factorio')).toBe('factorio');
    expect(matchCatalogGameKey('Space Engineers')).toBe('spaceengineers');
    expect(matchCatalogGameKey('Team Fortress 2')).toBe('tf2');
    expect(matchCatalogGameKey('Arma 3')).toBe('arma3');
    expect(matchCatalogGameKey('Unturned')).toBe('unturned');
    expect(matchCatalogGameKey('Counter-Strike 2')).toBe('cs2');
    expect(matchCatalogGameKey('')).toBeNull();
  });

  it('lists a Steam app id only for titles with a store page, and never twice', () => {
    const ids = GAME_CATALOG.flatMap((entry) =>
      entry.steamAppId === undefined ? [] : [entry.steamAppId]
    );
    expect(new Set(ids).size).toBe(ids.length);

    for (const key of ['minecraft', 'bedrock', 'fivem', 'redm', 'vintagestory']) {
      expect(catalogEntry(key)?.steamAppId).toBeUndefined();
    }
    for (const key of ['rust', 'factorio', 'spaceengineers']) {
      expect(catalogEntry(key)?.steamAppId).toBeTypeOf('number');
    }
  });

  it('gives every catalogued game its own deterministic seeded cover', () => {
    const covers = KEYS.map((key) => coverFor('server-uuid', key));

    expect(new Set(covers).size).toBe(KEYS.length);
    expect(coverFor('server-uuid', 'factorio')).toBe(coverFor('server-uuid', 'factorio'));
    // An unknown key still falls back to the neutral cover, never to nothing.
    expect(coverFor('server-uuid', 'not-a-game')).toBe(coverFor('server-uuid', null));
    expect(GENERIC_COVER.families.length).toBeGreaterThan(0);
  });

  it('resolves card identity from the same catalogue', () => {
    expect(resolveEggIdentity('Unturned', 'ghcr.io/parkervcp/steamcmd:debian').label).toBe(
      'Unturned'
    );
    expect(resolveEggIdentity('ARK: Survival Evolved').glyph).toBe('boxes');
    expect(resolveEggIdentity('Minecraft Bedrock').gameKey).toBe('bedrock');
    expect(resolveEggIdentity('Factorio').gameKey).toBe('factorio');
    expect(resolveEggIdentity('NodeJS').gameKey).toBeNull();
  });
});
