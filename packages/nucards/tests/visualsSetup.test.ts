import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@pterodactyl/sdk', () => ({
  definePterodactylExtension: (definition: unknown) => definition,
  PanelLink: () => null,
  http: { get: vi.fn(), put: vi.fn() },
  httpErrorToHuman: (error: unknown) => String(error),
  toast: vi.fn(),
}));

import extension from '../src/client/index';

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalCustomEvent = Object.getOwnPropertyDescriptor(globalThis, 'CustomEvent');

class FakeCustomEvent<T> extends Event {
  readonly detail: T;

  constructor(type: string, init?: CustomEventInit<T>) {
    super(type);
    this.detail = init?.detail as T;
  }
}

function fakeWindow() {
  let dropped = false;
  const dispatchEvent = vi.fn((event: Event) => {
    if (dropped) throw new Error('event dispatched after test cleanup');
    return true;
  });
  const target = {
    dispatchEvent,
    location: { href: 'https://panel.example.test/server/atlas' },
  } as unknown as Window;

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: target,
  });
  Object.defineProperty(globalThis, 'CustomEvent', {
    configurable: true,
    value: FakeCustomEvent,
  });

  return { target, dispatchEvent };
}

afterEach(() => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
  if (originalCustomEvent) {
    Object.defineProperty(globalThis, 'CustomEvent', originalCustomEvent);
  } else {
    Reflect.deleteProperty(globalThis, 'CustomEvent');
  }
});

describe('NuCards setup store ownership', () => {
  it('installs before view registration and reuses the same store on a second setup', () => {
    const { target, dispatchEvent } = fakeWindow();
    const setup = (extension as unknown as { setup: (context: unknown) => void }).setup;
    const views = { override: vi.fn() };
    const screens = { register: vi.fn() };
    const context = { meta: { id: 'nucards' }, views, screens, config: {} };

    setup(context);
    const first = (target as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;
    setup(context);
    const second = (target as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;

    expect(first).toBe(second);
    expect(first).toMatchObject({ version: 1 });
    expect(typeof (first as { storeId?: unknown }).storeId).toBe('string');
    // The card is memoized so a dashboard re-render does not rebuild every
    // cover; a memo component is still a valid view override.
    expect(views.override).toHaveBeenCalledWith(
      'dashboard.serverCard',
      expect.objectContaining({ $$typeof: Symbol.for('react.memo') })
    );
    expect(views.override).toHaveBeenCalledWith('dashboard.serverList', expect.any(Function));
    expect(dispatchEvent).toHaveBeenCalledTimes(2);
    expect((dispatchEvent.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ version: 1 });
  });
});
