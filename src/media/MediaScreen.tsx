// Media: "Have I seen it?" first, then every film and series you've kept.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, type Route } from '../app/router';
import type { CoverItem, ShowFormat, ShowItem, WatchState } from '../db/model';
import { Stars } from '../library/Stars';
import { TopicsTabs } from '../topics/TopicsHome';
import { byYearWatched, filterChoices, filterShows, findShows, formatLabel, hasTitle, moreFilters, newShow, newWatch, NO_SHOW_FILTER, seenAnswer, showLine, SHOW_SORTS, sortShowsBy, watchStateLabel, WATCH_STATES, type ShowFilter, type ShowSort } from './media';
import { PosterWall } from './PosterWall';
import { titleEntry } from '../pages/titles';
import { ShowPage } from './ShowPage';
import { upTo } from './seasons';
import { fillShow } from './fill';
import { tmdbKey, type TmdbFound } from './tmdb';
import { Poster, TmdbResults, useTmdb } from './TmdbResults';
import { WatchImportScreen } from './WatchImportScreen';
import { WatchingScreen } from './WatchingScreen';
import './media.css';

export function MediaScreen({ route }: { route: Extract<Route, { name: 'media' | 'show' | 'media-import' | 'watching' }> }) {
  if (route.name === 'show') return <ShowPage id={route.id} />;
  if (route.name === 'media-import') return <WatchImportScreen />;
  if (route.name === 'watching') return <WatchingScreen />;
  return <Media />;
}

const PREFS_KEY = 'commonplace.media';
type View = 'posters' | 'list' | 'years';
type Prefs = { filter: ShowFilter; sort: ShowSort; view: View };
const DEFAULT_PREFS: Prefs = { filter: NO_SHOW_FILTER, sort: 'usual', view: 'posters' };

function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as (Partial<Prefs> & Partial<Pick<ShowFilter, 'state' | 'format'>>) | null;
    if (!saved) return DEFAULT_PREFS;
    // Older saved choices kept state and format at the top.
    const filter = { ...NO_SHOW_FILTER, ...(saved.state ? { state: saved.state } : {}), ...(saved.format ? { format: saved.format } : {}), ...saved.filter };
    return { ...DEFAULT_PREFS, ...saved, filter };
  } catch {
    return DEFAULT_PREFS;
  }
}

