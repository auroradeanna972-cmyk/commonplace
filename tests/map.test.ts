import { describe, expect, it } from 'vitest';
import type { Item } from '../src/db/model';
import { around, buildGraph, degrees, findOnMap, KINDS, ofKinds, startKinds, subgraph, type Graph } from '../src/map/graph';
import { areas, bounds, layout } from '../src/map/layout';

// Made-up sample items only.
const base = { created: 1, updated: 1, deleted: false, source: 'app', refs: [] };
const topic = (id: string, title: string, parents: string[] = []) => ({ ...base, id, kind: 'topic', title, aliases: [], parents, doc: null, text: '', links: [] }) as unknown as Item;
const page = (id: string, title: string, topics: string[] = [], links: string[] = [], extra = {}) =>
  ({ ...base, id, kind: 'page', title, day: null, doc: null, text: '', topics, links, ...extra }) as unknown as Item;
const book = (id: string, title: string) => ({ ...base, id, kind: 'book', title, links: [] }) as unknown as Item;
const show = (id: string, title: string, topics: string[] = []) => ({ ...base, id, kind: 'show', title, format: 'film', links: [], topics }) as unknown as Item;
const quote = (id: string, bookId: string, text: string) => ({ ...base, id, kind: 'quote', book: bookId, text, page: '' }) as unknown as Item;
const note = (id: string, links: string[]) => ({ ...base, id, kind: 'note', doc: null, text: 'n', links }) as unknown as Item;
const board = (id: string, title: string, items: string[]) => ({ ...base, id, kind: 'board', title, cards: items.map((item) => ({ item })) }) as unknown as Item;

const items: Item[] = [
  topic('t-pol', 'Politics'),
  topic('t-ir', 'International relations', ['t-pol']),
  topic('t-cl', 'Classics'),
  page('p1', 'Notes on realism', ['t-ir'], ['b1']),
  page('p2', '', [], []), // blank: left off
  page('p3', 'Odyssey thoughts', ['t-cl'], []),
  { ...(page('p4', 'Gone', ['t-cl']) as object), deleted: true } as Item,
  book('b1', 'Made-up Politics Book'),
  quote('q1', 'b1', 'A made-up line about states and power'),
  show('s1', 'Sample Film', ['t-pol']),
  note('n1', ['p3']),
  board('bd1', 'Sample board', ['n1', 'b1']),
];

describe('dots and lines', () => {
  const g = buildGraph(items);

  it('puts your things on the map, leaving out blank and deleted pages and notes', () => {
    expect(g.nodes.map((n) => n.id).sort()).toEqual(['b1', 'bd1', 'p1', 'p3', 'q1', 's1', 't-cl', 't-ir', 't-pol']);
    expect(g.nodes.find((n) => n.id === 'q1')).toMatchObject({ kind: 'quote', what: 'Quote from Made-up Politics Book', open: { name: 'book', id: 'b1' } });
    expect(g.nodes.find((n) => n.id === 's1')?.what).toBe('Film');
  });

  it('links topics, mentions, quotes and boards, marking what sits in a topic', () => {
    const has = (a: string, b: string) => g.edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    expect(has('p1', 't-ir')?.within).toBe(true);
    expect(has('t-ir', 't-pol')?.within).toBe(true);
    expect(has('s1', 't-pol')?.within).toBe(true);
    expect(has('p1', 'b1')?.within).toBe(false);
    expect(has('q1', 'b1')).toBeTruthy();
    expect(has('bd1', 'b1')).toBeTruthy();
    expect(has('bd1', 'p3')).toBeTruthy(); // through the note on the board
    expect(g.edges.filter((e) => e.a === 'p1' && e.b === 'b1').length + g.edges.filter((e) => e.a === 'b1' && e.b === 'p1').length).toBe(1);
    expect(degrees(g).get('b1')).toBe(3);
  });

  it('spreads out from one thing by steps, through the kinds shown', () => {
    const all = new Set(KINDS.map((k) => k.key));
    expect([...around(g, 'b1', 1, all)].sort()).toEqual(['b1', 'bd1', 'p1', 'q1']);
    expect(around(g, 'b1', 2, all).has('t-ir')).toBe(true);
    expect(around(g, 'b1', 2, new Set(['book', 'topic'] as const)).has('t-ir')).toBe(false); // not through pages
    const sub = subgraph(g, around(g, 'b1', 1, all));
    expect(sub.edges.every((e) => sub.nodes.some((n) => n.id === e.a) && sub.nodes.some((n) => n.id === e.b))).toBe(true);
    expect([...ofKinds(g, new Set(['topic']))].sort()).toEqual(['t-cl', 't-ir', 't-pol']);
  });

  it('starts big maps with topics, books and films only', () => {
    expect(startKinds(g).size).toBe(KINDS.length);
    expect([...startKinds(g, 3)].sort()).toEqual(['book', 'show', 'topic']);
  });

  it('finds by name, names starting with the words first', () => {
    expect(findOnMap(g, 'pol').map((n) => n.label)).toEqual(['Politics', 'Made-up Politics Book']);
    expect(findOnMap(g, '  ')).toEqual([]);
  });
});

/** A made-up map: topics, each with pages in it, and a few links between pages. */
function sample(topics = 6, per = 8): Graph {
  const its: Item[] = [];
  for (let t = 0; t < topics; t++) {
    its.push(topic(`t${t}`, `Topic ${t}`));
    for (let p = 0; p < per; p++) its.push(page(`t${t}p${p}`, `Page ${t}.${p}`, [`t${t}`], p === 0 && t > 0 ? [`t${t - 1}p1`] : []));
  }
  return buildGraph(its);
}

describe('laying it out', () => {
  const g = sample();
  const at = layout(g);
  const dist = (a: string, b: string) => Math.hypot(at.get(a)!.x - at.get(b)!.x, at.get(a)!.y - at.get(b)!.y);

  it('lands the same way every time, with every dot somewhere real', () => {
    const again = layout(g);
    for (const n of g.nodes) {
      expect(Number.isFinite(at.get(n.id)!.x)).toBe(true);
      expect(again.get(n.id)).toEqual(at.get(n.id));
    }
  });

  it('keeps things near their topic and apart from other topics', () => {
    let near = 0;
    let far = 0;
    for (let p = 0; p < 8; p++) {
      near += dist(`t0p${p}`, 't0');
      far += dist(`t0p${p}`, 't3');
    }
    expect(near).toBeLessThan(far / 2);
  });

  it('keeps dots from sitting on top of each other', () => {
    const ids = g.nodes.map((n) => n.id);
    let closest = Infinity;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) closest = Math.min(closest, dist(ids[i], ids[j]));
    expect(closest).toBeGreaterThan(8);
  });

  it('draws each topic\'s area round what sits in it', () => {
    const list = areas(g, at);
    expect(list).toHaveLength(6);
    for (const a of list) for (let p = 0; p < 8; p++) expect(dist(`${a.id}p${p}`, a.id)).toBeLessThan(a.r);
    expect(list[0].r).toBeGreaterThanOrEqual(list[list.length - 1].r);
    const box = bounds(at.values());
    expect(box.x1).toBeGreaterThan(box.x0);
    expect(bounds([])).toEqual({ x0: -100, y0: -100, x1: 100, y1: 100 });
  });

  it('copes with a big map quickly', () => {
    const big = sample(40, 30); // 1,240 dots
    const start = performance.now();
    layout(big);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
