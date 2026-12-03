// Open Library lookups and cover colours, with made-up answers and pixels.

import { describe, expect, it } from 'vitest';
import { coverUrls, parseSearch, searchUrl, sureMatch, tidyTitle, type Found } from '../src/library/openlibrary';
import { spineColour } from '../src/library/covers';
import { fieldsFrom } from '../src/library/fill';

describe('tidyTitle', () => {
  it('gives lower-case titles capitals, keeping small words small', () => {
    expect(tidyTitle('the owl service')).toBe('The Owl Service');
    expect(tidyTitle('The owl service')).toBe('The Owl Service');
    expect(tidyTitle('a song of the sea and the stars')).toBe('A Song of the Sea and the Stars');
  });
  it('leaves titles that already have capitals, and single words', () => {
    expect(tidyTitle('The Left Hand of Darkness')).toBe('The Left Hand of Darkness');
    expect(tidyTitle('iPhone stories')).toBe('iPhone stories');
    expect(tidyTitle('moth')).toBe('moth');
    expect(tidyTitle('  The   owl  ')).toBe('The Owl');
  });
});

const answer = {
  docs: [
    {
      key: '/works/OL1W',
      title: 'The owl service',
      author_name: ['Sam Example', 'Sam Example'],
      first_publish_year: 1967,
      isbn: ['0000000000X', '9780306406157', '0306406152'],
      number_of_pages_median: 224.4,
      publisher: ['Made-up Press', 'Other'],
      cover_i: 123,
    },
    { key: '/works/OL2W', title: 'Bare' },
    { key: '/works/OL3W' },
  ],
};

describe('parseSearch', () => {
  it('reads the details, preferring a valid ISBN-13', () => {
    const [a, b] = parseSearch(answer);
    expect(a).toEqual<Found>({
      key: '/works/OL1W',
      title: 'The Owl Service',
      authors: ['Sam Example'],
      year: 1967,
      pages: 224,
      publisher: 'Made-up Press',
      isbn: '9780306406157',
      coverId: 123,
    });
    expect(b).toMatchObject({ title: 'Bare', authors: [], year: null, pages: null, publisher: '', isbn: '', coverId: null });
  });
  it('keeps the ISBN you searched for, and drops results without a title', () => {
    const found = parseSearch(answer, '0306406152');
    expect(found).toHaveLength(2);
    expect(found[0].isbn).toBe('0306406152');
  });
  it('copes with odd answers', () => {
    expect(parseSearch(null)).toEqual([]);
    expect(parseSearch({ docs: 'no' })).toEqual([]);
  });
});

describe('searchUrl and coverUrls', () => {
  it('searches by ISBN when you type one, otherwise by words', () => {
    expect(searchUrl('978-0-306-40615-7')).toMatchObject({ isbn: '9780306406157' });
    expect(searchUrl('978-0-306-40615-7').url).toContain('isbn=9780306406157');
    const words = searchUrl(' owl service & garner ');
    expect(words.isbn).toBe('');
    expect(words.url).toContain('q=owl%20service%20%26%20garner');
  });
  it('asks for your edition first, then the work', () => {
    expect(coverUrls({ isbn: '9780306406157', coverId: 123 }, 'M')).toEqual([
      'https://covers.openlibrary.org/b/isbn/9780306406157-M.jpg?default=false',
      'https://covers.openlibrary.org/b/id/123-M.jpg',
    ]);
    expect(coverUrls({ isbn: '', coverId: null })).toEqual([]);
  });
});

describe('sureMatch', () => {
  const found = parseSearch({
    docs: [
      { key: 'a', title: 'Moth: a novel', author_name: ['Jo Other'] },
      { key: 'b', title: 'Moth: a novel', author_name: ['Ana de la Cruz'] },
      { key: 'c', title: 'Mothers', author_name: ['Ana de la Cruz'] },
    ],
  });
  it('finds the same title and author', () => {
    expect(sureMatch(found, 'Moth', ['Ana de la Cruz'])?.key).toBe('b');
    expect(sureMatch(found, 'the moth', ['A. Cruz'])?.key).toBe('b');
  });
  it('takes the first same title when no author was given', () => {
    expect(sureMatch(found, 'Moth', [])?.key).toBe('a');
  });
  it('never guesses', () => {
    expect(sureMatch(found, 'Moth', ['Nobody'])).toBeNull();
    expect(sureMatch(found, 'Mot', ['Ana de la Cruz'])).toBeNull();
  });
});

function pixels(colours: [number, number, number, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(colours.flat());
}
const many = (n: number, c: [number, number, number]) => Array.from({ length: n }, () => [...c, 255] as [number, number, number, number]);

describe('spineColour', () => {
  it('picks the main colour of the cover', () => {
    expect(spineColour(pixels([...many(60, [30, 90, 160]), ...many(20, [250, 250, 250])]))).toBe('#1e5aa0');
  });
  it('prefers colour over white paper and black text', () => {
    expect(spineColour(pixels([...many(30, [200, 60, 40]), ...many(50, [250, 250, 248]), ...many(20, [5, 5, 5])]))).toBe('#c83c28');
  });
  it('uses grey when a cover has no colour', () => {
    expect(spineColour(pixels(many(10, [120, 120, 120])))).toBe('#787878');
  });
  it('ignores see-through pixels, with a fallback for none', () => {
    expect(spineColour(pixels([[255, 0, 0, 0]]))).toBe('#8A8F98');
  });
});

describe('fieldsFrom', () => {
  const f: Found = { key: 'k', title: 'The Owl Service', authors: ['Sam Example'], year: 1967, pages: 224, publisher: 'Made-up Press', isbn: '9780306406157', coverId: 1 };
  it('fills only what is empty', () => {
    const book = { title: 'My own title', authors: [], isbn: '', pages: 300, year: null, publisher: '' };
    expect(fieldsFrom(book, f)).toEqual({ authors: ['Sam Example'], isbn: '9780306406157', year: 1967, publisher: 'Made-up Press' });
  });
  it('changes nothing on a full book', () => {
    expect(fieldsFrom({ title: 'a', authors: ['b'], isbn: '1', pages: 1, year: 2000, publisher: 'c' }, f)).toEqual({});
  });
});
