import { DEFAULT_SHORTCUT, normalizeShortcut } from './shortcuts';

export const NU_NAV_SORT_ORDERS = ['default', 'name', 'status', 'recent'] as const;
export type NuNavSortOrder = (typeof NU_NAV_SORT_ORDERS)[number];

export const NU_NAV_RECENT_LIMITS = [3, 5, 8] as const;

export interface NuNavSettings {
  showRecents: boolean;
  recentLimit: number;
  showFavorites: boolean;
  showOffline: boolean;
  sortOrder: NuNavSortOrder;
  shortcut: string;
}

export const DEFAULT_NU_NAV_SETTINGS: NuNavSettings = Object.freeze({
  showRecents: true,
  recentLimit: 5,
  showFavorites: true,
  showOffline: true,
  sortOrder: 'default',
  shortcut: DEFAULT_SHORTCUT,
});

let config: Record<string, unknown> = {};

/** Called once from setup(); config is untyped because it comes from the Panel. */
export function setNuNavConfig(raw: unknown): void {
  config =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readRecentLimit(value: unknown): number {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+$/.test(value)
        ? Number(value)
        : NaN;

  return (NU_NAV_RECENT_LIMITS as readonly number[]).includes(parsed)
    ? parsed
    : DEFAULT_NU_NAV_SETTINGS.recentLimit;
}

function readSortOrder(value: unknown): NuNavSortOrder {
  return (NU_NAV_SORT_ORDERS as readonly unknown[]).includes(value)
    ? (value as NuNavSortOrder)
    : DEFAULT_NU_NAV_SETTINGS.sortOrder;
}

/** Normalise panel-wide settings before the palette reads them. */
export function resolveNuNavSettings(): NuNavSettings {
  return {
    showRecents: readBoolean(config.showRecents, DEFAULT_NU_NAV_SETTINGS.showRecents),
    recentLimit: readRecentLimit(config.recentLimit),
    showFavorites: readBoolean(config.showFavorites, DEFAULT_NU_NAV_SETTINGS.showFavorites),
    showOffline: readBoolean(config.showOffline, DEFAULT_NU_NAV_SETTINGS.showOffline),
    sortOrder: readSortOrder(config.sortOrder),
    shortcut: normalizeShortcut(config.shortcut),
  };
}
