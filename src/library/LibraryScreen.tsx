// The Library: every book as a list or as covers, filtered by state, category,
// author and rating, and a quick way to add one.

import { useState } from 'preact/hooks';
import { dayKey, type BookItem, type CoverItem, type ReadingState } from '../db/model';
import { useLive, useStore } from '../app/context';
import { go, type Route } from '../app/router';
import { BookPage } from './BookPage';
import { ScanScreen } from './ScanScreen';
import { ImportScreen } from './ImportScreen';
import { ReadingScreen } from './ReadingScreen';
import { changeState, authorsIn, categoriesIn, filterBooks, newBook, NO_FILTER, parseAuthors, plainCover, sortBooks, SORTS, stateLabel, STATES, type BookFilter, type BookSort } from './library';
import { Stars } from './Stars';
import { Shelves } from './ShelvesView';
import { ARRANGES, type Arrange } from './shelves';
import { BookCover, Results, useLookup } from './Lookup';
import { coverFrom, fieldsFrom } from './fill';
import type { Found } from './openlibrary';

const PREFS_KEY = 'commonplace.library';

interface Prefs {
  filter: BookFilter;
  sort: BookSort;
  view: 'list' | 'covers' | 'shelves';
  arrange: Arrange;
  decorations: boolean;
}

function loadPrefs(): Prefs {
  const fallback: Prefs = { filter: NO_FILTER, sort: 'title', view: 'covers', arrange: 'state', decorations: true };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    return saved ? { ...fallback, ...saved, filter: { ...NO_FILTER, ...saved.filter } } : fallback;
  } catch {
    return fallback;
  }
}

export function LibraryScreen({ route }: { route: Extract<Route, { name: 'library' | 'book' | 'scan' | 'import' | 'reading' }> }) {
  if (route.name === 'book') return <BookPage id={route.id} />;
  if (route.name === 'scan') return <ScanScreen key={route.today ? 'today' : 'pile'} today={!!route.today} />;
  if (route.name === 'import') return <ImportScreen />;
  if (route.name === 'reading') return <ReadingScreen />;
  return <Library />;
}

function Library() {
  const books = useLive((s) => s.all('book'), []);
  const covers = useLive(async (s) => new Map((await s.all('cover')).map((c) => [c.book, c] as [string, CoverItem])), []);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [adding, setAdding] = useState(false);
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((prev) => {
      const next = { ...prev, ...p, filter: { ...prev.filter, ...p.filter } };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });

  if (!books) return null;
  const { filter, sort, view, arrange, decorations } = prefs;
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
          <div class="button-row head-buttons">
            <a class="btn" href="#/reading">
              Your reading
            </a>
            <a class="btn" href="#/scan">
              Scan barcodes
            </a>
            <button class="btn btn-primary" onClick={() => setAdding(true)}>
              + Add a book
            </button>
          </div>
        )}
      </header>

      {adding && <AddBook onDone={() => setAdding(false)} />}

      {!books.length ? (
        !adding && <div class="card empty">
          <h2>No books yet</h2>
          <p>Add the books you're reading, want to read or have read, with your own categories, stars and notes. Search for a book to add it with its cover, or type it in yourself. Or scan the barcodes on the back to add a pile at once.</p>
          <div class="button-row">
            <a class="btn" href="#/import">
              Bring books from Notion
            </a>
          </div>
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
            {view === 'shelves' ? (
              <label class="tool-select">
                <span class="label">Arrange by</span>
                <select class="field" value={arrange} onChange={(e) => setPrefs({ arrange: (e.target as HTMLSelectElement).value as Arrange })}>
                  {ARRANGES.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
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
            )}
            <div class="segmented" role="group" aria-label="Show as">
              <button type="button" aria-pressed={view === 'shelves'} onClick={() => setPrefs({ view: 'shelves' })}>
                Shelves
              </button>
              <button type="button" aria-pressed={view === 'covers'} onClick={() => setPrefs({ view: 'covers' })}>
                Covers
              </button>
              <button type="button" aria-pressed={view === 'list'} onClick={() => setPrefs({ view: 'list' })}>
                List
              </button>
            </div>
            {view === 'shelves' && (
              <label class="check-row">
                <input type="checkbox" checked={decorations} onChange={(e) => setPrefs({ decorations: (e.target as HTMLInputElement).checked })} />
                <span>Decorations</span>
              </label>
            )}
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
          ) : view === 'shelves' ? (
            <Shelves books={shown} covers={covers ?? null} arrange={arrange} decorations={decorations} />
          ) : view === 'covers' ? (
            <ul class="cover-grid" aria-label="Books">
              {shown.map((b) => (
                <li key={b.id}>
                  <a class="book-tile" href={`#/book/${encodeURIComponent(b.id)}`}>
                    <BookCover book={b} cover={covers?.get(b.id)} />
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
                    <BookCover book={b} cover={covers?.get(b.id)} small />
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
          <p class="caption library-foot">
            Keeping books in Notion too? <a href="#/import">Bring them across</a>.
          </p>
        </>
      )}
    </div>
  );
}

/** A book's cover when it has no picture: its colour, title and author. */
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
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const [title, setTitle] = useState('');
  const [authors, setAuthors] = useState('');
  const [state, setState] = useState<ReadingState>('tbr');
  const [busy, setBusy] = useState<string | null>(null);
  const search = useLookup(typing ? '' : query);

  const dates = () => changeState({ started: null, finished: null }, state === 'reading' ? 'reading' : 'tbr', dayKey());

  const pick = async (f: Found) => {
    setBusy(f.key);
    const blank = newBook('', []);
    const b = await store.create('book', { ...blank, ...fieldsFrom(blank, f), ...dates(), state, lookup: null });
    void coverFrom(store, b.id, f).catch(() => false); // the cover follows a moment later
    onDone();
    go({ name: 'book', id: b.id });
  };

  const where = (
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
  );

  if (!typing) {
    return (
      <form class="card nb-form" onSubmit={(e) => e.preventDefault()}>
        <h2>Add a book</h2>
        <label class="choice">
          <span class="label">Find it</span>
          <input class="field" type="search" value={query} autofocus placeholder="Title, author or ISBN" enterKeyHint="search" onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        </label>
        {where}
        <Results state={search} onPick={(f) => void pick(f)} busy={busy} />
        <div class="button-row">
          <button
            class="btn"
            type="button"
            onClick={() => {
              const q = query.trim();
              if (q && !/^[\d\s-]+[xX]?$/.test(q)) setTitle(q); // carry the words over, not an ISBN
              setTyping(true);
            }}
          >
            Type it in myself
          </button>
          <button class="btn" type="button" onClick={onDone}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      class="card nb-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const offline = !navigator.onLine || search.status === 'offline';
        const b = await store.create('book', { ...newBook(title, parseAuthors(authors)), ...dates(), state, lookup: offline ? 'pending' : null });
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
      {where}
      <p class="caption">
        Everything else (categories, stars, dates, notes) goes on the book's page.
        {!navigator.onLine && ' You’re offline, so its details and cover are looked up when you’re back online.'}
      </p>
      <div class="button-row">
        <button class="btn btn-primary" type="submit">
          Add book
        </button>
        <button class="btn" type="button" onClick={() => setTyping(false)}>
          Search instead
        </button>
        <button class="btn" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
