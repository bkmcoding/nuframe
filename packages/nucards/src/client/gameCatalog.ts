/**
 * One canonical game catalogue.
 *
 * The card identity, the seeded covers and the shared visual bridge all read
 * this table, so a game key, its label, glyph, cover palette and Steam app id
 * cannot drift apart. The PHP resolver mirrors the match patterns, labels,
 * glyphs and app ids in `server/Visuals/GameIdentity.php`;
 * `tests/gameCatalog.parity.test.ts` fails when the two copies differ.
 *
 * Detection weighs fields instead of trusting one. The egg name and the
 * startup invocation (which holds the executable) are strong evidence; the
 * Docker image, tags and server name only rank candidates, so `yolks:java`
 * cannot turn every Java egg into Minecraft on its own. The highest score
 * wins, ties break on catalogue order, and Minecraft (with Bedrock just ahead
 * of it) is last so a SteamCMD game on a shared Java image still wins.
 *
 * An entry may carry `exclude`, a regex source that vetoes it when it matches
 * the whole haystack. Minecraft uses it for near-misses that would otherwise
 * read as Minecraft: Forgejo ("forge") and Vanilla WoW ("vanilla").
 *
 * Short or ambiguous alternatives must be boundary-anchored (`\bredm\b`, not
 * `redm`), because they are matched against free-form text. A bare `redm`
 * matched the "sha-redm-em" inside Java's `-XX:+PerfDisableSharedMem` and
 * labelled every Fabric egg RedM. Long, distinctive alternatives can stay
 * unanchored so they still match their own executable names
 * (`bedrock_server`), where an anchor would fail on the underscore. Copy any
 * pattern change into `server/Visuals/GameIdentity.php` as well; the parity
 * test fails otherwise.
 *
 * Every entry is matched against the egg name, Docker image, egg tags, startup
 * invocation and server name. Steam ids are only listed for titles that have a
 * Steam store page; games without one (Minecraft, Bedrock, FiveM, RedM, Vintage
 * Story) use our own generated cover instead of a third-party image.
 */

export type GlyphKey = 'gamepad' | 'flame' | 'boxes' | 'leaf' | 'sparkles' | 'server';

export type BackgroundPreset = 'wash' | 'grid' | 'weave' | 'glow' | 'none';

export type CoverFamily = 'orbits' | 'terrain' | 'blocks' | 'threads';

export interface GameCatalogEntry {
  key: string;
  label: string;
  glyph: GlyphKey;
  preset: BackgroundPreset;
  /** Case-insensitive regex source, without delimiters. */
  pattern: string;
  /** Case-insensitive regex source that vetoes this entry when it matches. */
  exclude?: string;
  /** Seeded-cover palette. */
  hue: number;
  saturation: number;
  lightness: number;
  families: readonly CoverFamily[];
  /** Omitted when the title has no Steam store page. */
  steamAppId?: number;
}

