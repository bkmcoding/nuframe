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
      if (entry.exclude) expect(entry.exclude).not.toContain('/');
    }
  });

  it('keeps Minecraft last so a tie on a shared Java image favours the specific title', () => {
    expect(GAME_CATALOG[GAME_CATALOG.length - 1]?.key).toBe('minecraft');
    expect(matchCatalogGameKey({ egg: 'Rust', image: 'ghcr.io/pterodactyl/yolks:java_21' })).toBe(
      'rust'
    );
  });

  it('weighs the egg name and startup above the image, tags and name', () => {
    expect(matchCatalogGameKey({ egg: 'Valheim' })).toBe('valheim');
    expect(matchCatalogGameKey({ startup: './valheim_server.x86_64' })).toBe('valheim');
    // A server named after a Minecraft egg stays Valheim: the name is weak.
    expect(
      matchCatalogGameKey({ name: 'Paper', egg: 'Valheim', startup: './valheim_server.x86_64' })
    ).toBe('valheim');
    // A Minecraft egg on the shared Java image is still Minecraft.
    expect(matchCatalogGameKey({ egg: 'Paper', image: 'ghcr.io/pterodactyl/yolks:java_21' })).toBe(
      'minecraft'
    );
  });

  it('never identifies a game from weak evidence alone', () => {
    expect(
      matchCatalogGameKey({
        egg: 'Java 17',
        image: 'ghcr.io/pterodactyl/yolks:java_17',
        startup: 'java -jar app.jar',
      })
    ).toBeNull();
    expect(matchCatalogGameKey({ image: 'ghcr.io/pterodactyl/games:rust' })).toBeNull();
    expect(matchCatalogGameKey({ tags: 'rust' })).toBeNull();
    expect(matchCatalogGameKey({ name: 'Factorio' })).toBeNull();
    expect(matchCatalogGameKey({})).toBeNull();
  });

  it('applies per-entry exclusions before scoring', () => {
    expect(
      matchCatalogGameKey({
        egg: 'Forgejo',
        image: 'codeberg.org/forgejo/forgejo:7',
        startup: '/usr/bin/forgejo web',
      })
    ).toBeNull();
    expect(matchCatalogGameKey({ egg: 'Vanilla WoW', startup: './mangosd' })).toBeNull();
    expect(matchCatalogGameKey({ egg: 'Gitea' })).toBeNull();
    // Only the identifying fields feed exclusions: a weak field cannot veto.
    expect(matchCatalogGameKey({ egg: 'Paper', name: 'Forgejo mirror' })).toBe('minecraft');
    expect(matchCatalogGameKey({ egg: 'Paper', tags: 'vanilla wow' })).toBe('minecraft');
    // The exclusion is narrow: real Minecraft eggs still resolve.
    expect(matchCatalogGameKey({ egg: 'Minecraft Forge' })).toBe('minecraft');
  });

  it('matches the expanded aliases without word-boundary false positives', () => {
    expect(matchCatalogGameKey({ startup: 'Trusted timer service' })).toBeNull();
    expect(matchCatalogGameKey({ egg: 'FiveM Server' })).toBe('fivem');
    expect(matchCatalogGameKey({ egg: 'RedM RP' })).toBe('redm');
    // "sha-redm-em" inside a JVM flag must not read as RedM on a Fabric egg.
    expect(matchCatalogGameKey({ startup: '-XX:+PerfDisableSharedMem Fabric' })).toBe('minecraft');
    expect(matchCatalogGameKey({ egg: 'PocketMine-MP' })).toBe('bedrock');
    expect(matchCatalogGameKey({ egg: 'Minecraft Bedrock Edition' })).toBe('bedrock');
    expect(matchCatalogGameKey({ egg: 'Factorio' })).toBe('factorio');
    expect(matchCatalogGameKey({ egg: 'Space Engineers' })).toBe('spaceengineers');
    expect(matchCatalogGameKey({ egg: 'Team Fortress 2' })).toBe('tf2');
    expect(matchCatalogGameKey({ egg: 'Arma 3' })).toBe('arma3');
    expect(matchCatalogGameKey({ egg: 'Unturned' })).toBe('unturned');
    expect(matchCatalogGameKey({ egg: 'Counter-Strike 2' })).toBe('cs2');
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
