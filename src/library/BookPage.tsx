// One book: its details, where it is in your reading, your stars, your own
// categories, dates, your notes on it, and everything that mentions it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, setSection } from '../app/router';
import { dayKey, type BookItem, type CoverItem, type ReadingState } from '../db/model';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { MentionedIn, openRef } from '../pages/PageBody';
import { PutOnBoard } from '../boards/PutOnBoard';
import { OnTheMap } from '../map/OnTheMap';
import { ShowsCard, useLinkedShows } from '../media/ShowsCard';
import { createTopic } from '../topics/TopicPicker';
import { categoriesIn, changeState, cleanCategory, cleanIsbn, cleanRating, isbnOk, parseAuthors, STATES } from './library';
import { BookCover, Results, useLookup } from './Lookup';
import { coverId, pictureIn, saveCover } from './covers';
import { fillFrom } from './fill';
import { QuotesCard } from './QuotesCard';
import { NotionNotes } from './NotionNotes';
import { BookNotebooks } from './BookNotebooks';
import { StarPicker } from './Stars';
import { BookRecipes, useBookRecipes } from '../recipes/BookRecipes';

export function BookPage({ id }: { id: string }) {
  const data = useLive(async (s) => ({ book: await s.get<'book'>(id), all: await s.all('book'), cover: await s.get<'cover'>(coverId(id)) }), [id]);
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
  return <BookView key={id} book={book} cover={data.cover ?? null} known={categoriesIn(data.all).map((c) => c.name)} />;
}

const num = (s: string): number | null => {
  const n = parseInt(s.replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function BookView({ book, cover, known }: { book: BookItem; cover: CoverItem | null; known: string[] }) {
  const store = useStore();
  const [title, setTitle] = useState(book.title);
  const [authors, setAuthors] = useState(book.authors.join(', '));
  const [isbn, setIsbn] = useState(book.isbn);
  const [pages, setPages] = useState(book.pages ? String(book.pages) : '');
  const [year, setYear] = useState(book.year ? String(book.year) : '');
  const [publisher, setPublisher] = useState(book.publisher);
  const [series, setSeries] = useState(book.series ?? '');
  const [notes, setNotes] = useState<{ key: number; doc: unknown } | null>(null); // after notes come in from Notion
  const [category, setCategory] = useState('');
  const [confirming, setConfirming] = useState(false);
  const onScreen = useLinkedShows(book.id, 'book');
  const recipes = useBookRecipes(book.id);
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
        <CoverBox book={{ ...book, title }} cover={cover} />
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

      <LookupBox
        book={book}
        before={flush}
        onFilled={(b) => {
          setTitle(b.title);
          setAuthors(b.authors.join(', '));
          setIsbn(b.isbn);
          setPages(b.pages ? String(b.pages) : '');
          setYear(b.year ? String(b.year) : '');
          setPublisher(b.publisher);
        }}
      />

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
        <div class="fact-row">
          <span class="label">Series</span>
          <input
            class="field"
            value={series}
            placeholder="If it's part of one"
            aria-label="Series"
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              setSeries(v);
              queue({ series: v.trim() });
            }}
          />
        </div>
      </section>

      <article class="sheet">
        <h2 class="sheet-heading">Your notes</h2>
        <PageEditor
          key={notes?.key ?? 0}
          doc={notes ? notes.doc : book.doc}
          label="Your notes on this book"
          placeholder="What you thought, what stayed with you. Type [[ to link a page, # for a topic, @ for a book, a film or a quote."
          onChange={(c: EditorChange) => queue({ doc: c.doc, text: c.text, links: c.links })}
          createPage={async (t) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id}
          createTopic={(t) => createTopic(store, t)}
          open={(target) => {
            void flush();
            openRef(target);
          }}
        />
      </article>

      <NotionNotes book={book} before={flush} onDone={(doc) => setNotes({ key: (notes?.key ?? 0) + 1, doc })} />

      <QuotesCard bookId={book.id} />

      <BookNotebooks book={book} />

      <ShowsCard title="On screen" data={onScreen} />

      <BookRecipes recipes={recipes} />

      <MentionedIn id={book.id} hide={[...(onScreen?.shows.map((s) => s.id) ?? []), ...(recipes?.map((r) => r.id) ?? [])]} />
      <PutOnBoard id={book.id} kind="book" />
      <OnTheMap id={book.id} />

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete “{book.title.trim() || 'Untitled'}” with your notes and quotes from it? Links to it will show as deleted.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await store.remove(book.id);
                await store.remove(coverId(book.id));
                for (const q of await store.all('quote')) if (q.book === book.id) await store.remove(q.id);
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

/** The cover, with your own picture from a file, the camera, a paste or a drop. */
function CoverBox({ book, cover }: { book: BookItem; cover: CoverItem | null }) {
  const store = useStore();
  const [note, setNote] = useState('');
  const [over, setOver] = useState(false);
  const has = !!cover && !cover.deleted && !!cover.data;

  const use = async (file: File | Blob | null) => {
    if (!file) return;
    setNote('Adding the cover…');
    try {
      await saveCover(store, book.id, file, 'own');
      setNote('');
    } catch {
      setNote("That picture couldn't be opened. Try a JPEG or PNG.");
    }
  };

  // Pasting a picture anywhere on the page (but not into a text box) sets the cover.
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
  }, [book.id]);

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
        <BookCover book={book} cover={cover} />
      </div>
      <label class="btn btn-small cover-button">
        {has ? 'Change cover' : 'Add a cover'}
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
        <button type="button" class="btn btn-small cover-button" onClick={() => void store.remove(coverId(book.id))}>
          Remove cover
        </button>
      )}
      <p class="caption cover-note" role="status">
        {note || (has && cover!.from === 'openlibrary' ? 'Cover from Open Library' : '')}
      </p>
    </div>
  );
}