export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    key: 'rust',
    label: 'Rust',
    glyph: 'flame',
    preset: 'glow',
    pattern: '\\brust\\b|rustdedicated|rust-linux|rust-staging|rustserver',
    hue: 24,
    saturation: 42,
    lightness: 66,
    families: ['orbits', 'threads'],
    steamAppId: 252490,
  },
  {
    key: 'ark',
    label: 'ARK',
    glyph: 'boxes',
    preset: 'weave',
    pattern: '\\bark\\b|survival evolved|shootergameserver',
    hue: 198,
    saturation: 38,
    lightness: 68,
    families: ['terrain', 'orbits'],
    steamAppId: 346110,
  },
  {
    key: 'valheim',
    label: 'Valheim',
    glyph: 'leaf',
    preset: 'weave',
    pattern: 'valheim',
    hue: 264,
    saturation: 34,
    lightness: 72,
    families: ['terrain', 'threads'],
    steamAppId: 892970,
  },
  {
    key: 'palworld',
    label: 'Palworld',
    glyph: 'sparkles',
    preset: 'wash',
    pattern: 'palworld|palserver',
    hue: 202,
    saturation: 38,
    lightness: 70,
    families: ['blocks', 'orbits'],
    steamAppId: 1623730,
  },
  {
    key: '7dtd',
    label: '7 Days to Die',
    glyph: 'boxes',
    preset: 'weave',
    pattern: '7 days to die|7dtd|sdtd|7daystodie|7-days-to-die',
    hue: 14,
    saturation: 36,
    lightness: 64,
    families: ['terrain', 'blocks'],
    steamAppId: 251570,
  },
  {
    key: 'terraria',
    label: 'Terraria',
    glyph: 'sparkles',
    preset: 'grid',
    pattern: 'terraria|tmodloader|terrariaserver',
    hue: 96,
    saturation: 32,
    lightness: 66,
    families: ['blocks', 'terrain'],
    steamAppId: 105600,
  },
  {
    key: 'gmod',
    label: 'Garry’s Mod',
    glyph: 'gamepad',
    preset: 'wash',
    pattern: "garry'?s mod|gmod|garrysmod",
    hue: 34,
    saturation: 30,
    lightness: 62,
    families: ['blocks', 'threads'],
    steamAppId: 4000,
  },
  {
    key: 'zomboid',
    label: 'Project Zomboid',
    glyph: 'boxes',
    preset: 'weave',
    pattern: 'zomboid|projectzomboid',
    hue: 60,
    saturation: 28,
    lightness: 60,
    families: ['terrain', 'threads'],
    steamAppId: 108600,
  },
  {
    key: 'dayz',
    label: 'DayZ',
    glyph: 'boxes',
    preset: 'glow',
    pattern: '\\bdayz\\b|dayzserver|dayz-linux',
    hue: 186,
    saturation: 30,
    lightness: 62,
    families: ['terrain', 'orbits'],
    steamAppId: 221100,
  },
  {
    key: 'satisfactory',
    label: 'Satisfactory',
    glyph: 'boxes',
    preset: 'grid',
    pattern: 'satisfactory|factoryserver',
    hue: 158,
    saturation: 36,
    lightness: 66,
    families: ['blocks', 'terrain'],
    steamAppId: 526870,
  },
  {
    key: 'squad',
    label: 'Squad',
    glyph: 'gamepad',
    preset: 'weave',
    pattern: '\\bsquad\\b|squadgameserver',
    hue: 88,
    saturation: 26,
    lightness: 58,
    families: ['terrain', 'threads'],
    steamAppId: 393380,
  },
  {
    key: 'cs2',
    label: 'Counter-Strike 2',
    glyph: 'gamepad',
    preset: 'glow',
    pattern: 'counter[- ]strike|counterstrike|csgo|cs2',
    hue: 40,
    saturation: 34,
    lightness: 64,
    families: ['threads', 'blocks'],
    steamAppId: 730,
  },
  {
    key: 'conan',
    label: 'Conan Exiles',
    glyph: 'boxes',
    preset: 'weave',
    pattern: 'conan exiles|conansandbox',
    hue: 26,
    saturation: 34,
    lightness: 62,
    families: ['terrain', 'blocks'],
    steamAppId: 440900,
  },
  {
    key: 'forest',
    label: 'The Forest',
    glyph: 'leaf',
    preset: 'weave',
    pattern: 'the forest|sons of the forest|theforest|sonsoftheforest',
    hue: 112,
    saturation: 32,
    lightness: 66,
    families: ['terrain', 'blocks'],
    steamAppId: 242760,
  },
  {
    key: 'vrising',
    label: 'V Rising',
    glyph: 'sparkles',
    preset: 'glow',
    pattern: '\\bv rising\\b|vrising',
    hue: 300,
    saturation: 32,
    lightness: 68,
    families: ['blocks', 'threads'],
    steamAppId: 1604030,
  },
  {
    key: 'tf2',
    label: 'Team Fortress 2',
    glyph: 'gamepad',
    preset: 'wash',
    pattern: 'team fortress|tf2',
    hue: 18,
    saturation: 30,
    lightness: 62,
    families: ['threads', 'blocks'],
    steamAppId: 440,
  },
  {
    key: 'l4d2',
    label: 'Left 4 Dead 2',
    glyph: 'flame',
    preset: 'glow',
    pattern: 'left 4 dead|l4d2',
    hue: 356,
    saturation: 34,
    lightness: 60,
    families: ['threads', 'terrain'],
    steamAppId: 550,
  },
  {
    key: 'unturned',
    label: 'Unturned',
    glyph: 'boxes',
    preset: 'grid',
    pattern: 'unturned',
    hue: 72,
    saturation: 30,
    lightness: 64,
    families: ['blocks', 'terrain'],
    steamAppId: 304930,
  },
  {
    key: 'arma3',
    label: 'Arma 3',
    glyph: 'boxes',
    preset: 'weave',
    pattern: 'arma 3|arma3|arma iii',
    hue: 96,
    saturation: 24,
    lightness: 58,
    families: ['terrain', 'orbits'],
    steamAppId: 107410,
  },
  {
    key: 'spaceengineers',
    label: 'Space Engineers',
    glyph: 'boxes',
    preset: 'glow',
    pattern: 'space engineers|spaceengineers',
    hue: 210,
    saturation: 32,
    lightness: 66,
    families: ['orbits', 'blocks'],
    steamAppId: 244850,
  },
  {
    key: 'barotrauma',
    label: 'Barotrauma',
    glyph: 'boxes',
    preset: 'weave',
    pattern: 'barotrauma',
    hue: 194,
    saturation: 34,
    lightness: 64,
    families: ['terrain', 'threads'],
    steamAppId: 602960,
  },
  {
    key: 'factorio',
    label: 'Factorio',
    glyph: 'boxes',
    preset: 'grid',
    pattern: 'factorio',
    hue: 32,
    saturation: 34,
    lightness: 66,
    families: ['blocks', 'terrain'],
    steamAppId: 427520,
  },
  {
    key: 'rimworld',
    label: 'RimWorld',
    glyph: 'sparkles',
    preset: 'wash',
    pattern: 'rimworld',
    hue: 44,
    saturation: 30,
    lightness: 64,
    families: ['blocks', 'terrain'],
    steamAppId: 294100,
  },
  {
    key: 'dst',
    label: 'Don’t Starve Together',
    glyph: 'leaf',
    preset: 'weave',
    pattern: "don'?t starve|dontstarve|\\bdst\\b",
    hue: 48,
    saturation: 32,
    lightness: 64,
    families: ['terrain', 'threads'],
    steamAppId: 322330,
  },
  {
    key: 'starbound',
    label: 'Starbound',
    glyph: 'sparkles',
    preset: 'glow',
    pattern: 'starbound',
    hue: 282,
    saturation: 34,
    lightness: 70,
    families: ['orbits', 'blocks'],
    steamAppId: 211820,
  },
  {
    key: 'astroneer',
    label: 'Astroneer',
    glyph: 'sparkles',
    preset: 'glow',
    pattern: 'astroneer',
    hue: 188,
    saturation: 36,
    lightness: 70,
    families: ['orbits', 'blocks'],
    steamAppId: 361420,
  },
  {
    key: 'nomanssky',
    label: 'No Man’s Sky',
    glyph: 'sparkles',
    preset: 'glow',
    pattern: "no man'?s sky|nomanssky|\\bnms\\b",
    hue: 306,
    saturation: 30,
    lightness: 68,
    families: ['orbits', 'threads'],
    steamAppId: 275850,
  },
  {
    key: 'enshrouded',
    label: 'Enshrouded',
    glyph: 'leaf',
    preset: 'weave',
    pattern: 'enshrouded',
    hue: 138,
    saturation: 30,
    lightness: 64,
    families: ['terrain', 'threads'],
    steamAppId: 1203620,
  },
  {
    key: 'grounded',
    label: 'Grounded',
    glyph: 'leaf',
    preset: 'grid',
    pattern: 'grounded',
    hue: 92,
    saturation: 32,
    lightness: 66,
    families: ['blocks', 'terrain'],
    steamAppId: 962130,
  },
  {
    key: 'icarus',
    label: 'Icarus',
    glyph: 'leaf',
    preset: 'weave',
    pattern: 'icarus',
    hue: 204,
    saturation: 28,
    lightness: 62,
    families: ['terrain', 'orbits'],
    steamAppId: 1149460,
  },
  {
    key: 'eco',
    label: 'Eco',
    glyph: 'leaf',
    preset: 'grid',
    pattern: '\\beco\\b|ecoserver',
    hue: 128,
    saturation: 28,
    lightness: 62,
    families: ['blocks', 'terrain'],
    steamAppId: 382310,
  },
  {
    key: 'stationeers',
    label: 'Stationeers',
    glyph: 'boxes',
    preset: 'glow',
    pattern: 'stationeers',
    hue: 200,
    saturation: 26,
    lightness: 62,
    families: ['blocks', 'orbits'],
    steamAppId: 544550,
  },
  {
    key: 'corekeeper',
    label: 'Core Keeper',
    glyph: 'boxes',
    preset: 'grid',
    pattern: 'core keeper|corekeeper',
    hue: 148,
    saturation: 30,
    lightness: 64,
    families: ['blocks', 'terrain'],
    steamAppId: 1621690,
  },
  {
    key: 'vintagestory',
    label: 'Vintage Story',
    glyph: 'boxes',
    preset: 'weave',
    pattern: 'vintage story|vintagestory',
    hue: 56,
    saturation: 30,
    lightness: 62,
    families: ['blocks', 'terrain'],
  },
  {
    key: 'fivem',
    label: 'FiveM',
    glyph: 'gamepad',
    preset: 'glow',
    pattern: '\\bfivem\\b|five m|txadmin',
    hue: 12,
    saturation: 30,
    lightness: 62,
    families: ['threads', 'blocks'],
  },
  {
    key: 'redm',
    label: 'RedM',
    glyph: 'flame',
    preset: 'glow',
    pattern: '\\bredm\\b|red dead',
    hue: 6,
    saturation: 28,
    lightness: 58,
    families: ['threads', 'terrain'],
  },
  {
    key: 'bedrock',
    label: 'Minecraft Bedrock',
    glyph: 'gamepad',
    preset: 'grid',
    pattern: 'bedrock|pocketmine|nukkit|geyser',
    hue: 188,
    saturation: 32,
    lightness: 66,
    families: ['blocks', 'terrain'],
  },
  {
    key: 'minecraft',
    label: 'Minecraft',
    glyph: 'gamepad',
    preset: 'grid',
    pattern:
      'paper|spigot|bukkit|purpur|fabric|forge|quilt|neoforge|bungee|velocity|minecraft|vanilla|yolks:java|games:minecraft|pufferfish|itzg',
    exclude: 'forgejo|gitea|vanilla wow',
    hue: 108,
    saturation: 34,
    lightness: 68,
    families: ['blocks', 'blocks', 'orbits'],
  },
];

