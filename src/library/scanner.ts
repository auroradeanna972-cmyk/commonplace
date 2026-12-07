// Reading barcodes from the camera or a photo. Uses the browser's own barcode
// reader where there is one (Chrome on Android), otherwise the app's own (barcode.ts).
// Nothing leaves the device.

import { ean13Ok, greyOf, isbnFromEan, scanGrey } from './barcode';

/** What a reader looks for: a book's ISBN, or any product's barcode (food packs). */
export type ReadFor = 'book' | 'product';

/** A product barcode: a valid EAN-13, or an EAN-8 or UPC-A where the built-in reader finds those. */
export function productCode(code: string | null): string | null {
  if (!code) return null;
  if (/^\d{12}$/.test(code)) code = '0' + code; // UPC-A is EAN-13 with a leading 0
  if (/^\d{13}$/.test(code)) return ean13Ok(code) ? code : null;
  return /^\d{8}$/.test(code) ? code : null;
}

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: { new (opts: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };
  }
}

export interface Reader {
  /** 'built-in' or 'own', for the help text. */
  kind: 'built-in' | 'own';
  /** A book's ISBN-13 (or a product's barcode) in the picture, or null. */
  read(source: HTMLVideoElement | ImageBitmap): Promise<string | null>;
}

let canvas: HTMLCanvasElement | null = null;

/** The app's own reader: the middle band of the picture (where the guide box is), at a workable size. */
function ownRead(source: HTMLVideoElement | ImageBitmap, whole: boolean, accept: (code: string | null) => string | null): string | null {
  const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!sw || !sh) return null;
  canvas ??= document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  // A photo is searched whole; a camera frame only in the guide box's band.
  const [cx, cy, cw, ch] = whole ? [0, 0, sw, sh] : [sw * 0.05, sh * 0.25, sw * 0.9, sh * 0.5];
  const k = Math.min(1, 1100 / Math.max(cw, ch));
  const w = Math.max(1, Math.round(cw * k));
  const h = Math.max(1, Math.round(ch * k));
  canvas.width = w;
  canvas.height = h;
  ctx.drawImage(source, cx, cy, cw, ch, 0, 0, w, h);
  const grey = greyOf(ctx.getImageData(0, 0, w, h).data, w, h);
  return accept(scanGrey(grey, w, h, whole ? 41 : 21));
}

export async function makeReader(readFor: ReadFor = 'book'): Promise<Reader> {
  const accept = readFor === 'book' ? isbnFromEan : productCode;
  try {
    if (window.BarcodeDetector && (await window.BarcodeDetector.getSupportedFormats()).includes('ean_13')) {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      const d = new window.BarcodeDetector({ formats: readFor === 'book' ? ['ean_13'] : ['ean_13', 'ean_8', 'upc_a'].filter((x) => supported.includes(x)) });
      return {
        kind: 'built-in',
        async read(source) {
          const found = await d.detect(source);
          for (const f of found) {
            const isbn = accept(f.rawValue);
            if (isbn) return isbn;
          }
          // The built-in reader misses some photos; try ours on a still picture.
          return source instanceof HTMLVideoElement ? null : ownRead(source, true, accept);
        },
      };
    }
  } catch {
    /* use our own */
  }
  return { kind: 'own', read: async (source) => ownRead(source, !(source instanceof HTMLVideoElement), accept) };
}

/** Reads a photo (from the gallery, the camera app or the Surface's files). */
export async function readPhoto(reader: Reader, file: Blob): Promise<string | null> {
  const bm = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    return await reader.read(bm);
  } finally {
    bm.close();
  }
}

/** Opens the back camera. */
export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  const track = stream.getVideoTracks()[0];
  // Keep focusing as the book moves, where the camera allows it.
  await track?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined);
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  return stream;
}

export function closeCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}
