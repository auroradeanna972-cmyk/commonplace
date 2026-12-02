// The open store, shared with every screen, plus a hook that re-reads when items change.

import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type { Store } from '../db/store';

export const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('Store not ready');
  return s;
}

/**
 * Runs `load` now and again whenever anything is saved, keeping the last result.
 * `deps` restart it (for example a different page id).
 */
export function useLive<T>(load: (store: Store) => Promise<T>, deps: unknown[]): T | undefined {
  const store = useStore();
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let alive = true;
    const run = () => load(store).then((v) => alive && setValue(() => v));
    void run();
    const off = store.subscribe(() => void run());
    return () => {
      alive = false;
      off();
    };
  }, deps);
  return value;
}
