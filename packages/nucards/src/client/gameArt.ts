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
 */

export type ArtSource = 'preset' | 'steam' | 'modrinth' | 'curseforge';

export const ART_SOURCES: readonly ArtSource[] = ['preset', 'steam', 'modrinth', 'curseforge'];

/**
 * Egg, image, tag and startup text → stable game key. Order matters: first
 * match wins. Minecraft is last because `yolks:java` is a generic Java image:
 * a SteamCMD server whose image is Java-based must not be swallowed by it when
 * its tag or invocation names the actual game.
 */
const GAME_PATTERNS: ReadonlyArray<{ key: string; match: RegExp }> = [
  { key: 'rust', match: /\brust\b|rustdedicated|rust-linux|rust-staging/i },
  { key: 'ark', match: /\bark\b|survival evolved|shootergameserver/i },
  { key: 'valheim', match: /valheim/i },
  { key: 'palworld', match: /palworld|palserver/i },
  { key: '7dtd', match: /7 days to die|7dtd|sdtd|7daystodie/i },
  { key: 'terraria', match: /terraria|tmodloader|terrariaserver/i },
  { key: 'gmod', match: /garry'?s mod|gmod|garrysmod/i },
  { key: 'zomboid', match: /zomboid|projectzomboid/i },
  { key: 'dayz', match: /\bdayz\b|dayzserver/i },
  { key: 'satisfactory', match: /satisfactory|factoryserver/i },
  { key: 'squad', match: /\bsquad\b|squadgameserver/i },
  { key: 'cs2', match: /counter[- ]strike|cs2|csgo/i },
  { key: 'conan', match: /conan exiles|conansandbox/i },
  { key: 'forest', match: /the forest|sons of the forest|theforest/i },
  { key: 'vrising', match: /v rising|vrising/i },
  // Java yolks / games:minecraft cover vanilla eggs with generic names. Keep
  // this last so a more specific SteamCMD game wins on a shared Java image.
  {
    key: 'minecraft',
    match: /paper|spigot|bukkit|purpur|fabric|forge|quilt|neoforge|bungee|velocity|minecraft|vanilla|yolks:java|games:minecraft/i,
  },
];

export function matchGameKey(eggName?: string, dockerImage?: string, extra?: string): string | null {
  const haystack = [eggName, dockerImage, extra].filter(Boolean).join(' ');
  if (!haystack.trim()) return null;
  for (const pattern of GAME_PATTERNS) {
    if (pattern.match.test(haystack)) return pattern.key;
  }
  return null;
}

/** Steam app ids. Short list on purpose: only titles that exist on Steam. */
const STEAM_APP_IDS: Readonly<Record<string, number>> = {
  rust: 252490,
  ark: 346110,
  valheim: 892970,
  palworld: 1623730,
  '7dtd': 251570,
  terraria: 105600,
  gmod: 4000,
  zomboid: 108600,
  dayz: 221100,
  satisfactory: 526870,
  squad: 393380,
  cs2: 730,
  conan: 440900,
  forest: 242760,
  vrising: 1604030,
};

export function steamAppId(gameKey: string | null): number | null {
  if (!gameKey) return null;
  return STEAM_APP_IDS[gameKey] ?? null;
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

/** Games with no Steam presence (Minecraft, Node, Python, unknown). */
export function hasSteamArt(gameKey: string | null): boolean {
  return steamAppId(gameKey) !== null;
}
