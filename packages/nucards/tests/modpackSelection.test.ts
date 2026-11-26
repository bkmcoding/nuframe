import { describe, expect, it } from 'vitest';
import { selectCardModpack } from '../src/client/modpackSelection';

const LOCAL = {
  provider: 'modrinth' as const,
  id: '1KVo5zza',
  slug: 'fabulously-optimized',
};

describe('selectCardModpack', () => {
  it('prefers a manifest-derived CurseForge target over the local catalogue', () => {
    expect(
      selectCardModpack(
        {
          provider: 'curseforge',
          id: '715572',
          slug: null,
          source: 'manifest',
        },
        LOCAL
      )
    ).toEqual({
      target: { provider: 'curseforge', id: '715572', slug: null },
      source: 'manifest',
    });
  });

  it('keeps a bridge-owned configured target authoritative', () => {
    expect(
      selectCardModpack(
        {
          provider: 'curseforge',
          id: '715572',
          slug: 'all-the-mods-9',
          source: 'config',
        },
        null
      )
    ).toEqual({
      target: { provider: 'curseforge', id: '715572', slug: 'all-the-mods-9' },
      source: 'config',
    });
  });

  it('falls back to the local catalogue when the bridge has no target', () => {
    expect(selectCardModpack(null, LOCAL)).toEqual({ target: LOCAL, source: 'config' });
  });

  it('returns no target when neither source knows the pack', () => {
    expect(selectCardModpack(undefined, null)).toEqual({ target: null, source: null });
  });
});
