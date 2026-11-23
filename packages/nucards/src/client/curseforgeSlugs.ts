/**
 * Bundled CurseForge → pack mapping.
 *
 * CurseForge search is fuzzy and ranks by downloads, so a broad query like
 * "All the Mods 9" can put ATM10, ATM9 Sky and ATM9 Expert in the same result
 * set. Every entry here carries the numeric project id (stable) and the slug
 * (readable), and the match runs before the search fallback.
 *
 * IDs were resolved through CurseForge's project lookup by slug. Keep this
 * list to packs whose egg names are distinctive; a wrong tile is worse than
 * no tile, and unknown packs still go through the conservative search.
 *
 * ORDER MATTERS: first match wins, so variants sit above their family.
 */

import type { ModpackRef } from './modpackTypes';

export interface CurseForgeEntry {
  /** Matched against egg name and docker image. */
  match: RegExp;
  /** Stable CurseForge project id. */
  id: string;
  /** Readable project slug, used as the fallback key. */
  slug: string;
}

export const CURSEFORGE_ENTRIES: readonly CurseForgeEntry[] = [
  // --- All the Mods family ---
  { match: /all the mods 9.*(no[\s_-]*frills)|\batm9[\s_-]*no[\s_-]*frills\b/i, id: '959010', slug: 'all-the-mods-9-no-frills' },
  { match: /all the mods 9.*(expert)|\batm9[\s_-]*(e|expert)\b/i, id: '1769568', slug: 'all-the-mods-9-expert' },
  { match: /all the mods 9.*(sky|atm9sky)|\batm9[\s_-]*sky\b/i, id: '967745', slug: 'all-the-mods-9-sky' },
  { match: /\batm9\b|all the mods 9/i, id: '715572', slug: 'all-the-mods-9' },
  { match: /all the mods 10.*(sky|atm10sky)|\batm10[\s_-]*sky\b/i, id: '1298402', slug: 'all-the-mods-10-sky' },
  { match: /\batm10\b|all the mods 10/i, id: '925200', slug: 'all-the-mods-10' },
  { match: /\batm11\b|all the mods 11/i, id: '1148445', slug: 'all-the-mods-11' },
  { match: /\batm8\b|all the mods 8/i, id: '520914', slug: 'all-the-mods-8' },
  { match: /\batm6\b|all the mods 6/i, id: '381671', slug: 'all-the-mods-6' },

  // --- Vault Hunters family ---
  { match: /vault hunters[\s_-]*(3(?:rd)?|third|iii)\b|\bvh3\b/i, id: '711537', slug: 'vault-hunters-1-18-2' },
  { match: /vault hunters[\s_-]*(2(?:nd)?|second|ii)\b|\bvh2\b/i, id: '458201', slug: 'vault-hunters-official-modpack' },

  // --- RLCraft family ---
  { match: /rlcraft.*dregora/i, id: '1003933', slug: 'rlcraft-dregora' },
  { match: /rlcraft/i, id: '285109', slug: 'rlcraft' },

  // --- Adventure / kitchen-sink ---
  { match: /dawn ?craft/i, id: '829758', slug: 'dawn-craft' },
  { match: /better ?mc.*(fabric|bmc2)/i, id: '873389', slug: 'better-mc-fabric-bmc2' },
  { match: /better ?mc.*(neo|bmc5)/i, id: '462042', slug: 'better-mc-neoforge-bmc5' },
  { match: /better ?mc/i, id: '876781', slug: 'better-mc-forge-bmc4' },
  { match: /pixelmon/i, id: '389615', slug: 'the-pixelmon-modpack' },
  { match: /create.*astral/i, id: '681792', slug: 'create-astral' },
  { match: /create.*above and beyond|create.*aab/i, id: '542763', slug: 'create-above-and-beyond' },
  { match: /create.*arcane engineering/i, id: '662191', slug: 'create-arcane-engineering' },
  { match: /skyfactory ?4/i, id: '296062', slug: 'skyfactory-4' },
  { match: /sevtech/i, id: '268208', slug: 'sevtech-ages' },
  { match: /meatball ?craft/i, id: '411966', slug: 'meatballcraft' },
  { match: /greedy ?craft/i, id: '440559', slug: 'greedycraft' },
  { match: /ftb.*skies/i, id: '1091252', slug: 'ftb-skies' },
  { match: /ftb.*stone ?block ?3/i, id: '1091305', slug: 'ftb-stoneblock-3' },
];

export function matchCurseForge(eggName?: string, dockerImage?: string): ModpackRef | null {
  const haystack = `${eggName ?? ''} ${dockerImage ?? ''}`;
  if (!haystack.trim()) return null;

  for (const entry of CURSEFORGE_ENTRIES) {
    if (entry.match.test(haystack)) {
      return { provider: 'curseforge', id: entry.id, slug: entry.slug };
    }
  }

  return null;
}
