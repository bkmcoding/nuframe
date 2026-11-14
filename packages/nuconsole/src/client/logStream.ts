import { normaliseLogLine } from './logEngine';

export const LOG_BUFFER_LIMIT = 500;
export const LOG_SNAPSHOT_LIMIT = 100;

/** Keep the newest lines without mutating the caller's array. */
export function trimLogBuffer(lines: string[], limit = LOG_BUFFER_LIMIT): string[] {
  if (lines.length <= limit) return [...lines];
  return lines.slice(lines.length - limit);
}

/** Append one live line and trim the session buffer to its hard cap. */
export function appendLogLine(
  lines: string[],
  line: string,
  limit = LOG_BUFFER_LIMIT
): string[] {
  const normalised = normaliseLogLine(line);
  if (!normalised) return lines;
  const next = lines.length >= limit ? lines.slice(lines.length - limit + 1) : [...lines];
  next.push(normalised);
  return next;
}

/**
 * Merge the REST snapshot with lines that arrived while it was in flight.
 * Adjacent duplicates at the boundary are removed, but repeated legitimate
 * lines elsewhere in the stream are preserved.
 */
export function mergeSnapshotLines(
  snapshot: string[],
  live: string[],
  limit = LOG_BUFFER_LIMIT
): string[] {
  const merged: string[] = [];

  for (const line of snapshot) {
    const normalised = normaliseLogLine(line);
    if (normalised) merged.push(normalised);
  }

  let firstLive = true;
  for (const line of live) {
    const normalised = normaliseLogLine(line);
    if (!normalised) continue;
    if (firstLive && merged[merged.length - 1] === normalised) {
      firstLive = false;
      continue;
    }
    firstLive = false;
    merged.push(normalised);
  }

  return trimLogBuffer(merged, limit);
}

/**
 * Wings sends console output as a string argument. Accept the raw string,
 * an args array, or an event-shaped object so a socket-adapter change does
 * not silently drop logs.
 */
export function parseServerStateEvent(payload: unknown): string | null {
  let value: unknown = payload;

  if (Array.isArray(payload)) {
    value = payload[0];
  } else if (typeof payload === 'object' && payload !== null) {
    const record = payload as Record<string, unknown>;
    if (typeof record.status === 'string') {
      value = record.status;
    } else if (Array.isArray(record.args)) {
      value = record.args[0];
    } else if (typeof record.data === 'string') {
      value = record.data;
    }
  }

  if (typeof value !== 'string') return null;
  const state = value.trim().toLowerCase();
  return state.length > 0 ? state : null;
}

export function parseConsoleOutputEvent(payload: unknown): string | null {
  let value: unknown = payload;

  if (Array.isArray(payload)) {
    value = payload[0];
  } else if (typeof payload === 'object' && payload !== null) {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.args)) {
      value = record.args[0];
    } else if (typeof record.data === 'string') {
      value = record.data;
    }
  }

  if (typeof value !== 'string') return null;
  const normalised = normaliseLogLine(value);
  return normalised.length > 0 ? normalised : null;
}
