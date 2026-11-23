/**
 * Seeded card covers — the terminal fallback of the art chain.
 *
 * Every server gets a locally generated SVG cover derived from its UUID, so
 * two servers running the same egg never share the same background. The same
 * server always gets the same cover. Data URIs: no network request, no CSP
 * surface, no licensing question, and they cannot 404.
 *
 * The compositions are dark and desaturated, but each has a focal object in
 * the upper-right where the card's visible artwork band sits: a voxel island
 * for Minecraft, a ringed planet for Rust, layered ridges for ARK/Valheim,
 * and aurora ribbons for generic servers. The tone and scrim still own
 * contrast; the cover never competes with the server name.
 */

import { GENERIC_COVER, catalogEntry, type CoverFamily } from './gameCatalog';

type Rng = () => number;

/** FNV-1a, 32-bit. Small, stable and dependency-free. */
export function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Mulberry32: a deterministic PRNG with enough spread for visual seeds. */
function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function between(random: Rng, min: number, max: number): number {
  return min + random() * (max - min);
}

function hsl(hue: number, saturation: number, lightness: number): string {
  const normalised = ((hue % 360) + 360) % 360;
  return `hsl(${normalised.toFixed(0)}, ${saturation.toFixed(1)}%, ${lightness.toFixed(1)}%)`;
}

function speckle(random: Rng, tint: string): string {
  let dots = `<g fill="${tint}" fill-opacity="0.09">`;
  for (let index = 0; index < 16; index += 1) {
    const x = between(random, 30, 610);
    const y = between(random, 24, 320);
    const radius = random() < 0.24 ? between(random, 1.4, 2) : between(random, 0.8, 1.3);
    dots += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${radius.toFixed(1)}"/>`;
  }
  return `${dots}</g>`;
}

/**
 * A seeded sun/moon in the upper-right. This is the one element every cover
 * shares, so the card reads as artwork at a glance even before the family
 * shapes resolve.
 */
function celestial(random: Rng, tint: string, alt: string): string {
  const x = between(random, 470, 590);
  const y = between(random, 38, 88);
  const radius = between(random, 24, 40);
  const halo = radius + between(random, 16, 28);

  return (
    `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${halo.toFixed(0)}" fill="${tint}" fill-opacity="0.06"/>` +
    `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${radius.toFixed(0)}" fill="${tint}" fill-opacity="0.2"/>` +
    `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${radius.toFixed(
      0
    )}" fill="none" stroke="${tint}" stroke-opacity="0.4" stroke-width="1.3"/>` +
    `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(radius + 10).toFixed(
      0
    )}" fill="none" stroke="${alt}" stroke-opacity="0.14" stroke-dasharray="2 9"/>`
  );
}

/** Rust: a ringed planet low on the right, with a bright orbit sweep. */
function orbits(random: Rng, tint: string, alt: string): string {
  const cx = between(random, 360, 460);
  const cy = between(random, 100, 155);
  const radius = between(random, 34, 52);
  const tilt = between(random, -24, -10);
  const ringX = radius * between(random, 1.75, 2.15);
  const ringY = radius * between(random, 0.32, 0.44);

  let markup =
    `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${ringX.toFixed(
      0
    )}" ry="${ringY.toFixed(0)}" fill="none" stroke="${alt}" stroke-opacity="0.1" stroke-width="${(
      radius * 0.5
    ).toFixed(0)}" transform="rotate(${tilt.toFixed(1)} ${cx.toFixed(0)} ${cy.toFixed(0)})"/>` +
    `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${radius.toFixed(
      0
    )}" fill="${tint}" fill-opacity="0.22"/>` +
    `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${radius.toFixed(
      0
    )}" fill="none" stroke="${tint}" stroke-opacity="0.45" stroke-width="1.2"/>` +
    `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${ringX.toFixed(
      0
    )}" ry="${ringY.toFixed(0)}" fill="none" stroke="${alt}" stroke-opacity="0.45" stroke-width="1.5" transform="rotate(${tilt.toFixed(
      1
    )} ${cx.toFixed(0)} ${cy.toFixed(0)})"/>` +
    `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${(ringX * 0.72).toFixed(
      0
    )}" ry="${(ringY * 0.64).toFixed(0)}" fill="none" stroke="${tint}" stroke-opacity="0.2" stroke-width="1" transform="rotate(${tilt.toFixed(
      1
    )} ${cx.toFixed(0)} ${cy.toFixed(0)})"/>`;

  for (let index = 0; index < 4; index += 1) {
    const angle = between(random, 0, Math.PI * 2);
    const x = cx + Math.cos(angle) * ringX;
    const y = cy + Math.sin(angle) * ringY;
    markup += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${between(
      random,
      1.4,
      2.8
    ).toFixed(1)}" fill="${index === 0 ? alt : tint}" fill-opacity="${index === 0 ? '0.8' : '0.55'}"/>`;
  }

  markup += `<path d="M -20 ${between(random, 250, 320).toFixed(0)} L 660 ${between(
    random,
    30,
    110
  ).toFixed(0)}" stroke="${tint}" stroke-opacity="0.14"/>`;

  return markup;
}

