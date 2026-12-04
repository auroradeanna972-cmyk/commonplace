// Filling in the past: Netflix's viewing history and a Letterboxd export, read into
// one list of titles, then matched against Media so only what's new is added. Pure,
// so it's tested with made-up files. Your files are read on the device and not kept.

import type { SeasonMark, ShowFormat, ShowItem, Watch, WatchState } from '../db/model';
import { newId } from '../lib/id';
import { cleanRating, titleKey } from '../library/library';
import { parseCsv } from '../library/notion';
import { newShow } from './media';

export interface ImportWatch {
  day: string | null;
  where: string;
  season?: number;
  episode?: number;
}

export interface ImportTitle {
  title: string;
  year: number | null;
  format: ShowFormat;
  state: WatchState;
  rating: number | null;
  watches: ImportWatch[];
  from: 'netflix' | 'letterboxd';
}

const col = (header: string[], ...names: string[]) => header.findIndex((h) => names.some((n) => h.trim().toLowerCase() === n));

// ---- dates ----

/**
 * Netflix writes dates the way your account's country does: 14/03/2025 in the UK,
 * 3/14/25 in the US. The whole file is read one way: day first, unless a second
 * number over 12 shows it's month first.
 */
export function dateOrder(raw: string[]): 'dmy' | 'mdy' {
  let dayFirst = false;
  let monthFirst = false;
  for (const r of raw) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}$/.exec(r.trim());
    if (!m) continue;
    if (Number(m[1]) > 12) dayFirst = true;
    if (Number(m[2]) > 12) monthFirst = true;
  }
  return monthFirst && !dayFirst ? 'mdy' : 'dmy';
}

