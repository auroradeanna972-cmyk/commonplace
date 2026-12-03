// Reading book barcodes from drawn pictures: blurred, noisy, shadowed, upside down
// and sideways.

import { describe, expect, it } from 'vitest';
import { decodeLine, ean13Bits, ean13Ok, isbnFromEan, scanGrey } from '../src/library/barcode';

/** A made-up ISBN-13 with a correct check digit. */
function withCheck(twelve: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(twelve[i]) * (i % 2 ? 3 : 1);
  return twelve + ((10 - (sum % 10)) % 10);
}

const CODES = ['9780306406157', withCheck('978123456789'), withCheck('979000000000'), withCheck('978999999999'), withCheck('978555012345'), withCheck('978246813579')];

function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

interface Look {
  module?: number; // pixels per module, may be fractional
  blur?: number; // box blur radius in pixels
  noise?: number; // ± grey levels
  shadow?: number; // light falls off by this much across the line
  spread?: number; // ink spread: bars this many pixels wider
  reverse?: boolean;
  seed?: number;
}

/** One line across a printed barcode with a quiet zone, as grey values. */
function drawLine(code: string, look: Look = {}): Uint8Array {
  const { module = 3, blur = 0, noise = 0, shadow = 0, spread = 0, reverse = false, seed = 1 } = look;
  const bits = ean13Bits(code);
  const quiet = 14 * module;
  const n = Math.ceil(95 * module + 2 * quiet);
  const ink = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // Coverage of this pixel by bars (anti-aliased).
    let cover = 0;
    for (let s = 0; s < 4; s++) {
      const x = i + (s + 0.5) / 4;
      const m = Math.floor((x - quiet + spread / 2) / module);
      const m2 = Math.floor((x - quiet - spread / 2) / module);
      const on = (k: number) => k >= 0 && k < 95 && bits[k] === '1';
      if (on(m) || on(m2)) cover += 0.25;
    }
    ink[i] = cover;
  }
  const out = new Uint8Array(n);
  const rnd = random(seed);
  for (let i = 0; i < n; i++) {
    let c = 0;
    let k = 0;
    for (let j = Math.max(0, i - blur); j <= Math.min(n - 1, i + blur); j++, k++) c += ink[j];
    const light = 235 - shadow * (i / n);
    const v = light - (c / k) * (light - 30) + (rnd() * 2 - 1) * noise;
    out[reverse ? n - 1 - i : i] = Math.max(0, Math.min(255, Math.round(v)));
  }
  return out;
}

describe('ean13', () => {
  it('checks the check digit, and only takes book codes', () => {
    expect(ean13Ok('9780306406157')).toBe(true);
    expect(ean13Ok('9780306406158')).toBe(false);
    expect(isbnFromEan('9780306406157')).toBe('9780306406157');
    expect(isbnFromEan(withCheck('500011112222'))).toBeNull(); // a tin of beans, not a book
    expect(isbnFromEan(null)).toBeNull();
  });
  it('draws 95 modules', () => {
    expect(ean13Bits('9780306406157')).toHaveLength(95);
  });
});

describe('decodeLine', () => {
  it('reads clean barcodes', () => {
    for (const c of CODES) expect(decodeLine(drawLine(c))).toBe(c);
  });
  it('reads small, fractional, blurred, noisy and shadowed ones', () => {
    const looks: Look[] = [{ module: 1.6 }, { module: 2.3, blur: 1 }, { module: 3.7, blur: 2, noise: 18 }, { module: 2.5, shadow: 120 }, { module: 3, spread: 0.8, noise: 10 }];
    const fails: string[] = [];
    looks.forEach((look, i) => CODES.forEach((c) => decodeLine(drawLine(c, { ...look, seed: c.length + (look.module ?? 0) * 10 })) !== c && fails.push(`${i}:${c}`)));
    expect(fails).toEqual([]);
  });
  it('reads upside-down barcodes', () => {
    for (const c of CODES) expect(decodeLine(drawLine(c, { module: 2.4, reverse: true }))).toBe(c);
  });
  it('finds nothing in plain paper or noise', () => {
    expect(decodeLine(new Uint8Array(400).fill(220))).toBeNull();
    const rnd = random(7);
    const noise = Uint8Array.from({ length: 600 }, () => Math.round(rnd() * 255));
    expect(decodeLine(noise)).toBeNull();
  });
  it('never returns a wrong code from a damaged barcode', () => {
    const c = CODES[1];
    const line = drawLine(c, { module: 3 });
    const mid = Math.round(line.length / 2);
    for (let i = mid - 8; i < mid + 8; i++) line[i] = 235; // a scratch through the middle
    const got = decodeLine(line);
    expect(got === null || got === c).toBe(true);
  });
});

describe('scanGrey', () => {
  function picture(code: string, sideways: boolean): { grey: Uint8Array; w: number; h: number } {
    const line = drawLine(code, { module: 2.2, blur: 1, noise: 8 });
    const len = line.length;
    const across = 160;
    const w = sideways ? across : len;
    const h = sideways ? len : across;
    const grey = new Uint8Array(w * h).fill(200);
    // The barcode fills the middle half; the rest is a title in big dark blocks.
    for (let a = 0; a < across; a++)
      for (let i = 0; i < len; i++) {
        const v = a > across * 0.3 && a < across * 0.75 ? line[i] : (i >> 4) % 3 === 0 && a < 30 ? 40 : 200;
        if (sideways) grey[i * w + a] = v;
        else grey[a * w + i] = v;
      }
    return { grey, w, h };
  }
  it('finds the barcode in a picture, either way round', () => {
    const c = CODES[4];
    const a = picture(c, false);
    expect(scanGrey(a.grey, a.w, a.h)).toBe(c);
    const b = picture(c, true);
    expect(scanGrey(b.grey, b.w, b.h)).toBe(c);
  });
});
