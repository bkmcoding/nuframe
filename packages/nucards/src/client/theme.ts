/**
 * NuCards theme layer.
 *
 * Contract with the NuFrame theme (see
 * docs/superpowers/specs/2026-11-13-nuframe-v2-visual-system.md): the panel writes
 * `data-nf-tone` from the theme's server-rendered settings; this module reads
 * that attribute and falls back to its own tone when NuFrame is not active.
 * NuFrame's card-backdrop and density settings are handled by its stylesheet.
 *
 * Artwork is resolved as an ordered chain so a blocked CSP, a dead URL or a
 * missing game id degrades one tier instead of producing an empty card.
 */

import { ART_SOURCES, steamAppId, steamHeaderUrls, type ArtSource } from './gameArt';
import { matchCurseForge } from './curseforgeSlugs';
import {
  GAME_CATALOG,
  catalogEntry,
  matchCatalogGameKey,
  type BackgroundPreset,
  type GlyphKey,
} from './gameCatalog';
import { resolveGameOverride } from './gameOverride';
import { coverFor } from './patterns';
import { matchModpack } from './modpackSlugs';
import type { ModpackProvider, ModpackTarget } from './modpackTypes';
import { isPrivateHost, normalizeHost, parseModpackTag, parsePlayersTag } from './tags';

export type { BackgroundPreset, GlyphKey } from './gameCatalog';
export type { ModpackProvider, ModpackTarget } from './modpackTypes';
export const TONES = ['rosy', 'ebony', 'taupe', 'indigo', 'lavender'] as const;
export const BACKGROUND_PRESETS = ['wash', 'grid', 'weave', 'glow', 'none'] as const;

export type Tone = (typeof TONES)[number];

export type ArtTier = 'bridge' | 'config' | 'egg' | 'description' | 'steam' | 'motif';

export interface ArtCandidate {
  url: string;
  tier: ArtTier;
}

export interface NuCardsConfig {
  tone?: unknown;
  artSource?: unknown;
  art?: unknown;
  artByEgg?: unknown;
  game?: unknown;
  modpack?: unknown;
  curseforge?: unknown;
  detectByName?: unknown;
  playersProvider?: unknown;
  playersHosts?: unknown;
  playersMaxAge?: unknown;
  readPlayersTag?: unknown;
  showAddress?: unknown;
}

let config: NuCardsConfig = {};

