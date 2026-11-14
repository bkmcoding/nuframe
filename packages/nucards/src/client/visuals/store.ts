import {
  EMPTY_VISUAL_SNAPSHOT,
  VISUALS_NEGATIVE_TTL_MS,
  VISUALS_READY_EVENT,
  VISUALS_SCHEMA_VERSION,
  VISUALS_TTL_MS,
  isUuid,
  parseVisualResponse,
  type BridgeState,
  type NuPanelVisualsV1,
  type ServerVisual,
  type VisualSnapshot,
} from './types';

const ENDPOINT = '/api/client/extensions/nucards/visuals';
const MAX_BATCH = 100;
const MAX_ENTRIES = 500;
const MAX_BACKOFF_MS = 5 * 60_000;
const BASE_BACKOFF_MS = 15_000;

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type EntryStatus = 'fresh' | 'stale' | 'missing' | 'error';

interface Entry {
  visual?: ServerVisual;
  fetchedAt: number;
  status: EntryStatus;
  epoch: number;
  retryAt: number;
  failures: number;
  accessedAt: number;
}

interface EtagContext {
  key: string;
  etag: string;
}

interface StoreOptions {
  fetcher?: FetchLike;
  endpoint?: string;
  now?: () => number;
  schedule?: (callback: () => void) => void;
  storeId?: string;
}

function defaultSchedule(callback: () => void): void {
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(callback);
    return;
  }
  void Promise.resolve().then(callback);
}

