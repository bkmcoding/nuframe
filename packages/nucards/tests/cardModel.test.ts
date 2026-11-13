import { describe, expect, it } from 'vitest';
import { normalizeCardModel, splitAddress } from '../src/client/cardModel';

describe('splitAddress', () => {
  it('splits IPv4 and bracketed IPv6 addresses', () => {
    expect(splitAddress('203.0.113.7:25565')).toEqual({ ip: '203.0.113.7', port: 25565 });
    expect(splitAddress('[2001:db8::1]:25565')).toEqual({ ip: '2001:db8::1', port: 25565 });
    expect(splitAddress('play.example.com')).toEqual({ ip: 'play.example.com' });
    expect(splitAddress(null)).toEqual({});
  });
});

describe('normalizeCardModel', () => {
  it('maps the current view model and the raw server input', () => {
    const card = normalizeCardModel(
      {
        identifier: 'a1b2c3d4',
        uuid: 'a1b2c3d4-0000-4000-8000-000000000001',
        name: 'Survival',
        description: 'Vanilla+',
        address: '203.0.113.7:25565',
        state: {
          kind: 'ready',
          power: 'running',
          cpu: { value: 35.5, limit: 100, alarm: false },
          memory: { value: 2 * 1024 ** 3, limit: 4 * 1024 ** 3, alarm: false },
          disk: { value: 6 * 1024 ** 3, limit: 10 * 1024 ** 3, alarm: false },
        },
      },
      {
        attributes: {
          node: 'Node 1',
          docker_image: 'ghcr.io/pterodactyl/yolks:java_21',
          egg_tags: ['minecraft'],
          invocation: 'java -jar server.jar',
          relationships: { egg: { attributes: { name: 'Paper' } } },
        },
      }
    );

    expect(card.id).toBe('a1b2c3d4');
    expect(card.status).toBe('running');
    expect(card.current_state).toBe('running');
    expect(card.description).toBe('Vanilla+');
    expect(card.eggName).toBe('Paper');
    expect(card.eggTags).toEqual(['minecraft']);
    expect(card.invocation).toBe('java -jar server.jar');
    expect(card.node).toBe('Node 1');
    expect(card.dockerImage).toContain('java_21');
    expect(card.ip).toBe('203.0.113.7');
    expect(card.port).toBe(25565);
    expect(card.stats).toEqual({
      cpu: 35.5,
      memory: 2 * 1024 ** 3,
      memoryLimit: 4096,
      disk: 6 * 1024 ** 3,
      diskLimit: 10240,
    });
  });

  it('maps an unavailable suspended card without metrics', () => {
    const card = normalizeCardModel({
      identifier: 'a1b2c3d4',
      uuid: 'a1b2c3d4-0000-4000-8000-000000000001',
      name: 'Suspended',
      state: { kind: 'unavailable', reason: 'suspended' },
    });

    expect(card.status).toBe('suspended');
    expect(card.statusLabel).toBe('Suspended');
    expect(card.is_suspended).toBe(true);
    expect(card.stats).toBeUndefined();
  });

  it('labels a non-power unavailable reason instead of showing Unknown', () => {
    const card = normalizeCardModel({
      identifier: 'a1b2c3d4',
      uuid: 'a1b2c3d4-0000-4000-8000-000000000001',
      name: 'Maintenance',
      state: { kind: 'unavailable', reason: 'maintenance' },
    });

    expect(card.statusLabel).toBe('Maintenance');
    expect(card.stats).toBeUndefined();
  });

  it('leaves a legacy raw model untouched', () => {
    const legacy = { uuid: 'abc', name: 'Legacy', status: 'offline', stats: { cpu: 0 } };
    expect(normalizeCardModel(legacy)).toBe(legacy);
  });
});
