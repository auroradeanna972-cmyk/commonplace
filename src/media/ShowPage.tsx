// One film or series: where it is in your watching, your stars, how it made you
// feel, who recommended it, every time you watched it, your comments, and what mentions it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, setSection } from '../app/router';
import { dayKey, type CoverItem, type ShowItem, type Watch, type WatchState } from '../db/model';
import { cleanRating } from '../library/library';
import { StarPicker } from '../library/Stars';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { MentionedIn, openRef } from '../pages/PageBody';
import { PutOnBoard } from '../boards/PutOnBoard';
import { OnTheMap } from '../map/OnTheMap';
import { createTopic, TopicChips, TopicPicker } from '../topics/TopicPicker';
import { titleEntry } from '../pages/titles';
import { newBook } from '../library/library';
import { changeWatchState, cleanFeeling, FEELINGS, FORMATS, newWatch, ownFeelings, placesIn, recommendersIn, sortWatches, timesWord, WATCH_STATES, dayShort, wholeWatches } from './media';
import { coverId, pictureIn, saveCover } from '../library/covers';
import { fillShow, refreshShow } from './fill';
import { availabilityLines, tmdbKey } from './tmdb';
import { Poster, TmdbResults, useTmdb } from './TmdbResults';
import { SeasonsCard } from './SeasonsCard';

export function ShowPage({ id }: { id: string }) {
  const data = useLive(async (s) => ({ show: await s.get<'show'>(id), all: await s.all('show'), cover: await s.get<'cover'>(coverId(id)) }), [id]);
  useEffect(() => {
    setSection('media');
    return () => setSection(null);
  }, []);
  if (!data) return null;
  const { show } = data;
  if (!show || show.kind !== 'show' || show.deleted) {
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{show?.deleted ? 'This was deleted' : 'Not found'}</h2>
          <p>
            <a href="#/media">Back to Media</a>
          </p>
        </div>
      </div>
    );
  }
  return <ShowView key={id} show={show} all={data.all} cover={data.cover ?? null} />;
}