function Media() {
  const shows = useLive((s) => s.all('show'), []);
  const covers = useLive(async (s) => new Map((await s.all('cover')).map((c) => [c.book, c] as [string, CoverItem])), []);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [more, setMore] = useState(() => moreFilters(loadPrefs().filter));
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((prev) => {
      const next = { ...prev, ...p, filter: { ...prev.filter, ...p.filter } };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* not kept: fine */
      }
      return next;
    });
  const setFilter = (f: Partial<ShowFilter>) => setPrefs({ filter: { ...prefs.filter, ...f } });
  if (!shows) return null;

  const { filter, sort, view } = prefs;
  const ofFormat = shows.filter((s) => filter.format === 'all' || s.format === filter.format);
  const shown = sortShowsBy(filterShows(shows, filter), sort);
  const count = (st: WatchState) => filterShows(ofFormat, { ...filter, state: st }).length;
  const choices = filterChoices(shows);
  const extra = moreFilters(filter);
  const pick = (v: string) => v || null;

  return (
    <div class="page-wrap media-wrap">
      <header class="screen-head day-head">
        <h1>Media</h1>
        <TopicsTabs current="media" />
      </header>

      <SeenIt shows={shows} covers={covers} />

      {!!shows.length && (
        <>
          <div class="media-filters">
            <div class="media-bar">
              <div class="segmented" role="group" aria-label="Films or series">
                {(['all', 'film', 'series'] as const).map((f) => (
                  <button key={f} type="button" aria-pressed={filter.format === f} onClick={() => setFilter({ format: f })}>
                    {f === 'all' ? 'Both' : f === 'film' ? 'Films' : 'Series'}
                  </button>
                ))}
              </div>
              <div class="segmented" role="group" aria-label="Show as">
                {(
                  [
                    ['posters', 'Posters'],
                    ['list', 'List'],
                    ['years', 'By year'],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={view === k} onClick={() => setPrefs({ view: k })}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div class="chip-row state-chips" role="group" aria-label="Watching state">
              <button type="button" class="chip" aria-pressed={filter.state === 'all'} onClick={() => setFilter({ state: 'all' })}>
                All <span class="chip-count">{filterShows(ofFormat, { ...filter, state: 'all' }).length}</span>
              </button>
              {WATCH_STATES.map((s) => (
                <button key={s.key} type="button" class="chip" aria-pressed={filter.state === s.key} onClick={() => setFilter({ state: s.key })}>
                  {s.label} <span class="chip-count">{count(s.key)}</span>
                </button>
              ))}
            </div>
            <div class="media-bar">
              <button type="button" class="btn btn-small" aria-expanded={more} onClick={() => setMore(!more)}>
                {more ? 'Fewer filters' : extra ? 'More filters (on)' : 'More filters'}
              </button>
              {view !== 'years' && (
                <label class="tool-select inline">
                  <span class="label">Sort by</span>
                  <select class="field" value={sort} onChange={(e) => setPrefs({ sort: (e.target as HTMLSelectElement).value as ShowSort })}>
                    {SHOW_SORTS.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {more && (
              <div class="library-tools media-more">
                <label class="tool-select">
                  <span class="label">Stars</span>
                  <select class="field" value={filter.minRating ?? ''} onChange={(e) => setFilter({ minRating: (e.target as HTMLSelectElement).value ? Number((e.target as HTMLSelectElement).value) : null })}>
                    <option value="">Any</option>
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={r}>
                        {r === 5 ? '5 stars' : `${r} stars or more`}
                      </option>
                    ))}
                  </select>
                </label>
                <Choice label="Feeling" all="Any feeling" value={filter.feeling} options={choices.feelings} onPick={(v) => setFilter({ feeling: pick(v) })} />
                <Choice label="Recommended by" all="Anyone" value={filter.recommendedBy} options={choices.recommenders} onPick={(v) => setFilter({ recommendedBy: pick(v) })} />
                <Choice label="Genre" all="Any genre" value={filter.genre} options={choices.genres} onPick={(v) => setFilter({ genre: pick(v) })} />
                <Choice label="Year it came out" all="Any year" value={filter.year === null ? null : String(filter.year)} options={choices.years.map(String)} onPick={(v) => setFilter({ year: v ? Number(v) : null })} />
                <Choice label="Service" all="Anywhere" value={filter.service} options={choices.services} onPick={(v) => setFilter({ service: pick(v) })} />
                <Choice
                  label="Topic"
                  all="Any topic"
                  value={filter.topic}
                  options={choices.topics.filter((t) => titleEntry(t) && !titleEntry(t)!.deleted).sort((a, b) => titleEntry(a)!.title.localeCompare(titleEntry(b)!.title, 'en-GB'))}
                  name={(t) => titleEntry(t)?.title ?? t}
                  onPick={(v) => setFilter({ topic: pick(v) })}
                />
                {extra && (
                  <button type="button" class="btn btn-small" onClick={() => setFilter({ minRating: null, feeling: null, recommendedBy: null, genre: null, year: null, service: null, topic: null })}>
                    Clear these
                  </button>
                )}
              </div>
            )}
          </div>
          {!shown.length ? (
            <div class="card empty">
              <h2>Nothing here</h2>
              <p>Nothing matches these choices.</p>
            </div>
          ) : view === 'posters' ? (
            <PosterWall shows={shown} covers={covers} />
          ) : view === 'list' ? (
            <ShowList shows={shown} covers={covers} label="Films and series" />
          ) : (
            <YearsView shows={shown} covers={covers} />
          )}
        </>
      )}
      <div class="button-row media-links">
        {shows.some((s) => s.watches.length) && (
          <a class="btn" href="#/watching">
            Your watching
          </a>
        )}
        <a class="btn" href="#/media-import">
          Bring in from Netflix or Letterboxd
        </a>
      </div>
    </div>
  );
}

function Choice({ label, all, value, options, onPick, name = (o) => o }: { label: string; all: string; value: string | null; options: string[]; onPick: (v: string) => void; name?: (o: string) => string }) {
  if (!options.length && !value) return null;
  return (
    <label class="tool-select">
      <span class="label">{label}</span>
      <select class="field" value={value ?? ''} onChange={(e) => onPick((e.target as HTMLSelectElement).value)}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {name(o)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** By year watched: a heading per year, newest first. */
function YearsView({ shows, covers }: { shows: ShowItem[]; covers: Map<string, CoverItem> | undefined }) {
  const years = byYearWatched(shows);
  if (!years.length)
    return (
      <div class="card empty">
        <h2>Nothing watched yet</h2>
        <p>Titles show here by the year you watched them, once they have a watch.</p>
      </div>
    );
  return (
    <div class="years-view">
      {years.map((y) => (
        <section key={y.year ?? 'none'}>
          <h2 class="year-heading">
            {y.year ?? 'Date not known'} <span class="chip-count">{y.shows.length}</span>
          </h2>
          <ShowList shows={y.shows} covers={covers} label={y.year ? `Watched in ${y.year}` : 'Watched, date not known'} />
        </section>
      ))}
    </div>
  );
}

export function ShowList({ shows, covers, label, answers = false }: { shows: ShowItem[]; covers: Map<string, CoverItem> | undefined; label: string; answers?: boolean }) {
  return (
    <ul class="book-list card show-list" aria-label={label}>
      {shows.map((s) => (
        <li key={s.id}>
          <a href={`#/show/${encodeURIComponent(s.id)}`}>
            <Poster show={s} cover={covers?.get(s.id)} />
            <span class="book-line">
              <span class="book-line-title">{s.title.trim() || 'Untitled'}</span>
              <span class="caption">{answers ? showLine(s) : [showLine(s), s.format === 'series' && s.state !== 'watched' ? upTo(s) : null, s.recommendedBy && `from ${s.recommendedBy}`].filter(Boolean).join(' · ')}</span>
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
function SeenIt({ shows, covers }: { shows: ShowItem[]; covers: Map<string, CoverItem> | undefined }) {
  const store = useStore();
  const [q, setQ] = useState(() => sessionStorage.getItem('commonplace.seen') ?? '');
  const [format, setFormat] = useState<ShowFormat>('film');
  const [added, setAdded] = useState('');
  const [busy, setBusy] = useState('');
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
  const tmdb = useTmdb(exact || added ? '' : q);
  const known = new Set(shows.filter((s) => s.tmdb).map((s) => `${s.tmdb!.type}:${s.tmdb!.id}`));

  const draftOf = (title: string, f: ShowFormat, state: WatchState) => {
    const draft = newShow(title, f, state);
    if (state === 'watched') draft.watches = [newWatch(null)]; // seen it before, date not known
    return draft;
  };
  /** Added as typed: looked up later only if there was no connection to look now. */
  const addTyped = async (state: WatchState) => {
    const made = await store.create('show', { ...draftOf(q, format, state), lookup: tmdbKey() && tmdb.status === 'offline' ? 'pending' : null });
    setAdded(made.id);
  };
  const addFound = async (f: TmdbFound, state: WatchState) => {
    setBusy(f.key);
    const made = await store.create('show', { ...draftOf(f.title, f.format, state), year: f.year, tmdb: { id: f.id, type: f.type } });
    setAdded(made.id);
    await fillShow(store, made.id, f).catch(() => store.update<'show'>(made.id, { lookup: 'pending' }));
    setBusy('');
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
          {hits.length > 0 && <ShowList shows={hits} covers={covers} label="In your list" answers />}
          {!exact && !added && (
            <div class="not-in-list">
              <p class="seen-answer">{hits.length ? `“${q.trim()}” itself isn't in your list.` : 'Not in your list.'}</p>
              <TmdbResults
                state={tmdb}
                actions={(f) =>
                  known.has(f.key) ? (
                    <span class="caption">In your list</span>
                  ) : (
                    <>
                      <button class="btn btn-small btn-primary" type="button" disabled={!!busy} onClick={() => void addFound(f, 'want')}>
                        Want to watch
                      </button>
                      <button class="btn btn-small" type="button" disabled={!!busy} onClick={() => void addFound(f, 'watched')}>
                        Seen it
                      </button>
                    </>
                  )
                }
              />
              <div class="add-row">
                {tmdb.status === 'done' && <span class="caption">Or add it as typed:</span>}
                <div class="segmented" role="group" aria-label="Film or series">
                  {(['film', 'series'] as const).map((f) => (
                    <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}>
                      {formatLabel(f)}
                    </button>
                  ))}
                </div>
                <button class={`btn${tmdb.status === 'done' && tmdb.found.length ? '' : ' btn-primary'}`} type="button" onClick={() => void addTyped('want')}>
                  + Want to watch
                </button>
                <button class="btn" type="button" onClick={() => void addTyped('watched')}>
                  + Seen it
                </button>
              </div>
            </div>
          )}
          {added && (
            <p class="caption" role="status">
              {busy ? 'Adding its poster and details…' : 'Added.'}{' '}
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
