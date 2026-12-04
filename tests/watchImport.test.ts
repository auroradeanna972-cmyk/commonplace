import { describe, expect, it } from 'vitest';
import type { ShowItem } from '../src/db/model';
import { newShow } from '../src/media/media';
import { dateOrder, marksFrom, netflixProfiles, planImport, readDate, readLetterboxd, readNetflix, rowChanges, splitNetflixTitle } from '../src/media/watchImport';
import { csvFilesIn } from '../src/media/zip';

// Made-up titles and dates only.

describe('dates', () => {
  it('reads UK, US and ISO dates', () => {
    expect(readDate('14/03/2025')).toBe('2025-03-14');
    expect(readDate('3/14/25', 'mdy')).toBe('2025-03-14');
    expect(readDate('2025-03-14 20:01:02')).toBe('2025-03-14');
    expect(readDate('nonsense')).toBeNull();
  });
  it('works out the order from the whole file', () => {
    expect(dateOrder(['01/02/2025', '3/14/25'])).toBe('mdy');
    expect(dateOrder(['01/02/2025', '14/03/2025'])).toBe('dmy');
    expect(dateOrder(['01/02/2025'])).toBe('dmy');
  });
});

describe('Netflix', () => {
  it('splits series titles', () => {
    expect(splitNetflixTitle('Harbour Lights: Season 2: The Return')).toEqual({ show: 'Harbour Lights', season: 2, episode: 'The Return' });
    expect(splitNetflixTitle('Moonfield')).toBeNull();
    expect(splitNetflixTitle('Fern Hollow: Limited Series: Part One')?.season).toBe(1);
  });
  const csv = ['Title,Date', '"Harbour Lights: Season 1: Ending",03/02/2025', '"Harbour Lights: Season 1: Middle",02/02/2025', '"Harbour Lights: Season 1: Pilot",01/02/2025', 'Moonfield,14/01/2025', 'Moonfield,20/12/2024', '"Mission: Lantern",05/01/2025', '"Mission: Lantern Two",06/01/2025'].join('\n');
  const out = readNetflix(csv);
  it('numbers episodes in the order first watched', () => {
    const s = out.find((t) => t.title === 'Harbour Lights')!;
    expect(s.format).toBe('series');
    expect(s.state).toBe('watching');
    expect(s.watches.map((w) => [w.day, w.season, w.episode])).toEqual([
      ['2025-02-01', 1, 1],
      ['2025-02-02', 1, 2],
      ['2025-02-03', 1, 3],
    ]);
  });
  it('keeps films as films, one watch a day, and a film and its sequel apart', () => {
    const f = out.find((t) => t.title === 'Moonfield')!;
    expect(f.format).toBe('film');
    expect(f.watches.map((w) => w.day)).toEqual(['2024-12-20', '2025-01-14']);
    expect(out.filter((t) => t.format === 'film').map((t) => t.title).sort()).toEqual(['Mission: Lantern', 'Mission: Lantern Two', 'Moonfield']);
  });
  it('reads the full download for one profile, leaving out trailers', () => {
    const full = ['Profile Name,Start Time,Duration,Title,Supplemental Video Type', 'Sam,2025-01-01 20:00:00,01:30:00,Moonfield,', 'Sam,2025-01-01 19:58:00,00:01:00,Moonfield,TRAILER', 'Kit,2025-01-02 20:00:00,01:30:00,Quiet Harbour,'].join('\n');
    expect(netflixProfiles(full)).toEqual(['Kit', 'Sam']);
    const sam = readNetflix(full, 'Sam');
    expect(sam.map((t) => t.title)).toEqual(['Moonfield']);
    expect(sam[0].watches).toHaveLength(1);
  });
});

