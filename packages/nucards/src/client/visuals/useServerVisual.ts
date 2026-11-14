import { useEffect, useState } from 'react';
import { getVisualStore } from './store';
import { EMPTY_VISUAL_SNAPSHOT, type ServerVisual, type VisualSnapshot } from './types';

/** Subscribe one card to the shared store; never fetch from the card. */
export function useServerVisual(uuid: string): ServerVisual | undefined {
  const [store] = useState(getVisualStore);
  const [snapshot, setSnapshot] = useState<VisualSnapshot>(
    () => store?.getSnapshot() ?? EMPTY_VISUAL_SNAPSHOT
  );

  useEffect(() => {
    if (!store) return;

    let alive = true;
    const update = () => {
      if (alive) setSnapshot(store.getSnapshot());
    };
    const unsubscribe = store.subscribe(update);
    update();
    void store.ensure([uuid]);

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [store, uuid]);

  return uuid ? snapshot.entries[uuid.toLowerCase()] : undefined;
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
