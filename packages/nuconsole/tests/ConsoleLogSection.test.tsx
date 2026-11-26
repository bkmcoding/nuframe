import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SdkServer as Server } from '@pterodactyl/sdk';

vi.mock('@pterodactyl/sdk', () => ({
  http: { get: vi.fn(), post: vi.fn() },
  httpErrorToHuman: (error: unknown) =>
    error instanceof Error ? error.message : 'Request failed',
  useServerWebsocketEvent: vi.fn(),
  SocketEvent: { CONSOLE_OUTPUT: 'console output', STATUS: 'status' },
}));

vi.mock('../src/client/useConsoleLogs', () => ({
  useConsoleLogs: () => ({
    entries: [
      { id: 1, text: '[12:00:00] [Server thread/INFO]: Done' },
      { id: 2, text: '[12:00:09] [Server thread/WARN]: Can not keep up' },
      { id: 3, text: '[12:00:19] [Server thread/ERROR]: boom' },
      { id: 4, text: '[Chat] <Alex> hello' },
    ],
    loading: false,
    refreshing: false,
    error: null,
    live: true,
    serverState: 'running',
    refresh: vi.fn(),
  }),
}));

import ConsoleLogSection from '../src/client/ConsoleLogSection';
import { setNuConsoleConfig } from '../src/client/settings';

const server: Server = {
  object: 'server',
  attributes: {
    uuid: '11111111-1111-4111-8111-111111111111',
    identifier: 'atlas001',
    name: 'Atlas SMP',
    status: 'suspended',
  },
};

describe('ConsoleLogSection', () => {
  beforeEach(() => setNuConsoleConfig({}));

  it('renders an inline log section with live counts and line-level severity classes', () => {
    const html = renderToStaticMarkup(<ConsoleLogSection server={server} />);

    expect(html).toContain('aria-label="Console logs"');
    expect(html).toContain('Console logs');
    expect(html).toContain('Live');
    expect(html).toContain('All');
    expect(html).toContain('Problems');
    expect(html).toContain('Errors');
    expect(html).toContain('Warnings');
    expect(html).toContain('Chat');
    expect(html).toContain('nc-log-error');
    expect(html).toContain('nc-log-warn');
    expect(html).toContain('nc-log-chat');
    expect(html).toContain('Copy filtered report');
    expect(html).toContain('Pause follow');
    expect(html).toContain('Following live output…');
    expect(html).toContain('session buffer · max 500');
  });

  it('applies configured defaults to the log surface', () => {
    setNuConsoleConfig({
      bufferSize: 250,
      autoFollow: false,
      showTimestamps: true,
      density: 'compact',
      copyFormat: 'lines',
    });

    const html = renderToStaticMarkup(<ConsoleLogSection server={server} />);

    expect(html).toContain('data-density="compact"');
    expect(html).toContain('Resume follow');
    expect(html).toContain('Copy filtered lines');
    expect(html).toContain('nc-log-line has-time');
    expect(html).toContain('12:00:00');
    expect(html).toContain('session buffer · max 250');
  });

  it('does not recreate a floating notice or modal around the logs', () => {
    const html = renderToStaticMarkup(<ConsoleLogSection server={server} />);

    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain('aria-modal="true"');
    expect(html).not.toContain('Open logs');
    expect(html).not.toContain('nc-overlay');
    expect(html).not.toContain('Restart');
    expect(html).not.toContain('Send');
  });
});