function newStoreId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return random;
  return `nucards-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Trim, validate, deduplicate and sort. */
export function normalizeVisualUuids(uuids: readonly string[]): string[] {
  return Array.from(new Set(uuids.map((uuid) => uuid.trim().toLowerCase()).filter(isUuid))).sort();
}

function parseRetryAfter(value: string | null, now: number): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return now + Math.min(seconds, 3600) * 1000;

  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(now, date) : null;
}

function backoffMs(failures: number): number {
  const base = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, failures - 1));
  // Jitter keeps a page full of clients from retrying in lockstep.
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

export class VisualStore implements NuPanelVisualsV1 {
  readonly version = VISUALS_SCHEMA_VERSION;
  readonly storeId: string;

  private readonly fetcher: FetchLike;
  private readonly endpoint: string;
  private readonly now: () => number;
  private readonly schedule: (callback: () => void) => void;

  private entries = new Map<string, Entry>();
  private pending = new Set<string>();
  private inFlight = new Set<string>();
  private etagContext: EtagContext | null = null;
  private listeners = new Set<() => void>();
  private bridgeState: BridgeState = 'unknown';
  private storeRetryAt = 0;
  private generation = 0;
  private flushScheduled = false;
  private snapshot: VisualSnapshot = EMPTY_VISUAL_SNAPSHOT;

  constructor(options: StoreOptions = {}) {
    this.fetcher = options.fetcher ?? ((input, init) => fetch(input, init));
    this.endpoint = options.endpoint ?? ENDPOINT;
    this.now = options.now ?? (() => Date.now());
    this.schedule = options.schedule ?? defaultSchedule;
    this.storeId = options.storeId ?? newStoreId();
  }

  ensure(uuids: string[], options: { force?: boolean } = {}): Promise<void> {
    const normalized = normalizeVisualUuids(uuids);
    if (normalized.length === 0 || this.bridgeState === 'unavailable') return Promise.resolve();

    const now = this.now();
    const force = options.force === true;
    if (!force && this.storeRetryAt > now) return Promise.resolve();

    if (force) {
      this.storeRetryAt = 0;
      this.etagContext = null;
    }

    for (const uuid of normalized) {
      const entry = this.entry(uuid, now);

      if (force) {
        entry.epoch += 1;
        entry.status = 'stale';
        entry.retryAt = 0;
        this.pending.add(uuid);
        continue;
      }

      if (this.inFlight.has(uuid) || this.pending.has(uuid)) continue;
      if (entry.status === 'fresh' && entry.visual && now - entry.fetchedAt < VISUALS_TTL_MS) continue;
      if (
        entry.status === 'missing' &&
        entry.fetchedAt > 0 &&
        now - entry.fetchedAt < VISUALS_NEGATIVE_TTL_MS
      ) {
        continue;
      }
      if (entry.retryAt > now) continue;

      this.pending.add(uuid);
    }

    this.scheduleFlush();
    return Promise.resolve();
  }

  get(uuid: string): ServerVisual | undefined {
    if (!isUuid(uuid)) return undefined;
    const entry = this.entries.get(uuid.toLowerCase());
    if (!entry) return undefined;
    entry.accessedAt = this.now();
    return entry.visual;
  }

  getSnapshot(): VisualSnapshot {
    return this.snapshot;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  invalidate(uuids?: string[]): void {
    const now = this.now();
    const targets = uuids
      ? normalizeVisualUuids(uuids)
      : Array.from(this.entries.keys());
    if (targets.length === 0) return;

    if (uuids === undefined) this.storeRetryAt = 0;

    for (const uuid of targets) {
      const entry = this.entry(uuid, now);
      entry.epoch += 1;
      entry.status = 'stale';
      entry.retryAt = 0;
      if (this.inFlight.has(uuid)) this.pending.add(uuid);
    }

    this.etagContext = null;
    this.publish();
  }

  private entry(uuid: string, now: number): Entry {
    let entry = this.entries.get(uuid);
    if (!entry) {
      entry = {
        fetchedAt: 0,
        status: 'stale',
        epoch: 0,
        retryAt: 0,
        failures: 0,
        accessedAt: now,
      };
      this.entries.set(uuid, entry);
      this.prune();
    }
    entry.accessedAt = now;
    return entry;
  }

  private prune(): void {
    if (this.entries.size <= MAX_ENTRIES) return;

    const removable = Array.from(this.entries.entries())
      .filter(([uuid]) => !this.inFlight.has(uuid) && !this.pending.has(uuid))
      .sort(([, left], [, right]) => left.accessedAt - right.accessedAt);

    let pruned = false;
    for (const [uuid] of removable) {
      if (this.entries.size <= MAX_ENTRIES) break;
      this.entries.delete(uuid);
      pruned = true;
    }
    // A pruned visual cannot be reconstructed from a 304.
    if (pruned) this.etagContext = null;
  }

  private scheduleFlush(): void {
    if (
      this.flushScheduled ||
      this.inFlight.size > 0 ||
      this.pending.size === 0 ||
      this.bridgeState === 'unavailable'
    ) {
      return;
    }
    this.flushScheduled = true;
    this.schedule(() => {
      this.flushScheduled = false;
      void this.flush();
    });
  }

  private async flush(): Promise<void> {
    if (this.inFlight.size > 0 || this.pending.size === 0) return;
    if (this.bridgeState === 'unavailable') return;
    if (this.storeRetryAt > this.now()) return;

    const covered = Array.from(this.pending).sort().slice(0, MAX_BATCH);
    for (const uuid of covered) this.pending.delete(uuid);
    if (covered.length === 0) return;

    const now = this.now();
    const epochs = new Map<string, number>();
    for (const uuid of covered) {
      const entry = this.entry(uuid, now);
      epochs.set(uuid, entry.epoch);
      this.inFlight.add(uuid);
    }

    const contextKey = `${covered.join('|')}:${covered
      .map((uuid) => epochs.get(uuid))
      .join(',')}`;
    const conditional = this.etagContext?.key === contextKey ? this.etagContext.etag : null;
    const generation = this.generation;

    const url = new URL(
      this.endpoint,
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/'
    );
    for (const uuid of covered) url.searchParams.append('servers[]', uuid);

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (conditional) headers['If-None-Match'] = conditional;

    let response: Response;
    try {
      response = await this.fetcher(url.toString(), {
        method: 'GET',
        credentials: 'same-origin',
        headers,
      });
    } catch {
      if (this.generation === generation) {
        this.failBatch(covered, epochs, null);
      }
      return;
    }

    if (this.generation !== generation) return;

    if (response.status === 404 || response.status === 401 || response.status === 403) {
      this.becomeUnavailable();
      return;
    }

    if (response.status === 304) {
      this.acceptNotModified(covered, epochs);
      this.finishBatch(covered);
      return;
    }

    if (response.status === 429) {
      this.failBatch(covered, epochs, response);
      return;
    }

    if (!response.ok) {
      this.failBatch(covered, epochs, response);
      return;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      this.becomeUnavailable();
      return;
    }

    const parsed = parseVisualResponse(payload);
    if (!parsed) {
      this.becomeUnavailable();
      return;
    }

    if (this.generation !== generation) return;

    const appliedAt = this.now();
    this.bridgeState = 'available';
    this.storeRetryAt = 0;

    for (const uuid of covered) {
      const entry = this.entry(uuid, appliedAt);
      if (entry.epoch !== epochs.get(uuid)) continue;

      const visual = parsed.servers[uuid];
      entry.visual = visual;
      entry.status = visual ? 'fresh' : 'missing';
      entry.fetchedAt = appliedAt;
      entry.retryAt = 0;
      entry.failures = 0;
    }

    const etag = response.headers.get('ETag');
    this.etagContext = etag ? { key: contextKey, etag } : null;

    this.publish();
    this.finishBatch(covered);
  }

  private acceptNotModified(covered: string[], epochs: Map<string, number>): void {
    const now = this.now();
    let changed = false;

    this.bridgeState = 'available';
    this.storeRetryAt = 0;

    for (const uuid of covered) {
      const entry = this.entry(uuid, now);
      if (entry.epoch !== epochs.get(uuid)) {
        entry.status = 'stale';
        entry.retryAt = 0;
        this.pending.add(uuid);
        changed = true;
        continue;
      }
      entry.fetchedAt = now;
      entry.status = entry.visual ? 'fresh' : 'missing';
      entry.retryAt = 0;
      entry.failures = 0;
    }

    // A 304 after invalidation cannot be allowed to refresh stale data.
    if (changed) this.etagContext = null;
    this.publish();
  }

  private failBatch(
    covered: string[],
    epochs: Map<string, number>,
    response: Response | null
  ): void {
    const now = this.now();
    const retryAfter = response ? parseRetryAfter(response.headers.get('Retry-After'), now) : null;
    if (retryAfter !== null) this.storeRetryAt = retryAfter;

    this.bridgeState = 'degraded';

    for (const uuid of covered) {
      // A force that was waiting on this batch must honour the new backoff.
      this.pending.delete(uuid);
      const entry = this.entry(uuid, now);
      if (entry.epoch !== epochs.get(uuid)) continue;
      entry.failures += 1;
      entry.status = 'error';
      entry.retryAt = retryAfter ?? now + backoffMs(entry.failures);
    }

    this.publish();
    this.finishBatch(covered);
  }

  private finishBatch(covered: string[]): void {
    for (const uuid of covered) this.inFlight.delete(uuid);
    this.scheduleFlush();
  }

  private becomeUnavailable(): void {
    this.generation += 1;
    this.bridgeState = 'unavailable';
    this.storeRetryAt = 0;
    this.entries.clear();
    this.pending.clear();
    this.inFlight.clear();
    this.etagContext = null;
    this.publish();
  }

  private publish(): void {
    const entries: Record<string, ServerVisual> = {};
    for (const [uuid, entry] of this.entries) {
      if (entry.visual) entries[uuid] = entry.visual;
    }

    this.snapshot = Object.freeze({
      bridgeState: this.bridgeState,
      entries: Object.freeze(entries),
      revision: this.snapshot.revision + 1,
    });

    const listeners = Array.from(this.listeners);
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // A broken consumer must not prevent the other consumers from updating.
      }
    }
  }
}

export function createVisualStore(options: StoreOptions = {}): VisualStore {
  return new VisualStore(options);
}

function isVisualStore(value: unknown): value is NuPanelVisualsV1 {
  if (!value || typeof value !== 'object') return false;
  const store = value as Partial<NuPanelVisualsV1>;
  return (
    store.version === VISUALS_SCHEMA_VERSION &&
    typeof store.storeId === 'string' &&
    typeof store.ensure === 'function' &&
    typeof store.get === 'function' &&
    typeof store.getSnapshot === 'function' &&
    typeof store.subscribe === 'function' &&
    typeof store.invalidate === 'function'
  );
}

/**
 * Install once per page. Re-running setup (StrictMode, hot reload or a second
 * registration path) reuses the existing store and its cache.
 */
function announceStore(store: NuPanelVisualsV1): void {
  try {
    window.dispatchEvent(
      new CustomEvent(VISUALS_READY_EVENT, {
        detail: { version: VISUALS_SCHEMA_VERSION, storeId: store.storeId },
      })
    );
  } catch {
    // CustomEvent is unavailable in a few server-render harnesses.
  }
}

export function installVisualStore(options: StoreOptions = {}): NuPanelVisualsV1 {
  if (typeof window === 'undefined') return createVisualStore(options);

  const existing = (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;
  if (isVisualStore(existing)) {
    // Re-running setup must not clear the cache, but it should still announce
    // the same store to a NuNav bundle that mounted late.
    announceStore(existing);
    return existing;
  }

  const store = createVisualStore(options);
  (window as Window & { __nuPanelVisualsV1?: NuPanelVisualsV1 }).__nuPanelVisualsV1 = store;
  announceStore(store);

  return store;
}

export function getVisualStore(): NuPanelVisualsV1 | null {
  if (typeof window === 'undefined') return null;
  const store = (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;
  return isVisualStore(store) ? store : null;
}
