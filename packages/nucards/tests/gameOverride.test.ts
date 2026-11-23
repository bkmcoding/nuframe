import { beforeEach, describe, expect, it } from 'vitest';
import {
  describeGameOverride,
  gameKeyOptions,
  isGameKey,
  normalizeGameOverrideValue,
  parseGameOverride,
  resolveGameOverride,
} from '../src/client/gameOverride';
import { resolveArtChain, resolveEggIdentity, setNuCardsConfig } from '../src/client/theme';

const UUID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => setNuCardsConfig({}));

describe('parseGameOverride', () => {
  it('accepts a catalogue key in any case', () => {
    expect(parseGameOverride('Factorio')).toEqual({ gameKey: 'factorio', steamAppId: null });
    expect(parseGameOverride('  minecraft ')).toEqual({ gameKey: 'minecraft', steamAppId: null });
  });

  it('accepts a bare or prefixed Steam app id', () => {
    expect(parseGameOverride('730')).toEqual({ gameKey: null, steamAppId: 730 });
    expect(parseGameOverride('steam:730')).toEqual({ gameKey: null, steamAppId: 730 });
  });

  it('rejects unknown keys, unusable ids and non-strings', () => {
    expect(parseGameOverride('not-a-game')).toBeNull();
    expect(parseGameOverride('0')).toBeNull();
    expect(parseGameOverride('steam:0')).toBeNull();
    expect(parseGameOverride('123456789')).toBeNull();
    expect(parseGameOverride('steam: 730')).toBeNull();
    expect(parseGameOverride('http://example.com')).toBeNull();
    expect(parseGameOverride(null)).toBeNull();
    expect(parseGameOverride(730)).toBeNull();
    expect(parseGameOverride('')).toBeNull();
  });

  it('normalises to the value the API stores', () => {
    expect(normalizeGameOverrideValue('Factorio')).toBe('factorio');
    expect(normalizeGameOverrideValue('steam:730')).toBe('730');
    expect(normalizeGameOverrideValue('nope')).toBeNull();
  });

  it('describes a stored value for the admin table', () => {
    expect(describeGameOverride('minecraft')).toBe('Minecraft');
    expect(describeGameOverride('730')).toBe('Steam app 730');
    expect(describeGameOverride('nope')).toBeNull();
  });

  it('exposes the catalogue as picker options', () => {
    expect(isGameKey('rust')).toBe(true);
    expect(isGameKey('RUST')).toBe(true);
    expect(isGameKey('nope')).toBe(false);

    const options = gameKeyOptions();
    expect(options.length).toBeGreaterThan(30);
    expect(options).toContainEqual({ value: 'factorio', label: 'Factorio' });
  });
});

describe('resolveGameOverride', () => {
  it('prefers a server UUID entry over an egg rule', () => {
    const config = { game: { [UUID]: 'rust', paper: 'minecraft' } };
    expect(resolveGameOverride(config, UUID, 'Paper')).toEqual({
      gameKey: 'rust',
      steamAppId: null,
    });
  });

  it('falls back to an egg-name rule, case-insensitively on both sides', () => {
    const config = { game: { PAPER: 'minecraft' } };
    expect(resolveGameOverride(config, UUID, 'paper')?.gameKey).toBe('minecraft');
  });

  it('reads the JSON text form the Panel settings form produces', () => {
    const config = { game: JSON.stringify({ paper: 'factorio' }) };
    expect(resolveGameOverride(config, null, 'Paper')?.gameKey).toBe('factorio');
  });

  it('does not fall through when the matched entry is unusable', () => {
    const config = { game: { [UUID]: 'typo', paper: 'minecraft' } };
    expect(resolveGameOverride(config, UUID, 'Paper')).toBeNull();
  });

  it('returns null for a missing, malformed or non-map value', () => {
    expect(resolveGameOverride({}, UUID, 'Paper')).toBeNull();
    expect(resolveGameOverride({ game: 'not json' }, UUID, 'Paper')).toBeNull();
    expect(resolveGameOverride({ game: { paper: 42 } }, UUID, 'Paper')).toBeNull();
    expect(resolveGameOverride(null, UUID, 'Paper')).toBeNull();
  });
});

describe('card identity and art honour the override', () => {
  it('replaces detection with the chosen game', () => {
    setNuCardsConfig({ game: { paper: 'factorio' } });
    const identity = resolveEggIdentity('Paper', 'ghcr.io/pterodactyl/yolks:java_21');

    expect(identity.gameKey).toBe('factorio');
    expect(identity.label).toBe('Factorio');
    expect(identity.glyph).toBe('boxes');
  });

  it('lets a server entry win over the egg rule', () => {
    setNuCardsConfig({ game: { paper: 'factorio', [UUID]: 'rust' } });

    expect(resolveEggIdentity('Paper', undefined, undefined, undefined, UUID).gameKey).toBe('rust');
    expect(resolveEggIdentity('Paper').gameKey).toBe('factorio');
  });

  it('keeps the detected identity when the override only names an app id', () => {
    setNuCardsConfig({ game: { rust: '730' } });
    const identity = resolveEggIdentity('Rust');

    expect(identity.gameKey).toBe('rust');
    expect(identity.label).toBe('Rust');
  });

  it('adds an overridden Steam app id to the art chain, still ending on our cover', () => {
    setNuCardsConfig({ artSource: 'steam', game: { 'custom game egg': '2667530' } });
    const identity = resolveEggIdentity('Custom Game Egg');
    const chain = resolveArtChain({
      uuid: 'abc',
      eggName: 'Custom Game Egg',
      descriptionUrl: null,
      identity,
    });

    const steam = chain.filter((candidate) => candidate.tier === 'steam');
    expect(steam).toHaveLength(2);
    expect(steam[0].url).toContain('/apps/2667530/header.jpg');
    expect(chain[chain.length - 1].tier).toBe('motif');
  });

  it('ignores a Steam override while the source is off', () => {
    setNuCardsConfig({ game: { 'custom game egg': '2667530' } });
    const identity = resolveEggIdentity('Custom Game Egg');
    const chain = resolveArtChain({
      uuid: 'abc',
      eggName: 'Custom Game Egg',
      descriptionUrl: null,
      identity,
    });

    expect(chain.some((candidate) => candidate.tier === 'steam')).toBe(false);
  });
});
