// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Each card draws exactly one lucide glyph for its identity tile. Counting
 * those renders gives a per-card render count without changing production
 * code: a card that bails out never reaches its glyph.
 */
const iconRenders = vi.hoisted(() => ({
  gamepad: 0,
  flame: 0,
  boxes: 0,
  leaf: 0,
  sparkles: 0,
  server: 0,
}));

vi.mock('lucide-react', () => ({
  Gamepad2: () => {
    iconRenders.gamepad += 1;
    return null;
  },
  Flame: () => {
    iconRenders.flame += 1;
    return null;
  },
  Boxes: () => {
    iconRenders.boxes += 1;
    return null;
  },
  Leaf: () => {
    iconRenders.leaf += 1;
    return null;
  },
  Sparkles: () => {
    iconRenders.sparkles += 1;
    return null;
  },
  Server: () => {
    iconRenders.server += 1;
    return null;
  },
}));

const coverForSpy = vi.hoisted(() => vi.fn());

vi.mock('../src/client/patterns', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/client/patterns')>();
  coverForSpy.mockImplementation(actual.coverFor);
  return { ...actual, coverFor: coverForSpy };
});

import ServerCard from '../src/client/ServerCard';
import { installVisualStore } from '../src/client/visuals/store';
import type { NuPanelVisualsV1, ServerVisual } from '../src/client/visuals/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

const MODEL_A = {
  uuid: UUID_A,
  identifier: 'alpha001',
  name: 'Alpha',
  egg: 'Paper',
  status: 'running',
};

const MODEL_B = {
  uuid: UUID_B,
  identifier: 'beta002',
  name: 'Beta',
  egg: 'Rust',
  status: 'running',
};

const VISUAL_B: ServerVisual = {
  revision: 'beta-visual-1',
  identity: { label: 'Rust', glyph: 'sparkles', gameKey: 'rust' },
  background: { candidates: [] },
  icon: null,
  pluginIcons: [],
  capabilities: { plugins: false },
};

function response(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => payload,
  } as unknown as Response;
}

function resetIconRenders(): void {
  for (const key of Object.keys(iconRenders) as Array<keyof typeof iconRenders>) {
    iconRenders[key] = 0;
  }
}

describe('NuCards dashboard render cost', () => {
  let container: HTMLDivElement;
  let root: Root;
  let store: NuPanelVisualsV1;
  let responses: Map<string, ServerVisual>;

  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const servers: Record<string, ServerVisual> = {};
    for (const uuid of url.searchParams.getAll('servers[]')) {
      const visual = responses.get(uuid);
      if (visual) servers[uuid] = visual;
    }
    return response({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      servers,
    });
  });

  async function settle(): Promise<void> {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  beforeEach(() => {
    responses = new Map();
    fetcher.mockClear();
    coverForSpy.mockClear();
    resetIconRenders();
    delete (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;
    store = installVisualStore({ fetcher });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    delete (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;
    container.remove();
    document.body.innerHTML = '';
  });

  it('does not re-render an unchanged card when another server visual lands', async () => {
    await act(async () => {
      root.render(
        <>
          <ServerCard model={MODEL_A} />
          <ServerCard model={MODEL_B} />
        </>
      );
    });
    await settle();

    // Both cards rendered their local glyphs and no bridge data yet.
    expect(iconRenders.gamepad).toBeGreaterThan(0);
    expect(iconRenders.flame).toBeGreaterThan(0);
    // Proves the spy really intercepts the chain's cover work.
    expect(coverForSpy).toHaveBeenCalled();

    resetIconRenders();
    coverForSpy.mockClear();

    responses.set(UUID_B, VISUAL_B);
    await act(async () => {
      await store.ensure([UUID_B], { force: true });
    });
    await settle();

    // Beta re-rendered with the bridge glyph; Alpha was not touched.
    expect(iconRenders.sparkles).toBeGreaterThan(0);
    expect(iconRenders.gamepad).toBe(0);

    // Beta's cover and chain inputs did not change, so no art work was redone.
    expect(coverForSpy).not.toHaveBeenCalled();
  });

  it('does not re-render cards when the parent re-renders with equal props', async () => {
    await act(async () => {
      root.render(
        <>
          <ServerCard model={MODEL_A} />
          <ServerCard model={MODEL_B} />
        </>
      );
    });
    await settle();

    resetIconRenders();

    await act(async () => {
      root.render(
        <>
          <ServerCard model={MODEL_A} />
          <ServerCard model={MODEL_B} />
        </>
      );
    });

    expect(iconRenders.gamepad).toBe(0);
    expect(iconRenders.flame).toBe(0);
  });
});
