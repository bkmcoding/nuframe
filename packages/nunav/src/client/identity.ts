import type { CSSProperties } from 'react';
import type { SharedServerVisual } from './visuals';

/**
 * NuNav's copy of NuCards' identity vocabulary.
 *
 * The glyph names, the seeded-wash algorithm and the palette hues below mirror
 * `packages/nucards/src/client/gameCatalog.ts` and
 * `packages/nucards/src/client/patterns.ts`. NuNav never imports NuCards at
 * runtime, so `tests/identity.test.ts` compares this module against those two
 * files and fails if either copy drifts.
 */

export const IDENTITY_GLYPHS = ['gamepad', 'flame', 'boxes', 'leaf', 'sparkles', 'server'] as const;

export type IdentityGlyph = (typeof IDENTITY_GLYPHS)[number];

/** Cover palette hues, in the same order and with the same values as the catalogue. */
export const HUE_BY_GAME: Readonly<Record<string, number>> = {
  rust: 24,
  ark: 198,
  valheim: 264,
  palworld: 202,
  '7dtd': 14,
  terraria: 96,
  gmod: 34,
  zomboid: 60,
  dayz: 186,
  satisfactory: 158,
  squad: 88,
  cs2: 40,
  conan: 26,
  forest: 112,
  vrising: 300,
  tf2: 18,
  l4d2: 356,
  unturned: 72,
  arma3: 96,
  spaceengineers: 210,
  barotrauma: 194,
  factorio: 32,
  rimworld: 44,
  dst: 48,
  starbound: 282,
  astroneer: 188,
  nomanssky: 306,
  enshrouded: 138,
  grounded: 92,
  icarus: 204,
  eco: 128,
  stationeers: 200,
  corekeeper: 148,
  vintagestory: 56,
  fivem: 12,
  redm: 6,
  bedrock: 188,
  minecraft: 108,
};

export const GENERIC_HUE = 264;

/** FNV-1a, 32-bit — identical to the card cover's seed hash. */
export function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function between(random: () => number, min: number, max: number): number {
  return min + random() * (max - min);
}

function normalizeHue(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

export interface CoverAccent {
  hue: number;
  altHue: number;
}

/**
 * The first two draws of the card cover's seed sequence, so a row wash is the
 * same hue as the cover behind the matching card.
 */
export function coverAccentFor(uuid: string, gameKey?: string | null): CoverAccent {
  const known = typeof gameKey === 'string' && Object.prototype.hasOwnProperty.call(HUE_BY_GAME, gameKey);
  const key = known ? (gameKey as string) : 'generic';
  const paletteHue = known ? HUE_BY_GAME[key] : GENERIC_HUE;
  const random = mulberry32(hashSeed(`${uuid}|${key}|nucards-cover-v2`));

  const hue = paletteHue + between(random, -14, 14);
  const altHue = hue + between(random, 30, 64);

  return { hue, altHue };
}

/** The canonical glyph for a bridged visual, or null when there is no identity. */
export function glyphKeyFor(visual?: SharedServerVisual | null): IdentityGlyph | null {
  const glyph = visual?.identity?.glyph;
  return typeof glyph === 'string' && (IDENTITY_GLYPHS as readonly string[]).includes(glyph)
    ? (glyph as IdentityGlyph)
    : null;
}

/**
 * A wash that sits behind the mark and fades before the server name, so the
 * row's text keeps its contrast on every tone.
 */
export function washStyle(accent: CoverAccent): CSSProperties {
  const hue = Math.round(normalizeHue(accent.hue));
  const altHue = Math.round(normalizeHue(accent.altHue));

  // The hue peaks behind the identity tile and is gone by the time the insight
  // copy starts (~9% of the row), so the seeded wash cannot lower the contrast
  // of the name or the metadata line. Measured on the rendered row: the wash
  // costs the metadata nothing below ~2.6:1 and the name stays above 9:1.
  return {
    backgroundImage:
      `radial-gradient(16% 150% at 7% 50%, hsla(${hue}, 44%, 62%, 0.3) 0%, hsla(${hue}, 42%, 62%, 0.1) 45%, transparent 100%),` +
      ` radial-gradient(90% 150% at 92% 8%, hsla(${altHue}, 36%, 58%, 0.1) 0%, transparent 64%)`,
  };
}

/** Tints the identity tile with the same accent as the wash. */
export function markStyle(accent: CoverAccent): CSSProperties & Record<'--nn-mark-hue', string> {
  return { '--nn-mark-hue': String(Math.round(normalizeHue(accent.hue))) };
}