/** Looking the book up to fill in what's missing. Nothing you've typed is replaced. */
function LookupBox({ book, before, onFilled }: { book: BookItem; before: () => Promise<void>; onFilled: (b: BookItem) => void }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState('');
  const search = useLookup(open ? query : '');

  if (!open) {
    return (
      <div class="lookup-row">
        <button
          type="button"
          class="btn btn-small"
          onClick={() => {
            setQuery(book.isbn.trim() || [book.title.trim(), book.authors[0] ?? ''].join(' ').trim());
            setDone('');
            setOpen(true);
          }}
        >
          Look up details
        </button>
        {book.lookup === 'pending' && <span class="caption">Waiting to look this up when you're back online.</span>}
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
      <h2>Look up details</h2>
      <label class="choice">
        <span class="label">Search Open Library</span>
        <input class="field" type="search" value={query} autofocus placeholder="Title, author or ISBN" onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
      </label>
      <p class="caption">Picking a result fills in only what's empty (ISBN, pages, year, publisher) and adds its cover unless you've added your own.</p>
      <Results
        state={search}
        busy={busy}
        onPick={async (f) => {
          setBusy(f.key);
          await before();
          const now = await store.get<'book'>(book.id);
          if (now) {
            const was = { ...now };
            await fillFrom(store, now, f);
            const after = (await store.get<'book'>(book.id))!;
            const added = (['isbn', 'pages', 'year', 'publisher', 'title', 'authors'] as const).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(after[k]));
            const hasCover = await store.get<'cover'>(coverId(book.id));
            onFilled(after);
            setDone(added.length ? `Filled in ${added.join(', ')}.` : hasCover && !hasCover.deleted ? 'Nothing was missing.' : 'Nothing was missing, and no cover was found.');
          }
          setBusy(null);
          setOpen(false);
        }}
      />
      <div class="button-row">
        <button class="btn" type="button" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </section>
  );
}
