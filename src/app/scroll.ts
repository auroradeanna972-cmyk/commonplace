// Where the main panel is scrolled, per screen you visit. A new screen starts at the
// top; Back and Forward return you to where you were (the browser only does this for
// the window, and the app scrolls its main panel instead).

import { useEffect } from 'preact/hooks';

/** The part of an address that names the screen ('#/search?q=x' → '#/search'): typing in a search box doesn't move you. */
export function screenOf(hash: string): string {
  return hash.split('?')[0] || '#/';
}

const saved = new Map<string, number>();
let counter = 0;

/** This history entry's key, giving it one if it hasn't got one (a new visit). Returns whether it was new. */
function entryKey(): { key: string; fresh: boolean } {
  const state = history.state as { scrollKey?: string } | null;
  if (state?.scrollKey) return { key: state.scrollKey, fresh: false };
  const key = `${Date.now().toString(36)}-${++counter}`;
  history.replaceState({ ...(state ?? {}), scrollKey: key }, '');
  return { key, fresh: true };
}

/** Keeps the main panel's scroll per history entry: top for a new screen, where you were for Back and Forward. */
export function useScrollMemory(panelId: string): void {
  useEffect(() => {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    let current = entryKey().key;
    let screen = screenOf(location.hash);
    let stopRestore = () => {};

    const onScroll = () => saved.set(current, panel.scrollTop);

    const onChange = () => {
      stopRestore();
      const next = screenOf(location.hash);
      const { key, fresh } = entryKey();
      current = key;
      if (next === screen && fresh) return; // the same screen, only its query changed
      screen = next;
      const want = fresh ? 0 : (saved.get(key) ?? 0);
      panel.scrollTop = want;
      if (want === 0) return;
      // Screens load their content a moment later, so keep trying until there's room (up to 2 seconds).
      const until = Date.now() + 2000;
      let timer = 0;
      const again = () => {
        panel.scrollTop = want;
        if (Math.abs(panel.scrollTop - want) > 1 && Date.now() < until) timer = window.setTimeout(again, 40);
      };
      timer = window.setTimeout(again, 0);
      const cancel = () => window.clearTimeout(timer);
      // Scrolling or tapping yourself stops it.
      panel.addEventListener('wheel', cancel, { once: true, passive: true });
      panel.addEventListener('touchstart', cancel, { once: true, passive: true });
      stopRestore = () => {
        cancel();
        panel.removeEventListener('wheel', cancel);
        panel.removeEventListener('touchstart', cancel);
      };
    };

    panel.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('hashchange', onChange);
    return () => {
      stopRestore();
      panel.removeEventListener('scroll', onScroll);
      window.removeEventListener('hashchange', onChange);
    };
  }, [panelId]);
}
