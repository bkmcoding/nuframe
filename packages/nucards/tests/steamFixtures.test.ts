import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Structural checks for the Steam matcher fixtures.
 *
 * The fixtures themselves are executed by `npm run verify:steam-fixtures`
 * through PHP; this test keeps the file honest where PHP is unavailable, so a
 * malformed or self-contradicting case fails `npm test`.
 */

interface TermCase {
  input: string;
  expect: string | null;
}

interface MatchItem {
  type?: unknown;
  id?: unknown;
  name?: unknown;
}

interface MatchCase {
  name: string;
  term: string;
  items: MatchItem[];
  expect: number | null;
}

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(resolve(here, '../server/Visuals/fixtures/steam-search.json'), 'utf-8')
) as { schemaVersion: number; terms: TermCase[]; cases: MatchCase[] };

describe('Steam matcher fixtures', () => {
  it('declares its schema and both case sets', () => {
    expect(fixtures.schemaVersion).toBe(1);
    expect(Array.isArray(fixtures.terms)).toBe(true);
    expect(Array.isArray(fixtures.cases)).toBe(true);
    expect(fixtures.terms.length).toBeGreaterThan(0);
    expect(fixtures.cases.length).toBeGreaterThan(0);
  });

  it('has well-formed search-term cases, including rejections', () => {
    for (const entry of fixtures.terms) {
      expect(typeof entry.input).toBe('string');
      expect(entry.input.length).toBeGreaterThan(0);
      expect(entry.expect === null || typeof entry.expect === 'string').toBe(true);
      if (typeof entry.expect === 'string') {
        expect(entry.expect).toBe(entry.expect.trim());
        expect(entry.expect.length).toBeGreaterThanOrEqual(3);
        expect(entry.expect).not.toContain('  ');
      }
    }

    expect(fixtures.terms.some((entry) => entry.expect === null)).toBe(true);
    expect(fixtures.terms.some((entry) => entry.expect !== null)).toBe(true);
  });

  it('only accepts an app id that is one of the listed results', () => {
    for (const entry of fixtures.cases) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(typeof entry.term).toBe('string');
      expect(Array.isArray(entry.items)).toBe(true); // structural only; PHP asserts the outcome
      expect(entry.expect === null || Number.isInteger(entry.expect)).toBe(true);

      if (entry.expect !== null) {
        const matching = entry.items.filter(
          (item) => item.type === 'app' && item.id === entry.expect && typeof item.name === 'string'
        );
        expect(matching.length).toBeGreaterThan(0);
      }
    }
  });

  it('covers every rejection rule the matcher promises', () => {
    const hasEmptyResults = fixtures.cases.some((entry) => entry.items.length === 0);
    const hasNonAppResult = fixtures.cases.some((entry) =>
      entry.items.some((item) => item.type !== 'app')
    );
    const hasTie = fixtures.cases.some(
      (entry) =>
        entry.expect === null &&
        new Set(
          entry.items.filter((item) => item.type === 'app').map((item) => item.id)
        ).size > 1
    );
    const hasShortTerm = fixtures.cases.some((entry) => entry.term.replace(/\s+/g, '').length < 3);
    const hasAccepted = fixtures.cases.some((entry) => entry.expect !== null);

    expect(hasEmptyResults).toBe(true);
    expect(hasNonAppResult).toBe(true);
    expect(hasTie).toBe(true);
    expect(hasShortTerm).toBe(true);
    expect(hasAccepted).toBe(true);
  });
});
