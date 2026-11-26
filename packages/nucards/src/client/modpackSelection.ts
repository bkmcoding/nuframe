import type { ModpackTarget } from './modpackTypes';
import type { VisualModpack } from './visuals/types';

/** The card's visible source values. `manifest` is bridge-only. */
export type CardModpackSource = 'config' | 'manifest' | 'egg' | 'name';

export interface CardModpackSelection {
  target: ModpackTarget | null;
  source: CardModpackSource | null;
}

/**
 * The server bridge resolves manifests through Wings and is authoritative when
 * it has a target. The local catalogue remains the fallback when the bridge is
 * unknown, unavailable, or has no match.
 */
export function selectCardModpack(
  bridge: VisualModpack | null | undefined,
  local: ModpackTarget | null
): CardModpackSelection {
  if (bridge) {
    return {
      target: {
        provider: bridge.provider,
        id: bridge.id,
        slug: bridge.slug,
      },
      source: bridge.source === 'manifest' ? 'manifest' : 'config',
    };
  }

  return local ? { target: local, source: 'config' } : { target: null, source: null };
}
