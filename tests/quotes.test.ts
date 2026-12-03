// Quotes from books, with made-up words.

import { describe, expect, it } from 'vitest';
import { cleanPage, matchQuotes, pageLabel, pageOrder, quoteSnippet, sortQuotes } from '../src/library/quotes';
import { linksIn } from '../src/pages/links';

describe('pages', () => {
  it('tidies pages however they were typed', () => {
    expect(cleanPage(' p. 42 ')).toBe('42');
    expect(cleanPage('pp 120 - 121')).toBe('120–121');
    expect(cleanPage('page xii')).toBe('xii');
    expect(cleanPage('')).toBe('');
  });
  it('labels them', () => {
    expect(pageLabel('42')).toBe('p. 42');
    expect(pageLabel('120-121')).toBe('pp. 120–121');
    expect(pageLabel(' ')).toBe('');
  });
  it('orders front matter, then pages, then quotes without a page', () => {
    expect(pageOrder('xii')).toBeLessThan(pageOrder('1'));
    expect(pageOrder('ix')).toBeLessThan(pageOrder('xii'));
    expect(pageOrder('120–121')).toBe(120);
    expect(pageOrder('')).toBe(Infinity);
    const sorted = sortQuotes([
      { page: '', created: 1 },
      { page: '200', created: 2 },
      { page: '30', created: 5 },
      { page: '30', created: 3 },
      { page: 'iv', created: 4 },
    ]);
    expect(sorted.map((q) => `${q.page}/${q.created}`)).toEqual(['iv/4', '30/3', '30/5', '200/2', '/1']);
  });
});

describe('quoteSnippet', () => {
  it('shortens on a whole word', () => {
    expect(quoteSnippet('Short words.')).toBe('Short words.');
    const s = quoteSnippet('The lantern swung in the orchard while the frost settled on every branch of the old pear tree', 40);
    expect(s.endsWith('…')).toBe(true);
    expect(s.length).toBeLessThanOrEqual(41);
    expect(s).not.toMatch(/\s…$/);
  });
});

describe('matchQuotes', () => {
  const books: Record<string, string> = { b1: 'The Salt Road', b2: 'Willow Letters' };
  const quotes = [
    { id: 'q1', book: 'b1', text: 'Every map is a promise somebody meant to keep.', updated: 1 },
    { id: 'q2', book: 'b2', text: 'The willow keeps the river’s secrets.', updated: 2 },
    { id: 'q3', book: 'b2', text: 'Salt in the wound, sugar in the tea.', updated: 3 },
  ];
  it('finds quotes by their words first, then by their book', () => {
    expect(matchQuotes('salt', quotes, (id) => books[id]).map((q) => q.id)).toEqual(['q3', 'q1']);
    expect(matchQuotes("river's", quotes, (id) => books[id]).map((q) => q.id)).toEqual(['q2']);
  });
  it('needs at least two letters', () => {
    expect(matchQuotes('s', quotes, (id) => books[id])).toEqual([]);
  });
});

describe('linksIn with quotes', () => {
  it('links a note to the book of each quote pulled into it', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'ref', attrs: { id: 'p1', label: 'A page' } }] },
        { type: 'bookQuote', attrs: { id: 'q1', book: 'b1', text: '…', page: '4' } },
        { type: 'bookQuote', attrs: { id: 'q2', book: 'b1', text: '…', page: '9' } },
      ],
    };
    expect(linksIn(doc)).toEqual(['p1', 'b1']);
  });
});
