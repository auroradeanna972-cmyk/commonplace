// Pictures on boards: shrunk to at most 1200 px on the longest side and saved as WebP,
// stepped down until under about 200 KB, so they sync lightly and still look sharp.
// Each is its own item ('picture'), belonging to the board it was put on.

import type { Store } from '../db/store';

export const PICTURE_MAX = 1200;
const MAX_CHARS = 270_000; // about 200 KB once decoded

export async function preparePicture(file: Blob): Promise<{ data: string; w: number; h: number }> {
  const bm = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, PICTURE_MAX / Math.max(bm.width, bm.height));
  let w = Math.max(1, Math.round(bm.width * k));
  let h = Math.max(1, Math.round(bm.height * k));
  const canvas = document.createElement('canvas');
  const draw = () => {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; // see-through pictures go on white
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bm, 0, 0, w, h);
  };
  draw();
  let data = '';
  for (let round = 0; round < 3; round++) {
    for (const q of [0.82, 0.72, 0.6, 0.5]) {
      data = canvas.toDataURL('image/webp', q);
      if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', q); // no WebP: JPEG instead
      if (data.length <= MAX_CHARS) break;
    }
    if (data.length <= MAX_CHARS) break;
    // Still too big (a very busy photo): a little smaller and try again.
    w = Math.max(1, Math.round(w * 0.8));
    h = Math.max(1, Math.round(h * 0.8));
    draw();
  }
  bm.close();
  return { data, w, h };
}

/** Saves a picture for a board and returns it. */
export async function savePicture(store: Store, board: string, file: Blob) {
  const { data, w, h } = await preparePicture(file);
  return store.create('picture', { board, data, w, h });
}
