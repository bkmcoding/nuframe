import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { getVisualStore } from './store';
import type { ServerVisual } from './types';

/**
 * Subscribe one card to its own entry in the shared store.
 *
 * The store still notifies every listener, but `useSyncExternalStore` compares
 * the selected visual by reference. A publish that only changed another server
 * returns the same object here and React bails out without rendering the card.
 */
export function useServerVisual(uuid: string): ServerVisual | undefined {
  const [store] = useState(getVisualStore);
  const normalized = uuid.trim().toLowerCase();

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!store) return () => {};
      const unsubscribe = store.subscribe(onStoreChange);
      void store.ensure([normalized]);
      return unsubscribe;
    },
    [store, normalized]
  );

  const getSnapshot = useCallback(
    () => (store ? store.get(normalized) : undefined),
    [store, normalized]
  );

  // The extension is client-rendered; using the same reader for the server
  // snapshot keeps the static-markup tests (which install a store) honest.
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Prime a page's whole visible set in one batch. */
export function useVisualBatch(uuids: readonly string[]): void {
  const signature = Array.from(new Set(uuids.filter(Boolean))).sort().join('|');

  useEffect(() => {
    if (!signature) return;
    const store = getVisualStore();
    if (!store) return;
    void store.ensure(signature.split('|'));
  }, [signature]);
}
