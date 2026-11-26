import React, { memo, useEffect, useMemo, useState } from 'react';
import { Boxes, Flame, Gamepad2, Leaf, Server, Sparkles } from 'lucide-react';
import { normalizeCardModel, type CardModel, type ServerInput } from './cardModel';
import { parseServerBanner } from './bannerParser';
import { formatUptime, resolveHero, type PlayerReading, type ServerState } from './hero';
import { fetchCurseForgeArt } from './curseforge';
import { selectCardModpack } from './modpackSelection';
import { usePlayerCount } from './usePlayerCount';
import { fetchModpackArt, type ModpackArt } from './modrinth';
import {
  findCurseForgeByEgg,
  findCurseForgeByName,
  findModpackByEgg,
  findModpackByName,
} from './modpackSearch';
import { useServerVisual } from './visuals/useServerVisual';
import type { PluginIcon } from './visuals/types';
import {
  resolveArtChain,
  resolveArtSources,
  resolveDetectByName,
  resolveEggIdentity,
  resolveModpackTarget,
  resolvePlayerHost,
  resolvePlayersSettings,
  resolveTaggedPlayers,
  resolveTone,
  shouldShowAddress,
  type GlyphKey,
} from './theme';

type Model = CardModel;

/** One glyph role only: the card identity tile. Never per metric. */
const GLYPHS: Record<
  GlyphKey,
  React.ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>
> = {
  gamepad: Gamepad2,
  flame: Flame,
  boxes: Boxes,
  leaf: Leaf,
  sparkles: Sparkles,
  server: Server,
};

const STATE_LABELS: Record<ServerState, string> = {
  running: 'Running',
  starting: 'Starting',
  stopping: 'Stopping',
  offline: 'Offline',
  suspended: 'Suspended',
  unknown: 'Unknown',
};

function normalizeState(model: Model): ServerState {
  if (model.is_suspended === true || model.isSuspended === true) return 'suspended';

  const raw = String(model.status ?? model.current_state ?? model.state ?? 'offline').toLowerCase();
  if (raw === 'stopped') return 'offline';
  if (raw === 'running' || raw === 'starting' || raw === 'stopping' || raw === 'offline') return raw;
  return 'unknown';
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.round(value), 100);
}

function pctOf(used?: number, limit?: number): number | null {
  if (!used || !limit || limit <= 0) return null;
  return clampPercent((used / limit) * 100);
}

function PluginStrip({ icons }: { icons: PluginIcon[] }) {
  const shown = icons.slice(0, 3);
  const overflow = icons.length - shown.length;

  return (
    <div
      className="ncd-plugins"
      role="group"
      aria-label={`Plugins: ${icons.map((icon) => icon.name).join(', ')}`}
    >
      {shown.map((icon) => (
        <PluginMark key={icon.projectId} icon={icon} />
      ))}
      {overflow > 0 ? <span className="ncd-plugin-more">+{overflow}</span> : null}
    </div>
  );
}

