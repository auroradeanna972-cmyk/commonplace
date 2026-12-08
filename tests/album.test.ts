import { describe, expect, it } from 'vitest';
import type { Album } from '../src/db/model';
import {
  albumForTemplate,
  albumFromTemplate,
  albumText,
  clearSpot,
  dateLine,
  dayLabel,
  emptyAlbum,
  filled,
  hidden,
  moveHidden,
  picturesInAlbum,
  placePhotos,
  setLayout,
  setSpot,
  spotRects,
  spots,
  swap,
} from '../src/albums/album';
import { exifDate } from '../src/albums/photoDate';

// Made-up sample pages and photos only.
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const pic = (picture: string, date: string | null = null) => ({ picture, date });

describe('where photos go', () => {
  const a4 = { w: 794, h: 1123 };

  it('lays out 1, 2, 4 or 6 spots inside the sheet, in reading order', () => {
    for (const layout of [1, 2, 4, 6] as const) {
      const s = spotRects(layout, a4);
      expect(s).toHaveLength(layout);
      for (const { photo, caption } of s) {
        expect(photo.x).toBeGreaterThan(0);
        expect(photo.x + photo.w).toBeLessThan(a4.w);
        expect(caption.y + caption.h).toBeLessThanOrEqual(a4.h);
        expect(caption.y).toBe(photo.y + photo.h);
      }
    }
    const four = spotRects(4, a4);
    expect(four[1].photo.x).toBeGreaterThan(four[0].photo.x);
    expect(four[1].photo.y).toBe(four[0].photo.y);
    expect(four[2].photo.y).toBeGreaterThan(four[0].photo.y);
  });

  it('fills empty spots in order and puts the rest on new pages of the same layout', () => {
    const start = setSpot(emptyAlbum(2), 0, { picture: 'old' }, ids());
    const { album, spill } = placePhotos(start, [pic('a', '2026-08-14'), pic('b'), pic('c'), pic('d', '2026-08-16')], ids());
    expect(spots(album).map((p) => p?.picture)).toEqual(['old', 'a']);
    expect(album.date).toBe('2026-08-14');
    expect(spill).toHaveLength(2);
    expect(spill[0].photos.map((p) => p.picture)).toEqual(['b', 'c']);
    expect(spill[0].date).toBe('');
    expect(spill[1]).toMatchObject({ layout: 2, date: '2026-08-16' });
  });

  it('keeps a page\'s own date', () => {
    const { album } = placePhotos({ ...emptyAlbum(1), date: '2025-01-01' }, [pic('a', '2026-08-14')], ids());
    expect(album.date).toBe('2025-01-01');
  });

  it('keeps photos past a smaller layout, shows them again, and can move them to new pages', () => {
    const four = placePhotos(emptyAlbum(4), [pic('a'), pic('b'), pic('c'), pic('d')], ids()).album;
    const two = setLayout(four, 2);
    expect(spots(two).map((p) => p?.picture)).toEqual(['a', 'b']);
    expect(hidden(two).map((p) => p.picture)).toEqual(['c', 'd']);
    expect(filled(setLayout(two, 4))).toBe(4);
    const moved = moveHidden({ ...two, date: '2026-08-14', place: 'Whitby' });
    expect(moved.album.photos).toHaveLength(2);
    expect(moved.spill).toHaveLength(1);
    expect(moved.spill[0].photos.map((p) => p.picture)).toEqual(['c', 'd']);
    expect(moved.spill[0]).toMatchObject({ date: '2026-08-14', place: 'Whitby' });
  });

  it('drops empty spots past a smaller layout', () => {
    const a = setSpot(emptyAlbum(6), 5, { caption: 'x' }, ids());
    expect(setLayout(clearSpot(a, 5, ids()), 2).photos).toHaveLength(2);
  });

  it('swaps two spots and empties one', () => {
    const a = placePhotos(emptyAlbum(4), [pic('a'), pic('b')], ids()).album;
    expect(spots(swap(a, 0, 3, ids())).map((p) => p?.picture ?? null)).toEqual([null, 'b', null, 'a']);
    const cleared = clearSpot(setSpot(a, 1, { caption: 'Pier' }, ids()), 1, ids());
    expect(cleared.photos[1]).toMatchObject({ picture: null, caption: '' });
  });
});

