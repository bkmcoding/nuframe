import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NU_NAV_SETTINGS,
  resolveNuNavSettings,
  setNuNavConfig,
} from '../src/client/settings';

describe('NuNav settings', () => {
  beforeEach(() => setNuNavConfig({}));

  it('preserves existing behavior when config is absent', () => {
    expect(resolveNuNavSettings()).toEqual(DEFAULT_NU_NAV_SETTINGS);
    expect(resolveNuNavSettings()).toMatchObject({
      showRecents: true,
      recentLimit: 5,
      showFavorites: true,
      showOffline: true,
      sortOrder: 'default',
      shortcut: 'mod+k',
    });
  });

  it('normalizes panel values and rejects unsupported choices', () => {
    setNuNavConfig({
      showRecents: false,
      recentLimit: '8',
      showFavorites: false,
      showOffline: false,
      sortOrder: 'status',
      shortcut: 'MOD + SHIFT + P',
    });

    expect(resolveNuNavSettings()).toMatchObject({
      showRecents: false,
      recentLimit: 8,
      showFavorites: false,
      showOffline: false,
      sortOrder: 'status',
      shortcut: 'mod+shift+p',
    });
  });

  it('falls back safely for malformed settings', () => {
    setNuNavConfig({
      showRecents: 'yes',
      recentLimit: 4,
      sortOrder: 'sideways',
      shortcut: 'k',
    });

    expect(resolveNuNavSettings()).toEqual(DEFAULT_NU_NAV_SETTINGS);
  });
});
