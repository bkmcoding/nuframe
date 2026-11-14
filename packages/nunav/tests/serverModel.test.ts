import { describe, expect, it } from 'vitest';
import {
  contextInitial,
  parseServerPage,
  parseServerResource,
  serverListParams,
  statusTone,
} from '../src/client/serverModel';

const serverPayload = {
  object: 'list',
  data: [
    {
      object: 'server',
      attributes: {
        uuid: '11111111-1111-4111-8111-111111111111',
        identifier: 'atlas001',
        name: 'Atlas',
        description: 'Survival world',
        node: 'eu-west-1',
        status: null,
        egg_tags: ['minecraft', 'paper'],
        relationships: {
          allocations: {
            data: [
              {
                attributes: {
                  ip: '10.0.0.9',
                  ip_alias: 'play.example.test',
                  port: 25565,
                  is_default: false,
                },
              },
              {
                attributes: {
                  ip: '10.0.0.10',
                  ip_alias: null,
                  port: 25566,
                  is_default: true,
                },
              },
            ],
          },
        },
      },
    },
    {
      object: 'server',
      attributes: {
        uuid: '22222222-2222-4222-8222-222222222222',
        identifier: 'rust002',
        name: 'Rust',
        description: null,
        node: 'us-east-1',
        status: 'suspended',
        egg_tags: [],
      },
    },
    {
      object: 'server',
      attributes: {
        identifier: 'broken',
      },
    },
  ],
  meta: {
    pagination: {
      total: 140,
      count: 3,
      per_page: 100,
      current_page: 1,
      total_pages: 2,
    },
  },
};

describe('serverModel', () => {
  it('maps panel rows and skips malformed rows', () => {
    const page = parseServerPage(serverPayload);

    expect(page.total).toBe(140);
    expect(page.totalPages).toBe(2);
    expect(page.perPage).toBe(100);
    expect(page.servers).toHaveLength(2);
    expect(page.servers[0]).toMatchObject({
      uuid: '11111111-1111-4111-8111-111111111111',
      identifier: 'atlas001',
      name: 'Atlas',
      description: 'Survival world',
      node: 'eu-west-1',
      ip: '10.0.0.10',
      port: 25566,
      status: 'unknown',
      eggTags: ['minecraft', 'paper'],
    });
    expect(page.servers[1].status).toBe('suspended');
  });

  it('handles an empty or malformed page', () => {
    expect(parseServerPage(null)).toEqual({
      servers: [],
      total: 0,
      count: 0,
      page: 1,
      totalPages: 1,
      perPage: 0,
    });
    expect(parseServerPage({ data: [], meta: {} }).servers).toEqual([]);
  });

  it('uses suspension and installation flags when status is absent', () => {
    const base = {
      uuid: '44444444-4444-4444-8444-444444444444',
      identifier: 'flags004',
      name: 'Flags',
    };

    expect(parseServerResource({ ...base, is_suspended: true })?.status).toBe('suspended');
    expect(parseServerResource({ ...base, is_installing: true })?.status).toBe('installing');
    expect(parseServerResource({ ...base, is_suspended: false })?.status).toBe('unknown');
  });

  it('accepts an unwrapped server resource', () => {
    const server = parseServerResource({
      uuid: '33333333-3333-4333-8333-333333333333',
      identifier: 'plain003',
      name: 'Plain',
    });

    expect(server).toMatchObject({
      uuid: '33333333-3333-4333-8333-333333333333',
      identifier: 'plain003',
      name: 'Plain',
      status: 'unknown',
      eggTags: [],
    });
  });

  it('selects the default allocation', () => {
    expect(parseServerPage(serverPayload).servers[0].ip).toBe('10.0.0.10');
  });

  it('maps statuses to switcher tones and derives a safe initial', () => {
    expect(statusTone('running')).toBe('running');
    expect(statusTone('suspended')).toBe('suspended');
    expect(statusTone('unknown')).toBe('neutral');
    expect(contextInitial('  atlas')).toBe('A');
  });

  it('asks the API for a filtered page only when searching', () => {
    expect(serverListParams('')).toEqual({ per_page: 100 });
    expect(serverListParams('  paper ')).toEqual({ per_page: 100, 'filter[*]': 'paper' });
  });
});
