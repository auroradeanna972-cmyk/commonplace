// The shelves view, with made-up books.

import { describe, expect, it } from 'vitest';
import type { BookItem } from '../src/db/model';
import { newBook } from '../src/library/library';
import { arrangeShelves, colourKey, decorationsFor, flatSize, spineAuthor, hslToHex, inOwnOrder, moveInOrder, neonColours, NEON_WALL, placings, spineSize, textOn } from '../src/library/shelves';
import { contrast } from '../src/theme/contrast';

let n = 0;
function book(title: string, fields: Partial<BookItem> = {}): BookItem {
  n++;
  return { id: `b${n}`, kind: 'book', created: n, updated: n, deleted: false, source: 'app', refs: [], ...newBook(title), ...fields };
}

describe('spineSize', () => {
  it('is thicker for longer books and the same every time', () => {
    const thin = spineSize({ id: 'x', pages: 90 });
    const thick = spineSize({ id: 'x', pages: 700 });
    expect(thick.width).toBeGreaterThan(thin.width);
    expect(spineSize({ id: 'x', pages: 5000 }).width).toBe(54);
    expect(spineSize({ id: 'y', pages: null })).toEqual(spineSize({ id: 'y', pages: null }));
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      const { height } = spineSize({ id, pages: null });
      expect(height).toBeGreaterThanOrEqual(132);
      expect(height).toBeLessThanOrEqual(168);
    }
  });
});

describe('colours', () => {
  it('puts colours in rainbow order, then greys dark to light', () => {
    const hexes = ['#EFE7D2', '#3366CC', '#222222', '#CC3333', '#33AA55', '#E8C020', '#9944CC', '#888888'];
    expect(hexes.slice().sort((a, b) => colourKey(a) - colourKey(b))).toEqual(['#CC3333', '#E8C020', '#33AA55', '#3366CC', '#9944CC', '#222222', '#888888', '#EFE7D2']);
  });
  it('picks white or ink text for the spine', () => {
    expect(textOn('#1E3A8A')).toBe('#FFFFFF');
    expect(textOn('#F5E6A8')).toBe('#1F2328');
    expect(textOn('nonsense')).toBe('#1F2328');
  });
});

describe('arrangeShelves', () => {
  const a = book('Zebra', { state: 'read', authors: ['Ana Cruz'], categories: ['Fantasy', 'History'] });
  const b = book('Apple', { state: 'reading', authors: ['Ursula Le Guin'], categories: ['fantasy'] });
  const c = book('Moth', { state: 'read', authors: ['Bea Brown'] });
  const d = book('Nobody', { state: 'tbr' });
  const all = [a, b, c, d];
  const colour = (x: BookItem) => ({ [a.id]: '#3366CC', [b.id]: '#CC3333', [c.id]: '#777777', [d.id]: '#33AA55' })[x.id];

  it('by state, in the usual order, without empty shelves', () => {
    const s = arrangeShelves(all, 'state', colour);
    expect(s.map((x) => x.label)).toEqual(['Reading', 'To be read', 'Read']);
    expect(s[2].books.map((x) => x.title)).toEqual(['Moth', 'Zebra']); // Brown before Cruz
  });
  it('by category, a book on each of its shelves, matching without minding capitals', () => {
    const s = arrangeShelves(all, 'category', colour);
    expect(s.map((x) => `${x.label}:${x.books.length}`)).toEqual(['Fantasy:2', 'History:1', 'No category:2']);
  });
  it('by author, a shelf per surname letter', () => {
    const s = arrangeShelves(all, 'author', colour);
    expect(s.map((x) => x.label)).toEqual(['B', 'C', 'L', 'No author']);
  });
  it('by colour, one rainbow shelf', () => {
    expect(arrangeShelves(all, 'colour', colour)[0].books.map((x) => x.title)).toEqual(['Apple', 'Nobody', 'Zebra', 'Moth']);
  });
  it('in your own order, placed books first', () => {
    const placed = [book('One', { order: 2000 }), book('Two'), book('Three', { order: 1000 })];
    expect(inOwnOrder(placed).map((x) => x.title)).toEqual(['Three', 'One', 'Two']);
    expect(arrangeShelves([], 'own', colour)).toEqual([]);
  });
});

