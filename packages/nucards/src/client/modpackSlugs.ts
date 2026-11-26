/**
 * Bundled modpack → Modrinth mapping.
 *
 * Each entry carries BOTH the project's stable id and its readable slug,
 * because Modrinth documents that slugs can change at any time while ids are
 * constant. Lookups use the id first and fall back to the slug, so a rename
 * degrades to one extra request instead of silently losing the artwork.
 *
 * Every entry is proved by `npm run verify:modpack-slugs`, which resolves the
 * id (falling back to the slug), checks the project still has an icon, and
 * warns when a slug no longer points at the same project.
 *
 * ORDER MATTERS: first match wins, so loader variants and specific names sit
 * above the generic ones (`Cobblemon Delta` before `Cobblemon`, `Better MC
 * FABRIC` before `Better MC`).
 *
 * CurseForge-only packs (ATM9, ATM10, Vault Hunters, RLCraft) are absent on
 * purpose; they go through `[modpack: …]` or `config.modpack[uuid]`.
 */

import type { ModpackRef } from './modpackTypes';

export type { ModpackRef } from './modpackTypes';

export interface ModpackEntry {
  /** Matched against egg name and docker image. */
  match: RegExp;
  /** Stable Modrinth project id. */
  id: string;
  /** Human-readable slug, used as the fallback when the id lookup fails. */
  slug: string;
}

export const MODPACK_ENTRIES: readonly ModpackEntry[] = [
  // --- Cobblemon family ---
  { match: /cobblemon[^a-z]*(delta)/i, id: 'C9FChyZ3', slug: 'cobblemondelta' },
  { match: /cobbleverse/i, id: 'Jkb29YJU', slug: 'cobbleverse' },
  { match: /cobblemon.*(neo|neoforge)|(neo|neoforge).*cobblemon/i, id: 'mHMxXbIu', slug: 'cobblemon-neoforge' },
  { match: /cobblemon/i, id: '5FFgwNNP', slug: 'cobblemon-fabric' },

  // --- Better MC (BMC2 fabric / BMC4 forge) ---
  { match: /better ?mc.*(fabric|bmc2)/i, id: 'shFhR8Vx', slug: 'better-mc-fabric-bmc2' },
  { match: /better ?mc/i, id: '4BV47HRn', slug: 'better-mc-forge-bmc4' },

  // --- Kitchen-sink / adventure packs on Modrinth ---
  { match: /prominence/i, id: 'EGs3lC8D', slug: 'prominence-2-fabric' },
  { match: /pixelmon/i, id: 'vwgtbO0y', slug: 'the-pixelmon-modpack' },
  { match: /pokemon elysium/i, id: 'fgUCZ5nU', slug: 'pokemon-elysium' },

  // --- Optimisation / vanilla-plus ---
  { match: /fabulously optimized/i, id: '1KVo5zza', slug: 'fabulously-optimized' },
  { match: /vanilla perfected/i, id: '1ocGzRHv', slug: 'vanilla-perfected' },
  { match: /sodium ?plus/i, id: 'ch7UHY2J', slug: 'sodiumplus' },

  // --- Building / exploration / other ---
  { match: /create ?\+|create plus/i, id: 't1tOiUHZ', slug: 'create_plus' },
  { match: /skyblock enhanced/i, id: 'e0oMrxjp', slug: 'skyblock-enhanced' },
];

export function matchModpack(eggName?: string, dockerImage?: string): ModpackRef | null {
  const haystack = `${eggName ?? ''} ${dockerImage ?? ''}`;
  if (!haystack.trim()) return null;
  for (const entry of MODPACK_ENTRIES) {
    if (entry.match.test(haystack)) {
      return { provider: 'modrinth', id: entry.id, slug: entry.slug };
    }
  }
  return null;
}
