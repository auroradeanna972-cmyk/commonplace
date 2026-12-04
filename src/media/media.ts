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

/** The one-line answer to "Have I seen it?": 'Watched 14 Mar 2025 · 4½ stars'. */
export function seenAnswer(show: Pick<ShowItem, 'state' | 'rating' | 'watches'> & Partial<Pick<ShowItem, 'format' | 'seasonList' | 'seasonMarks' | 'seasons'>>): string {
  const parts: string[] = [];
  const far = show.format === 'series' && show.state !== 'watched' ? upTo(show) : null;
  const last = lastWatched(show);
  if (show.state === 'watched' || (show.state !== 'want' && show.watches.length)) {
    if (show.state === 'stopped') parts.push('Stopped watching');
    else if (show.state === 'watching') parts.push('Watching');
    else parts.push(last ? `Watched ${dayShort(last)}` : 'Watched');
    const n = show.watches.length;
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