describe('moveInOrder', () => {
  const list = (orders: (number | null)[]) => orders.map((order, i) => ({ id: `m${i}`, order }));
  it('numbers everyone the first time', () => {
    expect(moveInOrder(list([null, null, null]), 2, 0)).toEqual([
      { id: 'm2', order: 1000 },
      { id: 'm0', order: 2000 },
      { id: 'm1', order: 3000 },
    ]);
  });
  it('then moves only the one book', () => {
    expect(moveInOrder(list([1000, 2000, 3000]), 0, 1)).toEqual([{ id: 'm0', order: 2500 }]);
    expect(moveInOrder(list([1000, 2000, 3000]), 2, 0)).toEqual([{ id: 'm2', order: 0 }]);
    expect(moveInOrder(list([1000, 2000, 3000]), 0, 2)).toEqual([{ id: 'm0', order: 4000 }]);
    expect(moveInOrder(list([1000, 2000, 3000]), 1, 1)).toEqual([]);
  });
  it('numbers afresh when there is no room left', () => {
    const out = moveInOrder(list([1, 1 + 1e-9, 3]), 2, 1);
    expect(out.map((u) => u.id)).toEqual(['m0', 'm2', 'm1']);
  });
});

describe('decorationsFor', () => {
  it('puts one after the last book, more on long shelves, never at the start', () => {
    expect([...decorationsFor('s', 1).keys()]).toEqual([0]);
    const long = decorationsFor('shelf', 40);
    expect(long.has(39)).toBe(true);
    expect(long.size).toBeGreaterThanOrEqual(3);
    expect([...long.keys()].every((i) => i >= 5)).toBe(true);
    expect(decorationsFor('shelf', 40)).toEqual(long);
    expect(decorationsFor('s', 0).size).toBe(0);
  });
});

describe('neon', () => {
  it('turns colours back from hue, saturation and lightness', () => {
    expect(hslToHex(0, 1, 0.5)).toBe('#FF0000');
    expect(hslToHex(240, 1, 0.5)).toBe('#0000FF');
    expect(hslToHex(0, 0, 1)).toBe('#FFFFFF');
  });
  it('makes every cover colour glow on the wall, with titles that read easily', () => {
    const colours = ['#1E3A8A', '#0000FF', '#7C2D12', '#14532D', '#F5E6A8', '#FFFFFF', '#000000', '#8A8F98', '#E11D48', '#6D28D9', 'nonsense'];
    for (const c of colours) {
      const { neon, text } = neonColours(c);
      expect(contrast(neon, NEON_WALL), `${c} neon`).toBeGreaterThanOrEqual(3);
      expect(contrast(text, NEON_WALL), `${c} text`).toBeGreaterThanOrEqual(7);
    }
  });
  it('keeps the hue of colourful covers and makes plain ones a cool white', () => {
    const red = neonColours('#B91C1C').neon;
    expect(parseInt(red.slice(1, 3), 16)).toBeGreaterThan(parseInt(red.slice(5, 7), 16));
    expect(neonColours('#000000')).toEqual(neonColours('#F5F5F0'));
  });
});

describe('flat stacks', () => {
  const ids = Array.from({ length: 40 }, (_, i) => `book${i}`);
  const t = () => 30;
  it('stands every book once, in order, with a few short stacks', () => {
    const p = placings('Read', ids, t);
    const order = p.flatMap((x) => (x.kind === 'stand' ? [x.index] : x.indexes));
    expect(order).toEqual(ids.map((_, i) => i));
    const stacks = p.filter((x) => x.kind === 'stack');
    expect(stacks.length).toBeGreaterThanOrEqual(2);
    expect(stacks.length).toBeLessThanOrEqual(6);
    for (const s of stacks) expect(s.kind === 'stack' && s.indexes.length >= 2 && s.indexes.length <= 3 && s.indexes[0] > 0).toBe(true);
    expect(placings('Read', ids, t)).toEqual(p);
  });
  it('never stacks higher than the shelf allows, and leaves tiny shelves standing', () => {
    expect(placings('Read', ids, () => 80).every((x) => x.kind === 'stand')).toBe(true);
    expect(placings('Read', ['a', 'b'], t).every((x) => x.kind === 'stand')).toBe(true);
  });
  it('lays a book down at its own proportions', () => {
    expect(flatSize({ width: 30, height: 150 })).toEqual({ length: 117, thickness: 26 });
    expect(flatSize({ width: 18, height: 132 }).thickness).toBe(18);
  });
});

describe('spineAuthor', () => {
  it('shows the surname with letters after the name when there is room', () => {
    expect(spineAuthor('Ada Spivey, PhD', 80)).toBe('Spivey, PhD');
    expect(spineAuthor('Linda Fenn PhD', 80)).toBe('Fenn, PhD');
    expect(spineAuthor('Ada Spivey, PhD', 40)).toBe('Spivey');
    expect(spineAuthor('Oren Vale', 10)).toBe('Vale');
    expect(spineAuthor('Ward Hill Jr.', 80)).toBe('Hill, Jr.');
    expect(spineAuthor('  ', 80)).toBe('');
  });
});
