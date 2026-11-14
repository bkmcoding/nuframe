import type { CopyFormat } from './logEngine';

export type ConsoleTab = 'terminal' | 'logs';
export type LogDensity = 'comfortable' | 'compact';

export const BUFFER_SIZE_OPTIONS = [100, 250, 500, 1000] as const;

export interface NuConsoleSettings {
  defaultTab: ConsoleTab;
  bufferSize: number;
  autoFollow: boolean;
  showTimestamps: boolean;
  density: LogDensity;
  copyFormat: CopyFormat;
}

export const DEFAULT_NU_CONSOLE_SETTINGS: NuConsoleSettings = Object.freeze({
  defaultTab: 'terminal',
  bufferSize: 500,
  autoFollow: true,
  showTimestamps: false,
  density: 'comfortable',
  copyFormat: 'report',
});

let config: Record<string, unknown> = {};

/** Called once from setup(); config is untyped because it comes from the Panel. */
export function setNuConsoleConfig(raw: unknown): void {
  config =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
}

function isBufferSize(value: unknown): value is (typeof BUFFER_SIZE_OPTIONS)[number] {
  return (
    typeof value === 'number' &&
    (BUFFER_SIZE_OPTIONS as readonly number[]).includes(value)
  );
}

function readBufferSize(value: unknown): number {
  if (isBufferSize(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (isBufferSize(parsed)) return parsed;
  }
  return DEFAULT_NU_CONSOLE_SETTINGS.bufferSize;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readDefaultTab(value: unknown): ConsoleTab {
  return value === 'logs' ? 'logs' : 'terminal';
}

function readDensity(value: unknown): LogDensity {
  return value === 'compact' ? 'compact' : 'comfortable';
}

function readCopyFormat(value: unknown): CopyFormat {
  return value === 'lines' || value === 'markdown' ? value : 'report';
}

/** Normalise panel-wide settings before any component reads them. */
export function resolveNuConsoleSettings(): NuConsoleSettings {
  return {
    defaultTab: readDefaultTab(config.defaultTab),
    bufferSize: readBufferSize(config.bufferSize),
    autoFollow: readBoolean(config.autoFollow, DEFAULT_NU_CONSOLE_SETTINGS.autoFollow),
    showTimestamps: readBoolean(
      config.showTimestamps,
      DEFAULT_NU_CONSOLE_SETTINGS.showTimestamps
    ),
    density: readDensity(config.density),
    copyFormat: readCopyFormat(config.copyFormat),
  };
}
