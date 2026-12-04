// The numbers behind "Your watching": plain counts from your own watches, no goals.
// Pure, so it's tested with made-up titles.

import type { ShowItem } from '../db/model';
import type { Bar, Span } from '../library/stats';

type Show = Pick<ShowItem, 'format' | 'state' | 'rating' | 'watches'> & Partial<Pick<ShowItem, 'genres' | 'title'>>;

const yearOf = (day: string | null | undefined) => (day && /^\d{4}-\d{2}-\d{2}/.test(day) ? Number(day.slice(0, 4)) : null);
const inSpan = (day: string | null | undefined, span: Span) => yearOf(day) !== null && (span === null || yearOf(day) === span);

export type WatchKind = 'film' | 'episode' | 'series';

/** Every dated watch: a film, an episode, or a whole series (or season) you added yourself. */
export function watchEvents(shows: Show[], span: Span = null): { day: string; kind: WatchKind; show: Show; where: string }[] {
  const out: { day: string; kind: WatchKind; show: Show; where: string }[] = [];
  for (const s of shows)
    for (const w of s.watches) if (w.day && inSpan(w.day, span)) out.push({ day: w.day, kind: s.format === 'film' ? 'film' : w.episode != null ? 'episode' : 'series', show: s, where: w.where.trim() });
  return out;
}

/** Every year with a dated watch, newest first. */
export function yearsWatched(shows: Show[]): number[] {
  return [...new Set(watchEvents(shows).map((e) => yearOf(e.day)!))].sort((a, b) => b - a);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Films or episodes watched each month of a year, or each year for all time (gaps filled with 0). */
export function watchedOverTime(shows: Show[], span: Span, kind: 'film' | 'episode'): Bar[] {
  const events = watchEvents(shows, span).filter((e) => e.kind === kind);
  if (span !== null) return MONTHS.map((m, i) => ({ label: m.slice(0, 3), name: m, value: events.filter((e) => Number(e.day.slice(5, 7)) === i + 1).length }));
  const years = yearsWatched(shows);
  if (!years.length) return [];
  const out: Bar[] = [];
  for (let y = years[years.length - 1]; y <= years[0]; y++) out.push({ label: String(y), name: String(y), value: events.filter((e) => yearOf(e.day) === y).length });
  return out;
}

export interface WatchSummary {
  films: number; // different films watched
  filmWatches: number; // including rewatches
  episodes: number; // episode watches
  series: number; // different series with any watch
}

export function watchSummary(shows: Show[], span: Span): WatchSummary {
  const ev = watchEvents(shows, span);
  const films = ev.filter((e) => e.kind === 'film');
  return {
    films: new Set(films.map((e) => e.show)).size,
    filmWatches: films.length,
    episodes: ev.filter((e) => e.kind === 'episode').length,
    series: new Set(ev.filter((e) => e.kind !== 'film').map((e) => e.show)).size,
  };
}

/** Titles you rated, among those watched in the span (all time: every rated title). */
function rated(shows: Show[], span: Span): Show[] {
  return shows.filter((s) => s.rating !== null && (span === null || s.watches.some((w) => inSpan(w.day, span))));
}

export function averageRating(shows: Show[], span: Span): { average: number; rated: number } | null {
  const r = rated(shows, span);
  if (!r.length) return null;
  return { average: Math.round((r.reduce((t, s) => t + s.rating!, 0) / r.length) * 10) / 10, rated: r.length };
}

export interface GenreStars {
  genre: string;
  average: number; // to one decimal place
  count: number; // rated titles with this genre
}

/** Your average stars for each genre (from TMDB's genres), highest first; at least `min` rated titles each. */
export function starsByGenre(shows: Show[], span: Span, min = 2): GenreStars[] {
  const by = new Map<string, number[]>();
  for (const s of rated(shows, span)) for (const g of s.genres ?? []) by.set(g, [...(by.get(g) ?? []), s.rating!]);
  return [...by]
    .filter(([, r]) => r.length >= min)
    .map(([genre, r]) => ({ genre, average: Math.round((r.reduce((t, x) => t + x, 0) / r.length) * 10) / 10, count: r.length }))
    .sort((a, b) => b.average - a.average || b.count - a.count || a.genre.localeCompare(b.genre, 'en-GB'));
}

/** Where you watched, by number of watches. Episodes count once per series and day, so a long series doesn't drown out the films. */
export function topPlaces(shows: Show[], span: Span, limit = 8): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number; days: Set<string> }>();
  for (const e of watchEvents(shows, span)) {
    if (!e.where) continue;
    const k = e.where.toLowerCase();
    const c = counts.get(k) ?? { name: e.where, count: 0, days: new Set<string>() };
    if (e.kind !== 'episode') c.count++;
    else {
      const day = `${shows.indexOf(e.show)}|${e.day}`;
      if (!c.days.has(day)) c.count++;
      c.days.add(day);
    }
    counts.set(k, c);
  }
  return [...counts.values()].map(({ name, count }) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en-GB')).slice(0, limit);
}
