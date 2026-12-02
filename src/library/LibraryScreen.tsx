// The Library: every book as a list or as covers, filtered by state, category,
// author and rating, and a quick way to add one.

import { useState } from 'preact/hooks';
import { dayKey, type BookItem, type ReadingState } from '../db/model';
import { useLive, useStore } from '../app/context';
import { go, type Route } from '../app/router';
import { BookPage } from './BookPage';
import { changeState, authorsIn, categoriesIn, filterBooks, newBook, NO_FILTER, parseAuthors, plainCover, sortBooks, SORTS, stateLabel, STATES, type BookFilter, type BookSort } from './library';
import { Stars } from './Stars';

const PREFS_KEY = 'commonplace.library';

interface Prefs {
  filter: BookFilter;
  sort: BookSort;
  view: 'list' | 'covers';
}

function loadPrefs(): Prefs {
  const fallback: Prefs = { filter: NO_FILTER, sort: 'title', view: 'covers' };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    return saved ? { ...fallback, ...saved, filter: { ...NO_FILTER, ...saved.filter } } : fallback;
  } catch {
    return fallback;
  }
}

export function LibraryScreen({ route }: { route: Extract<Route, { name: 'library' | 'book' }> }) {
  if (route.name === 'book') return <BookPage id={route.id} />;
  return <Library />;
}

