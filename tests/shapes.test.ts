import { describe, expect, it } from 'vitest';
import type { InkStroke } from '../src/db/model';
import { boxOf, inside, lassoed, neaten, recognise, transform } from '../src/ink/shapes';

// Made-up hand-drawn shapes: a little wobble, as a real hand would make.
const wob = (i: number) => Math.sin(i * 1.7) * 1.5;
const flat = (pts: [number, number][]) => pts.flatMap(([x, y]) => [x, y, 0.5]);

function rough(points: [number, number][], step = 5): number[] {
  const out: [number, number][] = [];
  for (let k = 1; k < points.length; k++) {
    const [ax, ay] = points[k - 1];
    const [bx, by] = points[k];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let i = 0; i < n; i++) out.push([ax + ((bx - ax) * i) / n + wob(out.length), ay + ((by - ay) * i) / n + wob(out.length + 3)]);
  }
  out.push(points[points.length - 1]);
  return flat(out);
}

function roughCircle(cx: number, cy: number, r: number, turn = 1.0): number[] {
  const out: [number, number][] = [];
  for (let i = 0; i <= 60 * turn; i++) {
    const a = (i / 60) * Math.PI * 2;
    out.push([cx + (r + wob(i)) * Math.cos(a), cy + (r + wob(i + 2)) * Math.sin(a)]);
  }
  return flat(out);
}

describe('recognising shapes', () => {
  it('sees a line', () => {
    expect(recognise(rough([[10, 10], [200, 60]]))).toBe('line');
  });

  it('sees a rectangle', () => {
    expect(recognise(rough([[20, 20], [220, 20], [220, 120], [20, 120], [22, 24]]))).toBe('rectangle');
  });

  it('sees a circle and an oval', () => {
    expect(recognise(roughCircle(100, 100, 60))).toBe('ellipse');
    const oval = roughCircle(100, 100, 50).map((v, i) => (i % 3 === 0 ? 100 + (v - 100) * 2 : v));
    expect(recognise(oval)).toBe('ellipse');
  });

  it('sees an arrow: a line with a head drawn back at the end', () => {
    expect(recognise(rough([[20, 100], [220, 100], [200, 85]]))).toBe('arrow');
  });

  it('leaves handwriting and small marks alone', () => {
    expect(recognise(flat([[0, 0], [5, 3], [8, 0]]))).toBeNull(); // too small
    const squiggle = rough([[0, 0], [40, 60], [80, 0], [120, 60], [160, 0], [200, 60]]);
    expect(recognise(squiggle)).toBeNull();
  });
});

describe('neat shapes', () => {
  it('draws a straight line from the start to the end, evenly', () => {
    const input = rough([[10, 10], [200, 10]]);
    const p = neaten(input, 'line');
    expect(p[0]).toBeCloseTo(input[0], 1);
    expect(p[1]).toBeCloseTo(input[1], 1);
    expect([p[p.length - 3], p[p.length - 2]]).toEqual([200, 10]);
    expect(p.length % 3).toBe(0);
    for (let i = 2; i < p.length; i += 3) expect(p[i]).toBe(0.5);
  });

  it('closes a rectangle and a circle', () => {
    const r = neaten(rough([[20, 20], [220, 20], [220, 120], [20, 120], [22, 24]]), 'rectangle');
    expect([r[0], r[1]]).toEqual([r[r.length - 3], r[r.length - 2]]);
    const c = neaten(roughCircle(100, 100, 60), 'ellipse');
    expect(Math.hypot(c[0] - c[c.length - 3], c[1] - c[c.length - 2])).toBeLessThan(0.5);
  });
});

describe('selecting with the lasso', () => {
  const loop = [0, 0, 100, 0, 100, 100, 0, 100];
  const s = (id: string, pts: [number, number][]): InkStroke => ({ id, tool: 'pen', colour: 'navy', width: 2, pts: flat(pts) });

  it('knows inside from outside', () => {
    expect(inside(loop, 50, 50)).toBe(true);
    expect(inside(loop, 150, 50)).toBe(false);
  });

  it('picks strokes mostly inside the loop', () => {
    const strokes = [s('in', [[10, 10], [50, 50]]), s('half', [[50, 50], [90, 90], [150, 150], [160, 160]]), s('out', [[200, 200], [250, 250]])];
    expect(lassoed(strokes, loop)).toEqual(['in', 'half']);
  });

  it('moves and resizes strokes', () => {
    const one = s('a', [[10, 10], [20, 20]]);
    const moved = transform([one], 5, -5)[0];
    expect(moved.pts.filter((_, i) => i % 3 !== 2)).toEqual([15, 5, 25, 15]);
    const big = transform([one], 0, 0, 2, 10, 10)[0];
    expect(big.pts.filter((_, i) => i % 3 !== 2)).toEqual([10, 10, 30, 30]);
    expect(big.width).toBe(4);
    expect(boxOf([one])).toEqual({ x: 9, y: 9, w: 12, h: 12 });
  });
});
