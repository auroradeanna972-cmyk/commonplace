// The Library: reading states, ratings, filtering and sorting. Pure, so it's tested
// without a browser.

import type { BookItem, CoverColour, ReadingState } from '../db/model';

export const STATES: { key: ReadingState; label: string }[] = [
  { key: 'reading', label: 'Reading' },
  { key: 'planned', label: 'Planned' },
  { key: 'tbr', label: 'To be read' },
  { key: 'wish', label: 'Wish list' },
  { key: 'read', label: 'Read' },
  { key: 'dnf', label: 'Did not finish' },
];

export function stateLabel(s: ReadingState): string {
  return STATES.find((x) => x.key === s)?.label ?? s;
}

/** A new book's fields before you've filled anything in. */
export function newBook(title: string, authors: string[] = [], state: ReadingState = 'tbr'): Omit<BookItem, keyof import('../db/model').Base> {
  return { title: title.trim(), authors, isbn: '', pages: null, year: null, publisher: '', state, categories: [], rating: null, started: null, finished: null, doc: null, text: '', links: [] };
}

/**
 * Changing state fills in the obvious date: starting to read sets the start date,
 * finishing sets the finish date (both today, only if not set). Nothing is cleared.
 */
export function changeState(book: Pick<BookItem, 'started' | 'finished'>, state: ReadingState, today: string): Partial<BookItem> {
  const out: Partial<BookItem> = { state };
  if (state === 'reading' && !book.started) out.started = today;
  if ((state === 'read' || state === 'dnf') && !book.finished) {
    out.finished = today;
    if (!book.started) out.started = today;
  }
  return out;
}

// ---- ratings ----

/** Keeps a rating to halves between ½ and 5; anything else is no rating. */
export function cleanRating(r: number | null | undefined): number | null {
  if (r === null || r === undefined || !Number.isFinite(r)) return null;
  const h = Math.round(r * 2) / 2;
  return h < 0.5 ? null : Math.min(5, h);
}

/** Tapping star n: n stars; tapping the same star again makes it a half (n − ½), and again back to n. */
export function tapStar(current: number | null, n: number): number {
  return current === n ? n - 0.5 : n;
}

/** 4.5 → '4½ stars', 1 → '1 star'. */
export function ratingWords(r: number | null): string {
  if (r === null) return 'No rating';
  const whole = Math.floor(r);
  const half = r % 1 !== 0;
  const num = `${whole || ''}${half ? '½' : ''}`;
  return `${num} ${r === 1 ? 'star' : 'stars'}`;
}

// ---- authors, categories and ISBNs ----

/** Authors typed as 'Terry Pratchett, Neil Gaiman' (or with 'and' / '&'). */
export function parseAuthors(s: string): string[] {
  return [...new Set(s.split(/\s*(?:,|;|&|\band\b)\s*/i).map((a) => a.trim()).filter(Boolean))];
}

const PARTICLES = new Set(['le', 'la', 'de', 'du', 'da', 'di', 'del', 'van', 'von', 'der', 'den', 'st', 'st.']);

/** Sort key for an author: surname first ('Pratchett Terry'), keeping 'Le Guin' or 'van Gogh' together. */
export function authorKey(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name.toLocaleLowerCase('en-GB');
  let cut = parts.length - 1;
  while (cut > 1 && PARTICLES.has(parts[cut - 1].toLocaleLowerCase('en-GB'))) cut--;
  return `${parts.slice(cut).join(' ')} ${parts.slice(0, cut).join(' ')}`.toLocaleLowerCase('en-GB');
}

/** A category as you typed it, tidied: single spaces, first letter capital. */
export function cleanCategory(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return t ? t[0].toLocaleUpperCase('en-GB') + t.slice(1) : '';
}

/** Every category in use, A to Z, with how many books each has. */
export function categoriesIn(books: BookItem[]): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const b of books)
    for (const c of b.categories) {
      const k = c.toLocaleLowerCase('en-GB');
      const e = counts.get(k) ?? { name: c, count: 0 };
      e.count++;
      counts.set(k, e);
    }
  return [...counts.values()].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
}

