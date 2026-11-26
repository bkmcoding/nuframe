// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SdkServer as Server } from '@pterodactyl/sdk';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock('@pterodactyl/sdk', () => ({
  http: { get: getMock },
  httpErrorToHuman: (error: unknown) =>
    error instanceof Error ? error.message : 'Request failed',
  useServerWebsocketEvent: vi.fn(),
  SocketEvent: { CONSOLE_OUTPUT: 'console output', STATUS: 'status' },
}));

import { useConsoleLogs, type ConsoleLogsState } from '../src/client/useConsoleLogs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function server(uuid: string, name: string): Server {
  return {
    object: 'server',
    attributes: {
      uuid,
      identifier: name.toLowerCase(),
      name,
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((next, fail) => {
    resolve = next;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function lines(...values: string[]) {
  return { data: { lines: values } };
}

const SERVER_A = server('11111111-1111-4111-8111-111111111111', 'Alpha');
const SERVER_B = server('22222222-2222-4222-8222-222222222222', 'Beta');

let latest: ConsoleLogsState | null = null;

function Probe({ current }: { current: Server }) {
  latest = useConsoleLogs(current);
  return null;
}

describe('useConsoleLogs snapshot requests', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    latest = null;
    getMock.mockReset();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('discards a refresh for the previous server and leaves the new load alone', async () => {
    const initialA = deferred<unknown>();
    const refreshA = deferred<unknown>();
    const initialB = deferred<unknown>();

    getMock.mockReturnValueOnce(initialA.promise);
    await act(async () => root.render(<Probe current={SERVER_A} />));

    await act(async () => {
      initialA.resolve(lines('alpha snapshot'));
      await initialA.promise;
    });
    expect(latest?.entries.map((entry) => entry.text)).toEqual(['alpha snapshot']);
    expect(latest?.loading).toBe(false);

    getMock.mockReturnValueOnce(refreshA.promise);
    let refreshPromise: Promise<void> = Promise.resolve();
    act(() => {
      refreshPromise = latest!.refresh();
    });
    expect(latest?.refreshing).toBe(true);

    getMock.mockReturnValueOnce(initialB.promise);
    await act(async () => root.render(<Probe current={SERVER_B} />));

    expect(latest?.entries).toEqual([]);
    expect(latest?.loading).toBe(true);

    await act(async () => {
      refreshA.resolve(lines('alpha refresh'));
      await refreshPromise;
    });

    // The stale response must not paint Alpha's logs on Beta or end Beta's load.
    expect(latest?.entries).toEqual([]);
    expect(latest?.loading).toBe(true);
    expect(latest?.refreshing).toBe(false);

    await act(async () => {
      initialB.resolve(lines('beta snapshot'));
      await initialB.promise;
    });

    expect(latest?.entries.map((entry) => entry.text)).toEqual(['beta snapshot']);
    expect(latest?.loading).toBe(false);
  });

  it('ignores a failed refresh for the previous server', async () => {
    const initialA = deferred<unknown>();
    const refreshA = deferred<unknown>();
    const initialB = deferred<unknown>();

    getMock.mockReturnValueOnce(initialA.promise);
    await act(async () => root.render(<Probe current={SERVER_A} />));
    await act(async () => {
      initialA.resolve(lines('alpha snapshot'));
      await initialA.promise;
    });

    getMock.mockReturnValueOnce(refreshA.promise);
    let refreshPromise: Promise<void> = Promise.resolve();
    act(() => {
      refreshPromise = latest!.refresh();
    });

    getMock.mockReturnValueOnce(initialB.promise);
    await act(async () => root.render(<Probe current={SERVER_B} />));
    expect(latest?.loading).toBe(true);

    await act(async () => {
      refreshA.reject(new Error('alpha failed'));
      await refreshPromise;
    });

    expect(latest?.error).toBeNull();
    expect(latest?.loading).toBe(true);

    await act(async () => {
      initialB.resolve(lines('beta snapshot'));
      await initialB.promise;
    });

    expect(latest?.entries.map((entry) => entry.text)).toEqual(['beta snapshot']);
    expect(latest?.loading).toBe(false);
  });
});
