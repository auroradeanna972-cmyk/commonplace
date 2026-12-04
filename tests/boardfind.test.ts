import { describe, expect, it } from 'vitest';
import type { BoardCard } from '../src/db/model';
import { findCards } from '../src/boards/boards';

const card = (id: string, x: number, y: number): BoardCard => ({ id, item: `n-${id}`, x, y, w: 100, h: 40, z: 1, style: 'sticky', colour: 'butter' });
const text: Record<string, string> = { a: 'Plant the café beans', b: 'Beans need canes', c: 'Water the garden', d: 'Cafe opening times' };
const cards = [card('a', 300, 0), card('b', 0, 100), card('c', 0, 0), card('d', 0, 200)];
const textOf = (c: BoardCard) => text[c.id];

describe('findCards', () => {
  it('finds every card with all the words, in reading order', () => {
    expect(findCards(cards, textOf, 'beans')).toEqual(['a', 'b']);
    expect(findCards(cards, textOf, 'the')).toEqual(['c', 'a']);
  });
  it('ignores accents, capitals and word order', () => {
    expect(findCards(cards, textOf, 'CAFE')).toEqual(['a', 'd']);
    expect(findCards(cards, textOf, 'beans plant')).toEqual(['a']);
  });
  it('finds nothing for an empty search, and skips hidden cards', () => {
    expect(findCards(cards, textOf, '  ')).toEqual([]);
    expect(findCards(cards, textOf, 'beans', new Set(['a']))).toEqual(['b']);
  });
});
