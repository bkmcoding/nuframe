import { normaliseLogLine } from './logEngine';

export const LOG_BUFFER_LIMIT = 500;
export const LOG_SNAPSHOT_LIMIT = 100;

/**
 * One captured console line.
 *
 * The id is allocated once when the line enters the session buffer and never
 * changes, so it can be used as the React key. Trimming the buffer then removes
 * rows from the front instead of re-keying every surviving row.
 *
 * Ids are session-only: never persisted, never sent to the server and not
 * stable across a page reload.
 */
export interface LogEntry {
  readonly id: number;
  readonly text: string;
}

let nextLogId = 0;

function allocateLogId(): number {
  nextLogId += 1;
  return nextLogId;
}

/** Test seam. The running page never needs to reset the sequence. */
export function resetLogIds(): void {
  nextLogId = 0;
}

function normaliseLimit(limit: number): number {
  return Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : LOG_BUFFER_LIMIT;
}

/** Normalise, drop empty lines and allocate an id for each accepted line. */
export function createLogEntries(lines: readonly string[]): LogEntry[] {
  const entries: LogEntry[] = [];

  for (const line of lines) {
    const text = normaliseLogLine(line);
    if (text) entries.push({ id: allocateLogId(), text });
  }

  return entries;
}

/**
 * Keep the newest `limit` entries. Returns the same array when nothing needs
 * to move, so a React state update can bail out on an unchanged buffer.
 */
export function trimLogEntries(
  entries: LogEntry[],
  limit = LOG_BUFFER_LIMIT
): LogEntry[] {
  const cap = normaliseLimit(limit);
  return entries.length <= cap ? entries : entries.slice(entries.length - cap);
}

/** Append one batch of already-id-bearing entries and enforce the hard cap. */
export function appendLogEntries(
  entries: LogEntry[],
  additions: readonly LogEntry[],
  limit = LOG_BUFFER_LIMIT
): LogEntry[] {
  if (additions.length === 0) return entries;

  const cap = normaliseLimit(limit);
  const combined = [...entries, ...additions];
  return combined.length <= cap ? combined : combined.slice(combined.length - cap);
}

/**
 * Merge a REST snapshot with lines that arrived while it was in flight.
 * Adjacent duplicates at the boundary are removed, but repeated legitimate
 * lines elsewhere in the stream are preserved.
 *
 * Live entries keep their ids, so the arriving snapshot does not re-key rows
 * the user is already reading. Snapshot lines get fresh ids.
 */
export function mergeSnapshotEntries(
  snapshot: readonly string[],
  live: readonly LogEntry[],
  limit = LOG_BUFFER_LIMIT
): LogEntry[] {
  const merged = createLogEntries(snapshot);

  let firstLive = true;
  for (const entry of live) {
    if (firstLive && merged[merged.length - 1]?.text === entry.text) {
      firstLive = false;
      continue;
    }
    firstLive = false;
    merged.push(entry);
  }

  return trimLogEntries(merged, limit);
}

/**
 * Holds socket output until the next animation frame.
 *
 * Pushing never renders; one `drain` per frame becomes one state update. The
 * pending batch is capped at the session buffer limit because older lines
 * could never survive the append anyway.
 */
export interface LogPump {
  push(line: string): void;
  drain(): string[];
  size(): number;
  setLimit(limit: number): void;
  clear(): void;
}

export function createLogPump(limit = LOG_BUFFER_LIMIT): LogPump {
  let pending: string[] = [];
  let cap = normaliseLimit(limit);

  const enforceCap = () => {
    if (pending.length > cap) pending = pending.slice(pending.length - cap);
  };

  return {
    push(line) {
      pending.push(line);
      enforceCap();
    },
    drain() {
      const batch = pending;
      pending = [];
      return batch;
    },
    size() {
      return pending.length;
    },
    setLimit(next) {
      cap = normaliseLimit(next);
      enforceCap();
    },
    clear() {
      pending = [];
    },
  };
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
