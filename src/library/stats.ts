// The numbers behind "Your reading": plain counts from your own books, no goals.
// Pure, so it's tested with made-up books.

import type { BookItem } from '../db/model';

type Book = Pick<BookItem, 'title' | 'authors' | 'state' | 'finished' | 'started' | 'pages' | 'rating' | 'categories'>;

/** A year to look at, or null for all time. */
export type Span = number | null;

const yearOf = (day: string | null) => (day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Number(day.slice(0, 4)) : null);

/** Books read, with the date you finished them. */
export function finishedBooks<B extends Book>(books: B[], span: Span = null): B[] {
  return books.filter((b) => b.state === 'read' && yearOf(b.finished) !== null && (span === null || yearOf(b.finished) === span));
}

/** Every year with a book finished in it, newest first. */
export function yearsRead(books: Book[]): number[] {
  return [...new Set(finishedBooks(books).map((b) => yearOf(b.finished)!))].sort((a, b) => b - a);
}

export interface Bar {
  label: string; // short, under the bar
  name: string; // in full, for the description
  value: number;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Books finished in each month of a year, or in each year for all time (gaps filled with 0). */
export function finishedOverTime(books: Book[], span: Span): Bar[] {
  const done = finishedBooks(books, span);
  if (span !== null) {
    return MONTHS.map((m, i) => ({
      label: m.slice(0, 3),
      name: m,
      value: done.filter((b) => Number(b.finished!.slice(5, 7)) === i + 1).length,
    }));
  }
  const years = yearsRead(books);
  if (!years.length) return [];
  const out: Bar[] = [];
  for (let y = years[years.length - 1]; y <= years[0]; y++) out.push({ label: String(y), name: String(y), value: done.filter((b) => yearOf(b.finished) === y).length });
  return out;
}

export interface PagesYear {
  year: number;
  pages: number;
  books: number; // finished that year
  withPages: number; // of those, how many have a page count
}

/** Pages read each year, from books with a page count; oldest first. */
export function pagesByYear(books: Book[], span: Span): PagesYear[] {
  const years = span === null ? [...yearsRead(books)].reverse() : [span];
  return years.map((year) => {
    const done = finishedBooks(books, year);
    const counted = done.filter((b) => b.pages && b.pages > 0);
    return { year, pages: counted.reduce((n, b) => n + b.pages!, 0), books: done.length, withPages: counted.length };
  });
}

/** How many books have each rating, ½ to 5 in halves, from books read in the span. */
export function starSpread(books: Book[], span: Span): { stars: number; count: number }[] {
  const done = finishedBooks(books, span);
  const out: { stars: number; count: number }[] = [];
  for (let s = 0.5; s <= 5; s += 0.5) out.push({ stars: s, count: done.filter((b) => b.rating === s).length });
  return out;
}

/** The average rating and how many books it rests on. */
export function averageStars(books: Book[], span: Span): { average: number; rated: number } | null {
  const rated = finishedBooks(books, span).filter((b) => b.rating !== null);
  if (!rated.length) return null;
  return { average: Math.round((rated.reduce((n, b) => n + b.rating!, 0) / rated.length) * 10) / 10, rated: rated.length };
}

const isFictionTag = (c: string) => /^(non-?)?fiction$/i.test(c.trim());

/** Categories on the books read, most first (A to Z on a tie). Fiction and Non-fiction have their own chart. */
export function topCategories(books: Book[], span: Span, n = 8): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const b of finishedBooks(books, span))
    for (const c of b.categories) {
      if (isFictionTag(c)) continue;
      const k = c.toLocaleLowerCase('en-GB');
      const e = counts.get(k) ?? { name: c, count: 0 };
      e.count++;
      counts.set(k, e);
    }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en-GB')).slice(0, n);
}

/** Authors of the books read, most first (A to Z on a tie). */
export function topAuthors(books: Book[], span: Span, n = 8): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const b of finishedBooks(books, span))
    for (const a of b.authors) {
      const k = a.trim().toLocaleLowerCase('en-GB');
      if (!k) continue;
      const e = counts.get(k) ?? { name: a.trim(), count: 0 };
      e.count++;
      counts.set(k, e);
    }
  const all = [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en-GB'));
  return all.slice(0, n);
}

/** Books read that are tagged Fiction, Non-fiction, or neither. */
export function fictionSplit(books: Book[], span: Span): { fiction: number; nonFiction: number; neither: number } {
  const out = { fiction: 0, nonFiction: 0, neither: 0 };
  for (const b of finishedBooks(books, span)) {
    const tags = b.categories.map((c) => c.trim().toLocaleLowerCase('en-GB'));
    if (tags.some((t) => /^non-?fiction$/.test(t))) out.nonFiction++;
    else if (tags.includes('fiction')) out.fiction++;
    else out.neither++;
  }
  return out;
}

/** "3 days", "2 weeks", "4 months", "a year and 2 months" since a date. */
export function howLong(from: string, today: string): string {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const days = Math.max(0, Math.round((b - a) / 86400000));
  if (days === 0) return 'today';
  if (days < 14) return days === 1 ? 'yesterday' : `${days} days ago`;
  if (days < 61) return `${Math.round(days / 7)} weeks ago`;
  const months = Math.round(days / 30.44);
  if (months < 12) return `${months} months ago`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years === 1 ? 'a year' : `${years} years`;
  return rest ? `${y} and ${rest === 1 ? 'a month' : `${rest} months`} ago` : `${y} ago`;
}

/** Books you're reading now, the longest-running first, with when you started (if set). */
export function readingNow<B extends Book>(books: B[], today: string): { book: B; started: string }[] {
  return books
    .filter((b) => b.state === 'reading')
    .sort((a, b) => (a.started ?? '9999').localeCompare(b.started ?? '9999') || a.title.localeCompare(b.title, 'en-GB'))
    .map((book) => ({ book, started: book.started ? `Started ${howLong(book.started, today)}` : 'Start date not set' }));
}

/** A sentence describing bars, for screen readers: "January 2, February 0, …". */
export function describeBars(bars: Bar[], unit: [string, string] = ['book', 'books']): string {
  return bars.map((b) => `${b.name}: ${b.value.toLocaleString('en-GB')} ${b.value === 1 ? unit[0] : unit[1]}`).join(', ');
}

/** "4½", "3", "½" */
export function starsText(s: number): string {
  const whole = Math.floor(s);
  return `${whole || ''}${s % 1 ? '½' : ''}` || '0';
}
