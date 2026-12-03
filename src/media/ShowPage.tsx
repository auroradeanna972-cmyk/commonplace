// One film or series: where it is in your watching, your stars, how it made you
// feel, who recommended it, every time you watched it, your comments, and what mentions it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, setSection } from '../app/router';
import { dayKey, type ShowItem, type Watch, type WatchState } from '../db/model';
import { cleanRating } from '../library/library';
import { StarPicker } from '../library/Stars';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { MentionedIn, openRef } from '../pages/PageBody';
import { createTopic } from '../topics/TopicPicker';
import { changeWatchState, cleanFeeling, FEELINGS, FORMATS, newWatch, ownFeelings, placesIn, recommendersIn, sortWatches, timesWord, WATCH_STATES } from './media';
import { PlainPoster } from './MediaScreen';

export function ShowPage({ id }: { id: string }) {
  const data = useLive(async (s) => ({ show: await s.get<'show'>(id), all: await s.all('show') }), [id]);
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
  return <ShowView key={id} show={show} all={data.all} />;
}

function ShowView({ show, all }: { show: ShowItem; all: ShowItem[] }) {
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

  return (
    <div class="page-wrap book-wrap">
      <p class="label">
        <a class="back-link" href="#/media">
          ‹ Media
        </a>
      </p>

      <header class="book-head show-head">
        <PlainPoster show={show} />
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
          <h2>{show.watches.length > 1 ? `Watched ${timesWord(show.watches.length)}` : 'When you watched it'}</h2>
          <button class="btn btn-add" type="button" onClick={() => save({ watches: [newWatch(dayKey()), ...show.watches], ...(show.state === 'want' ? { state: 'watched' as const } : {}) })}>
            + {show.watches.length ? 'Add a rewatch' : 'Add a watch'}
          </button>
        </div>
        {!show.watches.length && <p class="caption">Add each time you watch it: the date, where and who with. Rewatches are kept too.</p>}
        <datalist id="watch-places">
          {places.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <ul class="watch-list">
          {sortWatches(show.watches).map((w) => (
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
          placeholder="What you thought, what stayed with you. Type [[ to link a page, # for a topic, @ for a book."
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

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete “{show.title.trim() || 'Untitled'}” with your comments and watches? Links to it will show as deleted.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await store.remove(show.id);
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
