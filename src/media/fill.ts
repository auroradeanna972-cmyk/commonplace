// Filling a film or series in from TMDB: details, where to watch, and the poster
// (unless you've added your own picture).

import { dayKey, type ShowItem } from '../db/model';
import type { Store } from '../db/store';
import { coverId, saveCover } from '../library/covers';
import { fetchPoster, fieldsFromTmdb, searchTmdb, sureShow, TmdbError, tmdbDetails, tmdbKey, type TmdbFound } from './tmdb';

export async function posterFrom(store: Store, showId: string, path: string | null): Promise<boolean> {
  if (!path) return false;
  const had = await store.get<'cover'>(coverId(showId));
  if (had && !had.deleted && had.from === 'own') return false;
  const blob = await fetchPoster(path);
  if (!blob) return false;
  await saveCover(store, showId, blob, 'tmdb');
  return true;
}

/** Fills a film or series from a result you picked (or a sure match). */
export async function fillShow(store: Store, showId: string, found: TmdbFound): Promise<void> {
  const d = await tmdbDetails(found, dayKey());
  const now = await store.get<'show'>(showId);
  if (!now || now.deleted) return;
  await store.update<'show'>(showId, fieldsFromTmdb(now, found, d));
  await posterFrom(store, showId, d.poster ?? found.poster).catch(() => false);
}

/** Checks where to watch again (it changes as services come and go). */
export async function refreshShow(store: Store, show: ShowItem): Promise<void> {
  if (!show.tmdb) return;
  const d = await tmdbDetails(show.tmdb, dayKey());
  await store.update<'show'>(show.id, { available: d.available, genres: d.genres, runtime: d.runtime, seasons: d.seasons, cast: d.cast, ...(d.seasonList.length ? { seasonList: d.seasonList } : {}) });
}

let running = false;

/** Titles added while offline are looked up once there's a connection, using only a sure match. */
export async function fillShowsPending(store: Store): Promise<void> {
  if (running || !navigator.onLine || !tmdbKey()) return;
  running = true;
  try {
    for (const show of (await store.all('show')).filter((s) => s.lookup === 'pending')) {
      if (!show.title.trim()) {
        await store.update<'show'>(show.id, { lookup: null });
        continue;
      }
      let found: TmdbFound[];
      try {
        found = await searchTmdb(show.title);
      } catch (e) {
        if (e instanceof TmdbError) return; // no connection or no key: try again later
        throw e;
      }
      const match = sureShow(found, show.title, show.format, show.year);
      if (match) await fillShow(store, show.id, match).catch(() => undefined);
      else await store.update<'show'>(show.id, { lookup: null });
    }
  } finally {
    running = false;
  }
}

export function watchShowsPending(store: Store): void {
  const go = () => void fillShowsPending(store).catch(() => undefined);
  go();
  window.addEventListener('online', go);
}
