// Reading the barcode on the back of a book (EAN-13; a book's is its ISBN-13).
// Used where the phone's browser has no built-in barcode reader, and for photos.
// Pure: works on grey pixel values, so it's tested with drawn barcodes.

const L_BITS = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
/** Which of the left six digits use the G set, giving the first digit. */
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

function runsOfBits(bits: string): number[] {
  const out: number[] = [];
  let n = 1;
  for (let i = 1; i <= bits.length; i++) {
    if (bits[i] === bits[i - 1]) n++;
    else {
      out.push(n);
      n = 1;
    }
  }
  return out;
}

/** Each digit's four widths (in modules): L and R share them; G is L reversed. */
const WIDTHS = L_BITS.map(runsOfBits);
const G_WIDTHS = WIDTHS.map((w) => [...w].reverse());

/** Whether a 13-digit code's check digit is right. */
export function ean13Ok(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(code[i]) * (i % 2 ? 3 : 1);
  return sum % 10 === 0;
}

/** A book's ISBN from its barcode: only 978 and 979 codes are books. */
export function isbnFromEan(code: string | null): string | null {
  return code && /^97[89]\d{10}$/.test(code) && ean13Ok(code) ? code : null;
}

/** The bars of a code as 1s (bar) and 0s (space), 95 modules. For tests and drawing. */
export function ean13Bits(code: string): string {
  const d = code.split('').map(Number);
  const parity = PARITY[d[0]];
  const flip = (s: string) => s.replace(/./g, (c) => (c === '0' ? '1' : '0'));
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += parity[i - 1] === 'L' ? L_BITS[d[i]] : [...flip(L_BITS[d[i]])].reverse().join('');
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += flip(L_BITS[d[i]]);
  return bits + '101';
}

/**
 * The digit four widths are closest to. Bar-plus-space pairs count most, as ink
 * spreading (fat bars, thin spaces) cancels out in them; the widths themselves
 * tell apart the digits whose pairs match (1 and 7, 2 and 8).
 */
function bestDigit(runs: number[], sets: number[][][]): { digit: number; set: number; err: number } {
  const total = runs[0] + runs[1] + runs[2] + runs[3];
  const k = 7 / (total || 1);
  const r = runs.map((x) => x * k);
  let best = { digit: -1, set: -1, err: Infinity };
  sets.forEach((set, s) =>
    set.forEach((w, digit) => {
      let err = 0;
      for (let j = 0; j < 3; j++) err += Math.abs(r[j] + r[j + 1] - w[j] - w[j + 1]);
      let raw = 0;
      for (let j = 0; j < 4; j++) raw += Math.abs(r[j] - w[j]);
      err += raw * 0.35;
      if (err < best.err) best = { digit, set: s, err };
    }),
  );
  return best;
}

const near = (run: number, unit: number) => run > unit * 0.4 && run < unit * 1.9;

/**
 * Decodes 59 widths (bar, space, bar, …) as an EAN-13, or null. The widths go from the
 * start guard to the end guard.
 */
export function decodeRuns(runs: number[]): string | null {
  if (runs.length < 59) return null;
  const total = runs.slice(0, 59).reduce((a, b) => a + b, 0);
  const unit = total / 95;
  // Guards: 101 at each end and 01010 in the middle, all one module wide.
  for (const i of [0, 1, 2, 27, 28, 29, 30, 31, 56, 57, 58]) if (!near(runs[i], unit)) return null;
  let left = '';
  let parity = '';
  for (let i = 0; i < 6; i++) {
    const b = bestDigit(runs.slice(3 + i * 4, 7 + i * 4), [WIDTHS, G_WIDTHS]);
    if (b.err > 2.6) return null;
    left += b.digit;
    parity += b.set === 0 ? 'L' : 'G';
  }
  let right = '';
  for (let i = 0; i < 6; i++) {
    const b = bestDigit(runs.slice(32 + i * 4, 36 + i * 4), [WIDTHS]);
    if (b.err > 2.6) return null;
    right += b.digit;
  }
  const first = PARITY.indexOf(parity);
  if (first < 0) return null;
  const code = `${first}${left}${right}`;
  return ean13Ok(code) ? code : null;
}

/**
 * The widths of dark and light stretches along a line, starting with the first dark
 * one. Edges are placed between pixels where the line crosses the threshold, so a
 * half-covered pixel counts as half (bars only a few pixels wide stay measurable).
 */
export function runsAlong(line: ArrayLike<number>, threshold: (i: number) => number): number[] {
  const edges: number[] = [];
  let prev = line[0] - threshold(0);
  for (let i = 1; i < line.length; i++) {
    const d = line[i] - threshold(i);
    if ((prev >= 0) !== (d >= 0)) {
      if (!edges.length && d >= 0) {
        prev = d;
        continue; // the line starts dark: wait for the first light-to-dark edge
      }
      edges.push(i - 1 + prev / (prev - d));
    }
    prev = d;
  }
  const runs: number[] = [];
  for (let i = 1; i < edges.length; i++) runs.push(edges[i] - edges[i - 1]);
  return runs;
}

/** Tries every starting bar along a line, both ways round (an upside-down book). */
export function decodeLine(line: ArrayLike<number>): string | null {
  const n = line.length;
  if (n < 95) return null;
  // Dark is darker than the local average (copes with shadows across the barcode).
  const win = Math.max(8, Math.round(n / 8));
  const sums = new Float64Array(n + 1);
  let lo = 255;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    sums[i + 1] = sums[i] + line[i];
    lo = Math.min(lo, line[i]);
    hi = Math.max(hi, line[i]);
  }
  if (hi - lo < 40) return null; // no contrast: nothing here
  const mid = (lo + hi) / 2;
  const local = (i: number) => {
    const a = Math.max(0, i - win);
    const b = Math.min(n, i + win + 1);
    return (sums[b] - sums[a]) / (b - a);
  };
  const tries: ((i: number) => number)[] = [() => mid, (i) => Math.min(local(i), mid + (hi - lo) * 0.2)];
  for (const threshold of tries) {
    const runs = runsAlong(line, threshold);
    const back = runs.slice().reverse();
    if (runs.length % 2 === 0) back.shift(); // reversed, it must start on a bar too
    for (const r of [runs, back]) {
      for (let s = 0; s + 59 <= r.length; s += 2) {
        const code = decodeRuns(r.slice(s, s + 59));
        if (code) return code;
      }
    }
  }
  return null;
}

/** Grey values (0 dark to 255 light) from RGBA pixels. */
export function greyOf(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return out;
}

/**
 * Looks for a barcode across a picture: rows through the middle, then columns (a book
 * held sideways). Returns the 13 digits, or null.
 */
export function scanGrey(grey: Uint8Array, w: number, h: number, lines = 15): string | null {
  const row = new Uint8Array(w);
  for (let k = 0; k < lines; k++) {
    // Middle first, then further out.
    const off = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
    const y = Math.round(h / 2 + (off * h * 0.8) / lines);
    if (y < 0 || y >= h) continue;
    row.set(grey.subarray(y * w, y * w + w));
    const code = decodeLine(row);
    if (code) return code;
  }
  const col = new Uint8Array(h);
  for (let k = 0; k < lines; k++) {
    const off = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
    const x = Math.round(w / 2 + (off * w * 0.8) / lines);
    if (x < 0 || x >= w) continue;
    for (let y = 0; y < h; y++) col[y] = grey[y * w + x];
    const code = decodeLine(col);
    if (code) return code;
  }
  return null;
}
