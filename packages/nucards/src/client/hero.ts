/**
 * Adaptive hero.
 *
 * Pterodactyl's resource payload carries `current_state`, `is_suspended`,
 * `memory_bytes`, `cpu_absolute`, `disk_bytes`, `network_*` and `uptime` —
 * there is no player count. Making players the hero therefore left a permanent
 * em dash in the largest slot on real panels.
 *
 * Priority (never empty):
 *   latest players (marked stale when expired) -> uptime -> state
 */

export type ServerState =
  | 'running'
  | 'starting'
  | 'stopping'
  | 'offline'
  | 'suspended'
  | 'unknown';

export interface PlayerReading {
  online: number;
  max?: number | null;
  /** Epoch ms when this number was observed. Absent means "from the panel model". */
  fetchedAt?: number | null;
}

export interface HeroInput {
  state: ServerState;
  players?: PlayerReading | null;
  uptimeMs?: number | null;
  maxAgeMs?: number;
  now?: number;
}

export interface Hero {
  label: string;
  value: string;
  suffix?: string;
  source: 'players' | 'uptime' | 'state';
  /** True when the value is the last known count, past its max age. */
  stale?: boolean;
}

export const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;

export function formatUptime(ms?: number | null): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) return null;

  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${Math.max(1, totalSeconds)}s`;

  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;

  const days = Math.floor(hours / 24);
  const remainder = hours % 24;
  return remainder ? `${days}d ${remainder}h` : `${days}d`;
}

export function isFresh(
  reading: PlayerReading,
  maxAgeMs: number,
  now: number
): boolean {
  if (reading.fetchedAt === null || reading.fetchedAt === undefined) return true;
  return now - reading.fetchedAt <= maxAgeMs;
}

function stateHero(value: string): Hero {
  return { label: 'Status', value, source: 'state' };
}

export function resolveHero(input: HeroInput): Hero {
  const { state, players, uptimeMs } = input;
  const maxAgeMs = input.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const now = input.now ?? Date.now();

  if (state === 'suspended') return stateHero('Suspended');
  if (state === 'offline') return stateHero('Stopped');

  const hasCount = players && Number.isFinite(players.online) && players.online >= 0;
  if (hasCount) {
    const max = players.max;
    const stale = !isFresh(players, maxAgeMs, now);
    return {
      label: 'Players online',
      value: String(players.online),
      suffix: typeof max === 'number' && max > 0 ? ` / ${max}` : undefined,
      source: 'players',
      ...(stale ? { stale: true } : {}),
    };
  }

  const uptime = formatUptime(uptimeMs);
  if (uptime) return { label: 'Uptime', value: uptime, source: 'uptime' };

  const label = state === 'running'
    ? 'Running'
    : state === 'starting'
      ? 'Starting'
      : state === 'stopping'
        ? 'Stopping'
        : 'Unknown';
  return stateHero(label);
}
