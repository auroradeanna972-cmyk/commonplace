// Posters on screen, and the TMDB search used when adding and on a title's page.

import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CoverItem, ShowItem } from '../db/model';
import { plainCover } from '../library/library';
import { posterUrl, searchTmdb, TmdbError, tmdbKey, type TmdbFound } from './tmdb';

/** A film's poster, or a plain coloured tile until it has one. */
export function Poster({ show, cover, large = false }: { show: Pick<ShowItem, 'id' | 'format'>; cover?: CoverItem | null; large?: boolean }) {
  if (cover && !cover.deleted && cover.data) return <img class={`poster${large ? ' large' : ''}`} src={cover.data} alt="" style={{ background: cover.colour }} />;
  return (
    <span class={`plain-poster${large ? ' large' : ''}`} style={{ '--c': `var(--cover-${plainCover(show.id)})` }} aria-hidden="true">
      {show.format === 'series' ? 'S' : 'F'}
    </span>
  );
}

export type TmdbState = { status: 'idle' } | { status: 'nokey' } | { status: 'looking' } | { status: 'done'; found: TmdbFound[] } | { status: 'offline' } | { status: 'failed'; why: string };

/** Searches TMDB a moment after you stop typing. */
export function useTmdb(query: string): TmdbState {
  const [state, setState] = useState<TmdbState>({ status: 'idle' });
  useEffect(() => {
    const q = query.trim();
    if (!tmdbKey()) return setState({ status: 'nokey' });
    if (q.length < 2) return setState({ status: 'idle' });
    if (!navigator.onLine) return setState({ status: 'offline' });
    const ctrl = new AbortController();
    setState({ status: 'looking' });
    const t = window.setTimeout(() => {
      searchTmdb(q, ctrl.signal)
        .then((found) => setState({ status: 'done', found }))
        .catch((e: Error) => {
          if (e.name === 'AbortError') return;
          setState(e instanceof TmdbError && e.message === 'No connection' ? { status: 'offline' } : { status: 'failed', why: e.message });
        });
    }, 400);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);
  return state;
}

/** TMDB's results, each with its own buttons (Add, or Use this). */
export function TmdbResults({ state, actions }: { state: TmdbState; actions: (f: TmdbFound) => ComponentChildren }) {
  if (state.status === 'idle') return null;
  if (state.status === 'nokey')
    return (
      <p class="caption lookup-note">
        Posters and details come from TMDB once its free key is added in <a href="#/settings">Settings</a>.
      </p>
    );
  if (state.status === 'looking') return <p class="caption lookup-note" role="status">Looking on TMDB…</p>;
  if (state.status === 'offline') return <p class="caption lookup-note" role="status">No connection just now. Add it as typed; its poster and details fill in when you're back online.</p>;
  if (state.status === 'failed') return <p class="caption lookup-note" role="status">TMDB didn't answer ({state.why}). Try again in a moment, or add it as typed.</p>;
  if (!state.found.length) return <p class="caption lookup-note" role="status">Nothing found on TMDB. Try fewer words, or add it as typed.</p>;
  return (
    <>
      <p class="sr-only" role="status">
        {state.found.length} found on TMDB
      </p>
      <ul class="tmdb-list" aria-label="Found on TMDB">
        {state.found.map((f) => (
          <li key={f.key} class="tmdb-row">
            {f.poster ? <img class="poster" src={posterUrl(f.poster, 'w92')} alt="" loading="lazy" /> : <span class="plain-poster none" aria-hidden="true" />}
            <span class="book-line">
              <span class="book-line-title">{f.title}</span>
              <span class="caption">{[f.format === 'series' ? 'Series' : 'Film', f.year].filter(Boolean).join(' · ')}</span>
            </span>
            <span class="tmdb-actions">{actions(f)}</span>
          </li>
        ))}
      </ul>
      <TmdbCredit />
    </>
  );
}

export function TmdbCredit() {
  return <p class="caption lookup-note">From TMDB. Only what you type is sent. This app uses the TMDB API but is not endorsed or certified by TMDB.</p>;
}
