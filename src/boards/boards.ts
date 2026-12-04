// Boards: an endless canvas of cards. Pure, so it's tested without a browser.
// A card is a place on a board; the note it shows is its own item, so the same note
// can later sit on several boards and pages.

import type { BoardCard, BoardItem, CardStyle, StickyColour } from '../db/model';
import { newId } from '../lib/id';

export const STICKY_COLOURS: { key: StickyColour; label: string }[] = [
  { key: 'butter', label: 'Butter' },
  { key: 'peach', label: 'Peach' },
  { key: 'pink', label: 'Pink' },
  { key: 'lilac', label: 'Lilac' },
  { key: 'sky', label: 'Sky' },
  { key: 'mint', label: 'Mint' },
];

/** Sticky sizes in board px; any size in between by dragging the corner. */
export const STICKY_SIZES = [
  { key: 's', label: 'Small', w: 160, h: 140 },
  { key: 'm', label: 'Medium', w: 220, h: 200 },
  { key: 'l', label: 'Large', w: 320, h: 280 },
] as const;

/** Following a link to a note opens its board with the note picked out (kept for that one visit). */
export const FOCUS_KEY = 'commonplace.boardFocus';

export const MIN_W = 80;
export const MIN_H = 44;
export const MIN_SCALE = 0.15;
export const MAX_SCALE = 3;

export function newBoard(title: string): Pick<BoardItem, 'title' | 'cards'> {
  return { title: title.trim(), cards: [] };
}

/** The first line of a note, for lists and "Mentioned in". */
export function noteTitle(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return line ? (line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line) : 'Sticky note';
}

export function topZ(cards: BoardCard[]): number {
  return cards.reduce((m, c) => Math.max(m, c.z), 0);
}

/** A new card centred on (cx, cy), on top of the rest. A text box starts narrower and short. */
export function newCard(cards: BoardCard[], item: string, cx: number, cy: number, style: CardStyle = 'sticky', colour: StickyColour = 'butter'): BoardCard {
  const { w, h } = style === 'sticky' ? STICKY_SIZES[1] : { w: 280, h: 60 };
  // Nudge away from a card already sitting exactly there (adding several in a row).
  let x = Math.round(cx - w / 2);
  let y = Math.round(cy - h / 2);
  while (cards.some((c) => Math.abs(c.x - x) < 8 && Math.abs(c.y - y) < 8)) {
    x += 24;
    y += 24;
  }
  return { id: newId(), item, x, y, w, h, z: topZ(cards) + 1, style, colour };
}

export function updateCard(cards: BoardCard[], id: string, fields: Partial<BoardCard>): BoardCard[] {
  return cards.map((c) => (c.id === id ? { ...c, ...fields } : c));
}

/** Bring a card to the top (only if something is above it, so a tap doesn't always save). */
export function toFront(cards: BoardCard[], id: string): BoardCard[] | null {
  const c = cards.find((x) => x.id === id);
  if (!c || !cards.some((x) => x.id !== id && x.z >= c.z)) return null;
  return updateCard(cards, id, { z: topZ(cards) + 1 });
}

/** A card's new size from dragging its corner, never smaller than the minimum. */
export function resized(card: BoardCard, dw: number, dh: number): Pick<BoardCard, 'w' | 'h'> {
  return { w: Math.round(Math.max(MIN_W, card.w + dw)), h: Math.round(Math.max(MIN_H, card.h + dh)) };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box around every card, or null on an empty board. */
export function bounds(cards: BoardCard[]): Box | null {
  if (!cards.length) return null;
  const x = Math.min(...cards.map((c) => c.x));
  const y = Math.min(...cards.map((c) => c.y));
  return { x, y, w: Math.max(...cards.map((c) => c.x + c.w)) - x, h: Math.max(...cards.map((c) => c.y + c.h)) - y };
}

/** How the board is shown: screen = board × scale + (x, y). */
export interface View {
  x: number;
  y: number;
  scale: number;
}

export function clampScale(s: number): number {
  return Number.isFinite(s) ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, s)) : 1;
}

/** The view that shows every card in a `w` × `h` area, with a margin; never zoomed in past 100%. */
export function fitView(cards: BoardCard[], w: number, h: number, margin = 32): View {
  const b = bounds(cards);
  if (!b) return { x: Math.round(w / 2), y: Math.round(h / 2), scale: 1 };
  const scale = clampScale(Math.min(1, (w - margin * 2) / Math.max(1, b.w), (h - margin * 2) / Math.max(1, b.h)));
  return { x: Math.round(w / 2 - (b.x + b.w / 2) * scale), y: Math.round(h / 2 - (b.y + b.h / 2) * scale), scale };
}

/** Zoom to `scale`, keeping the board point under screen point (px, py) where it is. */
export function zoomAt(v: View, scale: number, px: number, py: number): View {
  const s = clampScale(scale);
  const bx = (px - v.x) / v.scale;
  const by = (py - v.y) / v.scale;
  return { x: px - bx * s, y: py - by * s, scale: s };
}

/** The board point under a screen point (relative to the board's area). */
export function toBoard(v: View, px: number, py: number): [number, number] {
  return [(px - v.x) / v.scale, (py - v.y) / v.scale];
}

/** Boards in the order you made them, with how many cards each has. */
export function boardLine(b: Pick<BoardItem, 'cards'>): string {
  const n = b.cards.length;
  return n === 0 ? 'Empty' : n === 1 ? '1 note' : `${n} notes`;
}
