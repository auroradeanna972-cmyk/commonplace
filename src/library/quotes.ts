// Quotes from books: page numbers as printed, kept in page order, and found by their
// words or their book's title. Pure, so it's tested.

import type { QuoteItem } from '../db/model';

/** A page as typed, tidied: "p. 42" → "42", "pp 120 - 121" → "120–121". */
export function cleanPage(s: string): string {
  return s
    .trim()
    .replace(/^(pages?|pp?)\.?\s*/i, '')
    .replace(/\s*[-–—]\s*/g, '–')
    .replace(/\s+/g, ' ')
    .slice(0, 20);
}

/** How a page reads after a quote: "p. 42", "pp. 120–121", or nothing. */
export function pageLabel(page: string): string {
  const p = cleanPage(page);
  if (!p) return '';
  return p.includes('–') ? `pp. ${p}` : `p. ${p}`;
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
function roman(s: string): number | null {
  if (!/^[ivxlc]+$/i.test(s)) return null;
  let total = 0;
  const t = s.toLowerCase();
  for (let i = 0; i < t.length; i++) {
    const v = ROMAN[t[i]];
    const next = ROMAN[t[i + 1]] ?? 0;
    total += v < next ? -v : v;
  }
  return total;
}

/** Where a page comes in the book: front matter (xii) first, then numbered pages, then quotes without a page. */
export function pageOrder(page: string): number {
  const p = cleanPage(page);
  const first = p.split('–')[0].trim();
  const n = /^\d+/.exec(first);
  if (n) return Number(n[0]);
  const r = roman(first);
  if (r !== null) return -1000 + r;
  return Infinity;
}

/** A book's quotes in the order they come in the book (then oldest first). */
export function sortQuotes<T extends Pick<QuoteItem, 'page' | 'created'>>(quotes: T[]): T[] {
  return quotes.slice().sort((a, b) => {
    const x = pageOrder(a.page);
    const y = pageOrder(b.page);
    return x === y ? a.created - b.created : x - y;
  });
}

/** A quote shortened for lists: whole words, with an ellipsis. */
export function quoteSnippet(text: string, max = 70): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[,;:.\s]+$/, '')}…`;
}

const norm = (s: string) =>
  s
    .toLocaleLowerCase('en-GB')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Quotes whose words, or whose book's title, include what's typed. Nothing for an empty query. */
export function matchQuotes<T extends Pick<QuoteItem, 'text' | 'book' | 'updated'>>(query: string, quotes: T[], bookTitle: (id: string) => string, limit = 4): T[] {
  const q = norm(query);
  if (q.length < 2) return [];
  return quotes
    .map((x) => ({ x, inText: norm(x.text).includes(q), inBook: norm(bookTitle(x.book)).includes(q) }))
    .filter((m) => m.inText || m.inBook)
    .sort((a, b) => Number(b.inText) - Number(a.inText) || b.x.updated - a.x.updated)
    .slice(0, limit)
    .map((m) => m.x);
}
