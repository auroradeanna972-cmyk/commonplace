import { describe, expect, it } from 'vitest';
import { markWords, search, words, type Searchable } from '../src/search/search';

// Made-up sample notes.
const item = (id: string, title: string, text: string, updated = 1, aliases: string[] = []): Searchable => ({
  id,
  kind: 'page',
  title,
  aliases,
  text,
  updated,
  day: null,
});

const items = [
  item('a', 'Herb garden', 'Basil, mint and thyme on the windowsill.', 3),
  item('b', 'Soup', 'Lentil soup with fresh basil and a squeeze of lemon.', 5),
  item('c', 'Politics & International Relations', 'The UN and its agencies.', 1, ['IR']),
  item('d', 'Café list', 'Flat whites in Brighton.', 2),
];

describe('search', () => {
  it('needs every word, in any order', () => {
    expect(search('basil lemon', items).map((h) => h.item.id)).toEqual(['b']);
  });
  it('ranks title matches above text matches', () => {
    expect(search('basil', items).map((h) => h.item.id)).toEqual(['b', 'a']);
    expect(search('herb', items)[0].item.id).toBe('a');
  });
  it('matches other names, accents and &', () => {
    expect(search('ir', items).map((h) => h.item.id)).toContain('c');
    expect(search('cafe', items).map((h) => h.item.id)).toEqual(['d']);
    expect(search('politics and international', items)[0].item.id).toBe('c');
  });
  it('returns nothing for an empty search', () => {
    expect(search('  ', items)).toEqual([]);
  });
  it('gives a snippet with the matches marked', () => {
    const hit = search('lemon', items)[0];
    expect(hit.snippet.filter((s) => s.mark).map((s) => s.text)).toEqual(['lemon']);
  });
});

describe('markWords', () => {
  it('marks words as written, ignoring accents and capitals', () => {
    expect(markWords('Café Society', words('cafe'))).toEqual([
      { text: 'Café', mark: true },
      { text: ' Society', mark: false },
    ]);
  });
});
