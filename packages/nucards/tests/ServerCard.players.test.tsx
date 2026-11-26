// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchPlayerCount = vi.hoisted(() => vi.fn());

vi.mock('../src/client/providers/mcsrvstat', () => ({ fetchPlayerCount }));

import ServerCard from '../src/client/ServerCard';
import { setNuCardsConfig } from '../src/client/theme';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = 1_700_000_000_000;
const UUID = '11111111-1111-4111-8111-111111111111';
const HOST = 'mc.example.test:25565';
// mcsrvstat caches for five minutes, and resolvePlayersSettings floors a
// shorter playersMaxAge at that window.
const MAX_AGE_MS = 300_000;

const model = {
  uuid: UUID,
  identifier: 'atlas001',
  name: 'Atlas SMP',
  description: 'A shared server',
  status: 'running',
  current_state: 'running',
  eggName: 'Paper',
  dockerImage: 'ghcr.io/pterodactyl/yolks:java_21',
  eggTags: ['minecraft'],
  stats: { uptime: 2 * 3_600_000 },
};

describe('ServerCard player freshness', () => {
  let container: HTMLDivElement;
  let root: Root;

  async function flush(): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    fetchPlayerCount.mockReset();
    setNuCardsConfig({
      playersProvider: 'mcsrvstat',
      playersHosts: { [UUID]: HOST },
      playersMaxAge: MAX_AGE_MS / 1000,
    });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    setNuCardsConfig({});
    vi.useRealTimers();
  });

  it('marks an expired reading stale instead of swapping it for uptime', async () => {
    fetchPlayerCount
      .mockResolvedValueOnce({ online: 7, max: 20, fetchedAt: NOW })
      .mockResolvedValueOnce(null);

    await act(async () => {
      root.render(<ServerCard model={model} />);
    });
    await flush();

    expect(fetchPlayerCount).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('7 / 20 players');
    expect(container.textContent).not.toContain('stale');
    expect(container.textContent).toContain('up 2h');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MAX_AGE_MS + 1);
    });
    await flush();

    expect(fetchPlayerCount).toHaveBeenCalledTimes(2);
    expect(fetchPlayerCount.mock.calls[1]?.[3]).toBe(true);
    expect(container.textContent).toContain('7 / 20 players');
    expect(container.textContent).toContain('stale');
    expect(container.textContent).toContain('up 2h');
  });
});
