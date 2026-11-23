/**
 * Game artwork sources.
 *
 * Deliberately data-only and dependency-free: the panel has no backend for
 * extensions and `ExtensionConfig` is serialised into the browser, so anything
 * requiring an API key (SteamGridDB et al.) is unusable — the key would be
 * visible to every panel user. What is left is URL references:
 *   1. an admin-configured URL per server or per game
 *   2. the Steam CDN, which needs no key (probed: 200, image/jpeg,
 *      access-control-allow-origin: *, 16.5 kB, 7-day cache)
 *   3. a seeded per-server cover generated locally (data URI, cannot fail)
 *
 * Steam only publishes wide key art (a 460×215 header and a wordmark logo), so
 * it can never fill the 34px identity tile: that icon comes from our own game
 * catalogue. Titles without a Steam page — Minecraft, Bedrock, FiveM, RedM,
 * Vintage Story — fall through to the seeded cover.
 */

import { catalogEntry, matchCatalogGameKey } from './gameCatalog';

export type ArtSource = 'preset' | 'steam' | 'modrinth';

export const ART_SOURCES: readonly ArtSource[] = ['preset', 'steam', 'modrinth'];

/**
 * Egg, image, tag, startup and name text → stable game key, using the one
 * catalogue in `gameCatalog.ts`.
 */
export function matchGameKey(eggName?: string, dockerImage?: string, extra?: string): string | null {
  return matchCatalogGameKey([eggName, dockerImage, extra].filter(Boolean).join(' '));
}

export function steamAppId(gameKey: string | null): number | null {
  if (!gameKey) return null;
  return catalogEntry(gameKey)?.steamAppId ?? null;
}

/**
 * Current Steam asset host. The legacy `cdn.cloudflare.steamstatic.com/steam/apps/…`
 * path still resolves and is used as the second candidate so a host rename is a
 * fallback rather than an outage.
 */
export function steamHeaderUrls(appId: number): string[] {
  return [
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`,
  ];
}

/** Games with no Steam presence (Minecraft, Bedrock, FiveM, unknown). */
export function hasSteamArt(gameKey: string | null): boolean {
  return steamAppId(gameKey) !== null;
}
