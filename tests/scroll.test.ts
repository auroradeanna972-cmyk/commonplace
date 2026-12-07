import { describe, expect, it } from 'vitest';
import { screenOf } from '../src/app/scroll';

describe('screenOf', () => {
  it('ignores the query, so typing a search keeps your place', () => {
    expect(screenOf('#/search?q=fern')).toBe('#/search');
    expect(screenOf('#/search')).toBe('#/search');
    expect(screenOf('#/record/abc')).toBe('#/record/abc');
    expect(screenOf('')).toBe('#/');
  });
});
