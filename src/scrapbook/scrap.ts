// Scrapbook pages: pieces (photos, stickers, washi tape and words) placed on a sheet, moved,
// resized, turned and layered. All in page px; kept apart from the screen so it can be tested.

import type { PageSize, Scrap, ScrapFrame, ScrapPaper, ScrapPattern, ScrapPiece, TapePattern, WordStyle } from '../db/model';

export interface Sheet {
  w: number;
  h: number;
}

/** A scrapbook page is a real sheet: A4 or A5 (an endless notebook's pages are A4). */
export function scrapSheet(size: PageSize): Sheet {
  return size === 'a5' ? { w: 559, h: 794 } : { w: 794, h: 1123 };
}

export function emptyScrap(): Scrap {
  return { paper: 'cream', pattern: 'plain', pieces: [] };
}

export const PAPERS: { key: ScrapPaper; label: string }[] = [
  { key: 'cream', label: 'Cream' },
  { key: 'white', label: 'White' },
  { key: 'kraft', label: 'Kraft' },
  { key: 'charcoal', label: 'Charcoal' },
];

export const PATTERNS: { key: ScrapPattern; label: string }[] = [
  { key: 'plain', label: 'Plain' },
  { key: 'dotted', label: 'Dotted' },
  { key: 'squared', label: 'Squared' },
];

export const FRAMES: { key: ScrapFrame; label: string }[] = [
  { key: 'plain', label: 'Plain' },
  { key: 'instant', label: 'Instant' },
  { key: 'rounded', label: 'Rounded' },
  { key: 'circle', label: 'Circle' },
  { key: 'torn', label: 'Torn' },
  { key: 'stamp', label: 'Stamp' },
];

export const TAPES: { key: TapePattern; label: string }[] = [
  { key: 'stripes', label: 'Stripes' },
  { key: 'dots', label: 'Dots' },
  { key: 'grid', label: 'Grid' },
  { key: 'gingham', label: 'Gingham' },
  { key: 'plain', label: 'Plain' },
];

export const WORD_STYLES: { key: WordStyle; label: string }[] = [
  { key: 'plain', label: 'Plain' },
  { key: 'heading', label: 'Heading' },
  { key: 'typewriter', label: 'Typewriter' },
  { key: 'tag', label: 'Tag' },
];

/** Colours for stickers, tape and words (their names, for screen readers too). */
export const COLOURS: { key: string; label: string }[] = [
  { key: 'violet', label: 'Violet' },
  { key: 'rose', label: 'Rose' },
  { key: 'apricot', label: 'Apricot' },
  { key: 'sun', label: 'Sunshine' },
  { key: 'sage', label: 'Sage' },
  { key: 'sky', label: 'Sky' },
  { key: 'navy', label: 'Navy' },
  { key: 'paper', label: 'White' },
];

export const MIN_SIZE = 24;
const SNAP_DEG = 4;

