import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NU_CONSOLE_SETTINGS,
  resolveNuConsoleSettings,
  setNuConsoleConfig,
} from '../src/client/settings';

describe('nuconsole settings', () => {
  beforeEach(() => setNuConsoleConfig({}));

  it('preserves the current console defaults', () => {
    expect(resolveNuConsoleSettings()).toEqual(DEFAULT_NU_CONSOLE_SETTINGS);
    expect(DEFAULT_NU_CONSOLE_SETTINGS).toMatchObject({
      defaultTab: 'terminal',
      bufferSize: 500,
      autoFollow: true,
      showTimestamps: false,
      density: 'comfortable',
      copyFormat: 'report',
    });
  });

  it('reads the configured values and normalises numeric buffer sizes', () => {
    setNuConsoleConfig({
      defaultTab: 'logs',
      bufferSize: '1000',
      autoFollow: false,
      showTimestamps: true,
      density: 'compact',
      copyFormat: 'markdown',
    });

    expect(resolveNuConsoleSettings()).toEqual({
      defaultTab: 'logs',
      bufferSize: 1000,
      autoFollow: false,
      showTimestamps: true,
      density: 'compact',
      copyFormat: 'markdown',
    });
  });

  it('falls back safely when a stored value is invalid', () => {
    setNuConsoleConfig({
      defaultTab: 'files',
      bufferSize: 999,
      autoFollow: 'no',
      showTimestamps: 'yes',
      density: 'airy',
      copyFormat: 'xml',
    });

    expect(resolveNuConsoleSettings()).toEqual(DEFAULT_NU_CONSOLE_SETTINGS);
  });
});