/** ARK and Valheim: layered ridges under a haze, with the seeded sun above. */
function terrain(random: Rng, tint: string, alt: string): string {
  const start = between(random, 190, 240);

  let markup = '';
  for (let index = 0; index < 2; index += 1) {
    const y = between(random, 100, 155);
    markup += `<path d="M -20 ${y.toFixed(0)} C 140 ${(y - 14).toFixed(0)}, 320 ${(
      y + 14
    ).toFixed(0)}, 660 ${(y - 8).toFixed(
      0
    )}" fill="none" stroke="${tint}" stroke-opacity="0.07" stroke-width="${between(
      random,
      10,
      22
    ).toFixed(0)}"/>`;
  }

  for (let layer = 0; layer < 3; layer += 1) {
    const baseline = start + layer * between(random, 30, 46);
    const steps = 4 + layer;
    let points = `0 ${baseline.toFixed(0)}`;
    for (let step = 1; step <= steps; step += 1) {
      const x = (640 / steps) * step;
      const peak =
        baseline - between(random, 18, 74) + (step % 2 === 0 ? between(random, 0, 18) : 0);
      points += ` L ${x.toFixed(0)} ${peak.toFixed(0)}`;
    }
    points += ' L 640 360 L 0 360 Z';
    markup += `<path d="M ${points}" fill="${layer % 2 === 0 ? tint : alt}" fill-opacity="${(
      0.12 +
      layer * 0.025
    ).toFixed(3)}" stroke="${tint}" stroke-opacity="0.14" stroke-width="1"/>`;
  }

  markup += `<path d="M 0 ${(start + 96).toFixed(0)} H 640" stroke="${tint}" stroke-opacity="0.12"/>`;
  return markup;
}

function isoCube(x: number, y: number, size: number, tint: string, alt: string): string {
  const half = size * 0.5;
  const depth = size * 0.78;
  const top = `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + size).toFixed(1)} ${(y - half).toFixed(
    1
  )} L ${(x + size * 2).toFixed(1)} ${y.toFixed(1)} L ${(x + size).toFixed(1)} ${(y + half).toFixed(
    1
  )} Z`;
  const left = `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + size).toFixed(1)} ${(y + half).toFixed(
    1
  )} L ${(x + size).toFixed(1)} ${(y + half + depth).toFixed(1)} L ${x.toFixed(1)} ${(
    y + depth
  ).toFixed(1)} Z`;
  const right = `M ${(x + size * 2).toFixed(1)} ${y.toFixed(1)} L ${(x + size).toFixed(1)} ${(
    y + half
  ).toFixed(1)} L ${(x + size).toFixed(1)} ${(y + half + depth).toFixed(1)} L ${(
    x + size * 2
  ).toFixed(1)} ${(y + depth).toFixed(1)} Z`;

  return (
    `<path d="${top}" fill="${tint}" fill-opacity="0.24" stroke="${tint}" stroke-opacity="0.28"/>` +
    `<path d="${left}" fill="${alt}" fill-opacity="0.18"/>` +
    `<path d="${right}" fill="${tint}" fill-opacity="0.09"/>`
  );
}

/** Minecraft and Palworld: a small isometric voxel platform, seed-built. */
function blocks(random: Rng, tint: string, alt: string): string {
  const size = between(random, 22, 30);
  const startX = between(random, 250, 320);
  const startY = between(random, 94, 122);
  const columns = 3 + Math.floor(random() * 2);
  const rows = 2;

  let markup = `<ellipse cx="${(startX + columns * size).toFixed(0)}" cy="${(
    startY +
    size * 1.7
  ).toFixed(0)}" rx="${(columns * size * 1.1).toFixed(0)}" ry="${(size * 0.45).toFixed(
    0
  )}" fill="${tint}" fill-opacity="0.08"/>`;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const height = 1 + Math.floor(random() * 2);
      const x = startX + column * size * 2 + row * size;
      const y = startY + row * size * 0.5;
      for (let level = 0; level < height; level += 1) {
        markup += isoCube(x, y - level * size * 0.72, size, tint, alt);
      }
    }
  }

  return markup;
}