const topZ = (pieces: ScrapPiece[]) => pieces.reduce((z, p) => Math.max(z, p.z), 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type NewPiece = Omit<ScrapPiece, 'id' | 'cx' | 'cy' | 'z' | 'rot'> & { rot?: number };

/** The usual size and look of each kind of piece on a sheet. */
export function pieceDefaults(type: ScrapPiece['type'], sheet: Sheet, extra: Partial<ScrapPiece> = {}): NewPiece {
  const base = Math.round(sheet.w * 0.4);
  switch (type) {
    case 'photo': {
      // A photo keeps its own shape: `extra.w` and `extra.h` give it.
      const ratio = extra.w && extra.h ? extra.h / extra.w : 3 / 4;
      const { w: _w, h: _h, ...rest } = extra;
      return { type, picture: null, frame: 'instant', caption: '', ...rest, w: base, h: Math.round(base * ratio) };
    }
    case 'sticker':
      return { type, w: Math.round(sheet.w * 0.16), h: Math.round(sheet.w * 0.16), sticker: 'star', colour: 'sun', ...extra };
    case 'tape':
      return { type, w: Math.round(sheet.w * 0.28), h: Math.round(sheet.w * 0.055), colour: 'rose', pattern: 'stripes', rot: -8, ...extra };
    case 'words':
      return { type, w: Math.round(sheet.w * 0.45), h: 56, words: 'Words', style: 'heading', colour: 'navy', size: 32, ...extra };
  }
}

/** Adds a piece near the middle (each one a little lower and to the right of the last), on top. */
export function addPiece(pieces: ScrapPiece[], piece: NewPiece, sheet: Sheet, id: string): ScrapPiece[] {
  const step = (pieces.length % 6) * 24;
  const placed: ScrapPiece = { ...piece, id, rot: piece.rot ?? 0, cx: Math.round(sheet.w / 2 - 60 + step), cy: Math.round(sheet.h * 0.4 + step), z: topZ(pieces) + 1 };
  placed.cx = clamp(placed.cx, 0, sheet.w);
  placed.cy = clamp(placed.cy, 0, sheet.h);
  return [...pieces, placed];
}

export function update(pieces: ScrapPiece[], id: string, change: Partial<ScrapPiece>): ScrapPiece[] {
  return pieces.map((p) => (p.id === id ? { ...p, ...change } : p));
}

/** Moves a piece by (dx, dy), keeping its centre on the sheet. */
export function moveBy(p: ScrapPiece, dx: number, dy: number, sheet: Sheet): Pick<ScrapPiece, 'cx' | 'cy'> {
  return { cx: Math.round(clamp(p.cx + dx, 0, sheet.w)), cy: Math.round(clamp(p.cy + dy, 0, sheet.h)) };
}

/**
 * Resizes a piece from its corner handle to a point, about its centre. Photos, stickers and words keep their
 * shape (words grow their text with it); tape only gets longer or shorter.
 */
export function resizeTo(p: ScrapPiece, x: number, y: number, start: ScrapPiece): Partial<ScrapPiece> {
  // The point in the piece's own (unturned) frame.
  const a = (-start.rot * Math.PI) / 180;
  const dx = x - start.cx;
  const dy = y - start.cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  if (p.type === 'tape') return { w: Math.round(Math.max(MIN_SIZE * 2, Math.abs(lx) * 2)) };
  const corner = Math.hypot(start.w / 2, start.h / 2);
  const k = Math.max(Math.max(MIN_SIZE / start.w, MIN_SIZE / start.h), Math.hypot(lx, ly) / corner);
  const out: Partial<ScrapPiece> = { w: Math.round(start.w * k), h: Math.round(start.h * k) };
  if (p.type === 'words') out.size = Math.max(8, Math.round((start.size ?? 32) * k));
  return out;
}

/** The turn that points the rotate handle (straight up from the centre at 0°) at a point, snapped to the nearest quarter turn when close. */
export function rotateTo(p: Pick<ScrapPiece, 'cx' | 'cy'>, x: number, y: number): number {
  const deg = (Math.atan2(x - p.cx, -(y - p.cy)) * 180) / Math.PI;
  return snapAngle(deg);
}

/** -180 to 180, snapped to 0, 90, 180 or -90 within a few degrees. */
export function snapAngle(deg: number): number {
  let d = ((((deg + 180) % 360) + 360) % 360) - 180;
  for (const q of [-180, -90, 0, 90, 180]) if (Math.abs(d - q) <= SNAP_DEG) d = q === -180 ? 180 : q;
  return Math.round(d * 10) / 10;
}

/** Brings a piece to the front or sends it to the back; layers are kept as 1, 2, 3… */
export function restack(pieces: ScrapPiece[], id: string, where: 'front' | 'back'): ScrapPiece[] {
  const order = [...pieces].sort((a, b) => a.z - b.z).filter((p) => p.id !== id);
  const it = pieces.find((p) => p.id === id);
  if (!it) return pieces;
  const next = where === 'front' ? [...order, it] : [it, ...order];
  const z = new Map(next.map((p, i) => [p.id, i + 1]));
  return pieces.map((p) => ({ ...p, z: z.get(p.id)! }));
}

/** A copy of a piece, a little down and to the right, on top. */
export function duplicate(pieces: ScrapPiece[], id: string, newId: string, sheet: Sheet): ScrapPiece[] {
  const it = pieces.find((p) => p.id === id);
  if (!it) return pieces;
  return [...pieces, { ...it, id: newId, ...moveBy(it, 24, 24, sheet), z: topZ(pieces) + 1 }];
}

export function removePiece(pieces: ScrapPiece[], id: string): ScrapPiece[] {
  return pieces.filter((p) => p.id !== id);
}

/** Pieces bottom layer first, for drawing. */
export function inLayers(pieces: ScrapPiece[]): ScrapPiece[] {
  return [...pieces].sort((a, b) => a.z - b.z);
}

/** The words on a page (its words pieces and photo captions), for search. */
export function scrapText(scrap: Scrap): string {
  return inLayers(scrap.pieces)
    .map((p) => (p.type === 'words' ? p.words : p.type === 'photo' ? p.caption : ''))
    .map((t) => (t ?? '').trim())
    .filter(Boolean)
    .join('\n');
}

/** The pictures a page's photos use. */
export function picturesIn(scrap: Scrap | undefined): string[] {
  return (scrap?.pieces ?? []).map((p) => p.picture).filter((x): x is string => !!x);
}

/** A page's layout for a template: photos become empty frames to fill (their captions stay). */
export function scrapForTemplate(scrap: Scrap): Scrap {
  return { ...scrap, pieces: scrap.pieces.map((p) => (p.type === 'photo' ? { ...p, picture: null } : { ...p })) };
}

/** A template's layout on a new page: new piece ids, and its words filled in by `fill`. */
export function scrapFromTemplate(scrap: Scrap, makeId: () => string, fill: (s: string) => string): Scrap {
  return {
    ...scrap,
    pieces: scrap.pieces.map((p) => ({ ...p, id: makeId(), ...(p.words !== undefined ? { words: fill(p.words) } : {}), ...(p.caption ? { caption: fill(p.caption) } : {}) })),
  };
}

/** Saying what a piece is, for screen readers and the tools bar. */
export function pieceLabel(p: ScrapPiece, stickerName?: string): string {
  switch (p.type) {
    case 'photo':
      return p.picture ? `Photo${p.caption?.trim() ? `: ${p.caption.trim()}` : ''}` : 'Empty photo frame';
    case 'sticker':
      return `Sticker: ${stickerName ?? 'sticker'}`;
    case 'tape':
      return 'Washi tape';
    case 'words':
      return `Words: ${p.words?.trim() || 'empty'}`;
  }
}

/** A torn edge for a photo: a jagged outline that's the same each time for the same piece. */
export function tornPath(id: string): string {
  let seed = 0;
  for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const pts: string[] = [];
  const edge = (from: [number, number], to: [number, number], steps: number, inward: [number, number]) => {
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const j = rnd() * 2.6;
      pts.push(`${(from[0] + (to[0] - from[0]) * t + inward[0] * j).toFixed(1)}% ${(from[1] + (to[1] - from[1]) * t + inward[1] * j).toFixed(1)}%`);
    }
  };
  edge([0, 0], [100, 0], 14, [0, 1]);
  edge([100, 0], [100, 100], 14, [-1, 0]);
  edge([100, 100], [0, 100], 14, [0, -1]);
  edge([0, 100], [0, 0], 14, [1, 0]);
  return `polygon(${pts.join(', ')})`;
}

/** A words piece's height for its lines at a text size (a tag has room around its words). */
export function wordsHeight(words: string, size: number, style: WordStyle): number {
  const lines = Math.max(1, words.split('\n').length);
  return Math.round(lines * size * 1.3 + (style === 'tag' ? size * 0.9 : size * 0.3));
}
