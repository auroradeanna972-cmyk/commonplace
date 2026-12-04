// Mind maps on a board. A map is cards joined by `parent`: the centre is a 'node' card
// with no parent, every other node points at the card above it. Pure, so it's tested
// without a browser. Heights come from the screen (writing can make a node taller).

import type { BoardCard, StickyColour } from '../db/model';
import type { Box } from './boards';

export const NODE_W = 180;
export const NODE_H = 44;
export const ROOT_W = 220;
export const ROOT_H = 56;
const H_GAP = 64; // between a node and its children
const V_GAP = 16; // between siblings' branches

/** Main branches take these in turn; their children carry the same colour. */
export const BRANCH_COLOURS: StickyColour[] = ['sky', 'mint', 'peach', 'lilac', 'pink', 'butter'];

export type Heights = Record<string, number>;

const hOf = (c: BoardCard, hs: Heights) => Math.max(c.h, hs[c.id] ?? 0);

/** Whether a card is part of a mind map (its centre, or anything hanging from a node). */
export function inMap(c: BoardCard): boolean {
  return c.style === 'node' || !!c.parent;
}

export function isRoot(c: BoardCard): boolean {
  return c.style === 'node' && !c.parent;
}

/** A node's children, top to bottom. */
export function childrenOf(cards: BoardCard[], id: string): BoardCard[] {
  return cards.filter((c) => c.parent === id).sort((a, b) => a.y - b.y || a.x - b.x);
}

/** The centre of the map a card is in. */
export function rootOf(cards: BoardCard[], id: string): BoardCard | undefined {
  const byId = new Map(cards.map((c) => [c.id, c]));
  let c = byId.get(id);
  const seen = new Set<string>();
  while (c?.parent && !seen.has(c.id)) {
    seen.add(c.id);
    const up = byId.get(c.parent);
    if (!up) break;
    c = up;
  }
  return c;
}

/** A node and everything under it. */
export function branchIds(cards: BoardCard[], id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const c of cards) if (c.parent === out[i] && !out.includes(c.id)) out.push(c.id);
  return out;
}

/** Everything hidden under a folded node. */
export function hiddenIds(cards: BoardCard[]): Set<string> {
  const out = new Set<string>();
  for (const c of cards) if (c.folded) branchIds(cards, c.id).slice(1).forEach((id) => out.add(id));
  return out;
}

/** The main branch (child of the centre) a node belongs to; undefined for the centre. */
export function mainBranch(cards: BoardCard[], id: string): BoardCard | undefined {
  const byId = new Map(cards.map((c) => [c.id, c]));
  let c = byId.get(id);
  while (c?.parent) {
    const up = byId.get(c.parent);
    if (!up || !up.parent) return c;
    c = up;
  }
  return undefined;
}

/** Which side of the centre a node's branch sits on. */
export function sideOf(cards: BoardCard[], id: string): 'left' | 'right' {
  const root = rootOf(cards, id);
  const main = mainBranch(cards, id);
  if (!root || !main) return 'right';
  return main.x + main.w / 2 < root.x + root.w / 2 ? 'left' : 'right';
}

/** The colour a node is drawn in: its main branch's. The centre has none of its own. */
export function branchColour(cards: BoardCard[], id: string): StickyColour | null {
  return mainBranch(cards, id)?.colour ?? null;
}

/** The next colour for a new main branch: the one used least so far. */
export function nextBranchColour(cards: BoardCard[], rootId: string): StickyColour {
  const used = childrenOf(cards, rootId).map((c) => c.colour);
  return BRANCH_COLOURS.map((k, i) => ({ k, i, n: used.filter((u) => u === k).length })).sort((a, b) => a.n - b.n || a.i - b.i)[0].k;
}

const overlaps = (a: Box, b: Box, pad = 8) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** The bottom of a branch as drawn (folded branches count only the node). */
function branchBottom(cards: BoardCard[], id: string, hs: Heights): number {
  const hidden = hiddenIds(cards);
  return Math.max(...branchIds(cards, id).filter((x) => x === id || !hidden.has(x)).map((x) => {
    const c = cards.find((k) => k.id === x)!;
    return c.y + hOf(c, hs);
  }));
}

/** Moves a box down until it doesn't sit on any of the others. */
export function freeSpot(box: Box, others: Box[]): Box {
  const b = { ...box };
  for (let i = 0; i < 400 && others.some((o) => overlaps(b, o)); i++) b.y += 8;
  return b;
}

/**
 * Where a new child of `parent` goes: beside it on its side (a new main branch goes on
 * whichever side of the centre has fewer), below its other children, clear of the rest.
 */
export function childPlace(cards: BoardCard[], parent: BoardCard, size: { w: number; h: number }, hs: Heights = {}): { x: number; y: number } {
  const kids = childrenOf(cards, parent.id);
  let side = sideOf(cards, parent.id);
  if (isRoot(parent)) {
    const right = kids.filter((k) => sideOf(cards, k.id) === 'right').length;
    side = right <= kids.length - right ? 'right' : 'left';
  }
  const x = side === 'right' ? parent.x + parent.w + H_GAP : parent.x - H_GAP - size.w;
  const onSide = kids.filter((k) => (k.x + k.w / 2 < parent.x + parent.w / 2 ? 'left' : 'right') === side);
  const y = onSide.length ? Math.max(...onSide.map((k) => branchBottom(cards, k.id, hs))) + V_GAP : parent.y + hOf(parent, hs) / 2 - size.h / 2;
  const others = cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: hOf(c, hs) }));
  const b = freeSpot({ x, y, ...size }, others);
  return { x: Math.round(b.x), y: Math.round(b.y) };
}

