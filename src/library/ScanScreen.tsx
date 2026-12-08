// Scanning the barcodes on the back of books to add a pile at once. The camera stays
// on between books; each one is looked up and added with a tap, or skipped.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go as goTo, setSection } from '../app/router';
import { addToDay, bookBlock } from '../capture/capture';
import { dayKey, type BookItem, type ReadingState } from '../db/model';
import { coverFrom, fieldsFrom } from './fill';
import { changeState, cleanIsbn, isbn13, isbnOk, newBook, sameIsbn, stateLabel, STATES } from './library';
import { lookUp, LookupError, type Found } from './openlibrary';
import { ResultCover } from './Lookup';
import { closeCamera, makeReader, openCamera, readPhoto, type Reader } from './scanner';

type Card =
  | { status: 'looking'; isbn: string }
  | { status: 'found'; isbn: string; found: Found }
  | { status: 'unknown'; isbn: string }
  | { status: 'offline'; isbn: string }
  | { status: 'already'; isbn: string; book: BookItem };

type Camera = 'starting' | 'on' | 'off' | 'none' | 'refused';

/** `today`: one book from quick capture, which also goes on today's page. */
export function ScanScreen({ today = false }: { today?: boolean }) {
  const store = useStore();
  const books = useLive((s) => s.all('book'), []);
  const [state, setState] = useState<ReadingState>('tbr');
  const [card, setCard] = useState<Card | null>(null);
  const [camera, setCamera] = useState<Camera>('starting');
  const [added, setAdded] = useState<{ id: string; title: string }[]>([]);
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState('');
  const [title, setTitle] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const reader = useRef<Reader | null>(null);
  const busy = useRef(false); // a card is showing or a read is in progress
  const booksRef = useRef<BookItem[]>([]);
  booksRef.current = books ?? [];

  useEffect(() => {
    setSection('library');
    return () => setSection(null);
  }, []);

  /** Something was scanned (or typed): find it in the Library or look it up. */
  const handle = async (isbn: string) => {
    busy.current = true;
    navigator.vibrate?.(40);
    setNote('');
    setTitle('');
    const mine = booksRef.current.find((b) => sameIsbn(b.isbn, isbn));
    if (mine) {
      setCard({ status: 'already', isbn, book: mine });
      return;
    }
    if (!navigator.onLine) {
      setCard({ status: 'offline', isbn });
      return;
    }
    setCard({ status: 'looking', isbn });
    try {
      const found = await lookUp(isbn);
      setCard(found.length ? { status: 'found', isbn, found: found[0] } : { status: 'unknown', isbn });
    } catch (e) {
      setCard(e instanceof LookupError && e.message === 'No connection' ? { status: 'offline', isbn } : { status: 'unknown', isbn });
    }
  };

  // The camera, and reading its picture a few times a second.
  useEffect(() => {
    let stopped = false;
    let last = '';
    let timer = 0;
    const loop = async () => {
      if (stopped) return;
      const v = video.current;
      if (!busy.current && v && v.readyState >= 2 && reader.current && document.visibilityState === 'visible') {
        busy.current = true;
        const isbn = await reader.current.read(v).catch(() => null);
        busy.current = false;
        // Our own reader must see the same code twice running, so a misread never adds a book.
        if (isbn && (reader.current.kind === 'built-in' || isbn === last)) {
          last = '';
          if (!stopped) void handle(isbn);
        } else last = isbn ?? '';
      }
      timer = window.setTimeout(() => void loop(), 160);
    };
    void (async () => {
      reader.current = await makeReader();
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera('none');
        return;
      }
      try {
        stream.current = await openCamera(video.current!);
        if (stopped) return closeCamera(stream.current);
        setCamera('on');
        void loop();
      } catch (e) {
        setCamera((e as Error).name === 'NotAllowedError' ? 'refused' : 'none');
      }
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      closeCamera(stream.current);
      stream.current = null;
    };
  }, []);

  const next = () => {
    setCard(null);
    setTyped('');
    window.setTimeout(() => (busy.current = false), 700); // a moment to move the book away
  };

  const add = async (fields: Partial<BookItem>, found: Found | null, pending: boolean) => {
    const blank = newBook('', []);
    const dates = changeState({ started: null, finished: null }, state === 'reading' ? 'reading' : 'tbr', dayKey());
    const b = await store.create('book', { ...blank, ...fields, ...dates, state, lookup: pending ? 'pending' : null });
    if (found) void coverFrom(store, b.id, found).catch(() => false);
    if (today) return toToday({ id: b.id, title: b.title || `ISBN ${b.isbn}` }, stateLabel(state));
    setAdded((a) => [{ id: b.id, title: b.title || `ISBN ${b.isbn}` }, ...a]);
    next();
  };

  /** From quick capture: the book goes on today's page too, then back to today. */
  const toToday = async (book: { id: string; title: string }, addedTo: string | null) => {
    await addToDay(store, dayKey(), async () => [bookBlock(book, new Date(), addedTo)]);
    goTo({ name: 'today' });
  };

  const fromPhoto = async (file: File | null) => {
    if (!file) return;
    setNote('Reading the photo…');
    reader.current ??= await makeReader();
    const isbn = await readPhoto(reader.current, file).catch(() => null);
    if (isbn) void handle(isbn);
    else setNote("No book barcode found in that photo. Try one closer up, straight on, with the whole barcode in it.");
  };

  return (
    <div class="page-wrap scan-wrap">
      <p class="label">
        <a class="back-link" href={today ? '#/today' : '#/library'}>
          {today ? '‹ Today' : '‹ Library'}
        </a>
      </p>
      <header class="screen-head">
        <h1>{today ? 'A book for today' : 'Scan barcodes'}</h1>
        {today && <p class="caption">It goes in your Library, with a link to it on today’s page.</p>}
      </header>

      <label class="choice scan-where">
        <span class="label">Books go to</span>
        <select class="field" value={state} onChange={(e) => setState((e.target as HTMLSelectElement).value as ReadingState)}>
          {STATES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </label>

      <div class={`scan-camera${camera === 'on' ? '' : camera === 'starting' ? ' off' : ' gone'}`}>
        <video ref={video} playsInline muted aria-label="Camera" />
        {camera === 'on' && <div class="scan-guide" aria-hidden="true" />}
        {camera === 'starting' && <p class="scan-camera-note">Starting the camera…</p>}
      </div>
      {camera === 'refused' && <p class="caption scan-help">The camera isn't allowed for Commonplace. You can allow it in the browser's site settings, or use a photo or type the ISBN below.</p>}
      {camera === 'none' && <p class="caption scan-help">No camera here. Use a photo of the barcode, or type the ISBN.</p>}
      {camera === 'on' && !card && <p class="caption scan-help">Hold the barcode on the back of the book inside the box. Everything is read on this device.</p>}

      {card && <ScanCard card={card} state={state} title={title} setTitle={setTitle} add={add} skip={next} onToday={today ? (b) => toToday({ id: b.id, title: b.title }, null) : null} />}

      <div class="card scan-other">
        <label class="btn">
          Use a photo
          <input
            type="file"
            accept="image/*"
            class="sr-only"
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              void fromPhoto(input.files?.[0] ?? null);
              input.value = '';
            }}
          />
        </label>
        <form
          class="scan-type"
          onSubmit={(e) => {
            e.preventDefault();
            const isbn = cleanIsbn(typed);
            if (!isbn) return setNote('An ISBN has 10 or 13 digits.');
            if (!isbnOk(isbn)) return setNote("That ISBN's last digit doesn't match the rest; worth a second look.");
            void handle(isbn13(isbn));
          }}
        >
          <input class="field" inputMode="numeric" value={typed} placeholder="Or type the ISBN" aria-label="ISBN" onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
          <button class="btn" type="submit">
            Find
          </button>
        </form>
        {note && (
          <p class="caption" role="status">
            {note}
          </p>
        )}
      </div>

      {!today && added.length > 0 && (
        <section class="card scan-added">
          <h2>
            Added this time ({added.length}) to {stateLabel(state)}
          </h2>
          <ul>
            {added.map((a) => (
              <li key={a.id}>
                <a href={`#/book/${encodeURIComponent(a.id)}`}>{a.title}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ScanCard({
  card,
  state,
  title,
  setTitle,
  add,
  skip,
  onToday,
}: {
  card: Card;
  state: ReadingState;
  title: string;
  setTitle: (t: string) => void;
  add: (fields: Partial<BookItem>, found: Found | null, pending: boolean) => Promise<void>;
  skip: () => void;
  onToday: ((book: BookItem) => Promise<void>) | null;
}) {
  const [saving, setSaving] = useState(false);
  const go = (fields: Partial<BookItem>, found: Found | null, pending: boolean) => {
    setSaving(true);
    void add(fields, found, pending);
  };
  const where = stateLabel(state);
  return (
    <section class="card scan-card" role="status" aria-live="polite">
      {card.status === 'looking' && <p>Found ISBN {card.isbn}. Looking it up…</p>}

      {card.status === 'found' && (
        <>
          <div class="scan-found">
            <ResultCover f={card.found} />
            <div class="book-line">
              <strong class="book-line-title">{card.found.title}</strong>
              <span class="caption">{[card.found.authors.join(', '), card.found.year].filter(Boolean).join(' · ') || 'Author not known'}</span>
              <span class="caption">ISBN {card.isbn}</span>
            </div>
          </div>
          <div class="button-row">
            <button class="btn btn-primary" disabled={saving} onClick={() => go({ ...fieldsFrom(newBook('', []), card.found), isbn: card.isbn }, card.found, false)}>
              Add to {where}
            </button>
            <button class="btn" onClick={skip}>
              Skip
            </button>
          </div>
        </>
      )}

      {(card.status === 'unknown' || card.status === 'offline') && (
        <form
          class="nb-form"
          onSubmit={(e) => {
            e.preventDefault();
            go({ title: title.trim(), isbn: card.isbn }, null, card.status === 'offline');
          }}
        >
          <p>
            {card.status === 'offline'
              ? `ISBN ${card.isbn}. No connection just now, so it'll be looked up when you're back online.`
              : `ISBN ${card.isbn}. Open Library doesn't know this one; you can add it with its title.`}
          </p>
          <label class="choice">
            <span class="label">Title{card.status === 'offline' ? ' (optional)' : ''}</span>
            <input class="field" value={title} required={card.status === 'unknown'} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
          </label>
          <div class="button-row">
            <button class="btn btn-primary" type="submit" disabled={saving}>
              Add to {where}
            </button>
            <button class="btn" type="button" onClick={skip}>
              Skip
            </button>
          </div>
        </form>
      )}

      {card.status === 'already' && (
        <>
          <p>
            “{card.book.title.trim() || 'Untitled'}” is already in your Library ({stateLabel(card.book.state)}).
          </p>
          <div class="button-row">
            <a class="btn" href={`#/book/${encodeURIComponent(card.book.id)}`}>
              Open it
            </a>
            {onToday ? (
              <>
                <button
                  class="btn btn-primary"
                  disabled={saving}
                  onClick={() => {
                    setSaving(true);
                    void onToday(card.book);
                  }}
                >
                  Put it on today’s page
                </button>
                <button class="btn" onClick={skip}>
                  Scan another
                </button>
              </>
            ) : (
              <button class="btn btn-primary" onClick={skip}>
                Scan the next one
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
