// Reading numbers, with made-up books.

import { describe, expect, it } from 'vitest';
import { averageStars, describeBars, fictionSplit, finishedBooks, finishedOverTime, howLong, pagesByYear, readingNow, starSpread, starsText, topAuthors, topCategories, yearsRead } from '../src/library/stats';
import type { BookItem } from '../src/db/model';

type B = Pick<BookItem, 'title' | 'authors' | 'state' | 'finished' | 'started' | 'pages' | 'rating' | 'categories'>;
const book = (title: string, over: Partial<B> = {}): B => ({ title, authors: [], state: 'read', finished: null, started: null, pages: null, rating: null, categories: [], ...over });

const BOOKS: B[] = [
  book('The Lantern Orchard', { authors: ['Wren Hollis'], finished: '2022-03-03', pages: 300, rating: 4, categories: ['Fiction', 'Folk tales'] }),
  book('Small Rivers', { authors: ['Tamsin Reed'], finished: '2022-03-20', rating: 4.5, categories: ['Non-fiction', 'Nature'] }),
  book('Paper Moons', { authors: ['Wren Hollis', 'Ada Fenn'], finished: '2022-11-01', pages: 200, rating: 3, categories: ['Folk tales'] }),
  book('Glass Weather', { authors: ['Ada Fenn'], finished: '2020-06-01', pages: 100, categories: ['fiction', 'Nature'] }),
  book('Half Read', { state: 'dnf', finished: '2022-05-05', pages: 999 }),
  book('Undated', { finished: null, rating: 5 }),
  book('Now One', { state: 'reading', started: '2026-11-20' }),
  book('Now Two', { state: 'reading', started: '2026-06-01' }),
  book('Now Three', { state: 'reading' }),
];

describe('finished books', () => {
  it('counts only books read with a finished date', () => {
    expect(finishedBooks(BOOKS).map((b) => b.title)).toEqual(['The Lantern Orchard', 'Small Rivers', 'Paper Moons', 'Glass Weather']);
    expect(finishedBooks(BOOKS, 2020).length).toBe(1);
    expect(yearsRead(BOOKS)).toEqual([2022, 2020]);
  });
  it('gives months for a year and every year (gaps too) for all time', () => {
    const months = finishedOverTime(BOOKS, 2022);
    expect(months).toHaveLength(12);
    expect(months[2]).toEqual({ label: 'Mar', name: 'March', value: 2 });
    expect(months[10].value).toBe(1);
    expect(finishedOverTime(BOOKS, null).map((b) => [b.label, b.value])).toEqual([
      ['2020', 1],
      ['2021', 0],
      ['2022', 3],
    ]);
    expect(finishedOverTime([], null)).toEqual([]);
    expect(describeBars(finishedOverTime(BOOKS, null))).toBe('2020: 1 book, 2021: 0 books, 2022: 3 books');
  });
});

describe('pages, stars, categories and authors', () => {
  it('adds up pages and says how many books had a count', () => {
    expect(pagesByYear(BOOKS, null)).toEqual([
      { year: 2020, pages: 100, books: 1, withPages: 1 },
      { year: 2022, pages: 500, books: 3, withPages: 2 },
    ]);
  });
  it('spreads the stars in halves and averages them', () => {
    const s = starSpread(BOOKS, null);
    expect(s).toHaveLength(10);
    expect(s.find((x) => x.stars === 4)!.count).toBe(1);
    expect(s.find((x) => x.stars === 4.5)!.count).toBe(1);
    expect(averageStars(BOOKS, 2022)).toEqual({ average: 3.8, rated: 3 });
    expect(averageStars(BOOKS, 2020)).toBeNull();
    expect(starsText(4.5)).toBe('4½');
    expect(starsText(0.5)).toBe('½');
    expect(starsText(3)).toBe('3');
  });
  it('lists categories without Fiction, and authors, most first', () => {
    expect(topCategories(BOOKS, null)).toEqual([
      { name: 'Folk tales', count: 2 },
      { name: 'Nature', count: 2 },
    ]);
    expect(topAuthors(BOOKS, null)).toEqual([
      { name: 'Ada Fenn', count: 2 },
      { name: 'Wren Hollis', count: 2 },
      { name: 'Tamsin Reed', count: 1 },
    ]);
  });
  it('splits fiction and non-fiction', () => {
    expect(fictionSplit(BOOKS, null)).toEqual({ fiction: 2, nonFiction: 1, neither: 1 });
  });
});

describe('reading now', () => {
  it('says how long ago each was started, longest first', () => {
    expect(readingNow(BOOKS, '2026-12-03').map((r) => [r.book.title, r.started])).toEqual([
      ['Now Two', 'Started 6 months ago'],
      ['Now One', 'Started 13 days ago'],
      ['Now Three', 'Start date not set'],
    ]);
  });
  it('words lengths of time gently', () => {
    expect(howLong('2026-12-03', '2026-12-03')).toBe('today');
    expect(howLong('2026-12-02', '2026-12-03')).toBe('yesterday');
    expect(howLong('2026-11-28', '2026-12-03')).toBe('5 days ago');
    expect(howLong('2025-12-03', '2026-12-03')).toBe('a year ago');
    expect(howLong('2024-10-01', '2026-12-03')).toBe('2 years and 2 months ago');
  });
});
