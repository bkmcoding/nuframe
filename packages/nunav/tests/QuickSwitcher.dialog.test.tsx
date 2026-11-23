import React from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = new Map<string, string>();

beforeAll(() => {
  // The real palette portals to document.body; this test renders the same
  // tree through a createPortal mock, so only the target needs to exist.
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { body: {} },
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
});

beforeEach(() => storage.clear());

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return {
    ...actual,
    createPortal: (node: React.ReactNode) => node,
  };
});

import { renderToStaticMarkup } from 'react-dom/server';
import QuickSwitcher from '../src/client/QuickSwitcher';
import { DEFAULT_NU_NAV_SETTINGS } from '../src/client/settings';

const atlas = {
  uuid: '11111111-1111-4111-8111-111111111111',
  identifier: 'atlas001',
  name: 'Atlas SMP',
  node: 'eu-west-1',
  status: 'running',
};

describe('QuickSwitcher palette states', () => {
  it('renders an empty-fleet message from the API response', () => {
    const html = renderToStaticMarkup(
      <QuickSwitcher isOpen servers={[]} loading={false} error={null} total={0} showTrigger={false} />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('No servers available');
    expect(html).toContain('does not have access to any servers');
  });

  it('renders a concrete error with its message', () => {
    const html = renderToStaticMarkup(
      <QuickSwitcher
        isOpen
        servers={[]}
        loading={false}
        error="Network unavailable"
        total={0}
        showTrigger={false}
      />
    );

    expect(html).toContain('Could not load servers');
    expect(html).toContain('Network unavailable');
  });

  it('shows the loading state before the first result arrives', () => {
    const html = renderToStaticMarkup(
      <QuickSwitcher isOpen servers={[]} loading error={null} total={0} showTrigger={false} />
    );

    expect(html).toContain('Loading your servers');
  });

  it('renders server rows, status labels and a favorite control', () => {
    const html = renderToStaticMarkup(
      <QuickSwitcher
        isOpen
        servers={[atlas]}
        loading={false}
        error={null}
        total={1}
        showTrigger={false}
      />
    );

    expect(html).toContain('Atlas SMP');
    expect(html).toContain('atlas001');
    expect(html).toContain('Running');
    expect(html).toContain('nn-status-running');
    expect(html).toContain('Add Atlas SMP to favorites');
    expect(html).toContain('nn-favorite-button');
    // With no shared store, the row keeps the existing initials fallback.
    expect(html).toMatch(/nn-option-mark[^>]*>A<\/span>/);
  });

  it('keeps initials when the bound store has no visual yet', () => {
    const store = {
      version: 1,
      storeId: 'empty-store',
      ensure: async () => {},
      get: () => undefined,
      subscribe: () => () => {},
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { __nuPanelVisualsV1: store },
    });

    try {
      const html = renderToStaticMarkup(
        <QuickSwitcher
          isOpen
          servers={[atlas]}
          loading={false}
          error={null}
          total={1}
          showTrigger={false}
        />
      );

      expect(html).not.toContain('nn-option-mark-art');
      expect(html).toMatch(/nn-option-mark[^>]*>A<\/span>/);
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  it('uses the shared store icon and background when the adapter binds', () => {
    const store = {
      version: 1,
      storeId: 'test-store',
      ensure: async () => {},
      get: () => ({
        revision: 'visual-1',
        background: {
          candidates: [{ url: 'https://cdn.example.test/background.jpg' }],
        },
        icon: { url: 'https://cdn.example.test/icon.png' },
      }),
      subscribe: () => () => {},
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { __nuPanelVisualsV1: store },
    });

    try {
      const html = renderToStaticMarkup(
        <QuickSwitcher
          isOpen
          servers={[atlas]}
          loading={false}
          error={null}
          total={1}
          showTrigger={false}
        />
      );

      expect(html).toContain('nn-option-wash');
      expect(html).toContain('https://cdn.example.test/background.jpg');
      expect(html).toContain('nn-option-mark-art');
      expect(html).toContain('https://cdn.example.test/icon.png');
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  it('draws the canonical game glyph and its seeded wash when the bridge has no image', () => {
    const store = {
      version: 1,
      storeId: 'identity-store',
      ensure: async () => {},
      get: () => ({
        revision: 'visual-2',
        identity: { label: 'Rust', glyph: 'flame', gameKey: 'rust' },
        background: { candidates: [] },
        icon: null,
      }),
      subscribe: () => () => {},
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { __nuPanelVisualsV1: store },
    });

    try {
      const html = renderToStaticMarkup(
        <QuickSwitcher
          isOpen
          servers={[atlas]}
          loading={false}
          error={null}
          total={1}
          showTrigger={false}
        />
      );

      // No image icon, so the card's own game glyph stands in for the initial.
      expect(html).toContain('nn-option-mark-glyph');
      expect(html).toMatch(/--nn-mark-hue:\d+/);
      expect(html).not.toContain('nn-option-mark-art');
      expect(html).not.toMatch(/nn-option-mark[^>]*>A<\/span>/);
      // No background candidate, so the seeded wash takes over.
      expect(html).toContain('nn-option-wash-tint');
      expect(html).toContain('radial-gradient');
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  it('keeps the initial when the bridge sends a glyph the card cannot draw', () => {
    const store = {
      version: 1,
      storeId: 'unknown-glyph-store',
      ensure: async () => {},
      get: () => ({
        revision: 'visual-3',
        identity: { label: 'Mystery', glyph: 'rocket', gameKey: null },
        background: { candidates: [] },
      }),
      subscribe: () => () => {},
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { __nuPanelVisualsV1: store },
    });

    try {
      const html = renderToStaticMarkup(
        <QuickSwitcher
          isOpen
          servers={[atlas]}
          loading={false}
          error={null}
          total={1}
          showTrigger={false}
        />
      );

      expect(html).not.toContain('nn-option-mark-glyph');
      expect(html).toMatch(/nn-option-mark[^>]*>A<\/span>/);
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  it('renders favorites and recents as labelled sections', () => {
    storage.set(
      'nunav:favorites:v1',
      JSON.stringify([{ uuid: atlas.uuid, identifier: atlas.identifier, name: atlas.name }])
    );
    storage.set(
      'nunav:recents:v1',
      JSON.stringify([
        {
          uuid: '22222222-2222-4222-8222-222222222222',
          identifier: 'rust002',
          name: 'Rust Frontier',
          at: 100,
        },
      ])
    );

    const html = renderToStaticMarkup(
      <QuickSwitcher
        isOpen
        servers={[
          atlas,
          {
            uuid: '22222222-2222-4222-8222-222222222222',
            identifier: 'rust002',
            name: 'Rust Frontier',
          },
          {
            uuid: '33333333-3333-4333-8333-333333333333',
            identifier: 'solo003',
            name: 'Solo',
          },
        ]}
        loading={false}
        error={null}
        total={3}
        showTrigger={false}
      />
    );

    expect(html).toContain('Favorites');
    expect(html).toContain('Recent');
    expect(html).toContain('All servers');
    expect(html).toContain('Remove Atlas SMP from favorites');
  });

  it('hides known offline servers when the setting is off', () => {
    const html = renderToStaticMarkup(
      <QuickSwitcher
        isOpen
        servers={[atlas, { ...atlas, uuid: '33333333-3333-4333-8333-333333333333', identifier: 'atlas-offline', name: 'Atlas Offline', status: 'offline' }]}
        loading={false}
        error={null}
        total={2}
        showTrigger={false}
        settings={{ ...DEFAULT_NU_NAV_SETTINGS, showOffline: false }}
      />
    );

    expect(html).toContain('Atlas SMP');
    expect(html).not.toContain('Atlas Offline');
    expect(html).toContain('1 offline hidden');
  });

  it('shows the configured shortcut on the trigger', () => {
    const html = renderToStaticMarkup(
      <QuickSwitcher
        servers={[]}
        loading={false}
        error={null}
        total={0}
        settings={{ ...DEFAULT_NU_NAV_SETTINGS, shortcut: 'mod+shift+p' }}
      />
    );

    expect(html).toContain('⌘⇧P');
  });
});
