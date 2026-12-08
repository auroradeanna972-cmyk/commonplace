import { describe, expect, it } from 'vitest';
import type { Scrap, ScrapPiece } from '../src/db/model';
import {
  addPiece,
  duplicate,
  emptyScrap,
  inLayers,
  moveBy,
  picturesIn,
  pieceDefaults,
  removePiece,
  resizeTo,
  restack,
  rotateTo,
  scrapForTemplate,
  scrapFromTemplate,
  scrapSheet,
  scrapText,
  snapAngle,
  tornPath,
} from '../src/scrapbook/scrap';
import { STICKERS, sticker } from '../src/scrapbook/stickers';

// Made-up sample pages only.
const sheet = scrapSheet('a4');
const piece = (over: Partial<ScrapPiece>): ScrapPiece => ({ id: 'p', type: 'sticker', cx: 100, cy: 100, w: 100, h: 100, rot: 0, z: 1, ...over });

describe('placing pieces', () => {
  it('uses A4 or A5 sheets (endless pages are A4)', () => {
    expect(scrapSheet('a5')).toEqual({ w: 559, h: 794 });
    expect(scrapSheet('endless')).toEqual(sheet);
  });

  it('adds pieces near the middle, each on top and a little further along', () => {
    let pieces = addPiece([], pieceDefaults('sticker', sheet), sheet, 'a');
    pieces = addPiece(pieces, pieceDefaults('tape', sheet), sheet, 'b');
    expect(pieces.map((p) => p.z)).toEqual([1, 2]);
    expect(pieces[1].cx - pieces[0].cx).toBe(24);
    expect(pieces[1].rot).toBe(-8);
    expect(pieces[0]).toMatchObject({ sticker: 'star', colour: 'sun' });
  });

  it('keeps a photo\'s shape', () => {
    const p = pieceDefaults('photo', sheet, { w: 4000, h: 3000, picture: 'pic' });
    expect(p.w).toBe(318);
    expect(p.h).toBe(239);
    expect(p).toMatchObject({ picture: 'pic', frame: 'instant' });
  });

  it('moves a piece but keeps its centre on the sheet', () => {
    expect(moveBy(piece({}), 30, -20, sheet)).toEqual({ cx: 130, cy: 80 });
    expect(moveBy(piece({}), -500, 5000, sheet)).toEqual({ cx: 0, cy: 1123 });
  });
});

describe('resizing and turning', () => {
  it('resizes about the centre, keeping the shape', () => {
    const p = piece({ w: 100, h: 50 });
    const out = resizeTo(p, 100 + 100, 100 + 50, p); // twice as far out as the corner
    expect(out).toEqual({ w: 200, h: 100 });
  });

  it('works in a turned piece\'s own frame', () => {
    const p = piece({ w: 100, h: 100, rot: 90 });
    // Turned a quarter, the bottom-right corner sits at bottom-left on screen.
    const out = resizeTo(p, 100 - 100, 100 + 100, p);
    expect(out.w).toBe(200);
  });

  it('never goes smaller than the least size', () => {
    const p = piece({ w: 100, h: 50 });
    expect(resizeTo(p, 100, 100, p)).toEqual({ w: 48, h: 24 });
  });

  it('only lengthens tape, and grows words\' text with the box', () => {
    const t = piece({ type: 'tape', w: 200, h: 40 });
    expect(resizeTo(t, 100 + 150, 100 + 90, t)).toEqual({ w: 300 });
    const w = piece({ type: 'words', w: 200, h: 50, size: 30 });
    expect(resizeTo(w, 100 + 200, 100 + 50, w)).toMatchObject({ w: 400, h: 100, size: 60 });
  });

  it('turns towards the pointer, snapping near quarter turns', () => {
    const p = piece({});
    expect(rotateTo(p, 100, 0)).toBe(0); // straight up
    expect(rotateTo(p, 200, 100)).toBe(90);
    expect(rotateTo(p, 100 + 100, 100 - 100)).toBe(45);
    expect(rotateTo(p, 100 + 5, 0)).toBe(0); // 3° off: snapped
    expect(snapAngle(-178)).toBe(180);
    expect(snapAngle(370)).toBe(10);
  });
});

describe('layers and copies', () => {
  const pieces = [piece({ id: 'a', z: 1 }), piece({ id: 'b', z: 2 }), piece({ id: 'c', z: 5 })];

  it('brings to the front and sends to the back', () => {
    expect(inLayers(restack(pieces, 'a', 'front')).map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect(restack(pieces, 'c', 'back').map((p) => p.z)).toEqual([2, 3, 1]);
  });

  it('copies on top, a little along, and removes', () => {
    const copied = duplicate(pieces, 'a', 'd', sheet);
    expect(copied.at(-1)).toMatchObject({ id: 'd', cx: 124, cy: 124, z: 6 });
    expect(removePiece(copied, 'b').map((p) => p.id)).toEqual(['a', 'c', 'd']);
  });
});

describe('words, pictures and templates', () => {
  const scrap: Scrap = {
    ...emptyScrap(),
    pieces: [
      piece({ id: 'w', type: 'words', words: 'Trip to {{place}}', z: 2 }),
      piece({ id: 'ph', type: 'photo', picture: 'pic1', caption: 'The beach', z: 1 }),
      piece({ id: 'e', type: 'photo', picture: null, z: 3 }),
    ],
  };

  it('gives the words on a page in layer order, for search', () => {
    expect(scrapText(scrap)).toBe('The beach\nTrip to {{place}}');
    expect(picturesIn(scrap)).toEqual(['pic1']);
    expect(picturesIn(undefined)).toEqual([]);
  });

  it('keeps the layout for a template with empty photo frames', () => {
    const t = scrapForTemplate(scrap);
    expect(picturesIn(t)).toEqual([]);
    expect(t.pieces[1].caption).toBe('The beach');
    expect(picturesIn(scrap)).toEqual(['pic1']);
  });

  it('makes a page from a template with new ids and its words filled in', () => {
    let n = 0;
    const made = scrapFromTemplate(scrapForTemplate(scrap), () => `n${++n}`, (s) => s.replace('{{place}}', 'Whitby'));
    expect(made.pieces.map((p) => p.id)).toEqual(['n1', 'n2', 'n3']);
    expect(made.pieces[0].words).toBe('Trip to Whitby');
    expect(scrap.pieces[0].words).toBe('Trip to {{place}}');
  });

  it('tears the same edge for the same piece', () => {
    expect(tornPath('abc')).toBe(tornPath('abc'));
    expect(tornPath('abc')).not.toBe(tornPath('abd'));
    expect(tornPath('abc').startsWith('polygon(')).toBe(true);
  });
});

describe('stickers', () => {
  it('has about 30, each with its own key and a name', () => {
    expect(STICKERS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(STICKERS.map((s) => s.key)).size).toBe(STICKERS.length);
    expect(STICKERS.every((s) => s.label && s.svg.includes('<'))).toBe(true);
    expect(sticker('nope').key).toBe('star');
  });
});
