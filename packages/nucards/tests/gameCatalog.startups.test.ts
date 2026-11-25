import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GAME_CATALOG } from '../src/client/gameCatalog';
import { resolveEggIdentity } from '../src/client/theme';

/**
 * Detection sees a single haystack built from egg name, image, tags and startup,
 * so an alternative that matches inside a longer word hands the server someone
 * else's game. `redm` matched the "sha-redm-em" in `-XX:+PerfDisableSharedMem`
 * on every Fabric and Paper boot. The same class would have `ark` match
 * "parkervcp", `eco` match "decompress" and `rust` match "trusted", which is why
 * those are boundary-anchored. Each row is the image and startup line of a real
 * egg, so a new pattern meets the words it will actually see on a panel.
 *
 * The rows live in fixtures/startup-corpus.json because the PHP resolver runs
 * the same file (scripts/run-game-identity-fixtures.php): one corpus, two
 * engines, so a pattern cannot pass here and disagree on a live panel.
 */
interface StartupCase {
  label: string;
  egg: string;
  image: string;
  startup: string;
  key: string | null;
}

const here = dirname(fileURLToPath(import.meta.url));
const STARTUPS: StartupCase[] = JSON.parse(
  readFileSync(resolve(here, '../fixtures/startup-corpus.json'), 'utf8')
);

describe('realistic egg startup and image strings', () => {
  it('covers every catalogue key', () => {
    const covered = new Set(STARTUPS.map((row) => row.key));
    for (const entry of GAME_CATALOG) expect(covered).toContain(entry.key);
  });

  it.each(STARTUPS)('$label → $key', ({ egg, image, startup, key }) => {
    expect(resolveEggIdentity(egg, image, undefined, startup).gameKey).toBe(key);
  });
});
