// Media: films and series, and the "Have I seen it?" answer. Pure, so it's tested
// without a browser.

import type { Base, ShowFormat, ShowItem, Watch, WatchState } from '../db/model';
import { newId } from '../lib/id';
import { ratingWords, titleKey } from '../library/library';
import { fold, words } from '../search/search';
import { upTo } from './seasons';

export const WATCH_STATES: { key: WatchState; label: string }[] = [
  { key: 'watching', label: 'Watching' },
  { key: 'want', label: 'Want to watch' },
  { key: 'watched', label: 'Watched' },
  { key: 'stopped', label: 'Stopped watching' },
];

export function watchStateLabel(s: WatchState): string {
  return WATCH_STATES.find((x) => x.key === s)?.label ?? s;
}

export const FORMATS: { key: ShowFormat; label: string }[] = [
  { key: 'film', label: 'Film' },
  { key: 'series', label: 'Series' },
];

export function formatLabel(f: ShowFormat): string {
  return f === 'series' ? 'Series' : 'Film';
}

/** The feeling chips offered on every film and series; your own words are added beside them. */
export const FEELINGS = ['comforting', 'funny', 'moving', 'thought-provoking', 'uplifting', 'tense', 'sad', 'scary', 'nostalgic', 'romantic'];

/** Places offered for a watch, before your own. */
export const PLACES = ['Cinema', 'At home', 'Netflix', 'BBC iPlayer', 'Disney+', 'Prime Video', 'Apple TV+', 'ITVX', 'Channel 4', 'NOW'];

export function newShow(title: string, format: ShowFormat = 'film', state: WatchState = 'want'): Omit<ShowItem, keyof Base> {
  return { title: title.trim(), format, year: null, state, rating: null, feelings: [], recommendedBy: '', watches: [], doc: null, text: '', links: [] };
}

export function newWatch(day: string | null): Watch {
  return { id: newId(), day, where: '', with: '' };
}

/** Watches with a date, newest first, then any without one. */
export function sortWatches(watches: Watch[]): Watch[] {
  return watches.slice().sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''));
}

/** The most recent date you watched it, or null. */
export function lastWatched(show: Pick<ShowItem, 'watches'>): string | null {
  return show.watches.reduce<string | null>((last, w) => (w.day && (!last || w.day > last) ? w.day : last), null);
}

/**
 * Changing state: marking something Watched adds a watch dated today when it has none,
 * so "Have I seen it?" can say when. Nothing is ever cleared.
 */
