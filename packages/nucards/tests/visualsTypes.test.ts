import { describe, expect, it } from 'vitest';
import { parseVisualResponse } from '../src/client/visuals/types';

const UUID = '11111111-1111-4111-8111-111111111111';

const BASE = {
  revision: 'bridge-1',
  identity: { label: 'Minecraft', glyph: 'gamepad', gameKey: 'minecraft' },
  background: { candidates: [] },
  icon: null,
  pluginIcons: [],
  capabilities: { plugins: false },
};

function response(server: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    generatedAt: '2026-11-23T00:00:00Z',
    servers: { [UUID]: { ...BASE, ...server } },
  };
}

describe('parseVisualResponse modpack identity', () => {
  it('carries a manifest-derived CurseForge target through the bridge', () => {
    const parsed = parseVisualResponse(
      response({
        modpack: {
          provider: 'curseforge',
          id: '715572',
          slug: null,
          source: 'manifest',
        },
      })
    );

    expect(parsed?.servers[UUID].modpack).toEqual({
      provider: 'curseforge',
      id: '715572',
      slug: null,
      source: 'manifest',
    });
  });

  it('keeps older payloads valid with no modpack field', () => {
    expect(parseVisualResponse(response())?.servers[UUID].modpack).toBeNull();
  });

  it('rejects a malformed target instead of rendering an unrelated pack', () => {
    expect(parseVisualResponse(response({ modpack: { provider: 'curseforge', id: 'x', slug: null, source: 'manifest' } }))).toBeNull();
    expect(parseVisualResponse(response({ modpack: { provider: 'modrinth', id: null, slug: null, source: 'manifest' } }))).toBeNull();
    expect(parseVisualResponse(response({ modpack: { provider: 'curseforge', id: '715572', slug: null, source: 'search' } }))).toBeNull();
  });
});

describe('parseVisualResponse background candidates', () => {
  it('keeps the provider default tier after the pack gallery', () => {
    const parsed = parseVisualResponse(
      response({
        background: {
          candidates: [
            { url: 'https://media.forgecdn.net/gallery.png', source: 'modpack' },
            { url: 'https://cdn.example.com/curseforge.png', source: 'provider' },
          ],
        },
      })
    );

    expect(parsed?.servers[UUID].background.candidates).toEqual([
      { url: 'https://media.forgecdn.net/gallery.png', source: 'modpack' },
      { url: 'https://cdn.example.com/curseforge.png', source: 'provider' },
    ]);
  });

  it('still rejects an unknown source', () => {
    expect(
      parseVisualResponse(
        response({
          background: {
            candidates: [{ url: 'https://cdn.example.com/curseforge.png', source: 'magic' }],
          },
        })
      )
    ).toBeNull();
  });
});
