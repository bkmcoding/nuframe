import { useCallback, useEffect, useState } from 'react';
import { http, httpErrorToHuman } from '@pterodactyl/sdk';
import { parseServerPage, serverListParams } from './serverModel';
import type { ServerItem } from './routeUtils';

const PAGE_SIZE = 100;
const SEARCH_DELAY_MS = 180;

function useDebouncedValue(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

export interface ServerListState {
  servers: ServerItem[];
  loading: boolean;
  error: string | null;
  total: number;
  isLargeFleet: boolean;
  refetch: () => void;
}

/**
 * Loads the servers the signed-in panel user can access.
 *
 * The first page is fetched by the panel, which also enforces access. When a
 * search is typed, the API's wildcard filter runs on the server so large
 * fleets are not limited to the first hundred rows.
 */
export function useServerList(enabled: boolean, query: string): ServerListState {
  const search = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const [servers, setServers] = useState<ServerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    let alive = true;

    setLoading(true);
    setError(null);

    void http
      .get('/api/client', { params: serverListParams(search), signal: controller.signal })
      .then(({ data }) => {
        if (!alive) return;
        const page = parseServerPage(data);
        setServers(page.servers);
        setTotal(page.total);
      })
      .catch((cause) => {
        if (!alive || controller.signal.aborted) return;
        setServers([]);
        setTotal(0);
        setError(httpErrorToHuman(cause));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [enabled, search, version]);

  const refetch = useCallback(() => setVersion((current) => current + 1), []);

  return {
    servers,
    loading,
    error,
    total,
    isLargeFleet: total > PAGE_SIZE,
    refetch,
  };
}