function ShowView({ show, all, cover }: { show: ShowItem; all: ShowItem[]; cover: CoverItem | null }) {
  const store = useStore();
  const [title, setTitle] = useState(show.title);
  const [year, setYear] = useState(show.year ? String(show.year) : '');
  const [by, setBy] = useState(show.recommendedBy);
  const [feeling, setFeeling] = useState('');
  const [confirming, setConfirming] = useState(false);
  const pending = useRef<Partial<ShowItem>>({});
  const timer = useRef<number | undefined>(undefined);

  const flush = async () => {
    window.clearTimeout(timer.current);
    const fields = pending.current;
    pending.current = {};
    if (Object.keys(fields).length) await store.update<'show'>(show.id, fields);
  };
  const queue = (fields: Partial<ShowItem>) => {
    pending.current = { ...pending.current, ...fields };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 400);
  };
  const save = (fields: Partial<ShowItem>) => {
    pending.current = { ...pending.current, ...fields };
    void flush();
  };
  useEffect(() => () => void flush(), []);
  // Series looked up before seasons came in: bring them in once.
  useEffect(() => {
    if (show.format === 'series' && show.tmdb?.type === 'tv' && !show.seasonList && tmdbKey() && navigator.onLine) void refreshShow(store, show).catch(() => undefined);
  }, [show.id]);

  const toggleFeeling = (f: string) => save({ feelings: show.feelings.includes(f) ? show.feelings.filter((x) => x !== f) : [...show.feelings, f] });
  const addFeeling = (raw: string) => {
    const f = cleanFeeling(raw);
    setFeeling('');
    if (f && !show.feelings.includes(f)) save({ feelings: [...show.feelings, f] });
  };
  const offered = [...FEELINGS, ...ownFeelings(all).filter((f) => !FEELINGS.includes(f))];
  const shownFeelings = [...offered.filter((f) => FEELINGS.includes(f) || show.feelings.includes(f)), ...show.feelings.filter((f) => !offered.includes(f))];

  const setWatch = (w: Watch, fields: Partial<Watch>) => save({ watches: show.watches.map((x) => (x.id === w.id ? { ...x, ...fields } : x)) });
  const places = placesIn(all);
  const whole = wholeWatches(show);
  const episodes = show.watches.filter((w) => w.episode != null && w.day).sort((a, b) => a.day!.localeCompare(b.day!));

  return (
    <div class="page-wrap book-wrap">
      <p class="label">
        <a class="back-link" href="#/media">
          ‹ Media
        </a>
      </p>

      <header class="book-head show-head">
        <PosterBox show={show} cover={cover} />
        <div class="book-head-text">
          <input
            class="title-input"
            value={title}
            placeholder="Title"
            aria-label="Title"
            onInput={(e) => {
              const t = (e.target as HTMLInputElement).value;
              setTitle(t);
              queue({ title: t });
            }}
          />
          <div class="chip-row">
            <div class="segmented" role="group" aria-label="Film or series">
              {FORMATS.map((f) => (
                <button key={f.key} type="button" aria-pressed={show.format === f.key} onClick={() => save({ format: f.key })}>
                  {f.label}
                </button>
              ))}
            </div>
            <input
              class="field short-field"
              inputMode="numeric"
              value={year}
              placeholder="Year"
              aria-label="Year it came out"
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                setYear(v);
                const y = parseInt(v.replace(/\D/g, ''), 10);
                queue({ year: y >= 1880 && y <= 2999 ? y : null });
              }}
            />
          </div>
          <label class="choice">
            <span class="label">Where it is</span>
            <select class="field" value={show.state} onChange={(e) => save(changeWatchState(show, (e.target as HTMLSelectElement).value as WatchState, dayKey()))}>
              {WATCH_STATES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <StarPicker rating={show.rating} onChange={(r) => save({ rating: cleanRating(r) })} />
        </div>
      </header>

      <LookupBox
        show={show}
        before={flush}
        onFilled={(sh) => {
          setTitle(sh.title);
          setYear(sh.year ? String(sh.year) : '');
        }}
      />

      <Details show={show} />

      {show.format === 'series' && <SeasonsCard show={show} save={save} />}

      <section class="card topic-facts book-facts">
        <div class="fact-row feelings-row">
          <span class="label">How you felt</span>
          <div class="chip-row" role="group" aria-label="How you felt">
            {shownFeelings.map((f) => (
              <button key={f} type="button" class="chip" aria-pressed={show.feelings.includes(f)} onClick={() => toggleFeeling(f)}>
                {f}
              </button>
            ))}
            <form
              class="alias-form"
              onSubmit={(e) => {
                e.preventDefault();
                addFeeling(feeling);
              }}
            >
              <input class="picker-input" list="own-feelings" value={feeling} placeholder="Your own words" aria-label="Add a feeling in your own words" onInput={(e) => setFeeling((e.target as HTMLInputElement).value)} onBlur={() => feeling.trim() && addFeeling(feeling)} />
              <datalist id="own-feelings">
                {offered
                  .filter((f) => !shownFeelings.includes(f))
                  .map((f) => (
                    <option key={f} value={f} />
                  ))}
              </datalist>
            </form>
          </div>
        </div>
        <div class="fact-row">
          <span class="label">Topics</span>
          <div class="chip-row">
            <TopicChips ids={show.topics ?? []} onRemove={(t) => save({ topics: (show.topics ?? []).filter((x) => x !== t) })} removeLabel="Remove topic" />
            <TopicPicker label="+ Topic" exclude={show.topics ?? []} onPick={(t) => save({ topics: [...(show.topics ?? []), t] })} create={(t) => createTopic(store, t)} />
          </div>
        </div>
        <div class="fact-row">
          <span class="label">Adapted from</span>
          <div class="chip-row">
            {show.book && titleEntry(show.book) && !titleEntry(show.book)!.deleted ? (
              <span class="topic-chip">
                <a href={`#/book/${encodeURIComponent(show.book)}`}>{titleEntry(show.book)!.title}</a>
                <button type="button" aria-label={`Unlink ${titleEntry(show.book)!.title}`} onClick={() => save({ book: null })}>
                  ×
                </button>
              </span>
            ) : (
              <TopicPicker kind="book" label="+ Book from your Library" exclude={[]} onPick={(b) => save({ book: b })} create={async (t) => (await store.create('book', newBook(t, [], 'wish'))).id} />
            )}
          </div>
        </div>
        <div class="fact-row">
          <span class="label">Recommended by</span>
          <input
            class="field"
            list="recommenders"
            value={by}
            placeholder="A friend, a podcast… (optional)"
            aria-label="Recommended by"
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              setBy(v);
              queue({ recommendedBy: v.trim() });
            }}
          />
          <datalist id="recommenders">
            {recommendersIn(all).map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </div>
      </section>

      <section class="card watches-card">
        <div class="card-head">
          <h2>{whole.length > 1 ? `Watched ${timesWord(whole.length)}` : 'When you watched it'}</h2>
          <button class="btn btn-add" type="button" onClick={() => save({ watches: [newWatch(dayKey()), ...show.watches], ...(show.state === 'want' ? { state: 'watched' as const } : {}) })}>
            + {whole.length ? 'Add a rewatch' : 'Add a watch'}
          </button>
        </div>
        {episodes.length > 0 && (
          <p class="caption">
            {episodes.length === 1 ? '1 episode watch' : `${episodes.length} episode watches`} brought in, from {dayShort(episodes[0].day!)} to {dayShort(episodes[episodes.length - 1].day!)}. Your seasons above show how far you got.
          </p>
        )}
        {!show.watches.length && <p class="caption">Add each time you watch it: the date, where and who with. Rewatches are kept too.</p>}
        <datalist id="watch-places">
          {places.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <ul class="watch-list">
          {sortWatches(whole).map((w) => (
            <li key={w.id} class="watch-row">
              <input class="field date-field" type="date" value={w.day ?? ''} max={dayKey()} aria-label="Date watched" onChange={(e) => setWatch(w, { day: (e.target as HTMLInputElement).value || null })} />
              <WatchText value={w.where} label="Where" placeholder="Where (cinema, Netflix…)" list="watch-places" onSave={(v) => setWatch(w, { where: v })} />
              <WatchText value={w.with} label="Who with" placeholder="Who with (optional)" onSave={(v) => setWatch(w, { with: v })} />
              <button type="button" class="btn btn-small" aria-label="Remove this watch" onClick={() => save({ watches: show.watches.filter((x) => x.id !== w.id) })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      </section>

      <article class="sheet">
        <h2 class="sheet-heading">Your comments</h2>
        <PageEditor
          doc={show.doc}
          label="Your comments"
          placeholder="What you thought, what stayed with you. Type [[ to link a page, # for a topic, @ for a book or a film."
          onChange={(c: EditorChange) => queue({ doc: c.doc, text: c.text, links: c.links })}
          createPage={async (t) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id}
          createTopic={(t) => createTopic(store, t)}
          open={(target) => {
            void flush();
            openRef(target);
          }}
        />
      </article>

      <MentionedIn id={show.id} />
      <PutOnBoard id={show.id} kind="show" />
      <OnTheMap id={show.id} />

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete “{show.title.trim() || 'Untitled'}” with your comments and watches? Links to it will show as deleted.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await store.remove(show.id);
                await store.remove(coverId(show.id));
                go({ name: 'media' });
              }}
            >
              Delete
            </button>
            <button class="btn" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button class="btn" onClick={() => setConfirming(true)}>
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

/** A text box that saves when you leave it (so typing doesn't jump the list about). */
function WatchText({ value, label, placeholder, list, onSave }: { value: string; label: string; placeholder: string; list?: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      class="field"
      value={v}
      list={list}
      placeholder={placeholder}
      aria-label={label}
      onInput={(e) => setV((e.target as HTMLInputElement).value)}
      onBlur={() => v.trim() !== value && onSave(v.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** What TMDB knows: genres, length, seasons, cast, and where to watch in the UK. */
function Details({ show }: { show: ShowItem }) {
  const store = useStore();
  const [note, setNote] = useState('');
  if (!show.tmdb && !show.genres?.length) return null;
  const lines = show.available ? availabilityLines(show.available) : [];
  const length = show.runtime ? (show.format === 'series' ? `About ${show.runtime} min an episode` : show.runtime >= 60 ? `${Math.floor(show.runtime / 60)} h ${show.runtime % 60} min` : `${show.runtime} min`) : '';
  return (
    <section class="card topic-facts book-facts show-details">
      {!!show.genres?.length && (
        <div class="fact-row">
          <span class="label">Genre</span>
          <span>{show.genres.join(', ')}</span>
        </div>
      )}
      {(length || show.seasons) && (
        <div class="fact-row">
          <span class="label">{show.format === 'series' ? 'Length' : 'Runtime'}</span>
          <span>{[show.seasons ? `${show.seasons} ${show.seasons === 1 ? 'season' : 'seasons'}` : '', length].filter(Boolean).join(' · ')}</span>
        </div>
      )}
      {!!show.cast?.length && (
        <div class="fact-row">
          <span class="label">Cast</span>
          <span>{show.cast.join(', ')}</span>
        </div>
      )}
      {show.available && (
        <div class="fact-row watch-where">
          <span class="label">Where to watch (UK)</span>
          <div>
            {lines.length ? lines.map((l) => <p key={l}>{l}</p>) : <p>Not on any UK service TMDB knows of.</p>}
            <p class="caption">
              Checked {dayShort(show.available.checked)} · from JustWatch, via TMDB
              {show.available.link && (
                <>
                  {' · '}
                  <a href={show.available.link} target="_blank" rel="noopener noreferrer">
                    More
                  </a>
                </>
              )}
            </p>
            {show.tmdb && (
              <div class="button-row">
                <button
                  type="button"
                  class="btn btn-small"
                  onClick={async () => {
                    setNote('Checking…');
                    try {
                      await refreshShow(store, show);
                      setNote('');
                    } catch {
                      setNote("Couldn't check just now.");
                    }
                  }}
                >
                  Check again
                </button>
                {note && (
                  <span class="caption" role="status">
                    {note}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** The poster, with your own picture from a file, a paste or a drop. */
function PosterBox({ show, cover }: { show: ShowItem; cover: CoverItem | null }) {
  const store = useStore();
  const [note, setNote] = useState('');
  const [over, setOver] = useState(false);
  const has = !!cover && !cover.deleted && !!cover.data;
  const use = async (file: File | Blob | null) => {
    if (!file) return;
    setNote('Adding the picture…');
    try {
      await saveCover(store, show.id, file, 'own');
      setNote('');
    } catch {
      setNote("That picture couldn't be opened. Try a JPEG or PNG.");
    }
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const pic = pictureIn(e.clipboardData);
      if (!pic) return;
      e.preventDefault();
      void use(pic);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [show.id]);
  return (
    <div class="cover-box">
      <div
        class={`cover-drop${over ? ' over' : ''}`}
        onDragOver={(e) => {
          if (!e.dataTransfer?.types.includes('Files')) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void use(pictureIn(e.dataTransfer));
        }}
      >
        <Poster show={show} cover={cover} large />
      </div>
      <label class="btn btn-small cover-button">
        {has ? 'Change picture' : 'Add a picture'}
        <input
          type="file"
          accept="image/*"
          class="sr-only"
          onChange={(e) => {
            const input = e.target as HTMLInputElement;
            void use(input.files?.[0] ?? null);
            input.value = '';
          }}
        />
      </label>
      {has && (
        <button type="button" class="btn btn-small cover-button" onClick={() => void store.remove(coverId(show.id))}>
          Remove picture
        </button>
      )}
      <p class="caption cover-note" role="status">
        {note || (has && cover!.from === 'tmdb' ? 'Poster from TMDB' : '')}
      </p>
    </div>
  );
}

/** Looking it up on TMDB to fill in the poster and details. Your title and year are kept. */
function LookupBox({ show, before, onFilled }: { show: ShowItem; before: () => Promise<void>; onFilled: (s: ShowItem) => void }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');
  const state = useTmdb(open ? query : '');

  if (!open) {
    if (show.tmdb && !done && show.lookup !== 'pending') return null;
    return (
      <div class="lookup-row">
        {!show.tmdb && (
          <button
            type="button"
            class="btn btn-small"
            onClick={() => {
              setQuery(show.title.trim());
              setDone('');
              setOpen(true);
            }}
          >
            Look up poster and details
          </button>
        )}
        {show.lookup === 'pending' && tmdbKey() && <span class="caption">Waiting to look this up when you're back online.</span>}
        {done && (
          <span class="caption" role="status">
            {done}
          </span>
        )}
      </div>
    );
  }

  return (
    <section class="card nb-form lookup-box">
      <h2>Look up poster and details</h2>
      <label class="choice">
        <span class="label">Search TMDB</span>
        <input class="field" type="search" value={query} autofocus placeholder="Title" onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
      </label>
      <TmdbResults
        state={state}
        actions={(f) => (
          <button
            type="button"
            class="btn btn-small"
            disabled={!!busy}
            onClick={async () => {
              setBusy(f.key);
              await before();
              try {
                await fillShow(store, show.id, f);
                const after = await store.get<'show'>(show.id);
                if (after) onFilled(after);
                setDone('Filled in from TMDB.');
              } catch {
                setDone("TMDB didn't answer. Try again in a moment.");
              }
              setBusy('');
              setOpen(false);
            }}
          >
            {busy === f.key ? 'Adding…' : 'Use this'}
          </button>
        )}
      />
      <div class="button-row">
        <button class="btn" type="button" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </section>
  );
}
