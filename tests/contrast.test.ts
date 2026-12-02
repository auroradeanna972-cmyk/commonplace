import { describe, expect, it } from 'vitest';
import { contrast } from '../src/theme/contrast';
import { color, TEXT_PAIRS } from '../src/theme/tokens';

describe('text contrast', () => {
  for (const p of TEXT_PAIRS) {
    const need = p.large ? 3 : 4.5;
    it(`${p.name} reaches ${need}:1`, () => {
      expect(contrast(p.fg, p.bg)).toBeGreaterThanOrEqual(need);
    });
  }

  it('the star outline reaches 3:1 on white (a graphic, shown with words)', () => {
    expect(contrast(color.starLine, color.surface)).toBeGreaterThanOrEqual(3);
  });

  it('the contrast maths matches known values', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});
