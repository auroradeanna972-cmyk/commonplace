import { describe, expect, it } from 'vitest';
import type { BookItem } from '../src/db/model';
import {
  authorKey,
  authorsIn,
  categoriesIn,
  changeState,
  cleanCategory,
  cleanIsbn,
  cleanRating,
  filterBooks,
  isbn13,
  isbnOk,
  sameIsbn,
  newBook,
  NO_FILTER,
  parseAuthors,
  plainCover,
  ratingWords,
  sortBooks,
  tapStar,
} from '../src/library/library';

// Made-up books.
let n = 0;
function book(fields: Partial<BookItem>): BookItem {
  n++;
  return { id: `b${n}`, kind: 'book', created: n, updated: n, deleted: false, source: 'app', refs: [], ...newBook('Untitled'), ...fields };
}

describe('reading states', () => {
  it('fills in the start date when you start reading, and the finish date when you finish', () => {
    expect(changeState({ started: null, finished: null }, 'reading', '2026-12-02')).toEqual({ state: 'reading', started: '2026-12-02' });
    expect(changeState({ started: '2026-11-01', finished: null }, 'read', '2026-12-02')).toEqual({ state: 'read', finished: '2026-12-02' });
    expect(changeState({ started: null, finished: null }, 'dnf', '2026-12-02')).toEqual({ state: 'dnf', started: '2026-12-02', finished: '2026-12-02' });
  });

  it('never clears dates you set', () => {
    expect(changeState({ started: '2026-01-01', finished: '2026-02-01' }, 'tbr', '2026-12-02')).toEqual({ state: 'tbr' });
  });
});

describe('ratings', () => {
  it('keeps to halves between a half and five', () => {
    expect(cleanRating(4.4)).toBe(4.5);
    expect(cleanRating(7)).toBe(5);
    expect(cleanRating(0.1)).toBeNull();
    expect(cleanRating(null)).toBeNull();
  });

  it('tapping the same star again makes a half star, and again back', () => {
    expect(tapStar(null, 4)).toBe(4);
    expect(tapStar(4, 4)).toBe(3.5);
    expect(tapStar(3.5, 4)).toBe(4);
    expect(tapStar(3.5, 2)).toBe(2);
  });

  it('says ratings in words', () => {
    expect(ratingWords(4.5)).toBe('4½ stars');
    expect(ratingWords(1)).toBe('1 star');
    expect(ratingWords(0.5)).toBe('½ stars');
    expect(ratingWords(null)).toBe('No rating');
  });
});

describe('authors, categories and ISBNs', () => {
  it('reads authors typed with commas, "and" or "&"', () => {
    expect(parseAuthors('Terry Pratchett and Neil Gaiman')).toEqual(['Terry Pratchett', 'Neil Gaiman']);
    expect(parseAuthors('A. Writer, B. Writer & C. Writer')).toEqual(['A. Writer', 'B. Writer', 'C. Writer']);
    expect(parseAuthors('  ')).toEqual([]);
  });

  it('sorts authors by surname', () => {
    expect(authorKey('Ursula K. Le Guin')).toBe('le guin ursula k.');
    expect(authorsIn([book({ authors: ['Zadie Smith'] }), book({ authors: ['Kazuo Ishiguro', 'Zadie Smith'] })])).toEqual(['Kazuo Ishiguro', 'Zadie Smith']);
  });

  it('tidies categories and counts them without minding capitals', () => {
    expect(cleanCategory('  folk   horror ')).toBe('Folk horror');
    const books = [book({ categories: ['Fantasy'] }), book({ categories: ['fantasy', 'History'] })];
    expect(categoriesIn(books)).toEqual([
      { name: 'Fantasy', count: 2 },
      { name: 'History', count: 1 },
    ]);
  });

  it('cleans and checks ISBNs', () => {
    expect(cleanIsbn('978-0-14-103614-4')).toBe('9780141036144');
    expect(cleanIsbn('0-306-40615-2')).toBe('0306406152');
    expect(cleanIsbn('12345')).toBe('');
    expect(isbnOk('9780306406157')).toBe(true);
    expect(isbnOk('9780306406158')).toBe(false);
    expect(isbnOk('0306406152')).toBe(true);
    expect(isbnOk('080442957X')).toBe(true);
  });
});

describe('filtering and sorting', () => {
  const a = book({ title: 'The Owl Service', authors: ['Alan Garner'], state: 'read', categories: ['Folk horror'], rating: 4.5, finished: '2026-03-01', year: 1967 });
  const b = book({ title: 'An Apple Tree', authors: ['Bea Brown'], state: 'tbr', categories: ['Fantasy'] });
  const c = book({ title: 'Moth', authors: ['Alan Garner'], state: 'read', categories: ['fantasy'], rating: 3, finished: '2026-06-01', year: 1960 });

  it('filters by state, category, author and rating together', () => {
    expect(filterBooks([a, b, c], { ...NO_FILTER, state: 'read' }).map((x) => x.title)).toEqual(['The Owl Service', 'Moth']);
    expect(filterBooks([a, b, c], { ...NO_FILTER, category: 'Fantasy' }).map((x) => x.title)).toEqual(['An Apple Tree', 'Moth']);
    expect(filterBooks([a, b, c], { ...NO_FILTER, author: 'alan garner', minRating: 4 }).map((x) => x.title)).toEqual(['The Owl Service']);
  });

  it('sorts titles without "The" or "An", by author then year, by rating and by date finished', () => {
    expect(sortBooks([a, b, c], 'title').map((x) => x.title)).toEqual(['An Apple Tree', 'Moth', 'The Owl Service']);
    expect(sortBooks([a, b, c], 'author').map((x) => x.title)).toEqual(['An Apple Tree', 'Moth', 'The Owl Service']);
    expect(sortBooks([a, b, c], 'rating').map((x) => x.title)).toEqual(['The Owl Service', 'Moth', 'An Apple Tree']);
    expect(sortBooks([a, b, c], 'finished').map((x) => x.title)).toEqual(['Moth', 'The Owl Service', 'An Apple Tree']);
  });

  it('gives each book the same plain cover colour every time', () => {
    expect(plainCover('abc')).toBe(plainCover('abc'));
  });
});

describe('isbn13 and sameIsbn', () => {
  it('turns an ISBN-10 into its ISBN-13', () => {
    expect(isbn13('0-306-40615-2')).toBe('9780306406157');
    expect(isbn13('9780306406157')).toBe('9780306406157');
    expect(isbn13('nonsense')).toBe('');
  });
  it('matches the same book written either way', () => {
    expect(sameIsbn('0306406152', '978-0-306-40615-7')).toBe(true);
    expect(sameIsbn('', '')).toBe(false);
    expect(sameIsbn('9780306406157', '9781234567897')).toBe(false);
  });
});
