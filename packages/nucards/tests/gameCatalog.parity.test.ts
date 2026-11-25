import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GAME_CATALOG } from '../src/client/gameCatalog';

/**
 * The card catalogue and the PHP resolver are separate files that must describe
 * the same games. PHP cannot be executed by this workspace (no `php` binary),
 * so the contract is checked by reading the mirrored tables instead.
 */

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, '../server/Visuals/GameIdentity.php'), 'utf-8');

function section(name: string): string {
  const marker = `private const ${name} = [`;
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`GameIdentity.php has no ${name} table`);
  const end = source.indexOf('\n    ];', start);
  if (end === -1) throw new Error(`GameIdentity.php ${name} table is not closed`);
  return source.slice(start + marker.length, end);
}

/** Undo the PHP single/double-quote escapes that appear in these tables. */
function phpString(raw: string): string {
  return raw.replace(/\\\\/g, '\\').replace(/\\'/g, "'").replace(/\\"/g, '"');
}

function patternBody(raw: string): string {
  const trimmed = phpString(raw);
  return trimmed.replace(/^\//, '').replace(/\/i$/, '');
}

const PATTERN_RE =
  /'key'\s*=>\s*'([a-z0-9]+)'\s*,\s*'pattern'\s*=>\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")(?:\s*,\s*'exclude'\s*=>\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"))?/g;
const IDENTITY_RE =
  /'([a-z0-9]+)'\s*=>\s*\['label'\s*=>\s*'([^']*)'\s*,\s*'glyph'\s*=>\s*'([a-z]+)'\]/g;
const APP_ID_RE = /'([a-z0-9]+)'\s*=>\s*(\d+)/g;

describe('GameIdentity.php mirrors the TypeScript catalogue', () => {
  it('matches every pattern and exclusion, in the same order', () => {
    const phpPatterns = Array.from(section('PATTERNS').matchAll(PATTERN_RE)).map((match) => {
      const exclude = match[4] ?? match[5];
      return {
        key: match[1],
        pattern: patternBody(match[2] ?? match[3]),
        exclude: exclude === undefined ? null : patternBody(exclude),
      };
    });

    expect(phpPatterns).toEqual(
      GAME_CATALOG.map((entry) => ({
        key: entry.key,
        pattern: entry.pattern,
        exclude: entry.exclude ?? null,
      }))
    );
  });

  it('matches every label and glyph', () => {
    const phpIdentities = Array.from(section('IDENTITIES').matchAll(IDENTITY_RE)).map((match) => ({
      key: match[1],
      label: match[2],
      glyph: match[3],
    }));

    expect(phpIdentities).toEqual(
      GAME_CATALOG.map((entry) => ({ key: entry.key, label: entry.label, glyph: entry.glyph }))
    );
  });

  it('matches every Steam app id and invents none', () => {
    const phpApps = Array.from(section('STEAM_APP_IDS').matchAll(APP_ID_RE)).map((match) => ({
      key: match[1],
      appId: Number(match[2]),
    }));

    expect(phpApps).toEqual(
      GAME_CATALOG.flatMap((entry) =>
        entry.steamAppId === undefined ? [] : [{ key: entry.key, appId: entry.steamAppId }]
      )
    );
  });
});
