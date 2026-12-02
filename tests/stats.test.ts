import { describe, expect, it } from 'vitest';
import { Rate, Samples } from '../src/ink/stats';

describe('Samples', () => {
  it('averages and takes percentiles', () => {
    const s = new Samples();
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].forEach((v) => s.add(v));
    expect(s.average()).toBe(5.5);
    expect(s.percentile(95)).toBe(10);
    expect(s.percentile(50)).toBe(5);
  });
  it('keeps only the latest values and skips non-numbers', () => {
    const s = new Samples(3);
    [1, 2, 3, 4, NaN].forEach((v) => s.add(v));
    expect(s.count).toBe(3);
    expect(s.average()).toBe(3);
  });
  it('is empty until something is added', () => {
    expect(new Samples().average()).toBeNull();
  });
});

describe('Rate', () => {
  it('counts events in the last second', () => {
    const r = new Rate(1000);
    r.add(0, 100);
    r.add(500, 100);
    expect(r.perSecond(900)).toBe(200);
    expect(r.perSecond(1200)).toBe(100);
  });
});
