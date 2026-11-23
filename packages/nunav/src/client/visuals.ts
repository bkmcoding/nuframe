import { useEffect, useMemo, useState } from 'react';

/**
 * NuNav deliberately has no NuCards import or package dependency. It reads the
 * versioned runtime contract NuCards installs, and falls back to initials when
 * that contract is absent or incompatible.
 */
export const VISUALS_READY_EVENT = 'nupanel:visuals-ready';

export interface SharedVisualCandidate {
  url: string;
}

export interface SharedServerVisual {
  revision?: string;
  identity?: {
    label?: string;
    /** NuCards' canonical game glyph; validated by the row before use. */
    glyph?: string;
    gameKey?: string | null;
  };
  background?: {
    candidates?: SharedVisualCandidate[];
  };
  icon?: {
    url?: string;
  } | null;
  pluginIcons?: unknown;
  capabilities?: {
    plugins?: boolean;
  };
}

export interface SharedVisualStore {
  version: 1;
  storeId: string;
  ensure(uuids: string[], options?: { force?: boolean }): Promise<void>;
  get(uuid: string): SharedServerVisual | undefined;
  subscribe(listener: () => void): () => void;
}

function isStore(value: unknown): value is SharedVisualStore {
  if (!value || typeof value !== 'object') return false;
  const store = value as Partial<SharedVisualStore>;
  return (
    store.version === 1 &&
    typeof store.storeId === 'string' &&
    typeof store.ensure === 'function' &&
    typeof store.get === 'function' &&
    typeof store.subscribe === 'function'
  );
}

export function readVisualStore(): SharedVisualStore | null {
  if (typeof window === 'undefined') return null;
  const store = (window as Window & { __nuPanelVisualsV1?: unknown }).__nuPanelVisualsV1;
  return isStore(store) ? store : null;
}

/**
 * Watches the version 1 ready event and re-checks the global immediately after
 * subscribing, so a store installed just before the listener is still found.
 * Returns the cleanup that closes the event window.
 */
export function watchVisualStore(
  onStore: (store: SharedVisualStore) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  let active = true;
  let boundStoreId: string | null = null;
  const check = () => {
    if (!active) return;
    const store = readVisualStore();
    if (!store || store.storeId === boundStoreId) return;
    boundStoreId = store.storeId;
    onStore(store);
  };
  const onReady = (event: Event) => {
    const detail = (event as CustomEvent<{ version?: number }>).detail;
    if (detail?.version === 1) check();
  };

  window.addEventListener(VISUALS_READY_EVENT, onReady);
  check();

  return () => {
    active = false;
    window.removeEventListener(VISUALS_READY_EVENT, onReady);
  };
}

/**
 * The palette owns the binding window: opening re-checks a store that may have
 * been installed while closed, and closing removes the listener and subscription.
 */
export function useSharedVisuals(
  active: boolean,
  uuids: readonly string[]
): Record<string, SharedServerVisual | undefined> {
  const keys = useMemo(
    () =>
      Array.from(
        new Set(uuids.map((uuid) => uuid.trim().toLowerCase()).filter(Boolean))
      ).sort(),
    [uuids]
  );
  const [store, setStore] = useState<SharedVisualStore | null>(readVisualStore);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!active) return;

    return watchVisualStore((next) => {
      setStore((current) => (current?.storeId === next.storeId ? current : next));
    });
  }, [active]);

  useEffect(() => {
    if (!active || !store) return;

    let alive = true;
    const update = () => {
      if (alive) setVersion((current) => current + 1);
    };
    const unsubscribe = store.subscribe(update);
    update();

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [active, store]);

  useEffect(() => {
    if (!active || !store || keys.length === 0) return;
    void store.ensure(keys);
  }, [active, keys, store]);

  return useMemo(() => {
    // `version` is intentional: the store notifies subscribers after each
    // completed batch. `active` forces a fresh read on reopen, when updates may
    // have landed while no subscription was attached.
    void version;
    const visuals: Record<string, SharedServerVisual | undefined> = {};
    if (!store) return visuals;
    for (const uuid of keys) visuals[uuid] = store.get(uuid);
    return visuals;
  }, [active, keys, store, version]);
}
