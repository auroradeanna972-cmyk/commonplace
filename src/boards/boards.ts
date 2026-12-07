// Boards: an endless canvas of cards. Pure, so it's tested without a browser.
// A card is a place on a board; the note it shows is its own item, so the same note
// can later sit on several boards and pages.

import type { BoardArrow, BoardCard, BoardFrame, BoardItem, CardStyle, StickyColour } from '../db/model';
import { newId } from '../lib/id';
import { fold, words } from '../search/search';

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
export function newCard(cards: BoardCard[], item: string, cx: number, cy: number, style: CardStyle = 'sticky', colour: StickyColour = 'butter', size?: { w: number; h: number }): BoardCard {
  const { w, h } = size ?? (style === 'sticky' ? STICKY_SIZES[1] : { w: 280, h: 60 });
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

/** What a thing card can show. */
export type ThingKind = 'page' | 'book' | 'show' | 'topic' | 'quote' | 'picture' | 'embed'; // embed: a live chart or view

/** How big a thing card starts, in board px (its writing can make it taller). A picture keeps its shape, 320 px on its longest side. */
export function thingSize(kind: ThingKind, picture?: { w: number; h: number }): { w: number; h: number } {
  if (kind === 'picture') {
    const pw = Math.max(1, picture?.w ?? 4);
    const ph = Math.max(1, picture?.h ?? 3);
    const k = 320 / Math.max(pw, ph);
    return { w: Math.max(MIN_W, Math.round(pw * k)), h: Math.max(MIN_H, Math.round(ph * k)) };
  }
  if (kind === 'book' || kind === 'show') return { w: 260, h: 130 };
  if (kind === 'topic') return { w: 220, h: 56 };
  if (kind === 'quote') return { w: 300, h: 110 };
  if (kind === 'embed') return { w: 380, h: 160 };
  return { w: 260, h: 110 };
}

/** Whether removing its last card should remove the item too: notes and pictures live on boards; pages, books and the rest never go. */
export function ownsItem(kind: string | undefined): boolean {
  return kind === 'note' || kind === 'picture';
}

/** A picture's new size from dragging its corner, keeping its shape (w ÷ h = ratio). */
export function resizedKeeping(card: BoardCard, dw: number, dh: number, ratio: number): Pick<BoardCard, 'w' | 'h'> {
  const r = ratio > 0 ? ratio : card.w / Math.max(1, card.h);
  const grow = Math.abs(dw) >= Math.abs(dh * r) ? dw : dh * r;
  const minW = Math.max(MIN_W, MIN_H * r);
  const w = Math.max(minW, card.w + grow);
  return { w: Math.round(w), h: Math.round(w / r) };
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

// ---- arrows ----

/** Where a line from the box's centre towards (tx, ty) leaves the box, with a small gap. */
export function edgePoint(b: Box, tx: number, ty: number, gap = 6): [number, number] {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const hw = b.w / 2 + gap;
  const hh = b.h / 2 + gap;
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return [cx + dx * t, cy + dy * t];
}

/** The line for an arrow from box a to box b, edge to edge; null when the boxes overlap. */
export function arrowLine(a: Box, b: Box): [number, number, number, number] | null {
  const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  if (overlap) return null;
  const [x1, y1] = edgePoint(a, b.x + b.w / 2, b.y + b.h / 2);
  const [x2, y2] = edgePoint(b, a.x + a.w / 2, a.y + a.h / 2);
  return [x1, y1, x2, y2];
}

/** An arrow from one card to another, unless it's the same card or that arrow is already there (either way round). */
export function addArrow(arrows: BoardArrow[], from: string, to: string): BoardArrow[] | null {
  if (from === to || arrows.some((a) => (a.from === from && a.to === to) || (a.from === to && a.to === from))) return null;
  return [...arrows, { id: newId(), from, to }];
}

/** Arrows still joining two cards that exist (a removed card takes its arrows with it). */
export function arrowsFor(arrows: BoardArrow[], cards: BoardCard[]): BoardArrow[] {
  const ids = new Set(cards.map((c) => c.id));
  return arrows.filter((a) => ids.has(a.from) && ids.has(a.to));
}

// ---- frames ----

export const MIN_FRAME = 120;

/** A frame from a drag between two board points, at least the minimum size. */
export function frameFromDrag(a: [number, number], b: [number, number], title = ''): BoardFrame {
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  return { id: newId(), title, x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(MIN_FRAME, Math.abs(b[0] - a[0]))), h: Math.round(Math.max(MIN_FRAME, Math.abs(b[1] - a[1]))) };
}

/** Cards whose middle is inside the frame: they go with it when it moves. */
export function cardsInFrame(f: Box, cards: BoardCard[]): string[] {
  return cards.filter((c) => {
    const mx = c.x + c.w / 2;
    const my = c.y + c.h / 2;
    return mx >= f.x && mx <= f.x + f.w && my >= f.y && my <= f.y + f.h;
  }).map((c) => c.id);
}

/** Everything on the board, for fitting it on screen. */
export function allBoxes(cards: BoardCard[], frames: BoardFrame[] = []): BoardCard[] {
  return [...cards, ...frames.map((f) => ({ ...f, item: '', z: 0, style: 'text' as const, colour: 'butter' as const }))];
}

/** Where something put on a board from elsewhere goes: just right of everything there, level with its top (or at the start of an empty board). */
export function besideAll(board: Pick<BoardItem, 'cards' | 'frames'>, size: { w: number; h: number }): { cx: number; cy: number } {
  const b = bounds(allBoxes(board.cards, board.frames));
  if (!b) return { cx: 0, cy: 0 };
  return { cx: b.x + b.w + 48 + size.w / 2, cy: b.y + size.h / 2 };
}

/**
 * Cards whose words contain every word typed (any order, accents and capitals ignored),
 * in reading order: top to bottom, then left to right. Hidden cards are left out.
 */
export function findCards(cards: BoardCard[], textOf: (c: BoardCard) => string, query: string, hidden: Set<string> = new Set()): string[] {
  const ws = words(query);
  if (!ws.length) return [];
  return cards
    .filter((c) => !hidden.has(c.id))
    .filter((c) => {
      const t = fold(textOf(c));
      return ws.every((w) => t.includes(w));
    })
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((c) => c.id);
}

/** The same note as a card for another board: a sticky or text box beside what's there (a mind map idea goes as a sticky). */
export function cardForOtherBoard(board: Pick<BoardItem, 'cards' | 'frames'>, card: BoardCard): BoardCard {
  const style: CardStyle = card.style === 'text' ? 'text' : 'sticky';
  const size = card.style === 'node' ? STICKY_SIZES[1] : { w: card.w, h: card.h };
  const { cx, cy } = besideAll(board, size);
  return newCard(board.cards, card.item, cx, cy, style, card.colour, size);
}

/** A page's document with a board note block added at the end (and a line to keep writing on). */
export function withNoteBlock(doc: unknown, id: string, text: string): { type: 'doc'; content: unknown[] } {
  const d = doc && typeof doc === 'object' && Array.isArray((doc as { content?: unknown[] }).content) ? (doc as { content: unknown[] }) : { content: [] };
  // A page that's only an empty line gets the note in its place.
  const content = d.content.filter((n, i) => !(d.content.length === 1 && i === 0 && (n as { type?: string; content?: unknown[] }).type === 'paragraph' && !(n as { content?: unknown[] }).content?.length));
  return { type: 'doc', content: [...content, { type: 'boardNote', attrs: { id, text } }, { type: 'paragraph' }] };
}
