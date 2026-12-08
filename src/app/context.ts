// The open store, shared with every screen, plus a hook that re-reads when items change.

import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type { Store } from '../db/store';
import type { Item } from '../db/model';

export const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('Store not ready');
  return s;
}

function sameDeps(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
}

/** By default a screen isn't read again for handwriting saves: they come often while writing, and are big. */
const notJustInk = (changed: Item[]) => changed.some((i) => i.kind !== 'ink');

/**
 * Runs `load` now and again whenever something is saved, keeping the last result.
 * `deps` restart it (for example a different page id). A result loaded for other
 * deps is never returned, so a screen can't show one page's data under another's id.
 * `watch` says which saves matter; by default anything but handwriting.
 */
export function useLive<T>(load: (store: Store) => Promise<T>, deps: unknown[], watch: (changed: Item[]) => boolean = notJustInk): T | undefined {
  const store = useStore();
  const [state, setState] = useState<{ deps: unknown[]; value: T } | null>(null);
  useEffect(() => {
    let alive = true;
    const run = () => load(store).then((value) => alive && setState({ deps, value }));
    void run();
    const off = store.subscribe((changed) => {
      if (watch(changed)) void run();
    });
    return () => {
      alive = false;
      off();
    };
  }, deps);
  return state && sameDeps(state.deps, deps) ? state.value : undefined;
}
