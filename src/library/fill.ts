// Filling a book in from an Open Library result. Only empty fields are filled, so
// nothing you typed is ever replaced; a cover is added only when the book has none
// of your own.

import type { BookItem } from '../db/model';
import type { Store } from '../db/store';
import { coverId, saveCover } from './covers';
import { fetchCover, lookUp, LookupError, sureMatch, type Found } from './openlibrary';

/** The details a result adds to a book: only what the book doesn't have yet. */
export function fieldsFrom(book: Pick<BookItem, 'title' | 'authors' | 'isbn' | 'pages' | 'year' | 'publisher'>, f: Found): Partial<BookItem> {
  const out: Partial<BookItem> = {};
  if (!book.title.trim() && f.title) out.title = f.title;
  if (!book.authors.length && f.authors.length) out.authors = f.authors;
  if (!book.isbn.trim() && f.isbn) out.isbn = f.isbn;
  if (!book.pages && f.pages) out.pages = f.pages;
  if (!book.year && f.year) out.year = f.year;
  if (!book.publisher.trim() && f.publisher) out.publisher = f.publisher;
  return out;
}

/** Adds Open Library's cover unless you've given the book your own. Returns whether it did. */
export async function coverFrom(store: Store, bookId: string, f: Found): Promise<boolean> {
  const had = await store.get<'cover'>(coverId(bookId));
  if (had && !had.deleted && had.from === 'own') return false;
  const blob = await fetchCover(f);
  if (!blob) return false;
  await saveCover(store, bookId, blob, 'openlibrary');
  return true;
}

/** Fills a book from a result you picked: empty details, and the cover. */
export async function fillFrom(store: Store, book: BookItem, f: Found): Promise<void> {
  const fields = fieldsFrom(book, f);
  await store.update<'book'>(book.id, { ...fields, lookup: null });
  await coverFrom(store, book.id, f).catch(() => false);
}

let running = false;

/**
 * Books added while offline are looked up once there's a connection. Only a result
 * that is clearly the same book is used; otherwise the book is left as you typed it.
 */
export async function fillPending(store: Store): Promise<void> {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    const waiting = (await store.all('book')).filter((b) => b.lookup === 'pending');
    for (const book of waiting) {
      const query = book.isbn.trim() || [book.title, book.authors[0] ?? ''].join(' ').trim();
      if (!query) {
        await store.update<'book'>(book.id, { lookup: null });
        continue;
      }
      let found: Found[];
      try {
        found = await lookUp(query);
      } catch (e) {
        if (e instanceof LookupError) return; // still no connection: try again later
        throw e;
      }
      const match = book.isbn.trim() ? (found[0] ?? null) : sureMatch(found, book.title, book.authors);
      const now = await store.get<'book'>(book.id); // it may have changed while we waited
      if (!now || now.deleted) continue;
      if (match) await fillFrom(store, now, match);
      else await store.update<'book'>(book.id, { lookup: null });
    }
  } finally {
    running = false;
  }
}

/** Looks up waiting books now and whenever the connection comes back. */
export function watchPending(store: Store): void {
  const go = () => void fillPending(store).catch(() => undefined);
  go();
  window.addEventListener('online', go);
}
