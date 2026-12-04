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

import { cardForOtherBoard, withNoteBlock } from '../src/boards/boards';

describe('the same note in several places', () => {
  it('puts a mind map idea on another board as a sticky, beside what is there', () => {
    const idea: BoardCard = { id: 'i', item: 'n1', x: 0, y: 0, w: 180, h: 44, z: 1, style: 'node', colour: 'mint', parent: 'r' };
    const other = { cards: [card('x', 0, 0)], frames: [] };
    const c = cardForOtherBoard(other, idea);
    expect(c.item).toBe('n1');
    expect(c.style).toBe('sticky');
    expect(c.parent).toBeUndefined();
    expect(c.x).toBeGreaterThan(100);
  });
  it('keeps a text box as a text box at its size', () => {
    const t: BoardCard = { id: 't', item: 'n2', x: 0, y: 0, w: 300, h: 60, z: 1, style: 'text', colour: 'butter' };
    const c = cardForOtherBoard({ cards: [], frames: [] }, t);
    expect([c.style, c.w, c.h]).toEqual(['text', 300, 60]);
  });
  it('adds a note block to the end of a page, replacing a lone empty line', () => {
    expect(withNoteBlock(null, 'n', 'Hi').content).toEqual([{ type: 'boardNote', attrs: { id: 'n', text: 'Hi' } }, { type: 'paragraph' }]);
    expect(withNoteBlock({ type: 'doc', content: [{ type: 'paragraph' }] }, 'n', 'Hi').content).toHaveLength(2);
    const para = { type: 'paragraph', content: [{ type: 'text', text: 'Morning' }] };
    expect(withNoteBlock({ type: 'doc', content: [para] }, 'n', 'Hi').content[0]).toEqual(para);
  });
});
