// Looking books up on Open Library (free, no account or key). Only what you type in
// the search box is sent. The parsing is pure, so it's tested with made-up answers.

import { cleanIsbn, isbnOk } from './library';

export interface Found {
  key: string; // Open Library's work id, to tell results apart
  title: string;
  authors: string[];
  year: number | null;
  pages: number | null;
  publisher: string;
  isbn: string;
  coverId: number | null;
}

const FIELDS = 'key,title,author_name,first_publish_year,isbn,number_of_pages_median,publisher,cover_i';
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

/** Open Library often has titles in lower case ('The owl service'); give them capitals. */
export function tidyTitle(t: string): string {
  const s = t.trim().replace(/\s+/g, ' ');
  if (/\p{Lu}/u.test(s.slice(1)) || !/\s/.test(s)) return s; // already has capitals after the first letter, or one word
  return s
    .split(' ')
    .map((w, i) => {
      const lower = w.toLocaleLowerCase('en-GB');
      if (i > 0 && SMALL.has(lower)) return lower;
      return w[0].toLocaleUpperCase('en-GB') + w.slice(1);
    })
    .join(' ');
}

interface Doc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  isbn?: string[];
  number_of_pages_median?: number;
  publisher?: string[];
  cover_i?: number;
}

/** Turns a search answer into results. `isbn` is the one you searched for, if any. */
export function parseSearch(json: unknown, isbn = ''): Found[] {
  const docs = (json as { docs?: Doc[] })?.docs;
  if (!Array.isArray(docs)) return [];
  return docs
    .filter((d) => typeof d.title === 'string' && d.title.trim())
    .map((d) => {
      const isbns = (d.isbn ?? []).map(cleanIsbn).filter((i) => i && isbnOk(i));
      return {
        key: d.key ?? d.title!,
        title: tidyTitle(d.title!),
        authors: [...new Set(d.author_name ?? [])],
        year: typeof d.first_publish_year === 'number' ? d.first_publish_year : null,
        pages: typeof d.number_of_pages_median === 'number' && d.number_of_pages_median > 0 ? Math.round(d.number_of_pages_median) : null,
        publisher: d.publisher?.[0]?.trim() ?? '',
        isbn: isbn || isbns.find((i) => i.length === 13) || isbns[0] || '',
        coverId: typeof d.cover_i === 'number' && d.cover_i > 0 ? d.cover_i : null,
      };
    });
}

/** What to ask Open Library for what you typed: an ISBN, or words. */
export function searchUrl(query: string): { url: string; isbn: string } {
  const isbn = cleanIsbn(query);
  if (isbn && isbnOk(isbn)) return { url: `https://openlibrary.org/search.json?isbn=${isbn}&fields=${FIELDS}&limit=5`, isbn };
  return { url: `https://openlibrary.org/search.json?q=${encodeURIComponent(query.trim())}&fields=${FIELDS}&limit=12`, isbn: '' };
}

/** A cover picture's address: your edition's (by ISBN) if it has one, otherwise the work's. */
export function coverUrls(f: Pick<Found, 'isbn' | 'coverId'>, size: 'S' | 'M' | 'L' = 'L'): string[] {
  const out: string[] = [];
  if (f.isbn) out.push(`https://covers.openlibrary.org/b/isbn/${f.isbn}-${size}.jpg?default=false`);
  if (f.coverId) out.push(`https://covers.openlibrary.org/b/id/${f.coverId}-${size}.jpg`);
  return out;
}

export class LookupError extends Error {}

/** Searches Open Library. Throws LookupError when there's no connection or it doesn't answer. */
export async function lookUp(query: string, signal?: AbortSignal): Promise<Found[]> {
  const { url, isbn } = searchUrl(query);
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new LookupError('No connection');
  }
  if (!res.ok) throw new LookupError(`Open Library answered ${res.status}`);
  const found = parseSearch(await res.json(), isbn);
  // An ISBN Open Library doesn't know: try it as words too (some editions are filed that way).
  if (!found.length && isbn) {
    const r2 = await fetch(`https://openlibrary.org/search.json?q=${isbn}&fields=${FIELDS}&limit=5`, { signal }).catch(() => null);
    if (r2?.ok) return parseSearch(await r2.json(), isbn);
  }
  return found;
}

/** The first cover picture that exists, as a file, or null. */
export async function fetchCover(f: Pick<Found, 'isbn' | 'coverId'>): Promise<Blob | null> {
  for (const url of coverUrls(f)) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const b = await r.blob();
      if (b.size > 1000 && b.type.startsWith('image/')) return b; // Open Library's "no cover" is a 1×1 picture
    } catch {
      /* try the next */
    }
  }
  return null;
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase('en-GB')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * For filling in a book added offline: the result that is clearly the same book
 * (same title, ignoring capitals and "The", and the same author if you gave one), or null.
 */
export function sureMatch(found: Found[], title: string, authors: string[]): Found | null {
  const t = fold(title);
  const surnames = authors.map((a) => fold(a).split(' ').pop()!).filter(Boolean);
  return (
    found.find((f) => {
      const ft = fold(f.title);
      const titleOk = ft === t || ft.startsWith(`${t} `); // 'Moth' matches 'Moth: a novel'
      const authorOk = !surnames.length || f.authors.some((a) => surnames.includes(fold(a).split(' ').pop()!));
      return titleOk && authorOk;
    }) ?? null
  );
}
