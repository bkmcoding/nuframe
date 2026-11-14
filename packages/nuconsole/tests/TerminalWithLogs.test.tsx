import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  useCurrentServer: vi.fn(),
  useServerPermission: vi.fn(),
}));

vi.mock('@pterodactyl/sdk', () => ({
  useCurrentServer: sdk.useCurrentServer,
  useServerPermission: sdk.useServerPermission,
}));

vi.mock('../src/client/ConsoleLogSection', () => ({
  default: () => <div data-testid="console-log-section">Console log section</div>,
}));

import TerminalWithLogs from '../src/client/TerminalWithLogs';
import { setNuConsoleConfig } from '../src/client/settings';

const model = { name: 'Atlas SMP' };
const Default = ({ model: terminalModel }: { model?: unknown }) => (
  <div data-stock-terminal="true">{String((terminalModel as { name?: string })?.name)}</div>
);

const server = {
  attributes: {
    uuid: '11111111-1111-4111-8111-111111111111',
    identifier: 'atlas001',
    name: 'Atlas SMP',
  },
};

beforeEach(() => {
  setNuConsoleConfig({});
  sdk.useCurrentServer.mockReturnValue(server);
  sdk.useServerPermission.mockReturnValue(true);
});

describe('TerminalWithLogs', () => {
  it('keeps the stock terminal in a Terminal/Logs tab shell', () => {
    const html = renderToStaticMarkup(
      <TerminalWithLogs model={model} Default={Default} />
    );

    expect(html).toContain('data-stock-terminal="true"');
    expect(html).toContain('Atlas SMP');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('Terminal');
    expect(html).toContain('Logs');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('data-testid="console-log-section"');
  });

  it('can open on the Logs tab from the default-tab setting', () => {
    setNuConsoleConfig({ defaultTab: 'logs' });

    const html = renderToStaticMarkup(
      <TerminalWithLogs model={model} Default={Default} />
    );

    expect(html).toContain('data-view="logs"');
    expect(html).toContain('aria-selected="true"');
    expect(html).not.toContain('id="nc-console-log-panel" hidden=""');
  });

  it('renders a log tab target when the console tab is active', () => {
    const html = renderToStaticMarkup(
      <TerminalWithLogs model={model} Default={Default} />
    );

    expect(html).toContain('aria-controls="nc-console-log-panel"');
    expect(html).toContain('aria-controls="nc-console-terminal-panel"');
    expect(html).toContain('data-testid="console-log-section"');
    expect(html).toContain('id="nc-console-log-panel"');
    expect(html).toContain('hidden=""');
  });

  it('keeps the tab shell when the server context is briefly unavailable', () => {
    sdk.useCurrentServer.mockReturnValue(undefined);

    const html = renderToStaticMarkup(
      <TerminalWithLogs model={model} Default={Default} />
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('Terminal');
    expect(html).toContain('Logs');
    expect(html).toContain('Logs are unavailable');
    expect(html).not.toContain('data-testid="console-log-section"');
  });

  it('leaves the stock terminal untouched without console log permission', () => {
    sdk.useServerPermission.mockReturnValue(false);

    const html = renderToStaticMarkup(
      <TerminalWithLogs model={model} Default={Default} />
    );

    expect(html).toContain('data-stock-terminal="true"');
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('data-testid="console-log-section"');
  });
});