describe('Letterboxd', () => {
  const files = [
    { name: 'letterboxd/diary.csv', text: 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2025-01-10,Moonfield,2019,x,4.5,,,2025-01-09\n2025-03-01,Moonfield,2019,x,,Yes,,2025-02-28' },
    { name: 'watched.csv', text: 'Date,Name,Year,Letterboxd URI\n2025-01-10,Moonfield,2019,x\n2024-05-01,Quiet Harbour,2010,x' },
    { name: 'ratings.csv', text: 'Date,Name,Year,Letterboxd URI,Rating\n2024-05-01,Quiet Harbour,2010,x,3' },
    { name: 'watchlist.csv', text: 'Date,Name,Year,Letterboxd URI\n2025-01-01,Paper Lantern,2022,x' },
  ];
  const out = readLetterboxd(files);
  it('reads diary watches, ratings, undated watches and the watchlist', () => {
    const m = out.find((t) => t.title === 'Moonfield')!;
    expect(m.year).toBe(2019);
    expect(m.rating).toBe(4.5);
    expect(m.watches.map((w) => w.day)).toEqual(['2025-01-09', '2025-02-28']);
    const q = out.find((t) => t.title === 'Quiet Harbour')!;
    expect([q.state, q.rating, q.watches]).toEqual(['watched', 3, [{ day: null, where: '' }]]);
    const p = out.find((t) => t.title === 'Paper Lantern')!;
    expect([p.state, p.watches.length]).toEqual(['want', 0]);
  });
});

let n = 0;
const show = (title: string, extra: Partial<ShowItem> = {}): ShowItem => ({ id: `s${++n}`, kind: 'show', created: n, updated: n, deleted: false, source: 'test', refs: [], ...newShow(title), ...extra });

describe('matching against Media', () => {
  it('adds only new watches and fills only empty stars', () => {
    const have = show('The Moonfield', { state: 'want', year: 2019, rating: 2, watches: [{ id: 'w', day: '2025-01-09', where: '', with: '' }] });
    const [row] = planImport([{ title: 'Moonfield', year: 2019, format: 'film', state: 'watched', rating: 4, watches: [{ day: '2025-01-09', where: '' }, { day: '2025-02-28', where: '' }], from: 'letterboxd' }], [have]);
    expect(row.existing?.id).toBe(have.id);
    expect(row.newWatches.map((w) => w.day)).toEqual(['2025-02-28']);
    const { update } = rowChanges(row, false);
    expect(update?.watches).toHaveLength(2);
    expect(update?.rating).toBeUndefined();
    expect(update?.state).toBe('watched');
  });
  it('leaves alone what is already there', () => {
    const have = show('Quiet Harbour', { state: 'watched', watches: [{ id: 'w', day: '2020-01-01', where: '', with: '' }] });
    const [row] = planImport([{ title: 'Quiet Harbour', year: null, format: 'film', state: 'watched', rating: null, watches: [{ day: null, where: '' }], from: 'letterboxd' }], [have]);
    expect(row.skip).toBe(true);
  });
  it('a different year is a different film', () => {
    const [row] = planImport([{ title: 'Moonfield', year: 1990, format: 'film', state: 'watched', rating: null, watches: [], from: 'letterboxd' }], [show('Moonfield', { year: 2019 })]);
    expect(row.existing).toBeNull();
  });
  it('turns episodes into season ticks, keeping a finished season', () => {
    expect(marksFrom([{ season: 1, done: true, episodes: [], rating: 4 }], [{ day: 'x', where: '', season: 1, episode: 2 }, { day: 'x', where: '', season: 2, episode: 3 }, { day: 'y', where: '', season: 2, episode: 1 }])).toEqual([
      { season: 1, done: true, episodes: [], rating: 4 },
      { season: 2, done: false, episodes: [1, 3], rating: null },
    ]);
  });
  it('a new title is marked as imported and waits for a lookup', () => {
    const [row] = planImport([{ title: 'Harbour Lights', year: null, format: 'series', state: 'watching', rating: null, watches: [{ day: '2025-02-01', where: 'Netflix', season: 1, episode: 1 }], from: 'netflix' }], []);
    const { create } = rowChanges(row, true);
    expect(create?.source).toBe('import:netflix');
    expect(create?.lookup).toBe('pending');
    expect(create?.watches[0]).toMatchObject({ day: '2025-02-01', where: 'Netflix', season: 1, episode: 1 });
    expect(create?.seasonMarks).toEqual([{ season: 1, done: false, episodes: [1], rating: null }]);
    expect(create?.seasons).toBe(1);
  });
});

/** A ZIP made here with stored and deflated files. */
async function makeZip(files: { name: string; text: string; deflate: boolean }[]): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const deflate = async (raw: Uint8Array) => new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const raw = enc.encode(f.text);
    const data = f.deflate ? await deflate(raw) : raw;
    const name = enc.encode(f.name);
    const local = new Uint8Array(30);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, f.deflate ? 8 : 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    const c = new Uint8Array(46);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, f.deflate ? 8 : 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    parts.push(local, name, data);
    central.push(c, name);
    offset += 30 + name.length + data.length;
  }
  const cdLength = central.reduce((t, x) => t + x.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdLength, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((t, x) => t + x.length, 0));
  let at = 0;
  for (const x of all) {
    out.set(x, at);
    at += x.length;
  }
  return out.buffer;
}

describe('ZIP', () => {
  it('reads stored and deflated CSV files and skips the rest', async () => {
    const zip = await makeZip([
      { name: 'diary.csv', text: 'Name\nMoonfield', deflate: true },
      { name: 'watched.csv', text: 'Name\nQuiet Harbour', deflate: false },
      { name: 'notes.txt', text: 'x', deflate: false },
    ]);
    expect(await csvFilesIn(zip)).toEqual([
      { name: 'diary.csv', text: 'Name\nMoonfield' },
      { name: 'watched.csv', text: 'Name\nQuiet Harbour' },
    ]);
  });
});
