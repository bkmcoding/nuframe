/**
 * Admin game / Steam-app overrides.
 *
 * One map (`config.game`) keyed by server UUID or egg name, so an administrator
 * can tell NuCards what a server runs when neither the egg nor the server name
 * says it. A value is either a catalogue game key (`factorio`) or a Steam app
 * id (`730`, `steam:730`).
 *
 * Precedence: a server UUID entry wins over an egg-name rule, and an explicit
 * override wins over automatic detection. Both keys are matched
 * case-insensitively. Invalid values are ignored, never guessed.
 */

import { GAME_CATALOG, catalogEntry } from './gameCatalog';

export interface GameOverride {
  /** Catalogue key, when the override names a game. */
  gameKey: string | null;
  /** Steam app id, when the override names one. */
  steamAppId: number | null;
}

const GAME_KEYS = new Set(GAME_CATALOG.map((entry) => entry.key));
const MAX_APP_ID = 99_999_999;

export function isGameKey(value: unknown): value is string {
  return typeof value === 'string' && GAME_KEYS.has(value.trim().toLowerCase());
}

/** `factorio`, `730` or `steam:730` → an override; anything else → null. */
export function parseGameOverride(value: unknown): GameOverride | null {
  if (typeof value !== 'string') return null;

  const raw = value.trim().toLowerCase();
  if (!raw) return null;

  const steam = /^steam:(\d{1,8})$/.exec(raw);
  if (steam) {
    const appId = Number(steam[1]);
    return appId > 0 && appId <= MAX_APP_ID ? { gameKey: null, steamAppId: appId } : null;
  }

  if (/^\d{1,8}$/.test(raw)) {
    const appId = Number(raw);
    return appId > 0 && appId <= MAX_APP_ID ? { gameKey: null, steamAppId: appId } : null;
  }

  return GAME_KEYS.has(raw) ? { gameKey: raw, steamAppId: null } : null;
}

/** Canonical storage form: a game key, a bare app id, or null. */
export function normalizeGameOverrideValue(value: unknown): string | null {
  const override = parseGameOverride(value);
  if (!override) return null;

  return override.gameKey ?? String(override.steamAppId);
}

/** Human label for the admin table. */
export function describeGameOverride(value: unknown): string | null {
  const override = parseGameOverride(value);
  if (!override) return null;

  if (override.gameKey) {
    return catalogEntry(override.gameKey)?.label ?? override.gameKey;
  }

  return `Steam app ${override.steamAppId}`;
}

export function gameKeyOptions(): Array<{ value: string; label: string }> {
  return GAME_CATALOG.map((entry) => ({ value: entry.key, label: entry.label }));
}

function readMap(value: unknown): Record<string, unknown> {
  let parsed = value;

  // The setting is JSON text so the Panel's textarea form can edit it; the
  // panel hands the value over as that same string.
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = null;
    }
  }

  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

/**
 * Resolve the override for one server: UUID entry first, then an egg-name rule.
 * Returns null when nothing applies, so detection runs unchanged.
 */
export function resolveGameOverride(
  config: unknown,
  uuid?: string | null,
  eggName?: string | null
): GameOverride | null {
  const map = readMap((config as { game?: unknown } | null)?.game);

  const lookup = new Map<string, unknown>();
  for (const [key, value] of Object.entries(map)) {
    const normalised = key.trim().toLowerCase();
    if (normalised) lookup.set(normalised, value);
  }

  for (const candidate of [uuid, eggName]) {
    if (typeof candidate !== 'string') continue;

    const key = candidate.trim().toLowerCase();
    if (key === '' || !lookup.has(key)) continue;

    // The first matching key wins, even when its value is unusable: a broken
    // entry must not fall through to a different rule.
    return parseGameOverride(lookup.get(key));
  }

  return null;
}
