import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ServerCard from '../src/client/ServerCard';
import type { ServerVisual } from '../src/client/visuals/types';

const UUID = '11111111-1111-4111-8111-111111111111';

const visual: ServerVisual = {
  revision: 'bridge-1',
  identity: { label: 'Minecraft', glyph: 'gamepad', gameKey: 'minecraft' },
  background: {
    candidates: [{ url: 'https://cdn.example.test/bridge-bg.jpg', source: 'config' }],
  },
  icon: { url: 'https://cdn.example.test/bridge-icon.png', source: 'modpack' },
  pluginIcons: [
    {
      projectId: 'abcdefgh',
      iconUrl: 'https://cdn.example.test/plugin.png',
      name: 'EssentialsX',
      verified: true,
    },
  ],
  capabilities: { plugins: true },
};

const model = {
  uuid: UUID,
  id: 'atlas001',
  identifier: 'atlas001',
  name: 'Atlas SMP',
  description: 'A shared server',
  status: 'running',
  current_state: 'running',
  eggName: 'Paper',
  dockerImage: 'ghcr.io/pterodactyl/yolks:java_21',
  eggTags: ['minecraft'],
};

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

function withBridge() {
  const store = {
    version: 1,
    storeId: 'card-test-store',
    ensure: async () => {},
    get: (uuid: string) => (uuid === UUID ? visual : undefined),
    getSnapshot: () => ({
      bridgeState: 'available',
      entries: { [UUID]: visual },
      revision: 1,
    }),
    subscribe: () => () => {},
    invalidate: () => {},
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { __nuPanelVisualsV1: store },
  });
}

afterEach(() => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

describe('ServerCard visual consumption', () => {
  it('renders bridge background, icon and plugin strip when the store has a visual', () => {
    withBridge();
    const html = renderToStaticMarkup(<ServerCard model={model} />);

    expect(html).toContain('data-art="bridge"');
    expect(html).toContain('https://cdn.example.test/bridge-bg.jpg');
    expect(html).toContain('https://cdn.example.test/bridge-icon.png');
    expect(html).toContain('ncd-plugins');
    expect(html).toContain('https://cdn.example.test/plugin.png');
    expect(html).toContain('EssentialsX');
  });

  it('keeps the local seeded motif when the store has no visual', () => {
    const html = renderToStaticMarkup(<ServerCard model={model} />);

    expect(html).toContain('data-art="motif"');
    expect(html).toContain('data:image/svg+xml');
    expect(html).not.toContain('ncd-plugins');
  });
});