function PluginMark({ icon }: { icon: PluginIcon }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  return (
    <span className="ncd-plugin" title={icon.name}>
      <img
        src={icon.iconUrl}
        alt=""
        width={22}
        height={22}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

function ServerCard({
  model,
  server,
  Default,
}: {
  model?: Model;
  server?: ServerInput;
  Default?: React.ComponentType<{ className?: string }>;
}) {
  if (!model) {
    return Default ? <Default /> : null;
  }
  return <CardBody model={normalizeCardModel(model, server)} />;
}

function CardBody({ model }: { model: Model }) {
  const [artIndex, setArtIndex] = useState(0);
  const [modpack, setModpack] = useState<ModpackArt | null>(null);

  const uuid = model.uuid || model.id || '';
  const bridge = useServerVisual(uuid);
  const name = model.name || 'Unnamed server';
  const state = normalizeState(model);
  const isOffline = state === 'offline' || state === 'suspended';
  const description = typeof model.description === 'string' ? model.description : '';
  const attributes = model.attributes ?? {};
  const stateLabel =
    (typeof model.statusLabel === 'string' && model.statusLabel) ||
    (state === 'unknown' ? 'Unavailable' : STATE_LABELS[state]);

  /* ---------- identity ---------- */
  const eggName =
    (typeof model.egg === 'string' ? model.egg : model.egg?.name) ||
    model.eggName ||
    model.relationships?.egg?.attributes?.name ||
    attributes.egg_name ||
    '';
  const dockerImage =
    model.dockerImage || model.docker_image || model.image || attributes.docker_image;
  const eggTags = model.eggTags ?? attributes.egg_tags;
  const invocation = model.invocation ?? attributes.invocation;
  const localIdentity = useMemo(
    () => resolveEggIdentity(eggName, dockerImage, eggTags, invocation, uuid, model.name),
    [eggName, dockerImage, eggTags, invocation, uuid, model.name]
  );
  const identity = useMemo(
    () =>
      bridge
        ? {
            ...localIdentity,
            label: bridge.identity.label,
            glyph: bridge.identity.glyph,
            gameKey: bridge.identity.gameKey,
          }
        : localIdentity,
    [bridge, localIdentity]
  );
  const Glyph = GLYPHS[identity.glyph];
  const node = model.node || attributes.node || '';
  const eyebrow = [identity.label, node].filter(Boolean).join(' · ');

  /* ---------- modpack art (opt-in, one request per project per day) ---------- */
  const artSources = useMemo(() => resolveArtSources(), []);
  const modrinthEnabled = artSources.includes('modrinth');
  const detectByName = useMemo(() => resolveDetectByName(), []);
  const curseforgeEnabled = artSources.includes('curseforge');
  const modpackArtEnabled = modrinthEnabled || curseforgeEnabled;
  // Both providers host Minecraft modpacks. The egg path is unchanged, but a
  // server name is only evidence on a Minecraft (or not-yet-identified) server;
  // a Rust server briefly named "Prominence" must not inherit a Minecraft tile.
  const canDetectByName = detectByName && (identity.gameKey === 'minecraft' || identity.gameKey === null);
  const bundledTarget = useMemo(
    () =>
      modpackArtEnabled
        ? resolveModpackTarget(uuid, eggName, dockerImage, description, [
            ...(modrinthEnabled ? (['modrinth'] as const) : []),
            ...(curseforgeEnabled ? (['curseforge'] as const) : []),
          ])
        : null,
    [modpackArtEnabled, modrinthEnabled, curseforgeEnabled, uuid, eggName, dockerImage, description]
  );
  // The bridge is authoritative: it can see the server manifest through the
  // warm command, which the browser cannot. Keep the local catalogue only as
  // the fallback while the bridge is unknown or unavailable.
  const bridgeTarget = modpackArtEnabled ? (bridge?.modpack ?? null) : null;
  // The bridge also carries the warmed project's icon and gallery. When it has
  // both, do not make the browser repeat the CurseForge lookup just to fill in
  // the same art. If either is missing, fetch so the card can fill the gap.
  const bridgeArtAvailable = Boolean(
    bridgeTarget &&
      (bridge?.icon ||
        bridge?.background.candidates.some((candidate) => candidate.source === 'modpack')),
  );
  const bridgeArtComplete = Boolean(
    bridgeTarget &&
      bridge?.icon &&
      bridge?.background.candidates.some((candidate) => candidate.source === 'modpack'),
  );
  // Stable id when the bundled map supplied one, so a renamed slug does not
  // re-trigger lookups or lose the effect's identity.
  const selection = useMemo(
    () => selectCardModpack(bridgeTarget, bundledTarget),
    [bridgeTarget, bundledTarget]
  );
  const bundledKey = selection.target
    ? `${selection.target.provider}:${selection.target.id ?? selection.target.slug}:${
        selection.source ?? 'config'
      }`
    : null;
  const [modpackKey, setModpackKey] = useState<string | null>(null);
  const [modpackProvider, setModpackProvider] = useState<'modrinth' | 'curseforge' | null>(null);
  const [modpackState, setModpackState] = useState<'idle' | 'loading' | 'linked' | 'unlinked'>('idle');
  const [modpackSource, setModpackSource] = useState<'config' | 'manifest' | 'egg' | 'name' | null>(null);

  useEffect(() => {
    if (!modpackArtEnabled) {
      setModpack(null);
      setModpackKey(null);
      setModpackProvider(null);
      setModpackState('idle');
      setModpackSource(null);
      return;
    }

    let alive = true;
    setModpack(null);
    setModpackKey(null);
    setModpackProvider(null);
    setModpackSource(null);
    setModpackState('loading');

    void (async () => {
      // A bridge target came from the server's config, tag or manifest. It is
      // already resolved, so never re-search it in the browser. Without one,
      // config/tag/bundled map runs first, then the conservative searches.
      let target = selection.target;
      let source = selection.source;

      if (!target && modrinthEnabled) {
        target = await findModpackByEgg(eggName);
        if (target) source = 'egg';
      }
      if (!target && curseforgeEnabled) {
        target = await findCurseForgeByEgg(eggName);
        if (target) source = 'egg';
      }
      if (!target && canDetectByName) {
        if (modrinthEnabled) {
          target = await findModpackByName(name);
          if (target) source = 'name';
        }
        if (!target && curseforgeEnabled) {
          target = await findCurseForgeByName(name);
          if (target) source = 'name';
        }
      }
      if (!alive) return;

      const key = target ? (target.id ?? target.slug) : null;
      setModpackKey(key);
      setModpackProvider(target?.provider ?? null);
      setModpackSource(source);
      if (!target) {
        setModpackState('unlinked');
        setModpack(null);
        return;
      }

      setModpackState('linked');
      const result =
        target.provider === 'curseforge'
          ? bridgeArtComplete
            ? null
            : await fetchCurseForgeArt(target)
          : await fetchModpackArt(target);
      if (alive) setModpack(result);
    })();

    return () => {
      alive = false;
    };
    // The identity string avoids refetching when the config object or bridge
    // snapshot is re-created with the same pack.
  }, [
    bundledKey,
    eggName,
    name,
    canDetectByName,
    modrinthEnabled,
    curseforgeEnabled,
    modpackArtEnabled,
    bridgeArtComplete,
  ]);

  /* ---------- player counts (Minecraft only, never when offline) ---------- */
  const playersSettings = useMemo(() => resolvePlayersSettings(), []);
  const allocation = {
    ip: model.ip || model.allocations?.[0]?.ip || null,
    port: model.port ?? model.allocations?.[0]?.port ?? null,
  };
  const canQueryPlayers =
    playersSettings.provider === 'mcsrvstat' &&
    identity.gameKey === 'minecraft' &&
    (state === 'running' || state === 'starting');
  const playerHost = useMemo(
    () =>
      canQueryPlayers
        ? resolvePlayerHost(uuid, allocation, description)
        : null,
    [canQueryPlayers, uuid, allocation.ip, allocation.port, description]
  );

  const playerCount = usePlayerCount(playerHost, playersSettings.maxAgeMs);
  const providerCount = playerCount.count;

  /* ---------- art: ordered chain, walked on error ---------- */
  const descriptionUrl = useMemo(() => parseServerBanner(description), [description]);
  const gameKey = identity.gameKey;
  const chain = useMemo(
    () => resolveArtChain({ uuid, eggName, dockerImage, descriptionUrl, identity }),
    // The chain reads only the game key from identity; a label or glyph change
    // from the bridge must not rebuild the cover or the Steam URLs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uuid, eggName, dockerImage, descriptionUrl, gameKey]
  );

  // The modpack gallery sits just above the motif: it is real art, but an admin
  // URL or an owner banner should still win. Bridge candidates lead the local
  // chain; the seeded motif remains the final tier.
  const localCandidates = useMemo(
    () =>
      modpack?.galleryUrl
        ? [
            ...chain.slice(0, -1),
            { url: modpack.galleryUrl, tier: 'bridge' as const },
            chain[chain.length - 1],
          ]
        : chain,
    [chain, modpack?.galleryUrl]
  );
  const candidates = useMemo(() => {
    const seen = new Set<string>();
    return [
      ...((bridge?.background.candidates ?? []).map((candidate) => ({
        url: candidate.url,
        tier: 'bridge' as const,
      }))),
      ...localCandidates,
    ].filter((candidate) => {
      if (seen.has(candidate.url)) return false;
      seen.add(candidate.url);
      return true;
    });
  }, [bridge?.background.candidates, localCandidates]);
  const art = artIndex < candidates.length ? candidates[artIndex] : null;

  useEffect(() => {
    setArtIndex(0);
  }, [bridge?.revision, modpack?.galleryUrl, uuid]);

  const bridgeIconUrl = bridge?.icon?.url ?? null;
  const [failedIconUrl, setFailedIconUrl] = useState<string | null>(null);
  const iconUrl = bridgeIconUrl ?? modpack?.iconUrl ?? null;
  const displayedIcon = iconUrl !== null && failedIconUrl !== iconUrl ? iconUrl : null;

  /* ---------- hero data ---------- */
  const panelPlayersRaw = model.stats?.players ?? model.players ?? model.playerCount;
  const panelLimit = model.limits?.players ?? model.playerSlots ?? null;
  const tagged = useMemo(() => resolveTaggedPlayers(description), [description]);

  const playersReading: PlayerReading | null = providerCount
    ? { online: providerCount.online, max: providerCount.max, fetchedAt: providerCount.fetchedAt }
    : tagged
      ? { online: tagged.online, max: tagged.max }
      : typeof panelPlayersRaw === 'number'
        ? { online: panelPlayersRaw, max: typeof panelLimit === 'number' ? panelLimit : null }
        : null;

  const uptimeMs = model.stats?.uptime ?? model.resources?.uptime ?? null;
  const hero = resolveHero({
    state,
    players: playersReading,
    uptimeMs,
    maxAgeMs: playersSettings.maxAgeMs,
    now: playerCount.now,
  });
  const uptimeText = formatUptime(uptimeMs);

  /* ---------- load ---------- */
  const hasStats = model.stats != null || model.resources != null;
  const cpu =
    isOffline || !hasStats
      ? null
      : clampPercent(model.stats?.cpu ?? model.resources?.cpu_absolute ?? model.cpu ?? 0);

  const memoryBytes: number | undefined =
    model.stats?.memory ?? model.resources?.memory_bytes ?? model.memory;
  const memoryLimitMb: number | undefined = model.stats?.memoryLimit ?? model.limits?.memory;
  const memoryLimitBytes = memoryLimitMb ? memoryLimitMb * 1024 * 1024 : undefined;
  const memoryPct = pctOf(memoryBytes, memoryLimitBytes);

  const diskBytes: number | undefined =
    model.stats?.disk ?? model.resources?.disk_bytes ?? model.disk;
  const diskLimitMb: number | undefined = model.stats?.diskLimit ?? model.limits?.disk;
  const diskLimitBytes = diskLimitMb ? diskLimitMb * 1024 * 1024 : undefined;

  const memoryAtLimit = memoryPct !== null && memoryPct >= 90;

  const primaryLabel =
    state === 'suspended' ? 'Suspended' : isOffline ? 'Offline' : 'Open console';

  const tintStyle = modpack?.color
    ? ({ '--ncd-modpack': modpack.color } as React.CSSProperties)
    : undefined;
  const tone = useMemo(() => resolveTone(), []);

  const packHint =
    !modpackArtEnabled
      ? undefined
      : modpackState === 'unlinked'
        ? canDetectByName
          ? 'No modpack linked. No strong match from the egg or server name.'
          : 'No modpack linked. No strong match from the egg name.'
        : modpackState === 'linked' && !modpack && !bridgeArtAvailable
          ? 'Modpack linked, but its artwork is unavailable.'
          : undefined;

  return (
    <article
      className={`ncd-card ncd-bg-${identity.preset}`}
      data-state={state}
      data-tone={tone}
      data-art={art?.tier ?? 'none'}
      data-modpack={modpackKey ?? undefined}
      data-modpack-provider={modpackProvider ?? undefined}
      data-modpack-state={modpackState}
      data-modpack-source={modpackSource ?? undefined}
      style={tintStyle}
    >
      {art && (
        <div className="ncd-media" aria-hidden="true">
          <img
            key={art.url}
            src={art.url}
            alt=""
            width={640}
            height={360}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setArtIndex((index) => index + 1)}
          />
        </div>
      )}

      <div className="ncd-lead">
        <div className="ncd-head">
          <span className="ncd-eyebrow">{eyebrow}</span>
          <span className="ncd-chip">
            <i aria-hidden="true" />
            {stateLabel}
          </span>
        </div>

        <div className="ncd-identity">
          {displayedIcon ? (
            <span className="ncd-tile ncd-tile-art" title={packHint}>
              <img
                src={displayedIcon}
                alt=""
                width={34}
                height={34}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setFailedIconUrl(displayedIcon)}
              />
            </span>
          ) : (
            <span className="ncd-tile" aria-hidden="true" title={packHint}>
              <Glyph size={17} strokeWidth={1.75} aria-hidden={true} />
            </span>
          )}
          <h2 className="ncd-title">{name}</h2>
        </div>

        {hero.source === 'players' ? (
          <p className="ncd-activity">
            <strong>{hero.value}</strong>
            {hero.suffix ? <span className="ncd-activity-unit">{hero.suffix}</span> : null}
            <span> {hero.value === '1' ? 'player' : 'players'}</span>
            {hero.stale ? <span className="ncd-activity-stale"> · stale</span> : null}
            {uptimeText ? <span className="ncd-activity-sub"> · up {uptimeText}</span> : null}
          </p>
        ) : hero.source === 'uptime' ? (
          <p className="ncd-activity">
            Up <strong>{hero.value}</strong>
          </p>
        ) : null}
      </div>

      <div className="ncd-well">
        <div className="ncd-row">
          <span className="ncd-k">CPU</span>
          <span className="ncd-row-v">{cpu === null ? '—' : `${cpu}%`}</span>
        </div>

        <div className={`ncd-row${memoryAtLimit ? ' ncd-limit' : ''}`}>
          <span className="ncd-k">Memory</span>
          <span className="ncd-row-v">
            {memoryBytes ? formatBytes(memoryBytes) : '—'}
            {memoryLimitBytes ? <small> of {formatBytes(memoryLimitBytes)}</small> : null}
          </span>
        </div>
        <div className={`ncd-meter${memoryAtLimit ? ' ncd-limit' : ''}`} aria-hidden="true">
          <i style={{ width: `${memoryPct ?? 0}%` }} />
        </div>

        <div className="ncd-row">
          <span className="ncd-k">Disk</span>
          <span className="ncd-row-v">
            {diskBytes ? formatBytes(diskBytes) : '—'}
            {diskLimitBytes ? <small> of {formatBytes(diskLimitBytes)}</small> : null}
          </span>
        </div>
      </div>

      {shouldShowAddress() && allocation.ip && (
        <p className="ncd-address">
          {allocation.ip}
          {allocation.port ? `:${allocation.port}` : ''}
        </p>
      )}

      <div className="ncd-foot">
        {bridge && bridge.capabilities.plugins && bridge.pluginIcons.length > 0 ? (
          <PluginStrip icons={bridge.pluginIcons} />
        ) : null}
        <span className="ncd-btn">{primaryLabel}</span>
      </div>
    </article>
  );
}

export { ServerCard };
export default memo(ServerCard);
