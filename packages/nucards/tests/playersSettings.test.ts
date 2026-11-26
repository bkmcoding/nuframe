import { afterEach, describe, expect, it } from 'vitest';
import {
  MCSRVSTAT_CACHE_SECONDS,
  resolvePlayersSettings,
  setNuCardsConfig,
} from '../src/client/theme';

afterEach(() => {
  setNuCardsConfig({});
});

describe('resolvePlayersSettings player cache age', () => {
  it('defaults to the provider cache window', () => {
    setNuCardsConfig({ playersProvider: 'mcsrvstat' });
    expect(resolvePlayersSettings().maxAgeMs).toBe(MCSRVSTAT_CACHE_SECONDS * 1000);
  });

  it('treats an older sub-300 value as the floor without rewriting config', () => {
    const config = { playersProvider: 'mcsrvstat', playersMaxAge: 30 };
    setNuCardsConfig(config);

    expect(resolvePlayersSettings().maxAgeMs).toBe(MCSRVSTAT_CACHE_SECONDS * 1000);
    expect(config.playersMaxAge).toBe(30);
  });

  it('honours a longer configured age', () => {
    setNuCardsConfig({ playersProvider: 'mcsrvstat', playersMaxAge: 600 });
    expect(resolvePlayersSettings().maxAgeMs).toBe(600_000);
  });

  it('keeps the configured age when no provider is enabled', () => {
    setNuCardsConfig({ playersProvider: 'none', playersMaxAge: 30 });
    expect(resolvePlayersSettings().maxAgeMs).toBe(30_000);
  });

  it('still caps the configured age at 24 hours', () => {
    setNuCardsConfig({ playersProvider: 'mcsrvstat', playersMaxAge: 200_000 });
    expect(resolvePlayersSettings().maxAgeMs).toBe(86_400_000);
  });
});
