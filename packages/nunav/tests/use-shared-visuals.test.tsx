// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useSharedVisuals,
  VISUALS_READY_EVENT,
  type SharedVisualStore,
} from '../src/client/visuals';

const UUID = '68528f2b-6b24-4224-a2d2-484771347f44';
const UUIDS = [UUID];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fakeStore(storeId: string) {
  const unsubscribe = vi.fn();
  const store: SharedVisualStore = {
    version: 1,
    storeId,
    ensure: vi.fn(async () => {}),
    get: vi.fn(() => undefined),
    subscribe: vi.fn(() => unsubscribe),
  };

  return { store, unsubscribe };
}

function Harness({ active }: { active: boolean }) {
  useSharedVisuals(active, UUIDS);
  return null;
}

describe('useSharedVisuals lifecycle', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    delete (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;
  });

  it('does no work while closed, re-checks immediately on reopen, and ignores late ready events after close', async () => {
    const first = fakeStore('store-one');
    (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1 = first.store;

    await act(async () => root.render(<Harness active={false} />));
    expect(first.store.subscribe).not.toHaveBeenCalled();
    expect(first.store.ensure).not.toHaveBeenCalled();

    await act(async () => root.render(<Harness active />));
    expect(first.store.subscribe).toHaveBeenCalledTimes(1);
    expect(first.store.ensure).toHaveBeenCalledWith(UUIDS);

    await act(async () => root.render(<Harness active={false} />));
    expect(first.unsubscribe).toHaveBeenCalledTimes(1);

    const second = fakeStore('store-two');
    (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1 = second.store;

    await act(async () => root.render(<Harness active />));
    expect(second.store.get).toHaveBeenCalledWith(UUID);
    expect(second.store.subscribe).toHaveBeenCalledTimes(1);
    expect(second.store.ensure).toHaveBeenCalledWith(UUIDS);

    await act(async () => root.render(<Harness active={false} />));
    expect(second.unsubscribe).toHaveBeenCalledTimes(1);

    const late = fakeStore('store-late');
    (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1 = late.store;

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(VISUALS_READY_EVENT, { detail: { version: 1 } })
      );
    });
    expect(late.store.get).not.toHaveBeenCalled();
    expect(late.store.subscribe).not.toHaveBeenCalled();
    expect(late.store.ensure).not.toHaveBeenCalled();
  });
});
