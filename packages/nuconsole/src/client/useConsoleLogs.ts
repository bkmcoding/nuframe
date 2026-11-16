import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SocketEvent,
  useServerWebsocketEvent,
} from '@pterodactyl/sdk';
import type { SdkServer as Server } from '@pterodactyl/sdk';
import { fetchRecentLogs, logError, serverUuid } from './consoleApi';
import {
  LOG_BUFFER_LIMIT,
  appendLogLine,
  mergeSnapshotLines,
  parseConsoleOutputEvent,
  parseServerStateEvent,
  trimLogBuffer,
} from './logStream';

export interface ConsoleLogsState {
  lines: string[];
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

export function useConsoleLogs(
  server: Server,
  bufferSize: number = LOG_BUFFER_LIMIT
): ConsoleLogsState {
  const uuid = serverUuid(server);
  const safeLimit = Math.max(1, Math.floor(bufferSize));
  const limitRef = useRef(safeLimit);
  const [lines, setLines] = useState<string[]>([]);
  const [loading, setLoading] = useState(Boolean(uuid));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [serverState, setServerState] = useState(() => initialServerState(server));

  const liveLines = useRef<string[]>([]);

  useEffect(() => {
    limitRef.current = safeLimit;
    liveLines.current = trimLogBuffer(liveLines.current, safeLimit);
    setLines((current) => trimLogBuffer(current, safeLimit));
  }, [safeLimit]);

  useEffect(() => {
    let cancelled = false;
    liveLines.current = [];
    setLines([]);
    setLive(false);
    setServerState(initialServerState(server));
    setError(null);
    setLoading(Boolean(uuid));

    if (!uuid) return undefined;

    void fetchRecentLogs(uuid)
      .then((snapshot) => {
        if (cancelled) return;
        setLines(mergeSnapshotLines(snapshot, liveLines.current, limitRef.current));
      })
      .catch((nextError: unknown) => {
        if (cancelled) return;
        setError(logError(nextError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uuid]);

  const onConsoleOutput = useCallback((payload: string) => {
    const line = parseConsoleOutputEvent(payload);
    if (!line) return;

    liveLines.current = appendLogLine(liveLines.current, line, limitRef.current);
    setLive(true);
    setError(null);
    setLines((current) => appendLogLine(current, line, limitRef.current));
  }, []);

  const onServerStatus = useCallback((payload: string) => {
    const nextState = parseServerStateEvent(payload);
    if (nextState) setServerState(nextState);
  }, []);

  useServerWebsocketEvent(SocketEvent.CONSOLE_OUTPUT, onConsoleOutput);
  useServerWebsocketEvent(SocketEvent.STATUS, onServerStatus);

  const refresh = useCallback(async () => {
    if (!uuid) return;
    setRefreshing(true);
    setError(null);
    try {
      const snapshot = await fetchRecentLogs(uuid);
      setLines(mergeSnapshotLines(snapshot, liveLines.current, limitRef.current));
    } catch (nextError) {
      setError(logError(nextError));
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [uuid]);

  return {
    lines,
    loading,
    refreshing,
    error,
    live,
    serverState,
    refresh,
  };
}
