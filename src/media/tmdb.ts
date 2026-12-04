// The Movie Database (TMDB): title search, details, posters and where to watch in the
// UK (from JustWatch, through TMDB). Your own free key is kept on each device only,
// never synced or in the code. The parsing is pure, so it's tested with made-up answers.

import type { SeasonInfo, ShowAvailability, ShowFormat, ShowItem } from '../db/model';
import { titleKey } from '../library/library';
import { parseSeasons } from './seasons';

const API = 'https://api.themoviedb.org/3';
const IMAGES = 'https://image.tmdb.org/t/p/';
const KEY_NAME = 'commonplace.tmdbKey';

export class TmdbError extends Error {}

export function tmdbKey(): string {
  try {
    return localStorage.getItem(KEY_NAME) ?? '';
  } catch {
    return '';
  }
}

export function setTmdbKey(key: string): void {
  const k = key.trim();
  if (k) localStorage.setItem(KEY_NAME, k);
  else localStorage.removeItem(KEY_NAME);
}

/** A key looks like 32 letters and digits (the short "API key", not the long token). */
export function keyLooksRight(key: string): boolean {
  return /^[0-9a-f]{32}$/i.test(key.trim());
}

export interface TmdbFound {
  key: string; // 'movie:150540'
  id: number;
  type: 'movie' | 'tv';
  format: ShowFormat;
  title: string;
  year: number | null;
  poster: string | null; // TMDB's picture path, '/abc.jpg'
}

export type Availability = ShowAvailability;

export interface TmdbDetails {
  title: string;
  year: number | null;
  genres: string[];
  runtime: number | null; // minutes (a typical episode for a series)
  seasons: number | null;
  seasonList: SeasonInfo[];
  cast: string[];
  poster: string | null;
  available: Availability | null;
}

const yearOf = (d: unknown): number | null => {
  const y = parseInt(String(d ?? '').slice(0, 4), 10);
  return Number.isFinite(y) && y > 1800 ? y : null;
};

type Json = Record<string, unknown>;

