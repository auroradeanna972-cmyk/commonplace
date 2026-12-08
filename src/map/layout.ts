// Laying the knowledge map out: linked dots pull together, all dots push apart, and things
// sit close to their topics. The same map always lands the same way (no randomness).

import type { Graph } from './graph';

export interface Point {
  x: number;
  y: number;
}

/** A topic's area: a circle round the topic and what sits in it. */
export interface Area {
  id: string;
  x: number;
  y: number;
  r: number;
}

const CELL = 140; // how far a dot's push reaches
const PUSH = 2600;
const LINK = 120;
const WITHIN = 70;

/** A small, steady number from an id, 0 to 1. */
function hash01(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 2 ** 32;
}

/** Where every dot goes. */
export function layout(g: Graph, iterations = 300): Map<string, Point> {
  const n = g.nodes.length;
  const index = new Map(g.nodes.map((node, i) => [node.id, i]));
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  // Topics first, on a sunflower spiral; everything else starts beside the first thing it sits in or links to.
  const order = g.nodes.map((_, i) => i).sort((a, b) => Number(g.nodes[a].kind !== 'topic') - Number(g.nodes[b].kind !== 'topic') || (g.nodes[a].id < g.nodes[b].id ? -1 : 1));
  const firstLink = new Map<number, number>();
  for (const e of g.edges) {
    const a = index.get(e.a)!;
    const b = index.get(e.b)!;
    if (!firstLink.has(a) || e.within) firstLink.set(a, b);
    if (!firstLink.has(b)) firstLink.set(b, a);
  }
  const placed = new Uint8Array(n);
  order.forEach((i, k) => {
    const near = firstLink.get(i);
    const h = hash01(g.nodes[i].id);
    if (near !== undefined && placed[near]) {
      xs[i] = xs[near] + Math.cos(h * 2 * Math.PI) * 40;
      ys[i] = ys[near] + Math.sin(h * 2 * Math.PI) * 40;
    } else {
      const r = 60 * Math.sqrt(k + 1);
      const a = (k + 1) * 2.399963;
      xs[i] = Math.cos(a) * r;
      ys[i] = Math.sin(a) * r;
    }
    placed[i] = 1;
  });

  const edges = g.edges.map((e) => [index.get(e.a)!, index.get(e.b)!, e.within ? 1 : 0] as const);
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  for (let it = 0; it < iterations; it++) {
    const t = 1 - it / iterations;
    dx.fill(0);
    dy.fill(0);
    // Push apart, only from dots in the same or next grid cells.
    const grid = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      const key = `${Math.floor(xs[i] / CELL)},${Math.floor(ys[i] / CELL)}`;
      const cell = grid.get(key);
      if (cell) cell.push(i);
      else grid.set(key, [i]);
    }
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(xs[i] / CELL);
      const cy = Math.floor(ys[i] / CELL);
      for (let ox = -1; ox <= 1; ox++)
        for (let oy = -1; oy <= 1; oy++) {
          const cell = grid.get(`${cx + ox},${cy + oy}`);
          if (!cell) continue;
          for (const j of cell) {
            if (j <= i) continue;
            let ddx = xs[i] - xs[j];
            let ddy = ys[i] - ys[j];
            let d2 = ddx * ddx + ddy * ddy;
            if (d2 < 0.01) {
              // On top of each other: part them in a steady direction.
              const a = hash01(g.nodes[i].id + g.nodes[j].id) * 2 * Math.PI;
              ddx = Math.cos(a);
              ddy = Math.sin(a);
              d2 = 1;
            }
            if (d2 > CELL * CELL * 2) continue;
            const f = PUSH / d2;
            const d = Math.sqrt(d2);
            dx[i] += (ddx / d) * f;
            dy[i] += (ddy / d) * f;
            dx[j] -= (ddx / d) * f;
            dy[j] -= (ddy / d) * f;
          }
        }
    }
    // Pull linked dots together; things in a topic closer still.
    for (const [a, b, w] of edges) {
      const ddx = xs[b] - xs[a];
      const ddy = ys[b] - ys[a];
      const d = Math.max(0.01, Math.hypot(ddx, ddy));
      const f = (d - (w ? WITHIN : LINK)) * (w ? 0.12 : 0.06);
      dx[a] += (ddx / d) * f;
      dy[a] += (ddy / d) * f;
      dx[b] -= (ddx / d) * f;
      dy[b] -= (ddy / d) * f;
    }
    // A gentle pull to the middle keeps separate clusters near each other.
    const most = 40 * t + 1;
    for (let i = 0; i < n; i++) {
      dx[i] -= xs[i] * 0.004;
      dy[i] -= ys[i] * 0.004;
      const len = Math.hypot(dx[i], dy[i]);
      const k = len > most ? most / len : 1;
      xs[i] += dx[i] * k;
      ys[i] += dy[i] * k;
    }
  }
  return new Map(g.nodes.map((node, i) => [node.id, { x: xs[i], y: ys[i] }]));
}

/** Each topic's area: round the topic and everything that sits in it, biggest first (drawn first). */
export function areas(g: Graph, at: Map<string, Point>): Area[] {
  const out = new Map<string, Area>();
  for (const node of g.nodes) if (node.kind === 'topic') out.set(node.id, { id: node.id, ...at.get(node.id)!, r: 34 });
  for (const e of g.edges) {
    if (!e.within) continue;
    const area = out.get(e.b);
    const p = at.get(e.a);
    if (!area || !p) continue;
    area.r = Math.max(area.r, Math.hypot(p.x - area.x, p.y - area.y) + 26);
  }
  return [...out.values()].filter((a) => a.r > 34).sort((a, b) => b.r - a.r);
}

/** The box round every dot. */
export function bounds(at: Iterable<Point>): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of at) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  if (x0 === Infinity) return { x0: -100, y0: -100, x1: 100, y1: 100 };
  return { x0, y0, x1, y1 };
}
