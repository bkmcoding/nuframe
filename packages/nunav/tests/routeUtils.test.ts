import { describe, it, expect } from 'vitest';
import { preserveSubRoute, filterServers, moveSelection, type ServerItem } from '../src/client/routeUtils';

describe('routeUtils', () => {
  describe('preserveSubRoute', () => {
    it('preserves sub-routes when switching between servers', () => {
      expect(preserveSubRoute('/server/1234abcd/files', '5678efgh')).toBe('/server/5678efgh/files');
      expect(preserveSubRoute('/server/1234abcd/console', '5678efgh')).toBe('/server/5678efgh/console');
      expect(preserveSubRoute('/server/1234abcd/databases', '5678efgh')).toBe('/server/5678efgh/databases');
      expect(preserveSubRoute('/server/1234abcd/schedules', '5678efgh')).toBe('/server/5678efgh/schedules');
      expect(preserveSubRoute('/server/1234abcd/users', '5678efgh')).toBe('/server/5678efgh/users');
      expect(preserveSubRoute('/server/1234abcd/backups', '5678efgh')).toBe('/server/5678efgh/backups');
      expect(preserveSubRoute('/server/1234abcd/network', '5678efgh')).toBe('/server/5678efgh/network');
      expect(preserveSubRoute('/server/1234abcd/startup', '5678efgh')).toBe('/server/5678efgh/startup');
      expect(preserveSubRoute('/server/1234abcd/settings', '5678efgh')).toBe('/server/5678efgh/settings');
      expect(preserveSubRoute('/server/1234abcd/activity', '5678efgh')).toBe('/server/5678efgh/activity');
    });

    it('preserves nested paths, search query parameters, and hashes', () => {
      expect(preserveSubRoute('/server/1234abcd/files/edit#server.properties', '5678efgh')).toBe('/server/5678efgh/files/edit#server.properties');
      expect(preserveSubRoute('/server/1234abcd/files?directory=%2Fplugins', '5678efgh')).toBe('/server/5678efgh/files?directory=%2Fplugins');
      expect(preserveSubRoute('/server/1234abcd/databases/new?step=1', '5678efgh')).toBe('/server/5678efgh/databases/new?step=1');
    });

    it('handles server root paths cleanly', () => {
      expect(preserveSubRoute('/server/1234abcd', '5678efgh')).toBe('/server/5678efgh');
      expect(preserveSubRoute('/server/1234abcd/', '5678efgh')).toBe('/server/5678efgh');
    });

    it('falls back cleanly for non-server routes', () => {
      expect(preserveSubRoute('/', '5678efgh')).toBe('/server/5678efgh');
      expect(preserveSubRoute('/account', '5678efgh')).toBe('/server/5678efgh');
      expect(preserveSubRoute('/admin/servers', '5678efgh')).toBe('/server/5678efgh');
      expect(preserveSubRoute('', '5678efgh')).toBe('/server/5678efgh');
    });

    it('returns current route if targetServerId is empty', () => {
      expect(preserveSubRoute('/server/1234abcd/files', '')).toBe('/server/1234abcd/files');
      expect(preserveSubRoute('/dashboard', '')).toBe('/dashboard');
    });
  });

  describe('moveSelection', () => {
    it('wraps in both directions and handles an empty list', () => {
      expect(moveSelection(0, 1, 3)).toBe(1);
      expect(moveSelection(2, 1, 3)).toBe(0);
      expect(moveSelection(0, -1, 3)).toBe(2);
      expect(moveSelection(0, 1, 0)).toBe(0);
    });
  });

  describe('filterServers', () => {
    const mockServers: ServerItem[] = [
      {
        uuid: '1234abcd-1111-2222-3333-444455556666',
        identifier: '1234abcd',
        name: 'Survival Minecraft',
        description: 'Vanilla Paper 1.20.4 server',
        node: 'us-east-1',
        ip: '192.168.1.100',
        port: 25565,
        status: 'running',
      },
      {
        uuid: '5678efgh-2222-3333-4444-555566667777',
        identifier: '5678efgh',
        name: 'BungeeCord Proxy',
        description: 'Main network gateway',
        node: 'eu-central-1',
        ip: '192.168.1.101',
        port: 25577,
        status: 'offline',
      },
      {
        uuid: '9999ijkl-3333-4444-5555-666677778888',
        identifier: '9999ijkl',
        name: 'Rust Experimental',
        description: 'Monthly wipe server',
        node: 'us-west-2',
        ip: '192.168.1.102',
        port: 28015,
        status: 'starting',
      },
    ];

    it('returns all servers when query is empty or whitespace', () => {
      expect(filterServers(mockServers, '')).toEqual(mockServers);
      expect(filterServers(mockServers, '   ')).toEqual(mockServers);
    });

    it('filters case-insensitively by server name', () => {
      const result = filterServers(mockServers, 'minecraft');
      expect(result).toHaveLength(1);
      expect(result[0].identifier).toBe('1234abcd');
    });

    it('filters by description keywords', () => {
      const result = filterServers(mockServers, 'gateway');
      expect(result).toHaveLength(1);
      expect(result[0].identifier).toBe('5678efgh');
    });

    it('filters by node name', () => {
      const result = filterServers(mockServers, 'us-west');
      expect(result).toHaveLength(1);
      expect(result[0].identifier).toBe('9999ijkl');
    });

    it('filters by identifier or uuid', () => {
      const result = filterServers(mockServers, '5678efgh');
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('BungeeCord Proxy');
    });

    it('filters by port or ip', () => {
      const result = filterServers(mockServers, '28015');
      expect(result).toHaveLength(1);
      expect(result[0].identifier).toBe('9999ijkl');
    });

    it('filters by status indicator', () => {
      const result = filterServers(mockServers, 'offline');
      expect(result).toHaveLength(1);
      expect(result[0].identifier).toBe('5678efgh');
    });

    it('returns empty array when no servers match query', () => {
      const result = filterServers(mockServers, 'nonexistent-server-xyz');
      expect(result).toEqual([]);
    });
  });
});