function Library() {
  const books = useLive((s) => s.all('book'), []);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [adding, setAdding] = useState(false);
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((prev) => {
      const next = { ...prev, ...p, filter: { ...prev.filter, ...p.filter } };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });

  if (!books) return null;
  const { filter, sort, view } = prefs;
  const shown = sortBooks(filterBooks(books, filter), sort);
  const categories = categoriesIn(books);
  const authors = authorsIn(books);
  const count = (s: ReadingState) => books.filter((b) => b.state === s).length;
  const filtered = filter.category || filter.author || filter.minRating !== null;

  return (
    <div class="page-wrap library-wrap">
      <header class="screen-head day-head">
        <h1>Library</h1>
        {!adding && (
          <button class="btn btn-primary" onClick={() => setAdding(true)}>
            + Add a book
          </button>
        )}
      </header>

      {adding && <AddBook onDone={() => setAdding(false)} />}

      {!books.length ? (
        !adding && <div class="card empty">
          <h2>No books yet</h2>
          <p>Add the books you're reading, want to read or have read, with your own categories, stars and notes. Looking books up and scanning barcodes come next.</p>
        </div>
      ) : (
        <>
          <div class="chip-row state-chips" role="group" aria-label="Reading state">
            <button type="button" class="chip" aria-pressed={filter.state === 'all'} onClick={() => setPrefs({ filter: { ...filter, state: 'all' } })}>
              All <span class="chip-count">{books.length}</span>
            </button>
            {STATES.map((s) => (
              <button key={s.key} type="button" class="chip" aria-pressed={filter.state === s.key} onClick={() => setPrefs({ filter: { ...filter, state: s.key } })}>
                {s.label} <span class="chip-count">{count(s.key)}</span>
              </button>
            ))}
          </div>

          <div class="library-tools">
            <label class="tool-select">
              <span class="label">Category</span>
              <select class="field" value={filter.category ?? ''} onChange={(e) => setPrefs({ filter: { ...filter, category: (e.target as HTMLSelectElement).value || null } })}>
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </select>
            </label>
            <label class="tool-select">
              <span class="label">Author</span>
              <select class="field" value={filter.author ?? ''} onChange={(e) => setPrefs({ filter: { ...filter, author: (e.target as HTMLSelectElement).value || null } })}>
                <option value="">All authors</option>
                {authors.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label class="tool-select">
              <span class="label">Rating</span>
              <select class="field" value={filter.minRating ?? ''} onChange={(e) => setPrefs({ filter: { ...filter, minRating: (e.target as HTMLSelectElement).value ? Number((e.target as HTMLSelectElement).value) : null } })}>
                <option value="">Any</option>
                {[5, 4, 3, 2, 1].map((r) => (
                  <option key={r} value={r}>
                    {r === 5 ? '5 stars' : `${r} stars or more`}
                  </option>
                ))}
              </select>
            </label>
            <label class="tool-select">
              <span class="label">Sort by</span>
              <select class="field" value={sort} onChange={(e) => setPrefs({ sort: (e.target as HTMLSelectElement).value as BookSort })}>
                {SORTS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <div class="segmented" role="group" aria-label="Show as">
              <button type="button" aria-pressed={view === 'covers'} onClick={() => setPrefs({ view: 'covers' })}>
                Covers
              </button>
              <button type="button" aria-pressed={view === 'list'} onClick={() => setPrefs({ view: 'list' })}>
                List
              </button>
            </div>
          </div>

          {!shown.length ? (
            <div class="card empty">
              <h2>No books here</h2>
              <p>
                Nothing matches {filter.state !== 'all' ? `“${stateLabel(filter.state)}”` : 'these choices'}
                {filtered ? ' with these filters' : ''}.
              </p>
              {filtered && (
                <div class="button-row">
                  <button class="btn" onClick={() => setPrefs({ filter: { ...NO_FILTER, state: filter.state } })}>
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          ) : view === 'covers' ? (
            <ul class="cover-grid" aria-label="Books">
              {shown.map((b) => (
                <li key={b.id}>
                  <a class="book-tile" href={`#/book/${encodeURIComponent(b.id)}`}>
                    <PlainCover book={b} />
                    <span class="book-tile-title">{b.title.trim() || 'Untitled'}</span>
                    <span class="caption">{b.authors.join(', ') || 'Author not set'}</span>
                    <Stars rating={b.rating} size={14} />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <ul class="book-list card" aria-label="Books">
              {shown.map((b) => (
                <li key={b.id}>
                  <a href={`#/book/${encodeURIComponent(b.id)}`}>
                    <PlainCover book={b} small />
                    <span class="book-line">
                      <span class="book-line-title">{b.title.trim() || 'Untitled'}</span>
                      <span class="caption">{[b.authors.join(', '), b.year].filter(Boolean).join(' · ') || 'Author not set'}</span>
                    </span>
                    <span class="book-line-end">
                      <span class="state-tag">{stateLabel(b.state)}</span>
                      <Stars rating={b.rating} size={14} />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** A book's cover until a real one is added (3b): its colour, title and author. */
export function PlainCover({ book, small = false }: { book: BookItem; small?: boolean }) {
  return (
    <span class={`plain-cover${small ? ' small' : ''}`} style={{ '--c': `var(--cover-${plainCover(book.id)})` }} aria-hidden="true">
      {!small && (
        <>
          <span class="plain-cover-title">{book.title.trim() || 'Untitled'}</span>
          <span class="plain-cover-author">{book.authors[0] ?? ''}</span>
        </>
      )}
    </span>
  );
}

function AddBook({ onDone }: { onDone: () => void }) {
  const store = useStore();
  const [title, setTitle] = useState('');
  const [authors, setAuthors] = useState('');
  const [state, setState] = useState<ReadingState>('tbr');
  return (
    <form
      class="card nb-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const b = await store.create('book', { ...newBook(title, parseAuthors(authors)), ...changeState({ started: null, finished: null }, state === 'reading' ? 'reading' : 'tbr', dayKey()), state });
        onDone();
        go({ name: 'book', id: b.id });
      }}
    >
      <h2>Add a book</h2>
      <label class="choice">
        <span class="label">Title</span>
        <input class="field" value={title} required autofocus placeholder="The Owl Service" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
      </label>
      <label class="choice">
        <span class="label">Author</span>
        <input class="field" value={authors} placeholder="Alan Garner (commas for more than one)" onInput={(e) => setAuthors((e.target as HTMLInputElement).value)} />
      </label>
      <label class="choice">
        <span class="label">Where it goes</span>
        <select class="field" value={state} onChange={(e) => setState((e.target as HTMLSelectElement).value as ReadingState)}>
          {STATES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <p class="caption">Everything else (categories, stars, dates, notes) goes on the book's page.</p>
      <div class="button-row">
        <button class="btn btn-primary" type="submit">
          Add book
        </button>
        <button class="btn" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
