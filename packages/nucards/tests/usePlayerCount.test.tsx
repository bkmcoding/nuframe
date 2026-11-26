// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchPlayerCount = vi.hoisted(() => vi.fn());

vi.mock('../src/client/providers/mcsrvstat', () => ({ fetchPlayerCount }));

import { usePlayerCount, type PlayerCountState } from '../src/client/usePlayerCount';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = 1_700_000_000_000;
const HOST = 'mc.example.test:25565';
const MAX_AGE_MS = 60_000;

let latest: PlayerCountState | null = null;

function Probe({ host, maxAgeMs }: { host: string | null; maxAgeMs: number }) {
  latest = usePlayerCount(host, maxAgeMs);
  return null;
}

describe('usePlayerCount', () => {
  let container: HTMLDivElement;
  let root: Root;
  let visibility: DocumentVisibilityState = 'visible';

  async function flush(): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }

  async function mount(): Promise<void> {
    await act(async () => {
      root.render(<Probe host={HOST} maxAgeMs={MAX_AGE_MS} />);
    });
    await flush();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    fetchPlayerCount.mockReset();
    latest = null;
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    Reflect.deleteProperty(document, 'visibilityState');
    vi.useRealTimers();
  });

  it('refetches after playersMaxAge and keeps the expired reading if the refresh fails', async () => {
    fetchPlayerCount
      .mockResolvedValueOnce({ online: 5, max: 20, fetchedAt: NOW })
      .mockResolvedValueOnce(null);

    await mount();
    expect(latest?.count).toEqual({ online: 5, max: 20, fetchedAt: NOW });
    expect(fetchPlayerCount).toHaveBeenCalledTimes(1);

    // Still fresh at max-age minus one: no refetch yet.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MAX_AGE_MS - 1);
    });
    expect(fetchPlayerCount).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });
    await flush();

    expect(fetchPlayerCount).toHaveBeenCalledTimes(2);
    expect(fetchPlayerCount.mock.calls[1]?.[3]).toBe(true);
    expect(latest?.count).toEqual({ online: 5, max: 20, fetchedAt: NOW });
    expect((latest?.now ?? 0) - NOW).toBeGreaterThan(MAX_AGE_MS);
  });

  it('forces a refresh when the tab becomes visible again', async () => {
    fetchPlayerCount
      .mockResolvedValueOnce({ online: 5, max: 20, fetchedAt: NOW })
      .mockResolvedValueOnce({ online: 9, max: 20, fetchedAt: NOW });

    await mount();
    expect(latest?.count?.online).toBe(5);

    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchPlayerCount).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flush();

    expect(fetchPlayerCount).toHaveBeenCalledTimes(2);
    expect(fetchPlayerCount.mock.calls[1]?.[3]).toBe(true);
    expect(latest?.count?.online).toBe(9);
  });
});
