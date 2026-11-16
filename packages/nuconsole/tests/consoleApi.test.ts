import { describe, expect, it, vi } from 'vitest';
import type { SdkServer as Server } from '@pterodactyl/sdk';

vi.mock('@pterodactyl/sdk', () => ({
  http: { get: vi.fn(), post: vi.fn() },
  httpErrorToHuman: (error: unknown) =>
    error instanceof Error ? error.message : 'Request failed',
}));

import { http } from '@pterodactyl/sdk';
import {
  fetchRecentLogs,
  httpStatus,
  logError,
  logsPath,
  parseLogLines,
  serverUuid,
} from '../src/client/consoleApi';

const server: Server = {
  object: 'server',
  attributes: {
    uuid: '11111111-1111-4111-8111-111111111111',
    identifier: 'atlas001',
    name: 'Atlas',
  },
};

describe('consoleApi', () => {
  it('uses the encoded UUID for the log path', () => {
    const uuid = 'a/b c';
    expect(serverUuid({ object: 'server', attributes: { ...server.attributes, uuid } })).toBe(uuid);
    expect(
      serverUuid({ object: 'server', attributes: { ...server.attributes, uuid: '' } })
    ).toBeNull();
    expect(logsPath(uuid)).toBe('/api/client/servers/a%2Fb%20c/logs');
  });

  it('parses recent log resources and filters out non-string entries', () => {
    expect(
      parseLogLines({
        object: 'server_logs',
        attributes: { lines: ['one', 2, 'two'] },
      })
    ).toEqual(['one', 'two']);
    expect(parseLogLines(['a', null, 'b'])).toEqual(['a', 'b']);
    expect(parseLogLines({ attributes: {} })).toEqual([]);
    expect(parseLogLines(null)).toEqual([]);
  });

  it('requests no more than the panel cap of 100 lines', async () => {
    const get = http.get as unknown as ReturnType<typeof vi.fn>;
    get.mockResolvedValueOnce({
      data: { attributes: { lines: ['one', 'two'] } },
    });

    await expect(fetchRecentLogs('server-uuid', 500)).resolves.toEqual(['one', 'two']);
    expect(get).toHaveBeenCalledWith(
      '/api/client/servers/server-uuid/logs',
      { params: { lines: 100 } }
    );
  });

  it('turns permission, offline, and throttling responses into useful messages', () => {
    expect(logError({ response: { status: 403 } })).toContain('access is required');
    expect(logError({ response: { status: 404 } })).toContain('no longer available');
    expect(logError({ response: { status: 502 } })).toContain('Wings could not read');
    expect(logError({ response: { status: 429 } })).toContain('Too many log requests');
    expect(logError(new Error('network down'))).toContain('network down');
    expect(httpStatus({ response: { status: 500 } })).toBe(500);
    expect(httpStatus(null)).toBeNull();
  });
});
