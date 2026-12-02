import { describe, expect, it } from 'vitest';
import { distanceToSegment, strokeHit, widthAt, type Stroke } from '../src/ink/stroke';

const pt = (x: number, y: number, p = 0.5) => ({ x, y, p, tx: 0, ty: 0, t: 0 });

describe('widthAt', () => {
  it('pen gets thinner with lighter pressure and is full width when firm', () => {
    const pen = { tool: 'pen' as const, width: 4 };
    expect(widthAt(pen, 1)).toBe(4);
    expect(widthAt(pen, 0)).toBe(1);
    expect(widthAt(pen, 0.5)).toBeCloseTo(2.5);
  });
  it('clamps pressure outside 0..1', () => {
    const pen = { tool: 'pen' as const, width: 4 };
    expect(widthAt(pen, 3)).toBe(4);
    expect(widthAt(pen, -1)).toBe(1);
  });
  it('highlighter ignores pressure', () => {
    expect(widthAt({ tool: 'highlighter', width: 18 }, 0.1)).toBe(18);
  });
});

describe('distanceToSegment', () => {
  it('measures to the nearest point on the segment', () => {
    expect(distanceToSegment(5, 3, 0, 0, 10, 0)).toBe(3);
    expect(distanceToSegment(-4, 3, 0, 0, 10, 0)).toBe(5); // past the end
    expect(distanceToSegment(2, 2, 1, 1, 1, 1)).toBeCloseTo(Math.SQRT2); // zero length
  });
});

describe('strokeHit', () => {
  const line: Stroke = { id: 'a', tool: 'pen', colour: '#000', width: 4, points: [pt(0, 0, 1), pt(100, 0, 1)] };
  it('hits when the eraser touches the line, allowing for its width', () => {
    expect(strokeHit(line, 50, 10, 8)).toBe(true); // 10 away, radius 8 + half width 2
    expect(strokeHit(line, 50, 11, 8)).toBe(false);
  });
  it('handles a single dot', () => {
    const dot: Stroke = { ...line, points: [pt(10, 10, 1)] };
    expect(strokeHit(dot, 14, 10, 2)).toBe(true);
    expect(strokeHit(dot, 30, 10, 2)).toBe(false);
  });
});