/** Neutral palette and compositions for an unidentified server. */
export const GENERIC_COVER = {
  hue: 264,
  saturation: 18,
  lightness: 70,
  families: ['threads', 'terrain', 'blocks', 'orbits'] as readonly CoverFamily[],
};

const ENTRIES_BY_KEY = new Map(GAME_CATALOG.map((entry) => [entry.key, entry]));

export function catalogEntry(key: string | null | undefined): GameCatalogEntry | undefined {
  return key ? ENTRIES_BY_KEY.get(key) : undefined;
}

/** The fields detection weighs; only `egg` and `startup` may identify a game. */
export interface CatalogueFields {
  egg?: string;
  image?: string;
  tags?: string;
  startup?: string;
  name?: string;
}

export interface CatalogueMatch {
  key: string;
  pattern: string;
  score: number;
}

/** Strong evidence identifies; weak evidence only separates candidates. */
const FIELD_WEIGHTS = { egg: 3, startup: 2, image: 1, tags: 1, name: 1 } as const;
type FieldName = keyof typeof FIELD_WEIGHTS;
const FIELD_ORDER: readonly FieldName[] = ['egg', 'startup', 'image', 'tags', 'name'];

// Egg names are typed by humans: "Garry’s Mod" carries U+2019 while the
// patterns spell an ASCII apostrophe.
function normalizeField(value: string | undefined): string {
  return (value ?? '').replace(/\u2019/g, "'").trim();
}