/** Where a new sibling goes: just under this node's branch, clear of the rest. */
export function siblingPlace(cards: BoardCard[], node: BoardCard, size: { w: number; h: number }, hs: Heights = {}): { x: number; y: number } {
  const x = sideOf(cards, node.id) === 'left' ? node.x + node.w - size.w : node.x;
  const y = branchBottom(cards, node.id, hs) + V_GAP;
  const others = cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: hOf(c, hs) }));
  const b = freeSpot({ x, y, ...size }, others);
  return { x: Math.round(b.x), y: Math.round(b.y) };
}

/**
 * A neat layout for the map around `rootId`: the centre stays put, its main branches keep
 * their sides, each level is a column, and every branch is stacked so nothing overlaps.
 * Folded branches stay folded and move with their node. Returns new positions by card id.
 */
export function tidy(cards: BoardCard[], rootId: string, hs: Heights = {}): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  const root = cards.find((c) => c.id === rootId);
  if (!root) return out;
  const byId = new Map(cards.map((c) => [c.id, c]));
  const kidsOf = (id: string) => (byId.get(id)?.folded ? [] : childrenOf(cards, id));
  // How tall each branch is once stacked.
  const span = new Map<string, number>();
  const measure = (id: string): number => {
    const c = byId.get(id)!;
    const kids = kidsOf(id);
    const own = hOf(c, hs);
    const sum = kids.reduce((s, k) => s + measure(k.id), 0) + Math.max(0, kids.length - 1) * V_GAP;
    const v = Math.max(own, sum);
    span.set(id, v);
    return v;
  };
  const place = (id: string, side: 'left' | 'right', top: number, parent: { x: number; w: number }) => {
    const c = byId.get(id)!;
    const s = span.get(id)!;
    const x = side === 'right' ? parent.x + parent.w + H_GAP : parent.x - H_GAP - c.w;
    const y = top + s / 2 - hOf(c, hs) / 2;
    out.set(id, { x: Math.round(x), y: Math.round(y) });
    stack(id, side, { x, w: c.w }, y + hOf(c, hs) / 2);
  };
  const stack = (id: string, side: 'left' | 'right', at: { x: number; w: number }, mid: number) => {
    const kids = kidsOf(id);
    const total = kids.reduce((s, k) => s + span.get(k.id)!, 0) + Math.max(0, kids.length - 1) * V_GAP;
    let top = mid - total / 2;
    for (const k of kids) {
      place(k.id, side, top, at);
      top += span.get(k.id)! + V_GAP;
    }
  };
  const mains = childrenOf(cards, rootId);
  mains.forEach((m) => measure(m.id));
  const mid = root.y + hOf(root, hs) / 2;
  for (const side of ['right', 'left'] as const) {
    const these = mains.filter((m) => (m.x + m.w / 2 < root.x + root.w / 2 ? 'left' : 'right') === side);
    const total = these.reduce((s, k) => s + span.get(k.id)!, 0) + Math.max(0, these.length - 1) * V_GAP;
    let top = mid - total / 2;
    for (const m of these) {
      place(m.id, side, top, root);
      top += span.get(m.id)! + V_GAP;
    }
  }
  // Folded branches ride along with their node.
  for (const c of cards) {
    if (!c.folded) continue;
    const to = out.get(c.id);
    if (!to) continue;
    const dx = to.x - c.x;
    const dy = to.y - c.y;
    for (const id of branchIds(cards, c.id).slice(1)) {
      const k = byId.get(id)!;
      out.set(id, { x: k.x + dx, y: k.y + dy });
    }
  }
  return out;
}

/** The node to go to from `id` with an arrow key (when not typing). */
export function step(cards: BoardCard[], id: string, key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'): string | null {
  const c = cards.find((x) => x.id === id);
  if (!c) return null;
  const hidden = hiddenIds(cards);
  const kids = (n: string) => childrenOf(cards, n).filter((k) => !hidden.has(k.id));
  if (isRoot(c)) {
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null;
    const want = key === 'ArrowRight' ? 'right' : 'left';
    return kids(c.id).find((k) => sideOf(cards, k.id) === want)?.id ?? null;
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const sibs = kids(c.parent!).filter((k) => sideOf(cards, k.id) === sideOf(cards, c.id));
    const i = sibs.findIndex((k) => k.id === id);
    return sibs[i + (key === 'ArrowDown' ? 1 : -1)]?.id ?? null;
  }
  const outward = (key === 'ArrowRight') === (sideOf(cards, id) === 'right');
  if (outward) return kids(id)[0]?.id ?? null;
  return c.parent ?? null;
}

/** The connector from a parent to a child: a soft curve between their facing edges. */
export function branchPath(p: Box, c: Box): string {
  const right = c.x + c.w / 2 >= p.x + p.w / 2;
  const x1 = right ? p.x + p.w : p.x;
  const y1 = p.y + p.h / 2;
  const x2 = right ? c.x : c.x + c.w;
  const y2 = c.y + c.h / 2;
  const k = (x2 - x1) / 2;
  return `M${x1} ${y1} C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`;
}
