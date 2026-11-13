#!/usr/bin/env node
/**
 * Verify the bundled Modrinth modpack map.
 *
 * Modrinth documents that slugs can change at any moment while project ids are
 * constant, so each entry stores both and this script checks them in that
 * order:
 *
 *   1. resolve by id            -> the entry is valid
 *   2. id fails, slug resolves  -> warning: refresh the id
 *   3. slug now points elsewhere-> warning: the bundled slug is stale
 *   4. both fail / no icon      -> failure, exits 1
 *
 * Warnings do not fail the build, because a stale slug still resolves through
 * the id at runtime. They do print what to change.
 *
 * Run: npm run verify:modpack-slugs --workspace @nupanel/nucards
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = resolve(here, '../src/client/modpackSlugs.ts');
const source = readFileSync(sourcePath, 'utf8');

const entries = [...source.matchAll(/id:\s*'([^']+)'\s*,\s*slug:\s*'([^']+)'/g)].map((match) => ({
  id: match[1],
  slug: match[2],
}));

if (entries.length === 0) {
  console.error('No id/slug pairs found in modpackSlugs.ts — did the shape change?');
  process.exit(1);
}

const HEADERS = {
  // Modrinth requires an identifying user agent; a build-time Node script can
  // send one, unlike the browser bundle.
  'User-Agent': 'nupanel-nucards-map-check/1.1 (github.com/bkmcoding)',
  Accept: 'application/json',
};

async function project(key) {
  try {
    const response = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(key)}`, {
      headers: HEADERS,
    });
    if (!response.ok) return { ok: false, status: response.status, data: null };
    return { ok: true, status: response.status, data: await response.json() };
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }
}

function hasIcon(data) {
  return Boolean(data?.raw_icon_url || data?.icon_url);
}

const seen = new Map();
let failures = 0;
let warnings = 0;

for (const entry of entries) {
  if (seen.has(entry.id)) {
    console.error(`✗ duplicate id ${entry.id} (${entry.slug} and ${seen.get(entry.id)})`);
    failures += 1;
    continue;
  }
  seen.set(entry.id, entry.slug);

  const byId = await project(entry.id);

  if (byId.ok && hasIcon(byId.data)) {
    // The id is authoritative — now check whether the readable slug still agrees.
    const bySlug = await project(entry.slug);
    if (!bySlug.ok) {
      console.warn(`! ${entry.slug} (id ${entry.id} ok) — slug no longer resolves (HTTP ${bySlug.status}); runtime is unaffected, update the map`);
      warnings += 1;
    } else if (bySlug.data.id !== entry.id) {
      console.warn(`! ${entry.slug} (id ${entry.id} ok) — slug now points at ${bySlug.data.id} "${bySlug.data.title}"; update the map`);
      warnings += 1;
    } else {
      console.log(`✓ ${entry.slug} [${entry.id}] -> ${byId.data.title ?? '(untitled)'}`);
    }
    continue;
  }

  if (byId.ok && !hasIcon(byId.data)) {
    console.error(`✗ ${entry.slug} [${entry.id}] -> resolved but has no icon`);
    failures += 1;
    continue;
  }

  // Id lookup failed: the slug is the only remaining proof.
  const bySlug = await project(entry.slug);
  if (bySlug.ok && hasIcon(bySlug.data)) {
    console.warn(`! ${entry.slug} [${entry.id}] — id failed (HTTP ${byId.status}), slug resolves to ${bySlug.data.id}; refresh the id in the map`);
    warnings += 1;
    continue;
  }

  console.error(`✗ ${entry.slug} [${entry.id}] -> id ${byId.status}, slug ${bySlug.status}`);
  failures += 1;
}

if (failures > 0) {
  console.error(`\n${failures}/${entries.length} bundled modpack entr${failures === 1 ? 'y' : 'ies'} failed verification.`);
  process.exit(1);
}

console.log(
  `\nAll ${entries.length} bundled modpack entr${entries.length === 1 ? 'y' : 'ies'} verified` +
    (warnings ? ` (${warnings} warning${warnings === 1 ? '' : 's'}).` : '.')
);
