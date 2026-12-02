import { describe, expect, it } from 'vitest';
import { PEN_NEAR_MS, ignoreTouch, isBarrelButton, isEraserEnd } from '../src/ink/palm';

describe('ignoreTouch', () => {
  it('ignores touches while the pen is down', () => {
    expect(ignoreTouch({ penDown: true, penSeenAt: 0 }, 99_999)).toBe(true);
  });
  it('ignores touches just after the pen was near the screen', () => {
    expect(ignoreTouch({ penDown: false, penSeenAt: 1000 }, 1000 + PEN_NEAR_MS - 1)).toBe(true);
  });
  it('lets fingers through once the pen has been away a moment', () => {
    expect(ignoreTouch({ penDown: false, penSeenAt: 1000 }, 1000 + PEN_NEAR_MS)).toBe(false);
  });
});

describe('pen buttons', () => {
  it('spots the eraser end by button 5 or buttons bit 32', () => {
    expect(isEraserEnd(5, 0)).toBe(true);
    expect(isEraserEnd(-1, 32)).toBe(true);
    expect(isEraserEnd(0, 1)).toBe(false);
  });
  it('spots the barrel button', () => {
    expect(isBarrelButton(2)).toBe(true);
    expect(isBarrelButton(3)).toBe(true);
    expect(isBarrelButton(1)).toBe(false);
  });
});
