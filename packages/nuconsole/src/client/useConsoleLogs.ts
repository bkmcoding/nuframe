import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SocketEvent,
  useServerWebsocketEvent,
} from '@pterodactyl/sdk';
import type { SdkServer as Server } from '@pterodactyl/sdk';
import { fetchRecentLogs, logError, serverUuid } from './consoleApi';
import {
  LOG_BUFFER_LIMIT,
  appendLogEntries,
  createLogEntries,
  createLogPump,
  mergeSnapshotEntries,
  parseConsoleOutputEvent,
  parseServerStateEvent,
  trimLogEntries,
  type LogEntry,
} from './logStream';

export interface ConsoleLogsState {
  entries: LogEntry[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  live: boolean;
  serverState: string;
  refresh: () => Promise<void>;
}

function initialServerState(server: Server): string {
  const attributes = server.attributes;
  if (attributes.is_suspended) return 'suspended';
  if (attributes.is_installing) return 'installing';
  return attributes.status ?? 'unknown';
}

const FRAME_FALLBACK_MS = 16;

function scheduleFrame(callback: () => void): number {
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(callback);
  }
  // `@types/node` widens the global timer return type; in the browser this
  // fallback is a numeric timer id, which the same clear call accepts.
  return globalThis.setTimeout(callback, FRAME_FALLBACK_MS) as unknown as number;
}

function cancelFrame(id: number): void {
  if (typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(id);
    return;
  }
  globalThis.clearTimeout(id);
}

export function useConsoleLogs(
  server: Server,
  bufferSize: number = LOG_BUFFER_LIMIT
): ConsoleLogsState {
  const uuid = serverUuid(server);
  const safeLimit = Math.max(1, Math.floor(bufferSize));
  const limitRef = useRef(safeLimit);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(Boolean(uuid));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [serverState, setServerState] = useState(() => initialServerState(server));

  // Live lines are kept twice on purpose: this ref is the merge source for a
  // snapshot, while React state is the rendered buffer (snapshot + live).
  const liveEntries = useRef<LogEntry[]>([]);
  const [pump] = useState(() => createLogPump(safeLimit));
  const frameRef = useRef<number | null>(null);

  // One guard for every snapshot request. Starting a request or leaving a
  // server increments the epoch; a response applies only while its epoch is
  // still current, so a late refresh cannot cross a server switch.
  const requestEpoch = useRef(0);
  const beginRequest = useCallback(() => {
    requestEpoch.current += 1;
    return requestEpoch.current;
  }, []);
  const isCurrentRequest = useCallback(
    (epoch: number) => epoch === requestEpoch.current,
    []
  );

  const cancelPending = useCallback(() => {
    if (frameRef.current !== null) {
      cancelFrame(frameRef.current);
      frameRef.current = null;
    }
    pump.clear();
  }, [pump]);

  const flush = useCallback(() => {
    frameRef.current = null;

    const batch = pump.drain();
    if (batch.length === 0) return;

    const additions = createLogEntries(batch);
    if (additions.length === 0) return;

    const limit = limitRef.current;
    liveEntries.current = appendLogEntries(liveEntries.current, additions, limit);
    // One update for the whole frame. The functional form keeps a snapshot
    // that landed between the socket lines and this flush.
    setEntries((current) => appendLogEntries(current, additions, limit));
    setLive(true);
    setError(null);
  }, [pump]);

  useEffect(() => {
    limitRef.current = safeLimit;
    pump.setLimit(safeLimit);
    liveEntries.current = trimLogEntries(liveEntries.current, safeLimit);
    setEntries((current) => trimLogEntries(current, safeLimit));
  }, [pump, safeLimit]);

  useEffect(() => {
    const epoch = beginRequest();
    cancelPending();
    liveEntries.current = [];
    setEntries([]);
    setLive(false);
    setRefreshing(false);
    setServerState(initialServerState(server));
    setError(null);
    setLoading(Boolean(uuid));

    if (!uuid) return undefined;

    void fetchRecentLogs(uuid)
      .then((snapshot) => {
        if (!isCurrentRequest(epoch)) return;
        setEntries(mergeSnapshotEntries(snapshot, liveEntries.current, limitRef.current));
      })
      .catch((nextError: unknown) => {
        if (!isCurrentRequest(epoch)) return;
        setError(logError(nextError));
      })
      .finally(() => {
        if (isCurrentRequest(epoch)) setLoading(false);
      });

    return () => {
      // Supersede this server's snapshot, including any refresh in flight.
      beginRequest();
    };
    // `server` is only read for its initial status; status changes arrive on
    // the socket, and `uuid` identifies the buffer being reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beginRequest, cancelPending, isCurrentRequest, uuid]);

  useEffect(() => () => cancelPending(), [cancelPending]);

  const onConsoleOutput = useCallback(
    (payload: string) => {
      const line = parseConsoleOutputEvent(payload);
      if (!line) return;

      pump.push(line);
      if (frameRef.current === null) frameRef.current = scheduleFrame(flush);
    },
    [flush, pump]
  );

  const onServerStatus = useCallback((payload: string) => {
    const nextState = parseServerStateEvent(payload);
    if (nextState) setServerState(nextState);
  }, []);

  useServerWebsocketEvent(SocketEvent.CONSOLE_OUTPUT, onConsoleOutput);
  useServerWebsocketEvent(SocketEvent.STATUS, onServerStatus);

  const refresh = useCallback(async () => {
    if (!uuid) return;

    // Same guard as the initial load: a response only lands while its epoch is
    // current. Switching servers advances the epoch and discards this request,
    // including its loading/refreshing bookkeeping.
    const epoch = beginRequest();
    setRefreshing(true);
    setError(null);
    try {
      const snapshot = await fetchRecentLogs(uuid);
      if (!isCurrentRequest(epoch)) return;
      setEntries(mergeSnapshotEntries(snapshot, liveEntries.current, limitRef.current));
    } catch (nextError) {
      if (!isCurrentRequest(epoch)) return;
      setError(logError(nextError));
    } finally {
      if (isCurrentRequest(epoch)) {
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [beginRequest, isCurrentRequest, uuid]);

  return {
    entries,
    loading,
    refreshing,
    error,
    live,
    serverState,
    refresh,
  };
}