describe('words, pictures and templates', () => {
  const album: Album = {
    ...emptyAlbum(2),
    date: '2026-08-14',
    place: 'Whitby',
    photos: [
      { id: 'x', picture: 'p1', caption: 'The abbey', fit: 'fill' },
      { id: 'y', picture: 'p2', caption: '', fit: 'whole' },
      { id: 'z', picture: 'p3', caption: 'Chips on {{place}}', fit: 'fill' },
    ],
  };

  it('writes the date and place, and the words for search', () => {
    expect(dayLabel('2026-08-14')).toBe('14 Aug 2026');
    expect(dayLabel('nope')).toBe('');
    expect(dateLine(album)).toBe('14 Aug 2026 · Whitby');
    expect(dateLine({ date: '', place: ' Leeds ' })).toBe('Leeds');
    expect(albumText(album)).toBe('14 Aug 2026 · Whitby\nThe abbey\nChips on {{place}}');
    expect(picturesInAlbum(album)).toEqual(['p1', 'p2', 'p3']);
    expect(picturesInAlbum(undefined)).toEqual([]);
  });

  it('keeps the layout for a template without photos or date', () => {
    const t = albumForTemplate(album);
    expect(picturesInAlbum(t)).toEqual([]);
    expect(t.date).toBe('');
    expect(t.photos.map((p) => p.caption)).toEqual(['The abbey', '']);
    expect(t.photos[1].fit).toBe('whole');
  });

  it('makes a page from a template with new ids and its words filled in', () => {
    const t = { ...albumForTemplate(album), place: '{{place}}', photos: [{ id: 'q', picture: null, caption: 'Day out in {{place}}', fit: 'fill' as const }] };
    const made = albumFromTemplate(t, ids(), (s) => s.replace('{{place}}', 'Scarborough'));
    expect(made.place).toBe('Scarborough');
    expect(made.photos[0]).toMatchObject({ id: 'id1', caption: 'Day out in Scarborough' });
  });
});

/** A made-up JPEG start with EXIF details (no picture). */
function jpeg(entries: { ifd0?: string; original?: string }, little = false): Uint8Array {
  const tiff: number[] = [];
  const u16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) => (little ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24] : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  const str = (s: string) => [...s].map((c) => c.charCodeAt(0)).concat(0);
  tiff.push(...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8));
  // IFD0 at 8: DateTime and/or the Exif IFD pointer.
  const ifd0: [number, number, number, number][] = [];
  const n0 = (entries.ifd0 ? 1 : 0) + (entries.original ? 1 : 0);
  const ifd0End = 8 + 2 + n0 * 12 + 4;
  const exifAt = ifd0End;
  const exifEnd = entries.original ? exifAt + 2 + 12 + 4 : exifAt;
  let data = exifEnd;
  const strings: number[] = [];
  if (entries.ifd0) {
    ifd0.push([0x0132, 2, 20, data]);
    strings.push(...str(entries.ifd0));
    data += 20;
  }
  if (entries.original) ifd0.push([0x8769, 4, 1, exifAt]);
  tiff.push(...u16(ifd0.length));
  for (const [tag, type, count, value] of ifd0) tiff.push(...u16(tag), ...u16(type), ...u32(count), ...u32(value));
  tiff.push(...u32(0));
  if (entries.original) {
    tiff.push(...u16(1), ...u16(0x9003), ...u16(2), ...u32(20), ...u32(data), ...u32(0));
    strings.push(...str(entries.original));
  }
  tiff.push(...strings);
  const len = 2 + 6 + tiff.length;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...str('Exif'), 0, ...tiff, 0xff, 0xda, 0, 2]);
}

describe('the day a photo was taken', () => {
  it('reads when it was taken, either byte order', () => {
    expect(exifDate(jpeg({ original: '2026:08:14 10:22:05' }))).toBe('2026-08-14');
    expect(exifDate(jpeg({ original: '2026:08:14 10:22:05' }, true))).toBe('2026-08-14');
  });

  it('prefers when it was taken over when it was last changed', () => {
    expect(exifDate(jpeg({ ifd0: '2027:01:02 09:00:00', original: '2026:08:14 10:22:05' }))).toBe('2026-08-14');
    expect(exifDate(jpeg({ ifd0: '2027:01:02 09:00:00' }, true))).toBe('2027-01-02');
  });

  it('gives nothing for unset dates, other files or cut-short details', () => {
    expect(exifDate(jpeg({ original: '0000:00:00 00:00:00' }))).toBeNull();
    expect(exifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(exifDate(jpeg({ original: '2026:08:14 10:22:05' }).slice(0, 30))).toBeNull();
    expect(exifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeNull();
  });
});
