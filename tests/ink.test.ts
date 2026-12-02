import { describe, expect, it } from 'vitest';
import type { InkStroke } from '../src/db/model';
import { addPoint, bounds, hits, History, inkId, lowest, widthFor } from '../src/ink/ink';

const stroke = (id: string, pts: number[], width = 2): InkStroke => ({ id, tool: 'pen', colour: 'navy', width, pts });

describe('points', () => {
  it('rounds for storage and skips points that do not move', () => {
    const pts: number[] = [];
    addPoint(pts, 10.04, 20.06, 0.333);
    addPoint(pts, 10.04, 20.06, 0.6); // same place, firmer: keeps the firmer pressure
    addPoint(pts, 12.5, 20, 0);
    expect(pts).toEqual([10, 20.1, 0.6, 12.5, 20, 0.5]); // no pressure (mouse, finger) counts as half
  });

  it('keeps pressure above zero so the line never vanishes', () => {
    const pts: number[] = [];
    addPoint(pts, 0, 0, 0.01);
    expect(pts[2]).toBe(0.05);
  });
});

describe('eraser', () => {
  const line = stroke('a', [0, 0, 0.5, 100, 0, 0.5]);
  it('touches a stroke near its line', () => {
    expect(hits(line, 50, 5)).toBe(true);
    expect(hits(line, 50, 30)).toBe(false);
    expect(hits(line, 120, 0)).toBe(false);
  });
  it('touches a single dot', () => {
    expect(hits(stroke('d', [10, 10, 0.5]), 14, 10)).toBe(true);
  });
});

describe('size', () => {
  it('works out the area and lowest point', () => {
    const s = stroke('a', [10, 20, 0.5, 30, 60, 0.5], 4);
    expect(bounds(s)).toEqual({ x: 6, y: 16, w: 28, h: 48 });
    expect(lowest([s, stroke('b', [0, 5, 0.5])])).toBe(64);
  });

  it('gives each tool sensible widths', () => {
    expect(widthFor('pen', 'fine')).toBeLessThan(widthFor('pen', 'bold'));
    expect(widthFor('highlighter', 'fine')).toBeGreaterThan(widthFor('pen', 'bold'));
    expect(inkId('p1')).toBe('ink:p1');
  });
});

describe('undo and redo', () => {
  it('undoes and redoes drawing and erasing', () => {
    const h = new History();
    const a = stroke('a', [0, 0, 0.5]);
    const b = stroke('b', [5, 5, 0.5]);
    let strokes: InkStroke[] = [];
    strokes = [a];
    h.record({ add: [a], remove: [] });
    strokes = [a, b];
    h.record({ add: [b], remove: [] });
    strokes = [b]; // erased a
    h.record({ add: [], remove: [a] });

    strokes = h.undo(strokes);
    expect(strokes.map((s) => s.id).sort()).toEqual(['a', 'b']);
    strokes = h.undo(strokes);
    expect(strokes.map((s) => s.id)).toEqual(['a']);
    strokes = h.redo(strokes);
    expect(strokes.map((s) => s.id).sort()).toEqual(['a', 'b']);
    expect(h.canRedo).toBe(true);
    h.record({ add: [stroke('c', [1, 1, 0.5])], remove: [] }); // new drawing clears redo
    expect(h.canRedo).toBe(false);
  });

  it('ignores empty steps and does nothing with nothing to undo', () => {
    const h = new History();
    h.record({ add: [], remove: [] });
    expect(h.canUndo).toBe(false);
    expect(h.undo([])).toEqual([]);
  });
});
