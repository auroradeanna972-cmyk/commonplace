// Photo album pages: 1, 2, 4 or 6 photos in set spots, each with a caption, and a date and place
// for the page. Photos past the layout are kept, not shown. All in page px; kept apart from the
// screen so it can be tested.

import { shortDate, type Album, type AlbumLayout, type AlbumPhoto, type ScrapPaper } from '../db/model';

export interface Sheet {
  w: number;
  h: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where one spot sits: its photo and the caption line under it. */
export interface Spot {
  photo: Rect;
  caption: Rect;
}

export const LAYOUTS: { key: AlbumLayout; label: string }[] = [
  { key: 1, label: '1 photo' },
  { key: 2, label: '2 photos' },
  { key: 4, label: '4 photos' },
  { key: 6, label: '6 photos' },
];

const GRID: Record<AlbumLayout, [number, number]> = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3] };

export function emptyAlbum(layout: AlbumLayout = 4, paper: ScrapPaper = 'cream'): Album {
  return { layout, paper, date: '', place: '', photos: [] };
}

export function emptyPhoto(id: string): AlbumPhoto {
  return { id, picture: null, caption: '', fit: 'fill' };
}

/** The line at the top of the sheet: margin, then the date and place. */
export function headerRect(sheet: Sheet): Rect {
  const m = Math.round(sheet.w * 0.07);
  return { x: m, y: Math.round(m * 0.7), w: sheet.w - 2 * m, h: Math.round(sheet.w * 0.05) };
}

/** Each spot's photo and caption, in reading order. */
export function spotRects(layout: AlbumLayout, sheet: Sheet): Spot[] {
  const m = Math.round(sheet.w * 0.07);
  const head = headerRect(sheet);
  const top = head.y + head.h + Math.round(sheet.w * 0.03);
  const gap = Math.round(sheet.w * 0.035);
  const cap = Math.round(sheet.w * 0.045);
  const [cols, rows] = GRID[layout];
  const W = sheet.w - 2 * m;
  const H = sheet.h - top - m;
  const cw = (W - (cols - 1) * gap) / cols;
  const ch = (H - (rows - 1) * gap) / rows;
  const out: Spot[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = Math.round(m + c * (cw + gap));
      const y = Math.round(top + r * (ch + gap));
      const w = Math.round(cw);
      const h = Math.round(ch - cap);
      out.push({ photo: { x, y, w, h }, caption: { x, y: y + h, w, h: cap } });
    }
  return out;
}

/** The photos in the layout's spots (null where a spot has never been used). */
export function spots(album: Album): (AlbumPhoto | null)[] {
  return Array.from({ length: album.layout }, (_, i) => album.photos[i] ?? null);
}

/** Photos kept past the layout that have a picture. */
export function hidden(album: Album): AlbumPhoto[] {
  return album.photos.slice(album.layout).filter((p) => p.picture);
}

/** The photos array long enough to have spot `i`. */
function padded(photos: AlbumPhoto[], i: number, makeId: () => string): AlbumPhoto[] {
  const out = [...photos];
  while (out.length <= i) out.push(emptyPhoto(makeId()));
  return out;
}

/** Changes spot `i`. */
export function setSpot(album: Album, i: number, change: Partial<AlbumPhoto>, makeId: () => string): Album {
  const photos = padded(album.photos, i, makeId);
  photos[i] = { ...photos[i], ...change };
  return { ...album, photos };
}

/** Empties spot `i` (its picture and caption go). */
export function clearSpot(album: Album, i: number, makeId: () => string): Album {
  return setSpot(album, i, { picture: null, caption: '', fit: 'fill' }, makeId);
}

/** Swaps two spots. */
export function swap(album: Album, i: number, j: number, makeId: () => string): Album {
  const photos = padded(album.photos, Math.max(i, j), makeId);
  [photos[i], photos[j]] = [photos[j], photos[i]];
  return { ...album, photos };
}