/** Every author, sorted by surname. */
export function authorsIn(books: BookItem[]): string[] {
  const all = new Map<string, string>();
  for (const b of books) for (const a of b.authors) all.set(a.toLocaleLowerCase('en-GB'), a);
  return [...all.values()].sort((a, b) => authorKey(a).localeCompare(authorKey(b), 'en-GB'));
}

/** Digits (and a final X) from however an ISBN was typed, or '' if it isn't one. */
export function cleanIsbn(s: string): string {
  const t = s.toUpperCase().replace(/[^0-9X]/g, '');
  if (t.length === 10 && /^\d{9}[\dX]$/.test(t)) return t;
  if (t.length === 13 && /^\d{13}$/.test(t)) return t;
  return '';
}

/** Whether an ISBN's check digit is right (catches most typing slips). */
export function isbnOk(isbn: string): boolean {
  const t = cleanIsbn(isbn);
  if (t.length === 10) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (t[i] === 'X' ? 10 : Number(t[i])) * (10 - i);
    return sum % 11 === 0;
  }
  if (t.length === 13) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(t[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  return false;
}

// ---- filtering and sorting ----

export interface BookFilter {
  state: ReadingState | 'all';
  category: string | null;
  author: string | null;
  minRating: number | null;
}

export const NO_FILTER: BookFilter = { state: 'all', category: null, author: null, minRating: null };

export function filterBooks(books: BookItem[], f: BookFilter): BookItem[] {
  const cat = f.category?.toLocaleLowerCase('en-GB');
  const auth = f.author?.toLocaleLowerCase('en-GB');
  return books.filter(
    (b) =>
      (f.state === 'all' || b.state === f.state) &&
      (!cat || b.categories.some((c) => c.toLocaleLowerCase('en-GB') === cat)) &&
      (!auth || b.authors.some((a) => a.toLocaleLowerCase('en-GB') === auth)) &&
      (f.minRating === null || (b.rating ?? 0) >= f.minRating),
  );
}

export type BookSort = 'title' | 'author' | 'rating' | 'finished' | 'added';

export const SORTS: { key: BookSort; label: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'author', label: 'Author' },
  { key: 'rating', label: 'Rating' },
  { key: 'finished', label: 'Date finished' },
  { key: 'added', label: 'Recently added' },
];

/** Titles sort without a leading 'The', 'A' or 'An'. */
export function titleKey(title: string): string {
  return title.trim().replace(/^(the|a|an)\s+/i, '').toLocaleLowerCase('en-GB');
}

export function sortBooks(books: BookItem[], by: BookSort): BookItem[] {
  const byTitle = (a: BookItem, b: BookItem) => titleKey(a.title).localeCompare(titleKey(b.title), 'en-GB');
  const out = books.slice();
  switch (by) {
    case 'title':
      return out.sort(byTitle);
    case 'author':
      return out.sort((a, b) => authorKey(a.authors[0] ?? '~').localeCompare(authorKey(b.authors[0] ?? '~'), 'en-GB') || (a.year ?? 0) - (b.year ?? 0) || byTitle(a, b));
    case 'rating':
      return out.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || byTitle(a, b));
    case 'finished': // newest first; unfinished books last
      return out.sort((a, b) => (b.finished ?? '').localeCompare(a.finished ?? '') || byTitle(a, b));
    case 'added':
      return out.sort((a, b) => b.created - a.created);
  }
}

// ---- plain covers (until a real cover is added) ----

const PLAIN: CoverColour[] = ['violet', 'apricot', 'sage', 'rose', 'sky'];

/** The same colour for a book every time, from its id. */
export function plainCover(id: string): CoverColour {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PLAIN[h % PLAIN.length];
}

/** The ISBN-13 for an ISBN-10 (they're the same book). Others are returned tidied. */
export function isbn13(isbn: string): string {
  const t = cleanIsbn(isbn);
  if (t.length !== 10) return t;
  const twelve = '978' + t.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(twelve[i]) * (i % 2 ? 3 : 1);
  return twelve + ((10 - (sum % 10)) % 10);
}

/** Whether two ISBNs are the same book, written either way. */
export function sameIsbn(a: string, b: string): boolean {
  const x = isbn13(a);
  return !!x && x === isbn13(b);
}
