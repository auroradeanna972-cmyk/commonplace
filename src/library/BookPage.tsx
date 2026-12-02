// One book: its details, where it is in your reading, your stars, your own
// categories, dates, your notes on it, and everything that mentions it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, setSection } from '../app/router';
import { dayKey, type BookItem, type ReadingState } from '../db/model';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { MentionedIn, openRef } from '../pages/PageBody';
import { createTopic } from '../topics/TopicPicker';
import { categoriesIn, changeState, cleanCategory, cleanIsbn, cleanRating, isbnOk, parseAuthors, STATES } from './library';
import { PlainCover } from './LibraryScreen';
import { StarPicker } from './Stars';

export function BookPage({ id }: { id: string }) {
  const data = useLive(async (s) => ({ book: await s.get<'book'>(id), all: await s.all('book') }), [id]);
  useEffect(() => {
    setSection('library');
    return () => setSection(null);
  }, []);
  if (!data) return null;
  const { book } = data;
  if (!book || book.kind !== 'book' || book.deleted) {
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{book?.deleted ? 'This book was deleted' : 'Book not found'}</h2>
          <p>
            <a href="#/library">Back to the Library</a>
          </p>
        </div>
      </div>
    );
  }
  return <BookView key={id} book={book} known={categoriesIn(data.all).map((c) => c.name)} />;
}