const MATCHERS = GAME_CATALOG.map((entry) => ({
  key: entry.key,
  pattern: entry.pattern,
  match: new RegExp(entry.pattern, 'i'),
  exclude: entry.exclude ? new RegExp(entry.exclude, 'i') : null,
}));

/**
 * Highest score wins; a tie keeps the earlier catalogue entry. An entry is only
 * a candidate when the egg name or startup matches, so an image or a tag alone
 * never identifies a game.
 */
export function matchCatalogGameEntry(fields: CatalogueFields): CatalogueMatch | null {
  const values: Record<FieldName, string> = {
    egg: normalizeField(fields.egg),
    image: normalizeField(fields.image),
    tags: normalizeField(fields.tags),
    startup: normalizeField(fields.startup),
    name: normalizeField(fields.name),
  };

  const haystack = FIELD_ORDER.map((field) => values[field])
    .filter(Boolean)
    .join(' ');
  if (!haystack) return null;

  let best: CatalogueMatch | null = null;
  for (const entry of MATCHERS) {
    if (entry.exclude?.test(haystack)) continue;

    let score = 0;
    let strong = false;
    for (const field of FIELD_ORDER) {
      if (!values[field] || !entry.match.test(values[field])) continue;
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

/** The winning key, or null when nothing matched strong evidence. */
export function matchCatalogGameKey(fields: CatalogueFields): string | null {
  return matchCatalogGameEntry(fields)?.key ?? null;
}
