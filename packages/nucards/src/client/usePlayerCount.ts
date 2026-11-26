import { useEffect, useState } from 'react';
import { fetchPlayerCount, type PlayerCount } from './providers/mcsrvstat';

export interface PlayerCountState {
  /** Last successful reading for this host, kept after it expires. */
  count: PlayerCount | null;
  /** Clock used to judge freshness; advanced at expiry and on visibility. */
  now: number;
}

interface HostReading {
  host: string;
  count: PlayerCount | null;
}

/**
 * Keep one card's player count honest.
 *
 * - Refetch when the reading passes `maxAgeMs`.
 * - Keep the expired value visible if that refresh fails, so the card can
 *   label it stale instead of silently replacing it with uptime.
 * - Refetch when the tab becomes visible again, since background timers are
 *   throttled or suspended.
 */
export function usePlayerCount(host: string | null, maxAgeMs: number): PlayerCountState {
  const [reading, setReading] = useState<HostReading | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!host) {
      setReading(null);
      setNow(Date.now());
      return;
    }
    const currentHost = host;

    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function schedule(delayMs: number, force: boolean): void {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        setNow(Date.now());
        void refresh(force);
      }, Math.max(1, delayMs));
    }

    async function refresh(force: boolean): Promise<void> {
      const result = await fetchPlayerCount(currentHost, maxAgeMs, fetch, force);
      if (!alive) return;

      const at = Date.now();
      setReading((previous) => ({
        host: currentHost,
        count: result ?? (previous?.host === currentHost ? previous.count : null),
      }));
      setNow(at);

      // Revalidate at expiry. A failed refresh retries on the same cadence,
      // without forcing past the provider's failure backoff.
      schedule(result ? result.fetchedAt + maxAgeMs + 1 - at : maxAgeMs + 1, result !== null);
    }

    setNow(Date.now());
    void refresh(false);

    function onVisibility(): void {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      void refresh(true);
    }

    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      alive = false;
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [host, maxAgeMs]);

  return {
    count: host && reading?.host === host ? reading.count : null,
    now,
  };
}