/** A new layout. Photos are kept; empty spots past it are dropped. */
export function setLayout(album: Album, layout: AlbumLayout): Album {
  let photos = [...album.photos];
  while (photos.length > layout && !photos[photos.length - 1].picture) photos = photos.slice(0, -1);
  return { ...album, layout, photos };
}

export interface NewPhoto {
  picture: string;
  date: string | null; // when it was taken, 'YYYY-MM-DD', if the photo says
}

/** Pages for photos that didn't fit: the same layout and paper, each dated by its first photo. */
function spillPages(album: Album, photos: AlbumPhoto[], dates: (string | null)[]): Album[] {
  const out: Album[] = [];
  for (let i = 0; i < photos.length; i += album.layout)
    out.push({ ...emptyAlbum(album.layout, album.paper), date: dates.slice(i, i + album.layout).find(Boolean) ?? '', photos: photos.slice(i, i + album.layout) });
  return out;
}

/**
 * Puts new photos into the page's empty spots in order; the rest go onto new pages of the same layout.
 * An undated page takes the date of the first new photo that has one.
 */
export function placePhotos(album: Album, add: NewPhoto[], makeId: () => string): { album: Album; spill: Album[] } {
  let photos = [...album.photos];
  let next = 0;
  let date = album.date;
  for (let i = 0; i < album.layout && next < add.length; i++) {
    if (photos[i]?.picture) continue;
    photos = padded(photos, i, makeId);
    photos[i] = { ...photos[i], picture: add[next].picture };
    if (!date && add[next].date) date = add[next].date!;
    next++;
  }
  const rest = add.slice(next);
  const spill = spillPages(
    album,
    rest.map((p) => ({ ...emptyPhoto(makeId()), picture: p.picture })),
    rest.map((p) => p.date),
  );
  return { album: { ...album, date, photos }, spill };
}

/** Moves the photos past the layout onto new pages (captions and fit kept, and the page's date and place, as they came from it). */
export function moveHidden(album: Album): { album: Album; spill: Album[] } {
  const extra = hidden(album);
  const spill = spillPages(album, extra, []).map((a) => ({ ...a, date: album.date, place: album.place }));
  return { album: { ...album, photos: album.photos.slice(0, album.layout) }, spill };
}

/** '2026-08-14' → '14 Aug 2026' ('' if it isn't a date). */
export function dayLabel(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return '';
  return shortDate(new Date(+m[1], +m[2] - 1, +m[3], 12).getTime());
}

/** "14 Aug 2026 · Whitby": the page's date and place, either may be missing. */
export function dateLine(album: Pick<Album, 'date' | 'place'>): string {
  return [dayLabel(album.date), album.place.trim()].filter(Boolean).join(' · ');
}

/** The words on a page (date, place and captions), for search. */
export function albumText(album: Album): string {
  return [dateLine(album), ...album.photos.map((p) => p.caption.trim())].filter(Boolean).join('\n');
}

/** The pictures an album page uses (shown or kept). */
export function picturesInAlbum(album: Album | undefined): string[] {
  return (album?.photos ?? []).map((p) => p.picture).filter((x): x is string => !!x);
}

/** How many spots have a photo, of the layout. */
export function filled(album: Album): number {
  return spots(album).filter((p) => p?.picture).length;
}

/** A page's layout for a template: its spots with captions, no photos and no date. */
export function albumForTemplate(album: Album): Album {
  return { ...album, date: '', photos: album.photos.slice(0, album.layout).map((p) => ({ ...p, picture: null })) };
}

/** A template's layout on a new page: new ids, its captions and place filled in by `fill`. */
export function albumFromTemplate(album: Album, makeId: () => string, fill: (s: string) => string): Album {
  return { ...album, place: fill(album.place), photos: album.photos.map((p) => ({ ...p, id: makeId(), caption: fill(p.caption) })) };
}
