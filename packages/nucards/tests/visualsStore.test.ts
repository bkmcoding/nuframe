import { describe, expect, it, vi } from 'vitest';
import { createVisualStore } from '../src/client/visuals/store';
import type { ServerVisual } from '../src/client/visuals/types';

const UUIDS = Array.from(
  { length: 50 },
  (_, index) => `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`
);

function visual(revision = 'r1'): ServerVisual {
  return {
    revision,
    identity: { label: 'Minecraft', glyph: 'gamepad', gameKey: 'minecraft' },
    background: {
      candidates: [{ url: 'https://cdn.example.test/art.jpg', source: 'config' }],
    },
    icon: null,
    pluginIcons: [],
    capabilities: { plugins: false },
  };
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function harness(initialNow = 1_000) {
  let now = initialNow;
  const scheduled: Array<() => void> = [];
  const fetcher = vi.fn<typeof fetch>();
  const store = createVisualStore({
    fetcher,
    now: () => now,
    schedule: (callback) => scheduled.push(callback),
    storeId: 'store-test',
  });

  const flush = async () => {
    while (scheduled.length > 0) {
      scheduled.shift()?.();
      await tick();
    }
  };

  return {
    store,
    fetcher,
    flush,
    scheduled,
    setNow: (value: number) => {
      now = value;
    },
  };
}

describe('visual store batching', () => {
  it('coalesces 50 ensure calls into one request', async () => {
    const { store, fetcher, flush } = harness();
    fetcher.mockResolvedValue(jsonResponse({ schemaVersion: 1, generatedAt: 'x', servers: {} }));

    for (const uuid of UUIDS) void store.ensure([uuid]);
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = String(fetcher.mock.calls[0][0]);
    expect(url).toContain('servers%5B%5D=');
    expect((url.match(/servers%5B%5D=/g) ?? []).length).toBe(50);
    expect(store.getSnapshot().entries).toEqual({});
    expect(store.getSnapshot().bridgeState).toBe('available');
  });

  it('chunks more than 100 UUIDs into sequential batches', async () => {
    const { store, fetcher, flush } = harness();
    fetcher.mockResolvedValue(jsonResponse({ schemaVersion: 1, generatedAt: 'x', servers: {} }));
    const uuids = Array.from(
      { length: 105 },
      (_, index) => `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`
    );

    void store.ensure(uuids);
    await flush();
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(2);
    const first = String(fetcher.mock.calls[0][0]);
    const second = String(fetcher.mock.calls[1][0]);
    expect((first.match(/servers%5B%5D=/g) ?? []).length).toBe(100);
    expect((second.match(/servers%5B%5D=/g) ?? []).length).toBe(5);
  });

  it('reuses the last conditional ETag for the same batch', async () => {
    const { store, fetcher, flush, setNow } = harness();
    fetcher
      .mockResolvedValueOnce(
        jsonResponse(
          {
            schemaVersion: 1,
            generatedAt: 'x',
            servers: { [UUIDS[0]]: visual('one') },
          },
          200,
          { ETag: '"one"' }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }));

    void store.ensure([UUIDS[0]]);
    await flush();
    setNow(62_000);
    void store.ensure([UUIDS[0]]);
    await flush();

    const headers = fetcher.mock.calls[1][1]?.headers as Record<string, string>;
    expect(headers['If-None-Match']).toBe('"one"');
    expect(store.get(UUIDS[0])?.revision).toBe('one');
  });

  it('does not refetch a fresh set', async () => {
    const { store, fetcher, flush } = harness();
    fetcher.mockResolvedValue(jsonResponse({ schemaVersion: 1, generatedAt: 'x', servers: {} }));

    void store.ensure([UUIDS[0]]);
    await flush();
    void store.ensure([UUIDS[0]]);
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not overlap requests when a new UUID arrives during flight', async () => {
    let resolveFirst: (response: Response) => void = () => {};
    const first = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });
    const { store, fetcher, flush } = harness();
    fetcher
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce(jsonResponse({ schemaVersion: 1, generatedAt: 'x', servers: {} }));

    void store.ensure([UUIDS[0]]);
    await flush();
    void store.ensure([UUIDS[1]]);
    expect(fetcher).toHaveBeenCalledTimes(1);

    resolveFirst(jsonResponse({ schemaVersion: 1, generatedAt: 'x', servers: {} }));
    await tick();
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[1][0])).toContain(UUIDS[1]);
  });

  it('coalesces a force during flight into one replacement batch', async () => {
    let resolveFirst: (response: Response) => void = () => {};
    const first = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });
    const { store, fetcher, flush } = harness();
    fetcher
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce(
        jsonResponse({
          schemaVersion: 1,
          generatedAt: 'x',
          servers: { [UUIDS[0]]: visual('new') },
        })
      );

    void store.ensure([UUIDS[0]]);
    await flush();
    void store.ensure([UUIDS[0]], { force: true });

    resolveFirst(
      jsonResponse({
        schemaVersion: 1,
        generatedAt: 'x',
        servers: { [UUIDS[0]]: visual('old') },
      })
    );
    await tick();
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(store.get(UUIDS[0])?.revision).toBe('new');
  });

  it('does not immediately retry a force that was waiting on a failed batch', async () => {
    let resolveFirst: (response: Response) => void = () => {};
    const first = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });
    const { store, fetcher, flush } = harness();
    fetcher.mockReturnValueOnce(first);

    void store.ensure([UUIDS[0]]);
    await flush();
    void store.ensure([UUIDS[0]], { force: true });

    resolveFirst(new Response(null, { status: 503 }));
    await tick();
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().bridgeState).toBe('degraded');
  });

  it('notifies subscribers once per completed batch', async () => {
    const { store, fetcher, flush } = harness();
    fetcher.mockResolvedValue(jsonResponse({ schemaVersion: 1, generatedAt: 'x', servers: {} }));
    const listener = vi.fn();
    store.subscribe(listener);

    void store.ensure(UUIDS);
    await flush();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('visual store invalidation and failures', () => {
  it('marks the bridge unavailable on 404 and never retries', async () => {
    const { store, fetcher, flush } = harness();
    fetcher.mockResolvedValue(new Response(null, { status: 404 }));

    void store.ensure([UUIDS[0]]);
    await flush();
    void store.ensure([UUIDS[0]]);
    void store.ensure([UUIDS[1]]);
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().bridgeState).toBe('unavailable');
  });

  it('keeps cached art and backs off after a 5xx', async () => {
    const first = jsonResponse({
      schemaVersion: 1,
      generatedAt: 'x',
      servers: { [UUIDS[0]]: visual('old') },
    });
    const { store, fetcher, flush } = harness();
    fetcher.mockResolvedValueOnce(first).mockResolvedValue(new Response(null, { status: 503 }));

    void store.ensure([UUIDS[0]]);
    await flush();
    expect(store.get(UUIDS[0])?.revision).toBe('old');

    // Force a refresh despite the entry still being visible.
    void store.ensure([UUIDS[0]], { force: true });
    await flush();

    expect(store.get(UUIDS[0])?.revision).toBe('old');
    expect(store.getSnapshot().bridgeState).toBe('degraded');

    const calls = fetcher.mock.calls.length;
    void store.ensure([UUIDS[0]]);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(calls);
  });

  it('discards a response that arrives after invalidation', async () => {
    let resolveOld: (response: Response) => void = () => {};
    const oldResponse = new Promise<Response>((resolve) => {
      resolveOld = resolve;
    });
    const { store, fetcher, flush } = harness();
    fetcher
      .mockReturnValueOnce(oldResponse)
      .mockResolvedValueOnce(
        jsonResponse({
          schemaVersion: 1,
          generatedAt: 'x',
          servers: { [UUIDS[0]]: visual('new') },
        })
      );

    void store.ensure([UUIDS[0]]);
    await flush();
    store.invalidate([UUIDS[0]]);
    void store.ensure([UUIDS[0]]);

    resolveOld(
      jsonResponse({
        schemaVersion: 1,
        generatedAt: 'x',
        servers: { [UUIDS[0]]: visual('old') },
      })
    );
    await tick();
    await flush();

    expect(store.get(UUIDS[0])?.revision).toBe('new');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('ignores a 304 after invalidation and requests the UUID again', async () => {
    let resolveOld: (response: Response) => void = () => {};
    const oldResponse = new Promise<Response>((resolve) => {
      resolveOld = resolve;
    });
    const { store, fetcher, flush } = harness();
    fetcher
      .mockResolvedValueOnce(
        jsonResponse(
          {
            schemaVersion: 1,
            generatedAt: 'x',
            servers: { [UUIDS[0]]: visual('one') },
          },
          200,
          { ETag: '"one"' }
        )
      )
      .mockReturnValueOnce(oldResponse)
      .mockResolvedValueOnce(
        jsonResponse(
          {
            schemaVersion: 1,
            generatedAt: 'x',
            servers: { [UUIDS[0]]: visual('two') },
          },
          200,
          { ETag: '"two"' }
        )
      );

    void store.ensure([UUIDS[0]]);
    await flush();
    void store.ensure([UUIDS[0]], { force: true });
    await flush();
    store.invalidate([UUIDS[0]]);

    resolveOld(new Response(null, { status: 304, headers: { ETag: '"one"' } }));
    await tick();
    await flush();

    expect(fetcher).toHaveBeenCalledTimes(3);
    // The replacement request must not send the invalidated ETag.
    const headers = fetcher.mock.calls[2][1]?.headers as Record<string, string>;
    expect(headers['If-None-Match']).toBeUndefined();
    expect(store.get(UUIDS[0])?.revision).toBe('two');
  });

  it('treats malformed 200 payloads as terminal instead of empty data', async () => {
    const { store, fetcher, flush } = harness();
    fetcher.mockResolvedValue(new Response('<html>login</html>', { status: 200 }));

    void store.ensure([UUIDS[0]]);
    await flush();

    expect(store.getSnapshot().bridgeState).toBe('unavailable');
    expect(store.get(UUIDS[0])).toBeUndefined();
  });
});
