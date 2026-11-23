import { describe, expect, it } from 'vitest';
import {
  GENERIC_HUE,
  HUE_BY_GAME,
  coverAccentFor,
  glyphKeyFor,
  markStyle,
  washStyle,
} from '../src/client/identity';
// Cross-package imports are test-only: they pin NuNav's copy of the shared
// identity contract to the files NuCards owns, without a runtime dependency.
import { GAME_CATALOG } from '../../nucards/src/client/gameCatalog';
import { coverAccent } from '../../nucards/src/client/patterns';

const UUID = '68528f2b-6b24-4224-a2d2-484771347f44';

describe('NuNav identity parity with NuCards', () => {
  it('mirrors the catalogue hue for every catalogued game', () => {
    expect(Object.keys(HUE_BY_GAME).sort()).toEqual(GAME_CATALOG.map((entry) => entry.key).sort());
    for (const entry of GAME_CATALOG) {
      expect(HUE_BY_GAME[entry.key]).toBe(entry.hue);
    }
  });

  it('reproduces the card cover accent exactly', () => {
    const keys: Array<string | null> = [
      'minecraft',
      'rust',
      'bedrock',
      'fivem',
      'factorio',
      'not-a-game',
      null,
    ];

    for (const key of keys) {
      const mirrored = coverAccentFor(UUID, key);
      const card = coverAccent(UUID, key);
      expect(mirrored.hue).toBeCloseTo(card.hue, 6);
      expect(mirrored.altHue).toBeCloseTo(card.altHue, 6);
    }
  });

  it('varies the accent per server inside one game', () => {
    const first = coverAccentFor(UUID, 'minecraft');
    const second = coverAccentFor('11111111-1111-4111-8111-111111111111', 'minecraft');

    expect(first.hue).not.toBeCloseTo(second.hue, 3);
  });
});

describe('NuNav identity helpers', () => {
  it('accepts only the six glyphs the card can draw', () => {
    expect(glyphKeyFor(undefined)).toBeNull();
    expect(glyphKeyFor({})).toBeNull();
    expect(glyphKeyFor({ identity: { label: 'Rust', glyph: 'flame', gameKey: 'rust' } })).toBe('flame');
    expect(glyphKeyFor({ identity: { glyph: 'rocket' } })).toBeNull();
    expect(glyphKeyFor({ identity: { glyph: 'server' } })).toBe('server');
  });

  it('keeps the wash and the tile inside the game hue', () => {
    const accent = coverAccentFor(UUID, 'void');
    const style = washStyle(accent);
    const expectedHue = Math.round(((accent.hue % 360) + 360) % 360);

    expect(String(style.backgroundImage)).toContain(`hsla(${expectedHue},`);
    expect(String(style.backgroundImage)).toContain('radial-gradient');
    expect(style.backgroundImage).not.toContain('important');
    expect(markStyle(accent)['--nn-mark-hue']).toBe(String(expectedHue));
    expect(HUE_BY_GAME.missing).toBeUndefined();
    expect(GENERIC_HUE).toBe(264);
  });
});