/** Called once from setup(); config is untyped (`Record<string, unknown>`). */
export function setNuCardsConfig(raw: unknown): void {
  config = (raw && typeof raw === 'object' ? raw : {}) as NuCardsConfig;
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

function readAttr(name: string): string | null {
  if (typeof document === 'undefined') return null;
  return document.documentElement.getAttribute(name);
}

export function resolveTone(): Tone {
  const fromDom = readAttr('data-nf-tone');
  if (isOneOf(fromDom, TONES)) return fromDom;
  if (isOneOf(config.tone, TONES)) return config.tone;
  return 'rosy';
}

/** `artSource` accepts one name or a list; unknown entries are dropped. */
export function resolveArtSources(): ArtSource[] {
  const raw = config.artSource;
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const valid = list.filter((value): value is ArtSource => isOneOf(value, ART_SOURCES));
  return valid.length ? Array.from(new Set(valid)) : ['preset'];
}

/* ------------------------------------------------------------
   Modpack identity (Modrinth + CurseForge)
   ------------------------------------------------------------ */

const MODRINTH_ID = /^[A-Za-z0-9]{8}$/;
const CURSEFORGE_ID = /^\d{1,10}$/;

/** Configured values may be either an id or a slug; classify before lookup. */
function classifyModpackTarget(value: string, provider: ModpackProvider): ModpackTarget | null {
  const trimmed = value.trim();
  const idPattern = provider === 'curseforge' ? CURSEFORGE_ID : MODRINTH_ID;
  if (idPattern.test(trimmed)) return { provider, id: trimmed, slug: null };
  if (/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(trimmed)) {
    return { provider, id: null, slug: trimmed };
  }
  return null;
}

/**
 * Opt-in last resort. Off unless the setting is literally true, so existing
 * installations never start searching server names after an upgrade.
 */
export function resolveDetectByName(): boolean {
  return config.detectByName === true;
}

/**
 * config.curseforge[uuid] → config.modpack[uuid] → [modpack: …] → bundled map.
 * The caller passes the enabled artwork providers so a disabled catalogue never
 * wins over an enabled one. Bundled entries return both keys so a renamed slug
 * cannot break lookups.
 */
export function resolveModpackTarget(
  uuid: string,
  eggName?: string,
  dockerImage?: string,
  description?: string,
  providers: readonly ModpackProvider[] = ['modrinth', 'curseforge']
): ModpackTarget | null {
  const enabled = new Set(providers);

  const configuredCurseForge = readMap(config.curseforge)[uuid];
  if (enabled.has('curseforge') && typeof configuredCurseForge === 'string') {
    const target = classifyModpackTarget(configuredCurseForge, 'curseforge');
    if (target) return target;
  }

  const perServer = readMap(config.modpack)[uuid];
  if (enabled.has('modrinth') && typeof perServer === 'string') {
    const target = classifyModpackTarget(perServer, 'modrinth');
    if (target) return target;
  }

  const fromTag = parseModpackTag(description);
  if (fromTag) {
    const provider: ModpackProvider = /^curseforge:/i.test(fromTag) ? 'curseforge' : 'modrinth';
    if (enabled.has(provider)) {
      const target = classifyModpackTarget(fromTag.replace(/^curseforge:/i, ''), provider);
      if (target) return target;
    }
  }

  if (enabled.has('modrinth')) {
    const bundled = matchModpack(eggName, dockerImage);
    if (bundled) {
      return { provider: bundled.provider, id: bundled.id, slug: bundled.slug };
    }
  }

  if (enabled.has('curseforge')) {
    const bundled = matchCurseForge(eggName, dockerImage);
    if (bundled) {
      return { provider: bundled.provider, id: bundled.id, slug: bundled.slug };
    }
  }

  return null;
}

/* ------------------------------------------------------------
   Player counts (provider lookup)
   ------------------------------------------------------------ */

export type PlayersProvider = 'none' | 'mcsrvstat';

export interface PlayersSettings {
  provider: PlayersProvider;
  hosts: Record<string, string>;
  maxAgeMs: number;
}

/**
 * mcsrvstat caches a lookup for about five minutes upstream. Asking sooner
 * returns the same reading from their cache and only adds requests, so this is
 * the shortest interval a configured `playersMaxAge` can produce.
 */
export const MCSRVSTAT_CACHE_SECONDS = 300;

const DEFAULT_PLAYERS_MAX_AGE_S = MCSRVSTAT_CACHE_SECONDS;

export function resolvePlayersSettings(): PlayersSettings {
  const provider: PlayersProvider = config.playersProvider === 'mcsrvstat' ? 'mcsrvstat' : 'none';

  const rawAge = config.playersMaxAge;
  const requested =
    typeof rawAge === 'number' && Number.isFinite(rawAge) && rawAge > 0
      ? Math.min(rawAge, 86_400)
      : DEFAULT_PLAYERS_MAX_AGE_S;

  // Older versions accepted 30s. Keep that saved value as it is (config is
  // never rewritten) but do not poll the provider faster than it can answer.
  const seconds =
    provider === 'mcsrvstat' ? Math.max(requested, MCSRVSTAT_CACHE_SECONDS) : requested;

  return {
    provider,
    hosts: readMap(config.playersHosts) as Record<string, string>,
    maxAgeMs: seconds * 1000,
  };
}

/** config.playersHosts[uuid] → [players: host] → allocation ip:port. */
export function resolvePlayerHost(
  uuid: string,
  allocation: { ip?: string | null; port?: number | string | null },
  description?: string
): string | null {
  const configured = readMap(config.playersHosts)[uuid];
  if (typeof configured === 'string') {
    const host = normalizeHost(configured);
    if (host) return host;
  }

  const tagged = parsePlayersTag(description);
  if (tagged?.host) return tagged.host;

  // Auto-derive only from a publicly routable allocation. A node's internal
  // address must never be sent to a third party, and the lookup could not
  // succeed from outside the network anyway.
  const ip = allocation.ip;
  if (typeof ip === 'string' && ip.trim()) {
    const derived = normalizeHost(allocation.port ? `${ip}:${allocation.port}` : ip);
    if (derived && !isPrivateHost(derived)) return derived;
  }

  return null;
}

/** Only honoured when `readPlayersTag` is on: manually maintained, stale-prone. */
export function resolveTaggedPlayers(description?: string): { online: number; max: number | null } | null {
  if (config.readPlayersTag !== true) return null;
  const tag = parsePlayersTag(description);
  return tag?.counts ?? null;
}

function asHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function readMap(value: unknown): Record<string, unknown> {
  let parsed = value;

  // Map settings are stored as JSON text so the Panel's textarea form can edit
  // them; the panel hands the value over as that same string.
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

/* ------------------------------------------------------------
   Egg identity — eyebrow label, glyph and preset hint.
   ------------------------------------------------------------ */


export interface EggIdentity {
  label: string;
  preset: BackgroundPreset;
  glyph: GlyphKey;
  gameKey: string | null;
}

const IDENTITY_BY_GAME: Readonly<Record<string, Omit<EggIdentity, 'gameKey'>>> = Object.fromEntries(
  GAME_CATALOG.map((entry) => [
    entry.key,
    { label: entry.label, preset: entry.preset, glyph: entry.glyph },
  ])
);

const FALLBACK_IDENTITY: Omit<EggIdentity, 'gameKey'> = {
  label: 'Server',
  preset: 'wash',
  glyph: 'server',
};

export function resolveEggIdentity(
  eggName?: string,
  dockerImage?: string,
  eggTags?: readonly string[] | string,
  invocation?: string,
  uuid?: string,
  serverName?: string
): EggIdentity {
  // An explicit admin override wins over every detection rule, and supplies its
  // own label, glyph, palette and background preset.
  const override = resolveGameOverride(config, uuid, eggName);
  if (override?.gameKey) {
    const entry = catalogEntry(override.gameKey);
    if (entry) {
      return { label: entry.label, preset: entry.preset, glyph: entry.glyph, gameKey: entry.key };
    }
  }

  const tags = typeof eggTags === 'string' ? eggTags : eggTags?.join(' ');
  const gameKey = matchCatalogGameKey({
    egg: eggName,
    image: dockerImage,
    tags,
    startup: invocation,
    name: serverName,
  });
  const identity = (gameKey && IDENTITY_BY_GAME[gameKey]) || FALLBACK_IDENTITY;
  return { ...identity, gameKey };
}

/* ------------------------------------------------------------
   Art chain
   ------------------------------------------------------------ */

export interface ArtChainInput {
  uuid: string;
  eggName?: string;
  dockerImage?: string;
  descriptionUrl: string | null;
  identity: EggIdentity;
}

/**
 * Ordered candidates, highest priority first:
 *   config.art[uuid] → config.artByEgg[key] → description tag →
 *   Steam CDN (opt-in) → seeded per-server cover (always present).
 *
 * The caller walks the list on image error; the motif is the terminal tier.
 */
export function resolveArtChain(input: ArtChainInput): ArtCandidate[] {
  const chain: ArtCandidate[] = [];
  const seen = new Set<string>();
  const push = (url: string | null, tier: ArtTier) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    chain.push({ url, tier });
  };

  const perServer = readMap(config.art);
  push(asHttpsUrl(perServer[input.uuid]), 'config');

  if (input.identity.gameKey) {
    const perEgg = readMap(config.artByEgg);
    push(asHttpsUrl(perEgg[input.identity.gameKey]), 'egg');
  }

  push(asHttpsUrl(input.descriptionUrl), 'description');

  // Steam is opt-in: one of the tiers that makes a third-party request. An
  // admin override app id wins over the catalogue id for the detected game.
  if (resolveArtSources().includes('steam')) {
    const override = resolveGameOverride(config, input.uuid, input.eggName);
    const appId = override?.steamAppId ?? (input.identity.gameKey ? steamAppId(input.identity.gameKey) : null);
    if (appId) {
      // Both hosts are pushed so a Steam host rename degrades instead of failing.
      for (const url of steamHeaderUrls(appId)) push(url, 'steam');
    }
  }

  // Terminal tier: a cover generated from this server's UUID. A data URI
  // cannot 404, needs no network, and is different for every server.
  push(coverFor(input.uuid || 'server', input.identity.gameKey), 'motif');
  return chain;
}

export function shouldShowAddress(): boolean {
  return config.showAddress === true;
}