export function changeWatchState(show: Pick<ShowItem, 'watches'>, state: WatchState, today: string): Partial<ShowItem> {
  const out: Partial<ShowItem> = { state };
  if (state === 'watched' && !show.watches.length) out.watches = [newWatch(today)];
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2025-03-14' → '14 Mar 2025'. */
export function dayShort(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times'];

/** 2 → 'twice', 7 → '7 times'. */
export function timesWord(n: number): string {
  return TIMES[n] ?? `${n} times`;
}

/** Watches of the whole film or series; imported episode watches are kept apart. */
export function wholeWatches(show: Pick<ShowItem, 'watches'>): Watch[] {
  return show.watches.filter((w) => w.episode == null);
}

/** The one-line answer to "Have I seen it?": 'Watched 14 Mar 2025 · 4½ stars'. */
export function seenAnswer(show: Pick<ShowItem, 'state' | 'rating' | 'watches'> & Partial<Pick<ShowItem, 'format' | 'seasonList' | 'seasonMarks' | 'seasons'>>): string {
  const parts: string[] = [];
  const far = show.format === 'series' && show.state !== 'watched' ? upTo(show) : null;
  const last = lastWatched(show);
  if (show.state === 'watched' || (show.state !== 'want' && show.watches.length)) {
    if (show.state === 'stopped') parts.push('Stopped watching');
    else if (show.state === 'watching') parts.push('Watching');
    else parts.push(last ? `Watched ${dayShort(last)}` : 'Watched');
    const n = wholeWatches(show).length;
    if (n > 1) parts.push(`seen ${timesWord(n)}`);
  } else parts.push(watchStateLabel(show.state));
  if (far) parts.push(far[0].toLowerCase() + far.slice(1));
  if (show.rating !== null) parts.push(ratingWords(show.rating));
  return parts.join(' · ');
}

/** 'Film · 2019' or 'Series'. */
export function showLine(show: Pick<ShowItem, 'format' | 'year'>): string {
  return [formatLabel(show.format), show.year].filter(Boolean).join(' · ');
}

/**
 * Titles that match what's typed, best first: the same title, then titles starting
 * with it, then titles holding every word. 'the' and 'a' at the start don't matter.
 */
export function findShows<T extends Pick<ShowItem, 'title'>>(query: string, shows: T[]): T[] {
  const ws = words(query.replace(/^\s*(the|a|an)\s+/i, ''));
  if (!ws.length) return [];
  const q = ws.join(' ');
  const scored: { s: T; score: number }[] = [];
  for (const s of shows) {
    const t = words(titleKey(s.title)).join(' ');
    const all = fold(s.title);
    let score = 0;
    if (t === q) score = 3;
    else if (t.startsWith(q)) score = 2;
    else if (ws.every((w) => all.includes(w))) score = 1;
    if (score) scored.push({ s, score });
  }
  return scored.sort((a, b) => b.score - a.score || titleKey(a.s.title).localeCompare(titleKey(b.s.title), 'en-GB')).map((x) => x.s);
}

/** Whether a title is already in your list, written any way. */
export function hasTitle(query: string, shows: Pick<ShowItem, 'title'>[]): boolean {
  const q = words(titleKey(query)).join(' ');
  return !!q && shows.some((s) => words(titleKey(s.title)).join(' ') === q);
}

/** A feeling as typed, tidied: lower case, single spaces. */
export function cleanFeeling(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-GB');
}

/** Your own feelings and places used before, so they're offered again. */
export function ownFeelings(shows: Pick<ShowItem, 'feelings'>[]): string[] {
  const seen = new Set(FEELINGS);
  const out = new Set<string>();
  for (const s of shows) for (const f of s.feelings) if (!seen.has(f)) out.add(f);
  return [...out].sort((a, b) => a.localeCompare(b, 'en-GB'));
}

export function placesIn(shows: Pick<ShowItem, 'watches'>[]): string[] {
  const out = new Map(PLACES.map((p) => [p.toLocaleLowerCase('en-GB'), p]));
  for (const s of shows) for (const w of s.watches) if (w.where.trim() && !out.has(w.where.trim().toLocaleLowerCase('en-GB'))) out.set(w.where.trim().toLocaleLowerCase('en-GB'), w.where.trim());
  return [...out.values()];
}

export function recommendersIn(shows: Pick<ShowItem, 'recommendedBy'>[]): string[] {
  const out = new Map<string, string>();
  for (const s of shows) if (s.recommendedBy.trim()) out.set(s.recommendedBy.trim().toLocaleLowerCase('en-GB'), s.recommendedBy.trim());
  return [...out.values()].sort((a, b) => a.localeCompare(b, 'en-GB'));
}

/** The list: Watching first, then Want to watch (newest added first), Watched (most recently watched first), Stopped. */
export function sortShows<T extends ShowItem>(shows: T[]): T[] {
  const rank = (s: WatchState) => WATCH_STATES.findIndex((x) => x.key === s);
  return shows.slice().sort((a, b) => {
    const r = rank(a.state) - rank(b.state);
    if (r) return r;
    if (a.state === 'want') return b.created - a.created;
    return (lastWatched(b) ?? '').localeCompare(lastWatched(a) ?? '') || titleKey(a.title).localeCompare(titleKey(b.title), 'en-GB');
  });
}

// ---- filters, sorting and years ----

export interface ShowFilter {
  format: ShowFormat | 'all';
  state: WatchState | 'all';
  minRating: number | null;
  feeling: string | null;
  recommendedBy: string | null;
  genre: string | null;
  year: number | null; // the year it came out
  service: string | null; // where you watched it, or where it's streaming now
  topic: string | null; // a topic id
}

export const NO_SHOW_FILTER: ShowFilter = { format: 'all', state: 'all', minRating: null, feeling: null, recommendedBy: null, genre: null, year: null, service: null, topic: null };

const same = (a: string, b: string) => a.toLocaleLowerCase('en-GB') === b.toLocaleLowerCase('en-GB');

/** The services a title was watched on, or is streaming or free on now. */
export function servicesOf(s: Pick<ShowItem, 'watches' | 'available'>): string[] {
  const out: string[] = [];
  const add = (n: string) => n.trim() && !out.some((o) => same(o, n.trim())) && out.push(n.trim());
  s.watches.forEach((w) => add(w.where));
  s.available?.stream.forEach(add);
  s.available?.free.forEach(add);
  return out;
}

export function filterShows<T extends ShowItem>(shows: T[], f: ShowFilter): T[] {
  return shows.filter(
    (s) =>
      (f.format === 'all' || s.format === f.format) &&
      (f.state === 'all' || s.state === f.state) &&
      (f.minRating === null || (s.rating ?? 0) >= f.minRating) &&
      (!f.feeling || s.feelings.some((x) => same(x, f.feeling!))) &&
      (!f.recommendedBy || same(s.recommendedBy, f.recommendedBy)) &&
      (!f.genre || (s.genres ?? []).some((g) => same(g, f.genre!))) &&
      (f.year === null || s.year === f.year) &&
      (!f.service || servicesOf(s).some((x) => same(x, f.service!))) &&
      (!f.topic || !!s.topics?.includes(f.topic)),
  );
}

/** Whether any filter beyond film or series and state is on. */
export function moreFilters(f: ShowFilter): boolean {
  return f.minRating !== null || !!f.feeling || !!f.recommendedBy || !!f.genre || f.year !== null || !!f.service || !!f.topic;
}

/** What's in use across your list, for the filter menus: each A to Z (years newest first). */
export function filterChoices(shows: ShowItem[]) {
  const collect = (get: (s: ShowItem) => string[]) => {
    const m = new Map<string, string>();
    for (const s of shows) for (const v of get(s)) if (v.trim()) m.set(v.trim().toLocaleLowerCase('en-GB'), m.get(v.trim().toLocaleLowerCase('en-GB')) ?? v.trim());
    return [...m.values()].sort((a, b) => a.localeCompare(b, 'en-GB'));
  };
  return {
    feelings: collect((s) => s.feelings),
    recommenders: collect((s) => [s.recommendedBy]),
    genres: collect((s) => s.genres ?? []),
    services: collect(servicesOf),
    topics: [...new Set(shows.flatMap((s) => s.topics ?? []))],
    years: [...new Set(shows.map((s) => s.year).filter((y): y is number => !!y))].sort((a, b) => b - a),
  };
}

export type ShowSort = 'usual' | 'watched' | 'title' | 'rating' | 'added' | 'year';

export const SHOW_SORTS: { key: ShowSort; label: string }[] = [
  { key: 'usual', label: 'Watching first' },
  { key: 'watched', label: 'Last watched' },
  { key: 'title', label: 'Title' },
  { key: 'rating', label: 'Stars' },
  { key: 'year', label: 'Year it came out' },
  { key: 'added', label: 'Recently added' },
];

export function sortShowsBy<T extends ShowItem>(shows: T[], by: ShowSort): T[] {
  const byTitle = (a: T, b: T) => titleKey(a.title).localeCompare(titleKey(b.title), 'en-GB');
  const out = shows.slice();
  switch (by) {
    case 'usual':
      return sortShows(out);
    case 'watched':
      return out.sort((a, b) => (lastWatched(b) ?? '').localeCompare(lastWatched(a) ?? '') || byTitle(a, b));
    case 'title':
      return out.sort(byTitle);
    case 'rating':
      return out.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || byTitle(a, b));
    case 'year':
      return out.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || byTitle(a, b));
    case 'added':
      return out.sort((a, b) => b.created - a.created);
  }
}

/**
 * By year watched: newest year first, each year's titles by their latest watch that
 * year. A title watched in two years is in both. Watched with no date goes last.
 */
export function byYearWatched<T extends ShowItem>(shows: T[]): { year: number | null; shows: T[] }[] {
  const years = new Map<number | null, { show: T; last: string }[]>();
  for (const s of shows) {
    const seen = new Map<number | null, string>();
    for (const w of s.watches) {
      const y = w.day ? Number(w.day.slice(0, 4)) : null;
      if (!seen.has(y) || (w.day ?? '') > seen.get(y)!) seen.set(y, w.day ?? '');
    }
    for (const [y, last] of seen) {
      if (!years.has(y)) years.set(y, []);
      years.get(y)!.push({ show: s, last });
    }
  }
  return [...years.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b - a))
    .map(([year, list]) => ({ year, shows: list.sort((a, b) => b.last.localeCompare(a.last) || titleKey(a.show.title).localeCompare(titleKey(b.show.title), 'en-GB')).map((x) => x.show) }));
}
