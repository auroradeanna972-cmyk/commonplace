// The knowledge map's dots and lines: your topics, pages, books, films and series, quotes,
// boards and records, and the links between them (@ mentions, topics, topic parents, a
// quote's book, what's on a board). Kept apart from the screen so it can be tested.

import { dayTitle, refsOf, type Item } from '../db/model';

export type MapKind = 'topic' | 'page' | 'book' | 'show' | 'quote' | 'board' | 'record';

export const KINDS: { key: MapKind; label: string; letter: string }[] = [
  { key: 'topic', label: 'Topics', letter: 'T' },
  { key: 'page', label: 'Pages', letter: 'P' },
  { key: 'book', label: 'Books', letter: 'B' },
  { key: 'show', label: 'Films and series', letter: 'F' },
  { key: 'quote', label: 'Quotes', letter: 'Q' },
  { key: 'board', label: 'Boards', letter: 'D' },
  { key: 'record', label: 'Records', letter: 'R' },
];

export interface MapNode {
  id: string;
  kind: MapKind;
  label: string;
  what: string; // "Topic", "Day", "Recipe", "Film", "Quote from The Hobbit"…
  open: { name: 'topic' | 'page' | 'book' | 'show' | 'board' | 'record'; id: string };
}

/** A line between two dots. `within` means `a` sits in topic `b` (a page's topic, a topic's parent). */
export interface MapEdge {
  a: string;
  b: string;
  within: boolean;
}

export interface Graph {
  nodes: MapNode[];
  edges: MapEdge[];
}

const short = (s: string, n = 60) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** The dot for an item, or null if it doesn't go on the map. */
function nodeOf(item: Item, bookTitles: Map<string, string>): MapNode | null {
  if (item.deleted) return null;
  switch (item.kind) {
    case 'topic':
      return { id: item.id, kind: 'topic', label: item.title.trim() || 'Untitled topic', what: 'Topic', open: { name: 'topic', id: item.id } };
    case 'page': {
      const blank = !item.title.trim() && !item.text.trim() && !item.topics.length && !item.links.length;
      if (blank) return null;
      const label = item.day ? dayTitle(item.day) : item.title.trim() || short(item.text.split('\n')[0] ?? '', 40) || 'Untitled page';
      return { id: item.id, kind: 'page', label, what: item.recipe ? 'Recipe' : item.day ? 'Day' : 'Page', open: { name: 'page', id: item.id } };
    }
    case 'book':
      return { id: item.id, kind: 'book', label: item.title.trim() || 'Untitled book', what: 'Book', open: { name: 'book', id: item.id } };
    case 'show':
      return { id: item.id, kind: 'show', label: item.title.trim() || 'Untitled', what: item.format === 'series' ? 'Series' : 'Film', open: { name: 'show', id: item.id } };
    case 'quote': {
      const book = bookTitles.get(item.book);
      return { id: item.id, kind: 'quote', label: `“${short(item.text, 48)}”`, what: book ? `Quote from ${book}` : 'Quote', open: { name: 'book', id: item.book } };
    }
    case 'board':
      return { id: item.id, kind: 'board', label: item.title.trim() || 'Untitled board', what: 'Board', open: { name: 'board', id: item.id } };
    case 'record':
      return { id: item.id, kind: 'record', label: item.title.trim() || 'Untitled', what: 'Record', open: { name: 'record', id: item.id } };
    default:
      return null;
  }
}

/** Where an item sits: a page's or film's topics, a topic's parents. */
function within(item: Item): string[] {
  if (item.kind === 'page') return item.topics;
  if (item.kind === 'topic') return item.parents;
  if (item.kind === 'show') return item.topics ?? [];
  return [];
}

