// Covers on screen, and the Open Library search used when adding a book and on a
// book's page.

import { useEffect, useState } from 'preact/hooks';
import type { BookItem, CoverItem } from '../db/model';
import { coverUrls, lookUp, LookupError, type Found } from './openlibrary';
import { PlainCover } from './LibraryScreen';

/** A book's cover: the picture if it has one, otherwise the plain coloured cover. */
export function BookCover({ book, cover, small = false }: { book: BookItem; cover?: CoverItem | null; small?: boolean }) {
  if (!cover || cover.deleted || !cover.data) return <PlainCover book={book} small={small} />;
  return <img class={`book-cover${small ? ' small' : ''}`} src={cover.data} alt="" style={{ background: cover.colour }} />;
}

/** A result's small cover from Open Library, trying the next address if one has none. */
export function ResultCover({ f }: { f: Found }) {
  const urls = coverUrls(f, 'M');
  const [i, setI] = useState(0);
  if (i >= urls.length) return <span class="result-cover none" aria-hidden="true" />;
  return <img class="result-cover" src={urls[i]} alt="" loading="lazy" onError={() => setI(i + 1)} onLoad={(e) => (e.target as HTMLImageElement).naturalWidth < 5 && setI(i + 1)} />;
}

export type SearchState = { status: 'idle' } | { status: 'looking' } | { status: 'done'; found: Found[] } | { status: 'offline' } | { status: 'failed'; why: string };

/** Searches as you type (a moment after you stop). */
export function useLookup(query: string): SearchState {
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setState({ status: 'idle' });
      return;
    }
    if (!navigator.onLine) {
      setState({ status: 'offline' });
      return;
    }
    const ctrl = new AbortController();
    setState({ status: 'looking' });
    const t = window.setTimeout(() => {
      lookUp(q, ctrl.signal)
        .then((found) => setState({ status: 'done', found }))
        .catch((e: Error) => {
          if (e.name === 'AbortError') return;
          setState(e instanceof LookupError && e.message === 'No connection' ? { status: 'offline' } : { status: 'failed', why: e.message });
        });
    }, 450);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);
  return state;
}

/** The results of a search, each a button. */
export function Results({ state, onPick, busy }: { state: SearchState; onPick: (f: Found) => void; busy?: string | null }) {
  if (state.status === 'idle') return null;
  if (state.status === 'looking') return <p class="caption lookup-note" role="status">Looking on Open Library…</p>;
  if (state.status === 'offline') return <p class="caption lookup-note" role="status">No connection just now. You can type the book in yourself; its details and cover fill in when you're back online.</p>;
  if (state.status === 'failed') return <p class="caption lookup-note" role="status">Open Library didn't answer ({state.why}). Try again in a moment, or type the book in yourself.</p>;
  if (!state.found.length) return <p class="caption lookup-note" role="status">No books found. Try fewer words, the author's surname, or the ISBN from the back.</p>;
  return (
    <>
      <p class="sr-only" role="status">
        {state.found.length} found
      </p>
      <ul class="result-list" aria-label="Books found">
        {state.found.map((f) => (
          <li key={f.key}>
            <button type="button" class="result" disabled={!!busy} onClick={() => onPick(f)}>
              <ResultCover f={f} />
              <span class="book-line">
                <span class="book-line-title">{f.title}</span>
                <span class="caption">{[f.authors.join(', '), f.year].filter(Boolean).join(' · ') || 'Author not known'}</span>
                {busy === f.key && <span class="caption">Adding…</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p class="caption lookup-note">From Open Library. Only what you type in the search box is sent.</p>
    </>
  );
}
