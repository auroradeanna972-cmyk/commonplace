// Media: "Have I seen it?" first, then every film and series you've kept.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, type Route } from '../app/router';
import type { ShowFormat, ShowItem, WatchState } from '../db/model';
import { plainCover } from '../library/library';
import { Stars } from '../library/Stars';
import { TopicsTabs } from '../topics/TopicsHome';
import { findShows, formatLabel, hasTitle, newShow, newWatch, seenAnswer, showLine, sortShows, watchStateLabel, WATCH_STATES } from './media';
import { ShowPage } from './ShowPage';
import './media.css';

export function MediaScreen({ route }: { route: Extract<Route, { name: 'media' | 'show' }> }) {
  if (route.name === 'show') return <ShowPage id={route.id} />;
  return <Media />;
}

const PREFS_KEY = 'commonplace.media';
type Prefs = { state: WatchState | 'all'; format: ShowFormat | 'all' };

function loadPrefs(): Prefs {
  try {
    return { state: 'all', format: 'all', ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return { state: 'all', format: 'all' };
  }
}

function Media() {
  const shows = useLive((s) => s.all('show'), []);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((prev) => {
      const next = { ...prev, ...p };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  if (!shows) return null;

  const ofFormat = shows.filter((s) => prefs.format === 'all' || s.format === prefs.format);
  const shown = sortShows(ofFormat.filter((s) => prefs.state === 'all' || s.state === prefs.state));
  const count = (st: WatchState) => ofFormat.filter((s) => s.state === st).length;

  return (
    <div class="page-wrap media-wrap">
      <header class="screen-head day-head">
        <h1>Media</h1>
        <TopicsTabs current="media" />
      </header>

      <SeenIt shows={shows} />

      {!!shows.length && (
        <>
          <div class="media-filters">
            <div class="segmented" role="group" aria-label="Films or series">
              {(['all', 'film', 'series'] as const).map((f) => (
                <button key={f} type="button" aria-pressed={prefs.format === f} onClick={() => setPrefs({ format: f })}>
                  {f === 'all' ? 'Both' : f === 'film' ? 'Films' : 'Series'}
                </button>
              ))}
            </div>
            <div class="chip-row state-chips" role="group" aria-label="Watching state">
              <button type="button" class="chip" aria-pressed={prefs.state === 'all'} onClick={() => setPrefs({ state: 'all' })}>
                All <span class="chip-count">{ofFormat.length}</span>
              </button>
              {WATCH_STATES.map((s) => (
                <button key={s.key} type="button" class="chip" aria-pressed={prefs.state === s.key} onClick={() => setPrefs({ state: s.key })}>
                  {s.label} <span class="chip-count">{count(s.key)}</span>
                </button>
              ))}
            </div>
          </div>
          {shown.length ? (
            <ShowList shows={shown} label="Films and series" />
          ) : (
            <div class="card empty">
              <h2>Nothing here</h2>
              <p>Nothing matches these choices yet.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** A small coloured tile until posters arrive (with lookups). */
export function PlainPoster({ show }: { show: Pick<ShowItem, 'id' | 'format'> }) {
  return (
    <span class="plain-poster" style={{ '--c': `var(--cover-${plainCover(show.id)})` }} aria-hidden="true">
      {show.format === 'series' ? 'S' : 'F'}
    </span>
  );
}

export function ShowList({ shows, label, answers = false }: { shows: ShowItem[]; label: string; answers?: boolean }) {
  return (
    <ul class="book-list card show-list" aria-label={label}>
      {shows.map((s) => (
        <li key={s.id}>
          <a href={`#/show/${encodeURIComponent(s.id)}`}>
            <PlainPoster show={s} />
            <span class="book-line">
              <span class="book-line-title">{s.title.trim() || 'Untitled'}</span>
              <span class="caption">{answers ? showLine(s) : [showLine(s), s.recommendedBy && `from ${s.recommendedBy}`].filter(Boolean).join(' · ')}</span>
              {answers && <span class="seen-answer">{seenAnswer(s)}</span>}
            </span>
            {!answers && (
              <span class="book-line-end">
                <span class="state-tag">{watchStateLabel(s.state)}</span>
                <Stars rating={s.rating} size={14} />
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** One box: type a title, see straight away whether you've seen it, and add it if not. */
function SeenIt({ shows }: { shows: ShowItem[] }) {
  const store = useStore();
  const [q, setQ] = useState(() => sessionStorage.getItem('commonplace.seen') ?? '');
  const [format, setFormat] = useState<ShowFormat>('film');
  const [added, setAdded] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Opened from the phone's shortcut: ready to type.
    if (matchMedia('(max-width: 719px)').matches || !shows.length) input.current?.focus();
  }, []);
  const type = (v: string) => {
    setQ(v);
    setAdded('');
    sessionStorage.setItem('commonplace.seen', v);
  };

  const hits = findShows(q, shows).slice(0, 8);
  const exact = hasTitle(q, shows);
  const add = async (state: WatchState) => {
    const draft = newShow(q, format, state);
    if (state === 'watched') draft.watches = [newWatch(null)]; // seen it before, date not known
    const made = await store.create('show', draft);
    setAdded(made.id);
  };

  return (
    <section class="card seen-card">
      <h2>Have I seen it?</h2>
      <div class="search topic-find">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M16.5 16.5 21 21" />
        </svg>
        <input ref={input} type="search" value={q} placeholder="Type a film or series" aria-label="Have I seen it? Type a title" onInput={(e) => type((e.target as HTMLInputElement).value)} />
      </div>

      {q.trim() && (
        <div aria-live="polite">
          {hits.length > 0 && <ShowList shows={hits} label="In your list" answers />}
          {!exact && (
            <div class="not-in-list">
              <p class="seen-answer">
                {hits.length ? `“${q.trim()}” itself isn't in your list.` : 'Not in your list.'}
              </p>
              <div class="add-row">
                <div class="segmented" role="group" aria-label="Film or series">
                  {(['film', 'series'] as const).map((f) => (
                    <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}>
                      {formatLabel(f)}
                    </button>
                  ))}
                </div>
                <button class="btn btn-primary" type="button" onClick={() => void add('want')}>
                  + Want to watch
                </button>
                <button class="btn" type="button" onClick={() => void add('watched')}>
                  + Seen it
                </button>
              </div>
            </div>
          )}
          {added && (
            <p class="caption" role="status">
              Added.{' '}
              <a
                href={`#/show/${encodeURIComponent(added)}`}
                onClick={() => {
                  type('');
                  go({ name: 'show', id: added });
                }}
              >
                Rate it or add more
              </a>
            </p>
          )}
        </div>
      )}
      {!q.trim() && !shows.length && <p class="caption">Type a title to see whether it's in your list. Anything you add can have stars, how it made you feel, who recommended it and every time you watched it.</p>}
    </section>
  );
}