/** Every dot and line. A note on a board passes its links on to the board. */
export function buildGraph(items: Item[]): Graph {
  const live = items.filter((i) => !i.deleted);
  const bookTitles = new Map(live.flatMap((i) => (i.kind === 'book' ? [[i.id, i.title.trim()] as [string, string]] : [])));
  const nodes: MapNode[] = [];
  const ids = new Set<string>();
  for (const item of live) {
    const n = nodeOf(item, bookTitles);
    if (n) {
      nodes.push(n);
      ids.add(n.id);
    }
  }
  const notes = new Map(live.flatMap((i) => (i.kind === 'note' ? [[i.id, i.links] as [string, string[]]] : [])));
  const seen = new Map<string, MapEdge>();
  const add = (a: string, b: string, isWithin: boolean) => {
    if (a === b || !ids.has(a) || !ids.has(b)) return;
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    const had = seen.get(key);
    if (!had) seen.set(key, { a, b, within: isWithin });
    else if (isWithin && !had.within) seen.set(key, { a, b, within: true });
  };
  for (const item of live) {
    if (!ids.has(item.id)) continue;
    const parents = new Set(within(item));
    for (const r of refsOf(item)) {
      add(item.id, r, parents.has(r));
      if (item.kind === 'board') for (const l of notes.get(r) ?? []) add(item.id, l, false);
    }
    if (item.kind === 'quote') add(item.id, item.book, false);
  }
  return { nodes, edges: [...seen.values()] };
}

/** Each dot's neighbours. */
export function neighbours(g: Graph): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>(g.nodes.map((n) => [n.id, new Set<string>()]));
  for (const e of g.edges) {
    out.get(e.a)?.add(e.b);
    out.get(e.b)?.add(e.a);
  }
  return out;
}

/** The dots within `steps` links of `focus`, walking only through kinds that are shown (the focus always counts). */
export function around(g: Graph, focus: string, steps: number, kinds: Set<MapKind>): Set<string> {
  const near = neighbours(g);
  const kindOf = new Map(g.nodes.map((n) => [n.id, n.kind]));
  const out = new Set<string>([focus]);
  let edge = [focus];
  for (let s = 0; s < steps && edge.length; s++) {
    const next: string[] = [];
    for (const id of edge)
      for (const n of near.get(id) ?? [])
        if (!out.has(n) && kinds.has(kindOf.get(n)!)) {
          out.add(n);
          next.push(n);
        }
    edge = next;
  }
  return out;
}

/** The part of the map with these dots, and the lines between them. */
export function subgraph(g: Graph, keep: Set<string>): Graph {
  return { nodes: g.nodes.filter((n) => keep.has(n.id)), edges: g.edges.filter((e) => keep.has(e.a) && keep.has(e.b)) };
}

/** The dots of the kinds shown. */
export function ofKinds(g: Graph, kinds: Set<MapKind>): Set<string> {
  return new Set(g.nodes.filter((n) => kinds.has(n.kind)).map((n) => n.id));
}

/** How many lines each dot has. */
export function degrees(g: Graph): Map<string, number> {
  const out = new Map<string, number>(g.nodes.map((n) => [n.id, 0]));
  for (const e of g.edges) {
    out.set(e.a, (out.get(e.a) ?? 0) + 1);
    out.set(e.b, (out.get(e.b) ?? 0) + 1);
  }
  return out;
}

/** The kinds the whole map starts with: everything, or only topics, books and films when that's too many dots to draw well. */
export function startKinds(g: Graph, most = 1500): Set<MapKind> {
  const all = new Set(KINDS.map((k) => k.key));
  if (g.nodes.length <= most) return all;
  return new Set<MapKind>(['topic', 'book', 'show']);
}

/** Dots whose name has these words, names starting with them first. */
export function findOnMap(g: Graph, q: string, most = 12): MapNode[] {
  const words = q.toLocaleLowerCase('en-GB').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = g.nodes.filter((n) => {
    const l = n.label.toLocaleLowerCase('en-GB');
    return words.every((w) => l.includes(w));
  });
  const first = words[0];
  return hits.sort((a, b) => Number(!a.label.toLocaleLowerCase('en-GB').startsWith(first)) - Number(!b.label.toLocaleLowerCase('en-GB').startsWith(first)) || a.label.localeCompare(b.label, 'en-GB')).slice(0, most);
}

