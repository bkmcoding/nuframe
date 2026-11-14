import React, { useEffect, useState } from 'react';
import { Boxes, Flame, Gamepad2, Leaf, Server, Sparkles } from 'lucide-react';
import { normalizeCardModel, type CardModel, type ServerInput } from './cardModel';
import { parseServerBanner } from './bannerParser';
import { formatUptime, resolveHero, type PlayerReading, type ServerState } from './hero';
import { fetchPlayerCount, type PlayerCount } from './providers/mcsrvstat';
import { fetchModpackArt, type ModpackArt } from './modrinth';
import { findModpackByEgg } from './modpackSearch';
import {
  resolveArtChain,
  resolveArtSources,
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

export default function ServerCard({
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
  const [providerCount, setProviderCount] = useState<PlayerCount | null>(null);

  const uuid = model.uuid || model.id || '';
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
  const identity = resolveEggIdentity(
    eggName,
    dockerImage,
    model.eggTags ?? attributes.egg_tags,
    [model.invocation ?? attributes.invocation, name].filter(Boolean).join(' ')
  );
  const Glyph = GLYPHS[identity.glyph];
  const node = model.node || attributes.node || '';
  const eyebrow = [identity.label, node].filter(Boolean).join(' · ');

  /* ---------- modpack art (opt-in, one request per project per day) ---------- */
  const artSources = resolveArtSources();
  const modrinthEnabled = artSources.includes('modrinth');
  const bundledTarget = modrinthEnabled
    ? resolveModpackTarget(uuid, eggName, dockerImage, description)
    : null;
  // Stable id when the bundled map supplied one, so a renamed slug does not
  // re-trigger lookups or lose the effect's identity.
  const bundledKey = bundledTarget ? (bundledTarget.id ?? bundledTarget.slug) : null;
  const [modpackKey, setModpackKey] = useState<string | null>(null);

  useEffect(() => {
    if (!modrinthEnabled) {
      setModpack(null);
      setModpackKey(null);
      return;
    }

    let alive = true;

    void (async () => {
      // Curated map first. Only an unmatched egg reaches Modrinth search, and
      // only a confident single result is used — otherwise motif art remains.
      let target = bundledTarget;
      if (!target) target = await findModpackByEgg(eggName);
      if (!alive) return;

      const key = target ? (target.id ?? target.slug) : null;
      setModpackKey(key);
      if (!target) {
        setModpack(null);
        return;
      }

      const result = await fetchModpackArt(target);
      if (alive) setModpack(result);
    })();

    return () => {
      alive = false;
    };
    // bundledTarget is derived from these inputs; keying on its identity string
    // avoids refetching when the config object is re-created.
  }, [bundledKey, eggName, dockerImage, modrinthEnabled]);

  /* ---------- player counts (Minecraft only, never when offline) ---------- */
  const playersSettings = resolvePlayersSettings();
  const allocation = {
    ip: model.ip || model.allocations?.[0]?.ip || null,
    port: model.port ?? model.allocations?.[0]?.port ?? null,
  };
  const canQueryPlayers =
    playersSettings.provider === 'mcsrvstat' &&
    identity.gameKey === 'minecraft' &&
    (state === 'running' || state === 'starting');
  const playerHost = canQueryPlayers
    ? resolvePlayerHost(uuid, allocation, description)
    : null;

  useEffect(() => {
    if (!playerHost) {
      setProviderCount(null);
      return;
    }
    let alive = true;
    void fetchPlayerCount(playerHost, playersSettings.maxAgeMs).then((result) => {
      if (alive) setProviderCount(result);
    });
    return () => {
      alive = false;
    };
  }, [playerHost, playersSettings.maxAgeMs]);

  /* ---------- art: ordered chain, walked on error ---------- */
  const chain = resolveArtChain({
    uuid,
    eggName,
    dockerImage,
    descriptionUrl: parseServerBanner(description),
    identity,
  });

  // Modrinth gallery sits just above the motif: it is real art, but an admin
  // URL or an owner banner should still win.
  const candidates = modpack?.galleryUrl
    ? [...chain.slice(0, -1), { url: modpack.galleryUrl, tier: 'modpack' as const }, chain[chain.length - 1]]
    : chain;
  const art = artIndex < candidates.length ? candidates[artIndex] : null;

  /* ---------- hero data ---------- */
  const panelPlayersRaw = model.stats?.players ?? model.players ?? model.playerCount;
  const panelLimit = model.limits?.players ?? model.playerSlots ?? null;
  const tagged = resolveTaggedPlayers(description);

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

  return (
    <article
      className={`ncd-card ncd-bg-${identity.preset}`}
      data-state={state}
      data-tone={resolveTone()}
      data-art={art?.tier ?? 'none'}
      data-modpack={modpackKey ?? undefined}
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
          {modpack?.iconUrl ? (
            <span className="ncd-tile ncd-tile-art">
              <img
                src={modpack.iconUrl}
                alt=""
                width={34}
                height={34}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setModpack((current) => (current ? { ...current, iconUrl: null } : current))}
              />
            </span>
          ) : (
            <span className="ncd-tile" aria-hidden="true">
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
        <span className="ncd-btn">{primaryLabel}</span>
      </div>
    </article>
  );
}