const num = (s: string): number | null => {
  const n = parseInt(s.replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function BookView({ book, known }: { book: BookItem; known: string[] }) {
  const store = useStore();
  const [title, setTitle] = useState(book.title);
  const [authors, setAuthors] = useState(book.authors.join(', '));
  const [isbn, setIsbn] = useState(book.isbn);
  const [pages, setPages] = useState(book.pages ? String(book.pages) : '');
  const [year, setYear] = useState(book.year ? String(book.year) : '');
  const [publisher, setPublisher] = useState(book.publisher);
  const [category, setCategory] = useState('');
  const [confirming, setConfirming] = useState(false);
  const pending = useRef<Partial<BookItem>>({});
  const timer = useRef<number | undefined>(undefined);

  const flush = async () => {
    window.clearTimeout(timer.current);
    const fields = pending.current;
    pending.current = {};
    if (Object.keys(fields).length) await store.update<'book'>(book.id, fields);
  };
  /** Typing is saved a moment after you stop; taps are saved at once. */
  const queue = (fields: Partial<BookItem>) => {
    pending.current = { ...pending.current, ...fields };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 400);
  };
  const save = (fields: Partial<BookItem>) => {
    pending.current = { ...pending.current, ...fields };
    void flush();
  };
  useEffect(() => () => void flush(), []);

  const addCategory = (raw: string) => {
    const c = cleanCategory(raw);
    setCategory('');
    if (!c) return;
    const same = known.find((k) => k.toLocaleLowerCase('en-GB') === c.toLocaleLowerCase('en-GB')) ?? c; // reuse how you spelt it before
    if (!book.categories.some((x) => x.toLocaleLowerCase('en-GB') === same.toLocaleLowerCase('en-GB'))) save({ categories: [...book.categories, same] });
  };

  const isbnWarning = isbn.trim() && (!cleanIsbn(isbn) ? 'An ISBN has 10 or 13 digits.' : !isbnOk(isbn) ? "That ISBN's last digit doesn't match the rest; worth a second look." : '');

  return (
    <div class="page-wrap book-wrap">
      <p class="label">
        <a class="back-link" href="#/library">
          ‹ Library
        </a>
      </p>

      <header class="book-head">
        <PlainCover book={{ ...book, title }} />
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
          <input
            class="author-input"
            value={authors}
            placeholder="Author (commas for more than one)"
            aria-label="Authors"
            onInput={(e) => {
              const a = (e.target as HTMLInputElement).value;
              setAuthors(a);
              queue({ authors: parseAuthors(a) });
            }}
          />
          <label class="choice">
            <span class="label">Where it is</span>
            <select class="field" value={book.state} onChange={(e) => save(changeState(book, (e.target as HTMLSelectElement).value as ReadingState, dayKey()))}>
              {STATES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <StarPicker rating={book.rating} onChange={(r) => save({ rating: cleanRating(r) })} />
        </div>
      </header>

      <section class="card topic-facts book-facts">
        <div class="fact-row">
          <span class="label">Categories</span>
          <div class="chip-row">
            {book.categories.map((c) => (
              <span class="topic-chip plain" key={c}>
                <span>{c}</span>
                <button type="button" aria-label={`Remove ${c}`} onClick={() => save({ categories: book.categories.filter((x) => x !== c) })}>
                  ×
                </button>
              </span>
            ))}
            <form
              class="alias-form"
              onSubmit={(e) => {
                e.preventDefault();
                addCategory(category);
              }}
            >
              <input class="picker-input" list="book-categories" value={category} placeholder="Add, e.g. Fantasy" aria-label="Add a category" onInput={(e) => setCategory((e.target as HTMLInputElement).value)} onBlur={() => category.trim() && addCategory(category)} />
              <datalist id="book-categories">
                {known
                  .filter((k) => !book.categories.includes(k))
                  .map((k) => (
                    <option key={k} value={k} />
                  ))}
              </datalist>
            </form>
          </div>
        </div>
        <div class="fact-row">
          <span class="label">Started</span>
          <DateField value={book.started} label="Date started" onChange={(d) => save({ started: d })} />
        </div>
        <div class="fact-row">
          <span class="label">Finished</span>
          <DateField value={book.finished} label="Date finished" onChange={(d) => save({ finished: d })} />
        </div>
        <div class="fact-row">
          <span class="label">ISBN</span>
          <div class="field-with-note">
            <input
              class="field"
              inputMode="numeric"
              value={isbn}
              placeholder="978…"
              aria-label="ISBN"
              aria-describedby="isbn-note"
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                setIsbn(v);
                queue({ isbn: cleanIsbn(v) || v.trim() });
              }}
            />
            {isbnWarning && (
              <span class="caption" id="isbn-note">
                {isbnWarning}
              </span>
            )}
          </div>
        </div>
        <div class="fact-row">
          <span class="label">Pages</span>
          <input
            class="field short-field"
            inputMode="numeric"
            value={pages}
            aria-label="Number of pages"
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              setPages(v);
              queue({ pages: num(v) });
            }}
          />
        </div>
        <div class="fact-row">
          <span class="label">Published</span>
          <div class="chip-row">
            <input
              class="field short-field"
              inputMode="numeric"
              value={year}
              placeholder="Year"
              aria-label="Year published"
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                setYear(v);
                const y = num(v);
                queue({ year: y && y >= 1000 && y <= 2999 ? y : null });
              }}
            />
            <input
              class="field"
              value={publisher}
              placeholder="Publisher"
              aria-label="Publisher"
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                setPublisher(v);
                queue({ publisher: v.trim() });
              }}
            />
          </div>
        </div>
      </section>

      <article class="sheet">
        <h2 class="sheet-heading">Your notes</h2>
        <PageEditor
          doc={book.doc}
          label="Your notes on this book"
          placeholder="What you thought, what stayed with you. Type [[ to link a page, # for a topic."
          onChange={(c: EditorChange) => queue({ doc: c.doc, text: c.text, links: c.links })}
          createPage={async (t) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id}
          createTopic={(t) => createTopic(store, t)}
          open={(target) => {
            void flush();
            openRef(target);
          }}
        />
      </article>

      <MentionedIn id={book.id} />

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete “{book.title.trim() || 'Untitled'}” and your notes on it? Links to it will show as deleted.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await store.remove(book.id);
                go({ name: 'library' });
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
            Delete book
          </button>
        )}
      </div>
    </div>
  );
}

function DateField({ value, label, onChange }: { value: string | null; label: string; onChange: (d: string | null) => void }) {
  return (
    <div class="chip-row">
      <input class="field short-field date-field" type="date" value={value ?? ''} max={dayKey()} aria-label={label} onChange={(e) => onChange((e.target as HTMLInputElement).value || null)} />
      {value && (
        <button type="button" class="btn btn-small" onClick={() => onChange(null)}>
          Clear
        </button>
      )}
    </div>
  );
}
