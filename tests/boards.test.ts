import { describe, expect, it } from 'vitest';
import type { BoardCard } from '../src/db/model';
import { addArrow, besideAll, arrowLine, arrowsFor, cardsInFrame, edgePoint, frameFromDrag, MIN_FRAME, boardLine, bounds, clampScale, fitView, MIN_W, newCard, noteTitle, ownsItem, resizedKeeping, thingSize, resized, toBoard, toFront, zoomAt } from '../src/boards/boards';

const card = (x: number, y: number, w = 100, h = 100, z = 1): BoardCard => ({ id: `c${x}${y}${z}`, item: 'n', x, y, w, h, z, style: 'sticky', colour: 'butter' });

describe('boards', () => {
  it('titles a note by its first line', () => {
    expect(noteTitle('\n  Seed swap  \nbring envelopes')).toBe('Seed swap');
    expect(noteTitle('')).toBe('Sticky note');
    expect(noteTitle('x'.repeat(80))).toHaveLength(58);
  });
  it('centres a new card, on top, nudged off one already there', () => {
    const a = newCard([], 'n1', 0, 0);
    expect([a.x, a.y, a.w, a.h, a.z]).toEqual([-110, -100, 220, 200, 1]);
    const b = newCard([a], 'n2', 0, 0);
    expect([b.x, b.y, b.z]).toEqual([-86, -76, 2]);
    expect(newCard([], 'n3', 0, 0, 'text').h).toBe(60);
  });
  it('brings a card to the front only when something covers it', () => {
    const cards = [card(0, 0, 100, 100, 1), card(50, 50, 100, 100, 2)];
    expect(toFront(cards, cards[1].id)).toBeNull();
    expect(toFront(cards, cards[0].id)?.[0].z).toBe(3);
  });
  it('keeps a minimum size', () => {
    expect(resized(card(0, 0), -500, 30)).toEqual({ w: MIN_W, h: 130 });
  });
  it('fits every card in view, never past 100%', () => {
    const cards = [card(0, 0), card(900, 400)];
    expect(bounds(cards)).toEqual({ x: 0, y: 0, w: 1000, h: 500 });
    const v = fitView(cards, 564, 800);
    expect(v.scale).toBe(0.5);
    expect(toBoard(v, 282, 400)).toEqual([500, 250]);
    expect(fitView([card(0, 0)], 1000, 1000).scale).toBe(1);
    expect(fitView([], 400, 300)).toEqual({ x: 200, y: 150, scale: 1 });
  });
  it('zooms around a point', () => {
    const v = zoomAt({ x: 0, y: 0, scale: 1 }, 2, 100, 100);
    expect(toBoard(v, 100, 100)).toEqual([100, 100]);
    expect(clampScale(99)).toBe(3);
  });
  it('describes a board', () => {
    expect(boardLine({ cards: [] })).toBe('Empty');
    expect(boardLine({ cards: [card(0, 0)] })).toBe('1 note');
  });
});

describe('arrows and frames', () => {
  it('leaves a box at its edge, towards the other', () => {
    expect(edgePoint({ x: 0, y: 0, w: 100, h: 100 }, 500, 50, 0)).toEqual([100, 50]);
    expect(edgePoint({ x: 0, y: 0, w: 100, h: 100 }, 50, -300, 0)).toEqual([50, 0]);
  });
  it('joins two boxes edge to edge, and not when they overlap', () => {
    expect(arrowLine({ x: 0, y: 0, w: 100, h: 100 }, { x: 300, y: 0, w: 100, h: 100 })).toEqual([106, 50, 294, 50]);
    expect(arrowLine({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 50, w: 100, h: 100 })).toBeNull();
  });
  it('adds an arrow once, never to itself, and drops arrows of removed cards', () => {
    const one = addArrow([], 'a', 'b')!;
    expect(one).toHaveLength(1);
    expect(addArrow(one, 'b', 'a')).toBeNull();
    expect(addArrow(one, 'a', 'a')).toBeNull();
    expect(arrowsFor(one, [card(0, 0)].map((c) => ({ ...c, id: 'a' })))).toEqual([]);
  });
  it('makes a frame from a drag either way, at least the minimum size', () => {
    const f = frameFromDrag([300, 200], [100, 190]);
    expect([f.x, f.y, f.w, f.h]).toEqual([100, 190, 200, MIN_FRAME]);
  });
  it('carries the cards whose middle is inside', () => {
    const cards = [{ ...card(10, 10), id: 'in' }, { ...card(150, 150), id: 'half' }, { ...card(500, 0), id: 'out' }];
    expect(cardsInFrame({ x: 0, y: 0, w: 210, h: 210 }, cards)).toEqual(['in', 'half']);
  });
});

describe('things on boards', () => {
  it('sizes a picture by its shape, 320 on its longest side', () => {
    expect(thingSize('picture', { w: 1200, h: 800 })).toEqual({ w: 320, h: 213 });
    expect(thingSize('picture', { w: 600, h: 1200 })).toEqual({ w: 160, h: 320 });
    expect(thingSize('book')).toEqual({ w: 260, h: 130 });
  });

  it('places a thing card at the size asked', () => {
    const c = newCard([], 'book-1', 100, 100, 'thing', 'butter', { w: 260, h: 130 });
    expect([c.x, c.y, c.w, c.h, c.style]).toEqual([-30, 35, 260, 130, 'thing']);
  });

  it('only notes and pictures go with their card', () => {
    expect(ownsItem('note')).toBe(true);
    expect(ownsItem('picture')).toBe(true);
    expect(['page', 'book', 'show', 'topic', 'quote', undefined].some(ownsItem)).toBe(false);
  });

  it('keeps a picture’s shape when resized, and a minimum', () => {
    const c = newCard([], 'p', 0, 0, 'thing', 'butter', { w: 300, h: 200 });
    expect(resizedKeeping(c, 60, 0, 1.5)).toEqual({ w: 360, h: 240 });
    expect(resizedKeeping(c, 0, 40, 1.5)).toEqual({ w: 360, h: 240 });
    const tiny = resizedKeeping(c, -1000, -1000, 1.5);
    expect(tiny.w).toBeGreaterThanOrEqual(80);
    expect(tiny.h).toBeGreaterThanOrEqual(44);
  });
});

describe('putting things on a board from elsewhere', () => {
  it('goes just right of everything, level with the top', () => {
    const cards = [card(0, 0, 100, 100), card(200, 50, 100, 100)];
    expect(besideAll({ cards, frames: [] }, { w: 260, h: 130 })).toEqual({ cx: 300 + 48 + 130, cy: 65 });
    expect(besideAll({ cards: [], frames: [] }, { w: 260, h: 130 })).toEqual({ cx: 0, cy: 0 });
  });
});
