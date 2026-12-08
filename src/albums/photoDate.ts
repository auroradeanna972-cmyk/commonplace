// When a photo was taken, read from its JPEG details (EXIF), to date an album page.
// Only the date is read: never the place or anything else. The saved copy is redrawn
// without any of these details.

const tagDateTime = 0x0132;
const tagExifIfd = 0x8769;
const tagOriginal = 0x9003;
const tagDigitized = 0x9004;

/** "2026:08:14 10:22:05" → '2026-08-14', or null if it isn't a real date. */
function toDay(s: string): string | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** The day a JPEG says it was taken ('YYYY-MM-DD'), from its first bytes, or null. */
export function exifDate(bytes: Uint8Array): string | null {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (v.getUint16(0) !== 0xffd8) return null;
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      if (marker === 0xda || marker === 0xd9) return null; // the picture itself starts: no details
      const len = v.getUint16(at + 2);
      const exif = String.fromCharCode(...bytes.subarray(at + 4, at + 10));
      if (marker === 0xe1 && exif === 'Exif\0\0') return fromTiff(v, at + 10, Math.min(bytes.length, at + 2 + len));
      at += 2 + len;
    }
  } catch {
    // Damaged or cut short: no date.
  }
  return null;
}

function fromTiff(v: DataView, base: number, end: number): string | null {
  const little = v.getUint16(base) === 0x4949;
  const u16 = (o: number) => v.getUint16(base + o, little);
  const u32 = (o: number) => v.getUint32(base + o, little);
  if (u16(2) !== 42) return null;
  const ascii = (entry: number): string => {
    const count = u32(entry + 4);
    const at = count <= 4 ? entry + 8 : u32(entry + 8);
    if (base + at + count > end) return '';
    let s = '';
    for (let i = 0; i < count; i++) {
      const c = v.getUint8(base + at + i);
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  };
  const read = (ifd: number): Map<number, number> => {
    const tags = new Map<number, number>();
    if (base + ifd + 2 > end) return tags;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const entry = ifd + 2 + i * 12;
      if (base + entry + 12 > end) break;
      tags.set(u16(entry), entry);
    }
    return tags;
  };
  const ifd0 = read(u32(4));
  const exifAt = ifd0.get(tagExifIfd);
  const exif = exifAt !== undefined ? read(u32(exifAt + 8)) : new Map<number, number>();
  for (const [tags, tag] of [
    [exif, tagOriginal],
    [exif, tagDigitized],
    [ifd0, tagDateTime],
  ] as const) {
    const entry = tags.get(tag);
    const day = entry !== undefined ? toDay(ascii(entry)) : null;
    if (day) return day;
  }
  return null;
}

/** The day a photo file was taken, if it says (JPEG only). */
export async function photoDate(file: Blob): Promise<string | null> {
  if (file.type && file.type !== 'image/jpeg') return null;
  return exifDate(new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer()));
}
