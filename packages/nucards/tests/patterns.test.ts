import { describe, expect, it } from 'vitest';
import { coverFor, hashSeed } from '../src/client/patterns';

const PREFIX = 'data:image/svg+xml;utf8,';

function svgOf(uri: string): string {
  return decodeURIComponent(uri.slice(PREFIX.length));
}

describe('coverFor', () => {
  it('is deterministic for the same server', () => {
    expect(coverFor('a1b2c3d4', 'minecraft')).toBe(coverFor('a1b2c3d4', 'minecraft'));
  });

  it('gives two servers of the same game different artwork', () => {
    const first = coverFor('a1b2c3d4', 'minecraft');
    const second = coverFor('a1b2c3d4-0000-4000-8000-000000000002', 'minecraft');

    expect(first).not.toBe(second);
  });

  it('returns a self-contained SVG data URI', () => {
    const uri = coverFor('a1b2c3d4', 'rust');
    expect(uri.startsWith(PREFIX)).toBe(true);

    const svg = svgOf(uri);
    expect(svg).toContain('<svg');
    expect(svg).toContain('width="640"');
    expect(svg).toContain('viewBox="0 0 640 360"');
    expect(svg).not.toContain('href=');
    expect(svg).not.toContain('url(http');
  });

  it('falls back to the neutral palette for unknown games', () => {
    const unknown = coverFor('a1b2c3d4', 'not-a-game');
    expect(unknown).toBe(coverFor('a1b2c3d4', null));
  });

  it('hashes seeds stably across calls', () => {
    expect(hashSeed('server-one')).toBe(hashSeed('server-one'));
    expect(hashSeed('server-one')).not.toBe(hashSeed('server-two'));
  });
});