/** Films and series from a search answer (people and the rest left out). */
export function parseSearch(json: unknown, limit = 8): TmdbFound[] {
  const results = ((json as Json)?.results as Json[] | undefined) ?? [];
  const out: TmdbFound[] = [];
  for (const r of results) {
    const type = r.media_type === 'movie' || r.media_type === 'tv' ? r.media_type : null;
    if (!type || typeof r.id !== 'number') continue;
    const title = String((type === 'movie' ? r.title : r.name) ?? '').trim();
    if (!title) continue;
    out.push({
      key: `${type}:${r.id}`,
      id: r.id,
      type,
      format: type === 'tv' ? 'series' : 'film',
      title,
      year: yearOf(type === 'movie' ? r.release_date : r.first_air_date),
      poster: typeof r.poster_path === 'string' ? r.poster_path : null,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Names once each, without the same service listed again "with Ads". */
export function providerNames(list: unknown): string[] {
  const names = ((list as Json[] | undefined) ?? []).map((p) => String(p.provider_name ?? '').trim()).filter(Boolean);
  const out: string[] = [];
  for (const n of names) {
    const base = n.replace(/\s+(standard\s+)?with\s+ads$/i, '').replace(/\s+amazon channel$/i, '');
    if (!out.some((o) => o.toLowerCase() === base.toLowerCase())) out.push(base);
  }
  return out;
}

/** The details answer for a film or series, with its credits and UK providers. */
export function parseDetails(json: unknown, type: 'movie' | 'tv', today: string): TmdbDetails {
  const j = (json ?? {}) as Json;
  const genres = ((j.genres as Json[] | undefined) ?? []).map((g) => String(g.name ?? '')).filter(Boolean);
  const cast = (((j.credits as Json | undefined)?.cast as Json[] | undefined) ?? []).slice(0, 6).map((c) => String(c.name ?? '')).filter(Boolean);
  const runs = (j.episode_run_time as number[] | undefined) ?? [];
  const runtime = type === 'movie' ? (typeof j.runtime === 'number' && j.runtime > 0 ? j.runtime : null) : runs.find((n) => n > 0) ?? null;
  const gb = (((j['watch/providers'] as Json | undefined)?.results as Json | undefined)?.GB as Json | undefined) ?? null;
  const free = [...providerNames(gb?.free), ...providerNames(gb?.ads)].filter((n, i, a) => a.indexOf(n) === i);
  return {
    title: String((type === 'movie' ? j.title : j.name) ?? '').trim(),
    year: yearOf(type === 'movie' ? j.release_date : j.first_air_date),
    genres,
    runtime,
    seasons: type === 'tv' && typeof j.number_of_seasons === 'number' ? j.number_of_seasons : null,
    seasonList: type === 'tv' ? parseSeasons(j.seasons) : [],
    cast,
    poster: typeof j.poster_path === 'string' ? j.poster_path : null,
    available: gb
      ? { link: String(gb.link ?? ''), stream: providerNames(gb.flatrate), free, rent: providerNames(gb.rent), buy: providerNames(gb.buy), checked: today }
      : { link: '', stream: [], free: [], rent: [], buy: [], checked: today },
  };
}

/** 'Netflix' / 'Free: BBC iPlayer' / 'Rent or buy: Apple TV Store, Rakuten TV', as short lines. */
export function availabilityLines(a: Availability): string[] {
  const out: string[] = [];
  if (a.stream.length) out.push(`Streaming: ${a.stream.join(', ')}`);
  if (a.free.length) out.push(`Free: ${a.free.join(', ')}`);
  const rentBuy = [...a.rent, ...a.buy.filter((b) => !a.rent.includes(b))];
  if (rentBuy.length) out.push(`${a.rent.length && a.buy.length ? 'Rent or buy' : a.rent.length ? 'Rent' : 'Buy'}: ${rentBuy.join(', ')}`);
  return out;
}

/**
 * What a TMDB result adds to a film or series. Facts from TMDB (genres, runtime, cast,
 * seasons, where to watch) are always brought up to date; your title and year are
 * only filled in when empty.
 */
export function fieldsFromTmdb(show: Pick<ShowItem, 'title' | 'year'>, found: Pick<TmdbFound, 'id' | 'type' | 'format'>, d: TmdbDetails): Partial<ShowItem> {
  const out: Partial<ShowItem> = {
    tmdb: { id: found.id, type: found.type },
    format: found.format,
    genres: d.genres,
    runtime: d.runtime,
    seasons: d.seasons,
    ...(d.seasonList.length ? { seasonList: d.seasonList } : {}),
    cast: d.cast,
    available: d.available,
    lookup: null,
  };
  if (!show.title.trim() && d.title) out.title = d.title;
  if (!show.year && d.year) out.year = d.year;
  return out;
}

/**
 * For a title added offline: the result that is clearly the same thing (the same
 * title, the same film or series, and the same year if you gave one), or null.
 */
export function sureShow(found: TmdbFound[], title: string, format: ShowFormat | null, year: number | null): TmdbFound | null {
  const same = found.filter((f) => titleKey(f.title) === titleKey(title) && (!format || f.format === format) && (!year || f.year === year));
  return same.length === 1 || (same.length > 1 && year) ? same[0] : null;
}

export function posterUrl(path: string, size: 'w92' | 'w185' | 'w342' = 'w342'): string {
  return `${IMAGES}${size}${path}`;
}

async function call(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
  const key = tmdbKey();
  if (!key) throw new TmdbError('No key');
  if (!navigator.onLine) throw new TmdbError('No connection');
  const q = new URLSearchParams({ api_key: key, language: 'en-GB', ...params });
  let res: Response;
  try {
    res = await fetch(`${API}${path}?${q}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new TmdbError('No connection');
  }
  if (res.status === 401) throw new TmdbError('The key was not accepted');
  if (!res.ok) throw new TmdbError(`TMDB answered ${res.status}`);
  return res.json();
}

/** Only what you typed is sent, with your key. */
export async function searchTmdb(query: string, signal?: AbortSignal): Promise<TmdbFound[]> {
  return parseSearch(await call('/search/multi', { query: query.trim(), include_adult: 'false', region: 'GB' }, signal));
}

export async function tmdbDetails(found: Pick<TmdbFound, 'id' | 'type'>, today: string): Promise<TmdbDetails> {
  return parseDetails(await call(`/${found.type}/${found.id}`, { append_to_response: 'credits,watch/providers' }), found.type, today);
}

export async function fetchPoster(path: string): Promise<Blob | null> {
  try {
    const res = await fetch(posterUrl(path));
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}

/** Episode names for a season (shown when you open it; not kept). */
export function parseEpisodes(json: unknown): Map<number, string> {
  const eps = ((json as Record<string, unknown>)?.episodes as Record<string, unknown>[] | undefined) ?? [];
  return new Map(eps.filter((e) => typeof e.episode_number === 'number').map((e) => [e.episode_number as number, String(e.name ?? '').trim()]));
}

export async function episodeNames(tvId: number, season: number, signal?: AbortSignal): Promise<Map<number, string>> {
  return parseEpisodes(await call(`/tv/${tvId}/season/${season}`, {}, signal));
}
