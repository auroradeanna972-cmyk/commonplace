// The shelves view: books as spines, arranged by state, category, author, colour or
// your own order. Pure, so it's tested.

import type { BookItem } from '../db/model';
import { color } from '../theme/tokens';
import { authorKey, STATES, titleKey } from './library';

export type Arrange = 'state' | 'category' | 'author' | 'colour' | 'own';
export const ARRANGES: { key: Arrange; label: string }[] = [
  { key: 'state', label: 'Reading state' },
  { key: 'category', label: 'Category' },
  { key: 'author', label: 'Author' },
  { key: 'colour', label: 'Colour' },
  { key: 'own', label: 'Your own order' },
];

export interface Shelf {
  key: string;
  label: string;
  books: BookItem[];
}

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** A spine's size in pixels: thicker for longer books, a little taller or shorter by chance (always the same per book). */
export function spineSize(book: Pick<BookItem, 'id' | 'pages'>): { width: number; height: number } {
  const h = hash(book.id);
  const width = book.pages ? Math.round(Math.min(54, Math.max(20, 18 + book.pages / 22))) : 28 + (h % 4) * 3;
  const height = 132 + ((h >>> 4) % 37); // 132 to 168
  return { width, height };
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { h: 0, s: 0, l: 0.5 };
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

/** Where a colour goes in a rainbow: reds first round to purples, then greys, dark to light. */
export function colourKey(hex: string): number {
  const { h, l } = hexToHsl(hex);
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const chroma = (Math.max(...ch) - Math.min(...ch)) / 255;
  if (chroma < 0.13) return 1000 + l * 100; // greys, creams, black and white after the colours
  return ((h + 15) % 360) + (1 - l) * 0.5; // start just before pure red, so pinks come last, by the purples
}

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

const INK = '#1F2328';
/** White or ink text, whichever reads better on the spine. */
export function textOn(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return INK;
  const l = luminance(hex);
  const onWhite = 1.05 / (l + 0.05);
  const onInk = (l + 0.05) / (luminance(INK) + 0.05);
  return onWhite >= onInk ? '#FFFFFF' : INK;
}

const byTitle = (a: BookItem, b: BookItem) => titleKey(a.title).localeCompare(titleKey(b.title), 'en-GB');
const byAuthor = (a: BookItem, b: BookItem) =>
  Number(!a.authors.length) - Number(!b.authors.length) || // books without an author last
  authorKey(a.authors[0] ?? '').localeCompare(authorKey(b.authors[0] ?? ''), 'en-GB') || (a.year ?? 0) - (b.year ?? 0) || byTitle(a, b);

/** Your own order: books you've placed by their place, the rest after, oldest first. */
export function inOwnOrder(books: BookItem[]): BookItem[] {
  return books.slice().sort((a, b) => {
    const x = a.order ?? Infinity;
    const y = b.order ?? Infinity;
    return x === y ? a.created - b.created : x - y;
  });
}

/** The shelves, in order, each with its books in order. Empty shelves are left out. */
export function arrangeShelves(books: BookItem[], by: Arrange, colourOf: (b: BookItem) => string): Shelf[] {
  switch (by) {
    case 'state':
      return STATES.map((s) => ({ key: s.key, label: s.label, books: books.filter((b) => b.state === s.key).sort(byAuthor) })).filter((s) => s.books.length);
    case 'category': {
      const names = new Map<string, string>();
      for (const b of books) for (const c of b.categories) names.set(c.toLocaleLowerCase('en-GB'), names.get(c.toLocaleLowerCase('en-GB')) ?? c);
      const out: Shelf[] = [...names.entries()]
        .sort((a, b) => a[1].localeCompare(b[1], 'en-GB'))
        .map(([k, label]) => ({ key: `c:${k}`, label, books: books.filter((b) => b.categories.some((c) => c.toLocaleLowerCase('en-GB') === k)).sort(byAuthor) }));
      const none = books.filter((b) => !b.categories.length).sort(byAuthor);
      if (none.length) out.push({ key: 'c:', label: 'No category', books: none });
      return out;
    }
    case 'author': {
      const letter = (b: BookItem) => {
        const a = b.authors[0];
        if (!a) return '';
        const c = authorKey(a).normalize('NFKD')[0]?.toLocaleUpperCase('en-GB') ?? '';
        return /[A-Z]/.test(c) ? c : '#';
      };
      const sorted = books.slice().sort(byAuthor);
      const out: Shelf[] = [];
      for (const b of sorted) {
        const l = letter(b);
        const label = l || 'No author';
        const last = out[out.length - 1];
        if (last?.key === `a:${l}`) last.books.push(b);
        else out.push({ key: `a:${l}`, label, books: [b] });
      }
      return out;
    }
    case 'colour':
      return books.length ? [{ key: 'colour', label: 'By colour', books: books.slice().sort((a, b) => colourKey(colourOf(a)) - colourKey(colourOf(b)) || byTitle(a, b)) }] : [];
    case 'own':
      return books.length ? [{ key: 'own', label: 'Your own order', books: inOwnOrder(books) }] : [];
  }
}

/**
 * Moving a book to a new place in your own order. `list` is the order as shown; returns
 * the books whose place changes. Usually only the moved book; everyone is numbered
 * afresh the first time, or when there's no room left between two.
 */
export function moveInOrder(list: Pick<BookItem, 'id' | 'order'>[], from: number, to: number): { id: string; order: number }[] {
  if (from === to || from < 0 || from >= list.length) return [];
  to = Math.max(0, Math.min(list.length - 1, to));
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  const before = next[to - 1]?.order;
  const after = next[to + 1]?.order;
  const allPlaced = list.every((b) => typeof b.order === 'number');
  if (allPlaced) {
    let order: number | null = null;
    if (before === undefined && typeof after === 'number') order = after - 1000;
    else if (after === undefined && typeof before === 'number') order = before + 1000;
    else if (typeof before === 'number' && typeof after === 'number' && after - before > 1e-6) order = (before + after) / 2;
    if (order !== null) return [{ id: moved.id, order }];
  }
  return next.map((b, i) => ({ id: b.id, order: (i + 1) * 1000 })).filter((u, i) => next[i].order !== u.order);
}

/** Small things to stand between the shelves' books, when decorations are on. */
export type Decoration = 'mushrooms' | 'crystals' | 'fairy' | 'plant' | 'candle';
const DECOS: Decoration[] = ['mushrooms', 'crystals', 'plant', 'candle', 'fairy'];

/**
 * Where decorations go on a shelf: one after the last book (between groups), and in a
 * long shelf about one every nine books, never right at the start. Indexes are the
 * book they follow. Always the same for the same shelf.
 */
export function decorationsFor(shelfKey: string, count: number): Map<number, Decoration> {
  const out = new Map<number, Decoration>();
  if (!count) return out;
  let h = hash(shelfKey);
  let n = h % DECOS.length;
  for (let i = 5 + (h % 4); i < count - 4; i += 7 + (h % 5)) {
    out.set(i, DECOS[n++ % DECOS.length]);
    h = hash(shelfKey + ':' + i);
  }
  out.set(count - 1, DECOS[n % DECOS.length]);
  return out;
}

export function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(Math.max(0, Math.min(1, c)) * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

/** The dark wall behind the neon shelves. */
export const NEON_WALL = color.neonWall;

function contrastOf(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * A spine's neon: the cover's colour made bright enough to glow on the dark wall (at
 * least 3:1, as a boundary), and a pale tint of it for the title (at least 7:1, so the
 * words read easily). Greys, creams, black and white become a cool white neon.
 */
export function neonColours(hex: string): { neon: string; text: string } {
  const valid = /^#[0-9a-f]{6}$/i.test(hex);
  const n = valid ? parseInt(hex.slice(1), 16) : 0;
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const chroma = (Math.max(...ch) - Math.min(...ch)) / 255;
  const { h } = hexToHsl(valid ? hex : '#888888');
  const plain = !valid || chroma < 0.13;
  const hue = plain ? 215 : h;
  const sat = plain ? 0.6 : 1;
  let l = plain ? 0.82 : 0.6;
  let neon = hslToHex(hue, sat, l);
  while (contrastOf(neon, NEON_WALL) < 3 && l < 0.9) neon = hslToHex(hue, sat, (l += 0.02));
  let tl = 0.86;
  let text = hslToHex(hue, sat, tl);
  while (contrastOf(text, NEON_WALL) < 7 && tl < 0.98) text = hslToHex(hue, sat, (tl += 0.02));
  return { neon, text };
}

/** How books sit on a neon shelf: standing, or a few lying flat in a short stack. */
export type Placing = { kind: 'stand'; index: number } | { kind: 'stack'; indexes: number[] };

/**
 * Now and then two or three books lie flat in a short stack (about one stack every ten
 * books, never first on a shelf, never more than 140 px tall). Always the same for the same
 * shelf and books. `thickness` is how tall a book is lying down.
 */
export function placings(shelfKey: string, ids: string[], thickness: (i: number) => number): Placing[] {
  const out: Placing[] = [];
  let i = 0;
  let next = 3 + (hash(shelfKey) % 5);
  while (i < ids.length) {
    if (i >= next && ids.length - i >= 2) {
      const want = 2 + (hash(shelfKey + ids[i]) % 2);
      const group: number[] = [];
      let tall = 0;
      for (let k = i; k < Math.min(ids.length, i + want); k++) {
        if (tall + thickness(k) > 140) break;
        group.push(k);
        tall += thickness(k);
      }
      if (group.length >= 2) {
        out.push({ kind: 'stack', indexes: group });
        i += group.length;
        next = i + 7 + (hash(shelfKey + ids[i - 1]) % 6);
        continue;
      }
    }
    out.push({ kind: 'stand', index: i++ });
  }
  return out;
}

/** A flat book's size: its length (the book's height, a little shortened) and thickness (its spine's width). */
export function flatSize(size: { width: number; height: number }): { length: number; thickness: number } {
  return { length: Math.round(size.height * 0.78), thickness: Math.max(18, Math.round(size.width * 0.85)) };
}

const SUFFIX = /^(phd|psyd|md|dphil|edd|msc|ma|ba|bsc|mba|jr\.?|sr\.?|ii|iii|iv|frs|obe|mbe|cbe|kc|qc)$/i;

/**
 * The name on a spine: the surname, with any letters after the name ("PhD", "Jr") when
 * they fit in `room` px. "Lindsay C. Gibson, PsyD" → "Gibson, PsyD"; "Linda Cundy PhD" → "Cundy, PhD".
 */
export function spineAuthor(author: string, room: number): string {
  const [name, ...rest] = author.split(',').map((x) => x.trim());
  const words = name.split(/\s+/).filter(Boolean);
  const after: string[] = rest.filter(Boolean);
  while (words.length > 1 && SUFFIX.test(words[words.length - 1])) after.unshift(words.pop()!);
  const surname = words[words.length - 1] ?? '';
  if (!surname) return '';
  const full = after.length ? `${surname}, ${after.join(', ')}` : surname;
  return full.length * 6 <= room ? full : surname; // about 6 px a letter at the spine's 10 px type
}
