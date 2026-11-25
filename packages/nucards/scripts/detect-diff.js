#!/usr/bin/env node
/**
 * Dry-run a catalogue edit against real server shapes.
 *
 * Detection weighs fields: the egg name and the startup invocation identify a
 * game, while the image, tags and server name only rank candidates, and an
 * entry's `exclude` can veto it when it matches the egg name or startup. A pattern or exclusion edited in good faith
 * can still relabel servers that never mention the game — 1.4.0's bare `redm`
 * turned every Fabric egg RedM because "sharedmem" contains it — so this reads
 * the catalogue at a git revision, reads the working tree, runs both over a
 * fixture of server rows, and prints every server whose detected game changes.
 *
 * The previous catalogue is read from git rather than imported, because a past
 * revision cannot be imported into today's module graph. Both sides go through
 * the same rule the client uses, and exclusions see the same identifying fields.
 * This script reports; `tests/gameCatalog.startups.test.ts` is what
 * keeps the rule honest. It compares catalogue data, not matcher code: a change
 * to the weights themselves is not visible here.
 *
 * Usage:
 *   npm run detect:diff
 *   npm run detect:diff -- --base origin/main
 *   npm run detect:diff -- --fixture /tmp/panel-servers.json
 *
 * A fixture row carries the fields the resolver weighs:
 *   { "name": "...", "egg": "...", "image": "...", "tags": ["..."], "startup": "..." }
 * so a dump from the panel can be passed with --fixture unchanged. Extra keys
 * (such as a note explaining a known false positive) are ignored.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, '..');
const cataloguePath = resolve(packageRoot, 'src/client/gameCatalog.ts');

/** Strong evidence identifies; weak evidence only separates candidates. */
const FIELD_WEIGHTS = { egg: 3, startup: 2, image: 1, tags: 1, name: 1 };
const FIELDS = Object.keys(FIELD_WEIGHTS);

const args = process.argv.slice(2);

/** `--name value` or `--name=value`. */
function option(name) {
  const inline = args.find((arg) => arg.startsWith(`--${name}=`));
  if (inline) return inline.slice(name.length + 3);
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/detect-diff.js [--base <rev>] [--fixture <path>]

  --base     git revision holding the previous catalogue (default: HEAD)
  --fixture  JSON array of server rows (default: fixtures/servers.json)

Prints every server whose detected game differs between the two catalogues.`);
  process.exit(0);
}

const base = option('base') ?? 'HEAD';
const fixtureArg = option('fixture');
const fixturePath = fixtureArg
  ? isAbsolute(fixtureArg)
    ? fixtureArg
    : resolve(process.cwd(), fixtureArg)
  : resolve(packageRoot, 'fixtures/servers.json');

// TypeScript string escapes in the source, undone: `\\b` -> `\b`, `\'` -> `'`.
function unescapePattern(raw) {
  return raw.replace(/\\(['"\\])/g, '$1');
}

/**
 * The catalogue is data in a TypeScript array, so it can be read without being
 * imported: every entry starts at `key: '<key>'` and carries a `pattern:`, with
 * an optional `exclude:` alongside it.
 */
function parseCatalogue(source, label) {
  const markers = [...source.matchAll(/key: '([a-z0-9]+)'/g)];
  const entries = [];
  for (let i = 0; i < markers.length; i += 1) {
    const start = markers[i].index;
    const end = i + 1 < markers.length ? markers[i + 1].index : source.length;
    const match = source
      .slice(start, end)
      .match(
        /pattern:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")(?:\s*,\s*exclude:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"))?/s
      );
    if (!match) continue;
    const exclude = match[3] ?? match[4];
    entries.push({
      key: markers[i][1],
      pattern: unescapePattern(match[1] ?? match[2]),
      exclude: exclude === undefined ? null : unescapePattern(exclude),
    });
  }

  const keys = new Set(entries.map((entry) => entry.key));
  if (entries.length < 5 || keys.size !== entries.length) {
    console.error(
      `${label}: parsed ${entries.length} entries (${keys.size} unique) — did the catalogue shape change?`
    );
    process.exit(1);
  }
  return entries.map((entry) => ({
    ...entry,
    regex: new RegExp(entry.pattern, 'i'),
    excludeRegex: entry.exclude === null ? null : new RegExp(entry.exclude, 'i'),
  }));
}

/** The fields the resolver weighs, folded the way it folds them. */
function fieldsOf(row) {
  const tags = Array.isArray(row.tags) ? row.tags.join(' ') : row.tags;
  const fold = (value) => (value ?? '').replace(/\u2019/g, "'").trim();
  return {
    egg: fold(row.egg),
    startup: fold(row.startup),
    image: fold(row.image),
    tags: fold(tags),
    name: fold(row.name),
  };
}

function detect(entries, fields) {
  const identifying = `${fields.egg} ${fields.startup}`;
  let best = null;
  for (const entry of entries) {
    if (entry.excludeRegex?.test(identifying)) continue;

    let score = 0;
    let strong = false;
    for (const field of FIELDS) {
      if (!fields[field] || !entry.regex.test(fields[field])) continue;
      score += FIELD_WEIGHTS[field];
      if (field === 'egg' || field === 'startup') strong = true;
    }
    if (!strong) continue;
    if (!best || score > best.score) {
      best = { key: entry.key, pattern: entry.pattern, score };
    }
  }
  return best;
}

let baseSource;
try {
  const gitRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim();
  const relativePath = relative(gitRoot, cataloguePath).split(sep).join('/');
  baseSource = execFileSync('git', ['show', `${base}:${relativePath}`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (error) {
  console.error(`Could not read the catalogue at "${base}" from git.`);
  console.error(String(error.stderr ?? error.message).trim());
  process.exit(1);
}

let rows;
try {
  rows = JSON.parse(readFileSync(fixturePath, 'utf8'));
} catch (error) {
  console.error(`Could not read the fixture at ${fixturePath}: ${error.message}`);
  process.exit(1);
}
if (!Array.isArray(rows) || rows.length === 0) {
  console.error(`The fixture at ${fixturePath} must be a non-empty JSON array of server rows.`);
  process.exit(1);
}

const before = parseCatalogue(baseSource, base);
const after = parseCatalogue(readFileSync(cataloguePath, 'utf8'), 'working tree');

const changes = [];
let identified = 0;
for (const row of rows) {
  const fields = fieldsOf(row);
  const previous = detect(before, fields);
  const current = detect(after, fields);
  if (previous || current) identified += 1;
  if ((previous?.key ?? null) !== (current?.key ?? null)) {
    changes.push({ row, previous, current });
  }
}

console.log('NuCards detection dry run\n');
console.log(`  base     ${base} (${before.length} entries)`);
console.log(`  current  working tree (${after.length} entries)`);
console.log(`  fixture  ${relative(process.cwd(), fixturePath) || fixturePath} (${rows.length} servers, ${identified} identified)\n`);

if (changes.length === 0) {
  console.log(`No detected game would change across ${rows.length} fixture servers.`);
  process.exit(0);
}

console.log(`${changes.length} of ${rows.length} servers would change:\n`);
for (const { row, previous, current } of changes) {
  const label = row.name || row.egg || '(unnamed)';
  console.log(`  ${label}`);
  console.log(`    ${previous ? previous.key : '(unidentified)'} -> ${current ? current.key : '(unidentified)'}`);
  if (previous) console.log(`    before   /${previous.pattern}/i (score ${previous.score})`);
  if (current) console.log(`    after    /${current.pattern}/i (score ${current.score})`);
  console.log('');
}

console.log('Review these before npm run package.');
