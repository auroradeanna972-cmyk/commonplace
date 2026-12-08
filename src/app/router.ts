// Routes live in the address's #, so they work from any folder and offline.

import { useEffect, useState } from 'preact/hooks';

export type Route =
  | { name: 'today' }
  | { name: 'day'; day: string }
  | { name: 'page'; id: string }
  | { name: 'notebooks' }
  | { name: 'notebook'; id: string }
  | { name: 'recipes' }
  | { name: 'library' }
  | { name: 'book'; id: string }
  | { name: 'scan'; today?: boolean }
  | { name: 'import' }
  | { name: 'reading' }
  | { name: 'media' }
  | { name: 'show'; id: string }
  | { name: 'media-import' }
  | { name: 'boards' }
  | { name: 'board'; id: string }
  | { name: 'note'; id: string }
  | { name: 'watching' }
  | { name: 'collections' }
  | { name: 'collection'; id: string }
  | { name: 'record'; id: string }
  | { name: 'topics' }
  | { name: 'topic'; id: string }
  | { name: 'contents' }
  | { name: 'map'; id: string | null }
  | { name: 'search'; q: string }
  | { name: 'settings' }
  | { name: 'template'; id: string };

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [head, arg] = path.split('/').map(decodeURIComponent);
  switch (head) {
    case 'day':
      return /^\d{4}-\d{2}-\d{2}$/.test(arg ?? '') ? { name: 'day', day: arg } : { name: 'today' };
    case 'page':
      return arg ? { name: 'page', id: arg } : { name: 'today' };
    case 'notebooks':
      return { name: 'notebooks' };
    case 'recipes':
      return { name: 'recipes' };
    case 'notebook':
      return arg ? { name: 'notebook', id: arg } : { name: 'notebooks' };
    case 'library':
      return { name: 'library' };
    case 'scan':
      return arg === 'today' ? { name: 'scan', today: true } : { name: 'scan' };
    case 'import':
      return { name: 'import' };
    case 'reading':
      return { name: 'reading' };
    case 'book':
      return arg ? { name: 'book', id: arg } : { name: 'library' };
    case 'media':
      return { name: 'media' };
    case 'show':
      return arg ? { name: 'show', id: arg } : { name: 'media' };
    case 'media-import':
      return { name: 'media-import' };
    case 'boards':
      return { name: 'boards' };
    case 'board':
      return arg ? { name: 'board', id: arg } : { name: 'boards' };
    case 'note':
      return arg ? { name: 'note', id: arg } : { name: 'boards' };
    case 'watching':
      return { name: 'watching' };
    case 'collections':
      return { name: 'collections' };
    case 'collection':
      return arg ? { name: 'collection', id: arg } : { name: 'collections' };
    case 'record':
      return arg ? { name: 'record', id: arg } : { name: 'collections' };
    case 'topics':
      return { name: 'topics' };
    case 'topic':
      return arg ? { name: 'topic', id: arg } : { name: 'topics' };
    case 'contents':
      return { name: 'contents' };
    case 'map':
      return { name: 'map', id: arg || null };
    case 'search':
      return { name: 'search', q: new URLSearchParams(query).get('q') ?? '' };
    case 'settings':
      return { name: 'settings' };
    case 'template':
      return arg ? { name: 'template', id: arg } : { name: 'settings' };
    default:
      return { name: 'today' };
  }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'day':
      return `#/day/${route.day}`;
    case 'page':
      return `#/page/${encodeURIComponent(route.id)}`;
    case 'topic':
      return `#/topic/${encodeURIComponent(route.id)}`;
    case 'notebook':
      return `#/notebook/${encodeURIComponent(route.id)}`;
    case 'show':
      return `#/show/${encodeURIComponent(route.id)}`;
    case 'board':
      return `#/board/${encodeURIComponent(route.id)}`;
    case 'note':
      return `#/note/${encodeURIComponent(route.id)}`;
    case 'book':
      return `#/book/${encodeURIComponent(route.id)}`;
    case 'template':
    case 'collection':
    case 'record':
      return `#/${route.name}/${encodeURIComponent(route.id)}`;
    case 'scan':
      return route.today ? '#/scan/today' : '#/scan';
    case 'map':
      return route.id ? `#/map/${encodeURIComponent(route.id)}` : '#/map';
    case 'search':
      return route.q ? `#/search?q=${encodeURIComponent(route.q)}` : '#/search';
    default:
      return `#/${route.name}`;
  }
}

export function go(route: Route, replace = false): void {
  const h = href(route);
  if (replace) history.replaceState(null, '', h);
  else location.hash = h;
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

// A screen can say which section it belongs to when its address doesn't (a page
// in a notebook has a page address, but belongs to Notebooks).
let section: Route['name'] | null = null;
const sectionListeners = new Set<() => void>();

export function setSection(name: Route['name'] | null): void {
  section = name;
  sectionListeners.forEach((fn) => fn());
}

export function useSection(): Route['name'] | null {
  const [s, set] = useState(section);
  useEffect(() => {
    const on = () => set(section);
    sectionListeners.add(on);
    return () => void sectionListeners.delete(on);
  }, []);
  return s;
}