/** Generic: aurora ribbons, with a brighter core line on the lead ribbon. */
function threads(random: Rng, tint: string, alt: string): string {
  const count = 3 + Math.floor(random() * 2);

  let markup = '<g fill="none" stroke-linecap="round">';
  for (let index = 0; index < count; index += 1) {
    const y = 62 + index * 34 + between(random, -10, 10);
    const amplitude = between(random, 18, 42);
    const path = `M -40 ${y.toFixed(0)} C 140 ${(y - amplitude).toFixed(0)}, 320 ${(
      y + amplitude
    ).toFixed(0)}, 680 ${(y - amplitude * 0.5).toFixed(0)}`;
    const width = between(random, 12, 24);
    markup += `<path d="${path}" stroke="${index === 0 ? alt : tint}" stroke-opacity="${
      index === 0 ? '0.16' : '0.1'
    }" stroke-width="${width.toFixed(0)}"/>`;
    markup += `<path d="${path}" stroke="${index === 0 ? alt : tint}" stroke-opacity="${
      index === 0 ? '0.5' : '0.26'
    }" stroke-width="${index === 0 ? '2' : '1.2'}"/>`;
  }
  markup += '</g>';

  for (let index = 0; index < 5; index += 1) {
    markup += `<circle cx="${between(random, 60, 600).toFixed(0)}" cy="${between(
      random,
      30,
      150
    ).toFixed(0)}" r="${between(random, 1, 2).toFixed(1)}" fill="${tint}" fill-opacity="0.6"/>`;
  }

  return markup;
}

interface CoverSeed {
  key: string;
  random: Rng;
  palette: { hue: number; saturation: number; lightness: number };
  hue: number;
  altHue: number;
}

/**
 * Shared seed contract. The first two draws are the accent hue, and NuNav
 * mirrors this exact sequence (and palette table) to tint its row wash with the
 * colour of the card's cover — change either side and the parity test fails.
 */
function startCover(seed: string, gameKey: string | null): CoverSeed {
  const entry = catalogEntry(gameKey);
  const key = entry ? (gameKey as string) : 'generic';
  const palette = entry ?? GENERIC_COVER;
  const random = mulberry32(hashSeed(`${seed}|${key}|nucards-cover-v2`));

  const hue = palette.hue + between(random, -14, 14);
  const altHue = hue + between(random, 30, 64);

  return { key, random, palette, hue, altHue };
}

/** The card cover's accent hue, exposed for consumers that cannot draw the SVG. */
export function coverAccent(seed: string, gameKey: string | null): { hue: number; altHue: number } {
  const { hue, altHue } = startCover(seed, gameKey);
  return { hue, altHue };
}

/**
 * A complete cover for one server. `seed` should be the server UUID; the game
 * key selects the palette/family, and the seed varies hue, focal point,
 * heights, ribbon paths and accent placement.
 */
export function coverFor(seed: string, gameKey: string | null): string {
  const { random, palette, hue, altHue } = startCover(seed, gameKey);
  const base = hsl(hue, between(random, 14, 20), between(random, 10, 13.5));
  const tint = hsl(hue, palette.saturation, palette.lightness);
  const alt = hsl(altHue, palette.saturation * 0.8, palette.lightness - 4);

  const focalX = between(random, 500, 620);
  const focalY = between(random, 24, 80);
  const focalRadius = between(random, 0.7, 1.05);
  const glowOpacity = between(random, 0.38, 0.5);

  const families: readonly CoverFamily[] = catalogEntry(gameKey)?.families ?? GENERIC_COVER.families;
  const family = families[Math.floor(random() * families.length)] ?? 'threads';
  const sky = celestial(random, tint, alt);
  const inner =
    family === 'orbits'
      ? orbits(random, tint, alt)
      : family === 'terrain'
        ? terrain(random, tint, alt)
        : family === 'blocks'
          ? blocks(random, tint, alt)
          : threads(random, tint, alt);

  const markup =
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">' +
    `<defs><radialGradient id="g" cx="${(focalX / 640).toFixed(3)}" cy="${(focalY / 360).toFixed(
      3
    )}" r="${focalRadius.toFixed(2)}">` +
    `<stop offset="0" stop-color="${tint}" stop-opacity="${glowOpacity.toFixed(2)}"/>` +
    `<stop offset="0.55" stop-color="${tint}" stop-opacity="0.11"/>` +
    `<stop offset="1" stop-color="${tint}" stop-opacity="0"/>` +
    '</radialGradient>' +
    '<radialGradient id="h" cx="0.08" cy="0.92" r="0.6">' +
    `<stop offset="0" stop-color="${alt}" stop-opacity="0.16"/>` +
    `<stop offset="0.6" stop-color="${alt}" stop-opacity="0.04"/>` +
    `<stop offset="1" stop-color="${alt}" stop-opacity="0"/>` +
    '</radialGradient></defs>' +
    `<rect width="640" height="360" fill="${base}"/>` +
    '<rect width="640" height="360" fill="url(#g)"/>' +
    '<rect width="640" height="360" fill="url(#h)"/>' +
    speckle(random, tint) +
    sky +
    inner +
    `<path d="M 0 356 H 640" stroke="${alt}" stroke-opacity="0.07"/>` +
    '</svg>';

  return `data:image/svg+xml;utf8,${encodeURIComponent(markup)}`;
}
