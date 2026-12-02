import { describe, expect, it } from 'vitest';
import { clampZoom, MAX_ZOOM, scrollFor } from '../src/notebooks/zoom';

describe('zooming a sheet', () => {
  it('stays between fit and four times fit, and snaps back to fit when close', () => {
    expect(clampZoom(0.5)).toBe(1);
    expect(clampZoom(9)).toBe(MAX_ZOOM);
    expect(clampZoom(1.02)).toBe(1);
    expect(clampZoom(2.5)).toBe(2.5);
    expect(clampZoom(NaN)).toBe(1);
  });

  it('keeps the point under your fingers in place', () => {
    // Sheet starts 100 px into the content; you're scrolled 300 px and pinching 200 px down the view.
    // That point is 400 px into the sheet; at double zoom it's 800 px in, so scroll to 100 + 800 - 200.
    expect(scrollFor(300, 100, 200, 200, 2)).toBe(700);
  });

  it('follows the fingers when they move without zooming (panning)', () => {
    expect(scrollFor(300, 100, 200, 260, 1)).toBe(240);
  });
});