/** '14/03/2025', '14/03/25', '2025-03-14' or '2025-03-14 20:01:02' → '2025-03-14'. */
export function readDate(raw: string, order: 'dmy' | 'mdy' = 'dmy'): string | null {
  const t = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  const [d, mo] = order === 'dmy' ? [a, b] : [b, a];
  let y = Number(m[3]);
  if (m[3].length === 2) y += y > 50 ? 1900 : 2000;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// ---- Netflix ----

const SEASON = /^(.+?): ((?:season|series|part|volume|vol\.|chapter|book|collection|limited series|miniseries)(?: (\d+))?): (.+)$/i;

/** 'Harbour Lights: Season 2: The Return' → the series, season 2 and the episode's name. */
export function splitNetflixTitle(t: string): { show: string; season: number | null; episode: string } | null {
  const m = SEASON.exec(t.trim());
  if (!m) return null;
  return { show: m[1].trim(), season: m[3] ? Number(m[3]) : 1, episode: m[4].trim() };
}

/**
 * Netflix's history: the short file (Title, Date) or the full download's
 * ViewingActivity.csv (Title, Start Time, with trailers and previews left out).
 * Episodes are numbered in the order you first watched them, which is usually
 * the order they come in.
 */
export function readNetflix(text: string, profile: string | null = null): ImportTitle[] {
  const [header = [], ...rows] = parseCsv(text);
  const ti = col(header, 'title');
  const pi = col(header, 'profile name');
  const di = col(header, 'date', 'start time');
  if (ti < 0 || di < 0) return [];
  const extra = col(header, 'supplemental video type');
  const order = dateOrder(rows.map((r) => r[di] ?? ''));
  const seen: { title: string; day: string }[] = [];
  for (const r of rows) {
    if (extra >= 0 && (r[extra] ?? '').trim()) continue; // trailers, previews, recaps
    if (profile !== null && pi >= 0 && (r[pi] ?? '').trim() !== profile) continue;
    const title = (r[ti] ?? '').trim();
    const day = readDate(r[di] ?? '', order);
    if (title && day) seen.push({ title, day });
  }
  seen.sort((a, b) => a.day.localeCompare(b.day)); // oldest first, so episodes number in order

  // A title with no "Season" part still counts as a series when three or more titles share its first part
  // (two could just be a film and its sequel).
  const firstParts = new Map<string, Set<string>>();
  for (const { title } of seen) {
    const m = /^(.+?): (.+)$/.exec(title);
    if (m && !splitNetflixTitle(title)) firstParts.set(m[1], (firstParts.get(m[1]) ?? new Set()).add(m[2]));
  }

  const out = new Map<string, ImportTitle>();
  const episodes = new Map<string, Map<number, string[]>>(); // show → season → episode names in order
  for (const { title, day } of seen) {
    let part = splitNetflixTitle(title);
    if (!part) {
      const m = /^(.+?): (.+)$/.exec(title);
      if (m && (firstParts.get(m[1])?.size ?? 0) >= 3) part = { show: m[1], season: 1, episode: m[2] };
    }
    if (part) {
      const key = `series:${part.show.toLowerCase()}`;
      const t = out.get(key) ?? { title: part.show, year: null, format: 'series' as const, state: 'watching' as const, rating: null, watches: [], from: 'netflix' as const };
      const seasons = episodes.get(key) ?? new Map<number, string[]>();
      const names = seasons.get(part.season!) ?? [];
      let n = names.indexOf(part.episode) + 1;
      if (!n) n = names.push(part.episode);
      seasons.set(part.season!, names);
      episodes.set(key, seasons);
      if (!t.watches.some((w) => w.season === part!.season && w.episode === n && w.day === day)) t.watches.push({ day, where: 'Netflix', season: part.season!, episode: n });
      out.set(key, t);
    } else {
      const key = `film:${title.toLowerCase()}`;
      const t = out.get(key) ?? { title, year: null, format: 'film' as const, state: 'watched' as const, rating: null, watches: [], from: 'netflix' as const };
      if (!t.watches.some((w) => w.day === day)) t.watches.push({ day, where: 'Netflix' });
      out.set(key, t);
    }
  }
  return [...out.values()];
}

/** The profiles in a full Netflix download (ViewingActivity.csv has every profile on the account). */
export function netflixProfiles(text: string): string[] {
  const [header = [], ...rows] = parseCsv(text);
  const pi = col(header, 'profile name');
  if (pi < 0) return [];
  return [...new Set(rows.map((r) => (r[pi] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en-GB'));
}

// ---- Letterboxd ----

/**
 * A Letterboxd export (its CSV files, from the ZIP or picked one by one): diary.csv
 * for dated watches and rewatches, watched.csv for films seen without a date,
 * ratings.csv for stars and watchlist.csv for films you want to watch.
 */
export function readLetterboxd(files: { name: string; text: string }[]): ImportTitle[] {
  const out = new Map<string, ImportTitle>();
  const get = (name: string, year: number | null) => {
    const key = `${name.toLowerCase()}|${year ?? ''}`;
    if (!out.has(key)) out.set(key, { title: name, year, format: 'film', state: 'want', rating: null, watches: [], from: 'letterboxd' });
    return out.get(key)!;
  };
  const file = (n: string) => files.find((f) => f.name.split('/').pop()!.toLowerCase() === n);
  const each = (n: string, fn: (cell: (...names: string[]) => string, t: ImportTitle) => void) => {
    const f = file(n);
    if (!f) return;
    const [header = [], ...rows] = parseCsv(f.text);
    const ni = col(header, 'name');
    const yi = col(header, 'year');
    if (ni < 0) return;
    for (const r of rows) {
      const name = (r[ni] ?? '').trim();
      if (!name) continue;
      const y = parseInt(r[yi] ?? '', 10);
      const cell = (...names: string[]) => {
        const i = col(header, ...names);
        return i >= 0 ? (r[i] ?? '').trim() : '';
      };
      fn(cell, get(name, Number.isFinite(y) ? y : null));
    }
  };
  each('watchlist.csv', () => undefined);
  each('watched.csv', (_cell, t) => {
    t.state = 'watched';
  });
  each('diary.csv', (cell, t) => {
    t.state = 'watched';
    const day = readDate(cell('watched date')) ?? readDate(cell('date'));
    if (!t.watches.some((w) => w.day === day)) t.watches.push({ day, where: '' });
    const r = cleanRating(parseFloat(cell('rating')));
    if (r !== null) t.rating = r;
  });
  each('ratings.csv', (cell, t) => {
    const r = cleanRating(parseFloat(cell('rating')));
    if (r !== null) t.rating = r;
    if (t.state === 'want') t.state = 'watched';
  });
  for (const t of out.values()) if (t.state === 'watched' && !t.watches.length) t.watches.push({ day: null, where: '' });
  return [...out.values()];
}

// ---- matching against Media ----

export interface ImportPlanRow {
  item: ImportTitle;
  existing: ShowItem | null;
  newWatches: ImportWatch[]; // watches not already there
  skip: boolean; // already there with nothing new
}

/** The same title: same name (ignoring 'The' and punctuation), same film or series, and the same year when both have one. */
export function sameTitle(a: Pick<ShowItem, 'title' | 'format' | 'year'>, b: Pick<ImportTitle, 'title' | 'format' | 'year'>): boolean {
  const k = (t: string) => titleKey(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return k(a.title) === k(b.title) && a.format === b.format && (!a.year || !b.year || a.year === b.year);
}

const sameWatch = (w: Pick<Watch, 'day' | 'season' | 'episode'>, x: ImportWatch) => (w.day ?? null) === x.day && (w.season ?? null) === (x.season ?? null) && (w.episode ?? null) === (x.episode ?? null);

export function planImport(items: ImportTitle[], shows: ShowItem[]): ImportPlanRow[] {
  return items.map((item) => {
    const existing = shows.find((s) => !s.deleted && sameTitle(s, item)) ?? null;
    if (!existing) return { item, existing, newWatches: item.watches, skip: false };
    // An undated watch adds nothing when the title already has any watch.
    const newWatches = item.watches.filter((w) => !existing.watches.some((e) => sameWatch(e, w)) && !(w.day === null && existing.watches.length));
    const newRating = existing.rating === null && item.rating !== null;
    const newState = existing.state === 'want' && item.state !== 'want';
    return { item, existing, newWatches, skip: !newWatches.length && !newRating && !newState };
  });
}

/** Episode watches as season ticks (episodes kept as numbers, so "Up to S2 E5" works). */
export function marksFrom(existing: SeasonMark[] | undefined, watches: ImportWatch[]): SeasonMark[] {
  const marks = new Map((existing ?? []).map((m) => [m.season, { ...m, episodes: [...m.episodes] }]));
  for (const w of watches) {
    if (w.season === undefined || w.episode === undefined) continue;
    const m = marks.get(w.season) ?? { season: w.season, done: false, episodes: [], rating: null };
    if (!m.done && !m.episodes.includes(w.episode)) m.episodes.push(w.episode);
    m.episodes.sort((a, b) => a - b);
    marks.set(w.season, m);
  }
  return [...marks.values()].sort((a, b) => a.season - b.season);
}

/** The highest season watched, so the seasons show before a lookup fills in the real list. */
const lastSeason = (watches: ImportWatch[]) => Math.max(0, ...watches.map((w) => w.season ?? 0)) || null;

const toWatch = (w: ImportWatch): Watch => ({ id: newId(), day: w.day, where: w.where, with: '', ...(w.season !== undefined ? { season: w.season, episode: w.episode ?? null } : {}) });

/** What to save for a row: a new title, or the changes to one already in Media. */
export function rowChanges(row: ImportPlanRow, lookups: boolean): { create?: Omit<ShowItem, 'id' | 'kind' | 'created' | 'updated' | 'deleted' | 'refs'>; update?: Partial<ShowItem> } {
  const { item, existing } = row;
  const watches = row.newWatches.map(toWatch);
  if (!existing) {
    return {
      create: {
        ...newShow(item.title, item.format, item.state),
        source: `import:${item.from}`,
        year: item.year,
        rating: item.rating,
        watches,
        ...(item.format === 'series' ? { seasonMarks: marksFrom([], row.newWatches), seasons: lastSeason(row.newWatches) } : {}),
        ...(lookups ? { lookup: 'pending' as const } : {}),
      },
    };
  }
  const update: Partial<ShowItem> = {};
  if (watches.length) update.watches = [...existing.watches, ...watches];
  if (existing.format === 'series' && row.newWatches.some((w) => w.episode !== undefined)) {
    update.seasonMarks = marksFrom(existing.seasonMarks, row.newWatches);
    const last = lastSeason(row.newWatches);
    if (!existing.seasonList?.length && last && last > (existing.seasons ?? 0)) update.seasons = last;
  }
  if (existing.rating === null && item.rating !== null) update.rating = item.rating;
  if (existing.state === 'want' && item.state !== 'want') update.state = item.state;
  return { update };
}
