import React from 'react';
import type { ReplacementProps } from '@pterodactyl/sdk';
import { parseServerBanner } from './bannerParser';
import { resolveEggPreset } from './eggPresets';

function cleanDescription(description?: string): string {
  if (!description || typeof description !== 'string') return '';
  return description.replace(/\[banner:\s*[^\]]+\s*\]/gi, '').trim();
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(1)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

function formatPercentage(value?: number): number {
  if (!value || isNaN(value) || value < 0) return 0;
  return Math.min(Math.round(value), 100);
}

export default function ServerCard({
  model,
  Default,
}: ReplacementProps<'dashboard.serverCard'>) {
  if (!model) {
    return Default ? <Default /> : null;
  }

  // 1. Resolve banner (custom tag in description takes precedence over egg preset)
  const customBanner = parseServerBanner(model.description);
  const eggPreset = resolveEggPreset(
    model.egg?.name || model.eggName || model.relationships?.egg?.attributes?.name,
    model.dockerImage || model.docker_image || model.image
  );
  const bannerUrl = customBanner || eggPreset.bannerUrl;

  // 2. Resolve status and glowing pill styling
  const status = model.status || 'offline';
  const statusConfig = {
    running: {
      label: 'Running',
      dot: 'ncd-bg-emerald-400',
      text: 'ncd-text-emerald-300',
      bg: 'ncd-bg-emerald-950/70',
      border: 'ncd-border-emerald-500/40',
      glow: 'ncd-glow-running',
    },
    starting: {
      label: 'Starting',
      dot: 'ncd-bg-amber-400 ncd-animate-pulse',
      text: 'ncd-text-amber-300',
      bg: 'ncd-bg-amber-950/70',
      border: 'ncd-border-amber-500/40',
      glow: 'ncd-glow-starting',
    },
    stopping: {
      label: 'Stopping',
      dot: 'ncd-bg-rose-400 ncd-animate-pulse',
      text: 'ncd-text-rose-300',
      bg: 'ncd-bg-rose-950/70',
      border: 'ncd-border-rose-500/40',
      glow: 'ncd-glow-stopping',
    },
    offline: {
      label: 'Offline',
      dot: 'ncd-bg-slate-500',
      text: 'ncd-text-slate-400',
      bg: 'ncd-bg-slate-900/70',
      border: 'ncd-border-slate-700/40',
      glow: 'ncd-glow-offline',
    },
  }[status] || {
    label: status,
    dot: 'ncd-bg-slate-500',
    text: 'ncd-text-slate-400',
    bg: 'ncd-bg-slate-900/70',
    border: 'ncd-border-slate-700/40',
    glow: 'ncd-glow-offline',
  };

  // 3. Telemetry and Resource metrics
  const cpuUsage = formatPercentage(model.stats?.cpu ?? model.resources?.cpu_absolute ?? model.cpu);
  const memoryBytes = model.stats?.memory ?? model.resources?.memory_bytes ?? model.memory;
  const memoryLimitBytes = model.stats?.memoryLimit ?? model.limits?.memory ? (model.limits.memory * 1024 * 1024) : undefined;
  const memoryPct = memoryLimitBytes && memoryLimitBytes > 0
    ? formatPercentage(((memoryBytes || 0) / memoryLimitBytes) * 100)
    : 0;
  const diskBytes = model.stats?.disk ?? model.resources?.disk_bytes ?? model.disk;
  const diskLimitBytes = model.stats?.diskLimit ?? model.limits?.disk ? (model.limits.disk * 1024 * 1024) : undefined;
  const diskPct = diskLimitBytes && diskLimitBytes > 0
    ? formatPercentage(((diskBytes || 0) / diskLimitBytes) * 100)
    : 0;

  // 4. Clean description
  const cleanedDesc = cleanDescription(model.description);

  // 5. Connection / IP info
  const ipAddress = model.ip || model.allocations?.[0]?.ip || '0.0.0.0';
  const port = model.port || model.allocations?.[0]?.port || '';
  const connectionString = port ? `${ipAddress}:${port}` : ipAddress;
  const serverUuid = model.uuid || model.id || '';

  return (
    <a
      href={`/server/${serverUuid}`}
      className="ncd-server-card ncd-relative ncd-block ncd-overflow-hidden ncd-text-left ncd-no-underline ncd-group"
      style={{ minHeight: '230px' }}
    >
      {/* Banner Backdrop */}
      <div
        className="ncd-relative ncd-h-24 ncd-w-full ncd-bg-cover ncd-bg-center"
        style={{ backgroundImage: `url(${bannerUrl})` }}
      >
        {/* Dark gradient overlay for contrast */}
        <div className="ncd-absolute ncd-inset-0 ncd-bg-gradient-to-b ncd-from-slate-950/40 ncd-via-slate-950/70 ncd-to-slate-950" />

        {/* Header Badges */}
        <div className="ncd-relative ncd-z-10 ncd-flex ncd-items-center ncd-justify-between ncd-p-3">
          <span
            className="ncd-inline-flex ncd-items-center ncd-rounded-full ncd-px-2.5 ncd-py-0.5 ncd-text-xs ncd-font-semibold ncd-border ncd-backdrop-blur-sm"
            style={{
              backgroundColor: eggPreset.badgeBg || 'rgba(56, 189, 248, 0.15)',
              color: eggPreset.accentColor,
              borderColor: `${eggPreset.accentColor}50`,
            }}
          >
            {eggPreset.name}
          </span>

          {/* Glowing Status Pill */}
          <div
            className={`ncd-inline-flex ncd-items-center ncd-gap-1.5 ncd-rounded-full ncd-px-2.5 ncd-py-0.5 ncd-text-xs ncd-font-medium ncd-border ncd-backdrop-blur-sm ${statusConfig.bg} ${statusConfig.border} ${statusConfig.glow}`}
          >
            <span className={`ncd-h-1.5 ncd-w-1.5 ncd-rounded-full ${statusConfig.dot}`} />
            <span className={statusConfig.text}>{statusConfig.label}</span>
          </div>
        </div>
      </div>

      {/* Card Content */}
      <div className="ncd-relative ncd-p-4 ncd--mt-2">
        {/* Title and Connection */}
        <div className="ncd-flex ncd-items-start ncd-justify-between ncd-gap-2">
          <div className="ncd-min-w-0 ncd-flex-1">
            <h3 className="ncd-text-base ncd-font-semibold ncd-text-slate-100 group-hover:ncd-text-sky-400 ncd-transition-colors ncd-truncate">
              {model.name}
            </h3>
            {cleanedDesc && (
              <p className="ncd-mt-0.5 ncd-text-xs ncd-text-slate-400 ncd-line-clamp-1">
                {cleanedDesc}
              </p>
            )}
          </div>

          {/* Node Badge */}
          {model.node && (
            <span className="ncd-inline-flex ncd-shrink-0 ncd-items-center ncd-rounded ncd-bg-slate-800/80 ncd-px-2 ncd-py-0.5 ncd-text-[11px] ncd-font-medium ncd-text-slate-300 ncd-border ncd-border-slate-700/60">
              {model.node}
            </span>
          )}
        </div>

        {/* IP and Port Badge */}
        <div className="ncd-mt-2.5 ncd-flex ncd-items-center ncd-gap-1.5 ncd-text-xs ncd-text-slate-400">
          <svg
            className="ncd-h-3.5 ncd-w-3.5 ncd-text-slate-500"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9"
            />
          </svg>
          <span className="ncd-font-mono ncd-text-[11px] ncd-text-slate-300">
            {connectionString}
          </span>
        </div>

        {/* Resource Telemetry Bars */}
        <div className="ncd-mt-4 ncd-grid ncd-grid-cols-2 ncd-gap-3 ncd-border-t ncd-border-white/5 ncd-pt-3">
          {/* CPU Bar */}
          <div>
            <div className="ncd-flex ncd-items-center ncd-justify-between ncd-text-[11px] ncd-text-slate-400 ncd-mb-1">
              <span>CPU</span>
              <span className="ncd-font-medium ncd-text-slate-200">{cpuUsage}%</span>
            </div>
            <div className="ncd-h-1.5 ncd-w-full ncd-overflow-hidden ncd-rounded-full ncd-bg-slate-800/80">
              <div
                className="ncd-h-full ncd-rounded-full ncd-bg-sky-400 ncd-transition-all ncd-duration-300"
                style={{ width: `${cpuUsage}%` }}
              />
            </div>
          </div>

          {/* Memory Bar */}
          <div>
            <div className="ncd-flex ncd-items-center ncd-justify-between ncd-text-[11px] ncd-text-slate-400 ncd-mb-1">
              <span>Memory</span>
              <span className="ncd-font-medium ncd-text-slate-200">
                {memoryBytes ? formatBytes(memoryBytes) : `${memoryPct}%`}
              </span>
            </div>
            <div className="ncd-h-1.5 ncd-w-full ncd-overflow-hidden ncd-rounded-full ncd-bg-slate-800/80">
              <div
                className="ncd-h-full ncd-rounded-full ncd-bg-emerald-400 ncd-transition-all ncd-duration-300"
                style={{ width: `${memoryPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </a>
  );
}
