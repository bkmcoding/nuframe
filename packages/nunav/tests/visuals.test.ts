import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readVisualStore,
  VISUALS_READY_EVENT,
  watchVisualStore,
  type SharedVisualStore,
} from '../src/client/visuals';

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

function withStore(value: unknown): Window {
  const target = { __nuPanelVisualsV1: value } as unknown as Window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: target,
  });
  return target;
}

function withEventWindow(value?: unknown) {
  const target = new EventTarget() as EventTarget & {
    __nuPanelVisualsV1?: unknown;
  };
  target.__nuPanelVisualsV1 = value;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: target as unknown as Window,
  });

  return {
    target,
    emit: (version?: number) => {
      const event = new Event(VISUALS_READY_EVENT);
      Object.defineProperty(event, 'detail', {
        value: version === undefined ? undefined : { version },
      });
      target.dispatchEvent(event);
    },
  };
}

function fakeStore(storeId: string): SharedVisualStore {
  return {
    version: 1,
    storeId,
    ensure: vi.fn(async () => {}),
    get: vi.fn(() => undefined),
    subscribe: vi.fn(() => () => {}),
  };
}

afterEach(() => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

describe('NuNav optional visual adapter', () => {
  it('returns null without a browser window', () => {
    expect(readVisualStore()).toBeNull();
  });

  it('binds to a compatible version 1 store', async () => {
    const store = {
      version: 1,
      storeId: 'store-one',
      ensure: vi.fn(async () => {}),
      get: vi.fn(() => undefined),
      subscribe: vi.fn(() => () => {}),
    };
    withStore(store);

    expect(readVisualStore()).toBe(store);
  });

  it('ignores an incompatible or malformed global', () => {
    withStore({
      version: 2,
      storeId: 'wrong-version',
      ensure: vi.fn(),
      get: vi.fn(),
      subscribe: vi.fn(),
    });
    expect(readVisualStore()).toBeNull();

    withStore({ version: 1, storeId: 'missing-methods' });
    expect(readVisualStore()).toBeNull();
  });

  it('re-checks the global immediately when the watch opens', () => {
    const store = fakeStore('store-one');
    withEventWindow(store);
    const seen: string[] = [];

    const stop = watchVisualStore((next) => seen.push(next.storeId));

    expect(seen).toEqual(['store-one']);
    stop();
  });

  it('binds on a version 1 ready event and stops after close', () => {
    const first = fakeStore('store-one');
    const second = fakeStore('store-two');
    const { target, emit } = withEventWindow();
    const seen: string[] = [];
    const stop = watchVisualStore((next) => seen.push(next.storeId));

    expect(seen).toEqual([]);

    target.__nuPanelVisualsV1 = first;
    emit(2);
    emit();
    expect(seen).toEqual([]);

    emit(1);
    expect(seen).toEqual(['store-one']);
    emit(1);
    expect(seen).toEqual(['store-one']);

    stop();
    target.__nuPanelVisualsV1 = second;
    emit(1);
    expect(seen).toEqual(['store-one']);
  });

  it('does nothing without a browser window', () => {
    const seen = vi.fn();
    const stop = watchVisualStore(seen);

    expect(seen).not.toHaveBeenCalled();
    stop();
  });
});
