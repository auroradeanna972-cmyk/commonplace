// Book covers: shrunk to about 400 px tall (roughly 25 KB) and kept as their own item
// ('cover:<book id>'), so they sync like notes, show offline, and editing a book never
// sends its picture again. Each cover also gives the book its spine colour.

import type { CoverItem } from '../db/model';
import type { Store } from '../db/store';

export const COVER_HEIGHT = 400;
const COVER_MAX_WIDTH = 300;
const MAX_CHARS = 90_000; // about 65 KB of picture; quality steps down until it fits

export function coverId(bookId: string): string {
  return `cover:${bookId}`;
}

const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/**
 * The colour a spine should be: the most common clear colour on the cover (greys,
 * near-white and near-black count for less, so a bright title doesn't win over
 * the background, nor the background over a coloured cover). Pixels are RGBA.
 */
export function spineColour(px: Uint8ClampedArray): string {
  const buckets = new Map<number, { w: number; r: number; g: number; b: number }>();
  let total = { w: 0, r: 0, g: 0, b: 0 };
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = (max - min) / 255; // how colourful (dark noise doesn't count as colour)
    let w = 0.4 + chroma * 4; // colourful pixels count for more
    if (min > 235 || max < 22) w *= 0.15; // paper-white and black count for little
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = buckets.get(key) ?? { w: 0, r: 0, g: 0, b: 0 };
    e.w += w;
    e.r += r * w;
    e.g += g * w;
    e.b += b * w;
    buckets.set(key, e);
    total = { w: total.w + w, r: total.r + r * w, g: total.g + g * w, b: total.b + b * w };
  }
  const best = [...buckets.values()].sort((a, b) => b.w - a.w)[0] ?? total;
  if (!best.w) return '#8A8F98';
  return `#${hex(best.r / best.w)}${hex(best.g / best.w)}${hex(best.b / best.w)}`;
}

/** Shrinks a picture to cover size and works out its spine colour. */
export async function prepareCover(file: Blob): Promise<{ data: string; colour: string }> {
  const bm = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, COVER_HEIGHT / bm.height, COVER_MAX_WIDTH / bm.width);
  const w = Math.max(1, Math.round(bm.width * k));
  const h = Math.max(1, Math.round(bm.height * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; // see-through pictures go on white
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bm, 0, 0, w, h);
  bm.close();

  let data = '';
  for (const q of [0.82, 0.72, 0.6, 0.5]) {
    data = canvas.toDataURL('image/webp', q);
    if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', q); // no WebP: JPEG instead
    if (data.length <= MAX_CHARS) break;
  }

  // The colour from a small copy (fast, and small details don't matter).
  const small = document.createElement('canvas');
  small.width = 24;
  small.height = 36;
  const sctx = small.getContext('2d')!;
  sctx.drawImage(canvas, 0, 0, 24, 36);
  const colour = spineColour(sctx.getImageData(0, 0, 24, 36).data);
  return { data, colour };
}

/** Saves a book's cover (replacing any it had). */
export async function saveCover(store: Store, bookId: string, file: Blob, from: CoverItem['from']): Promise<void> {
  const { data, colour } = await prepareCover(file);
  const id = coverId(bookId);
  const had = await store.get<'cover'>(id);
  if (had) await store.update<'cover'>(id, { data, colour, from, deleted: false });
  else await store.create('cover', { id, book: bookId, data, colour, from });
}

/** The first picture in a paste or a drop, if there is one. */
export function pictureIn(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) return item.getAsFile();
  }
  return Array.from(data.files ?? []).find((f) => f.type.startsWith('image/')) ?? null;
}
