// A book's own notebooks: start one for the book (named after it), and open it from here.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go } from '../app/router';
import type { BookItem } from '../db/model';
import { addPage, NotebookForm } from '../notebooks/NotebooksScreen';
import { notebooksFor, pageCount, pagesIn } from '../notebooks/notebooks';

export function BookNotebooks({ book }: { book: BookItem }) {
  const store = useStore();
  const [making, setMaking] = useState(false);
  const list = useLive(
    async (s) => {
      const pages = await s.all('page');
      return notebooksFor(await s.all('notebook'), book.id).map((nb) => ({
        nb,
        count: pagesIn(pages, nb.id).length,
      }));
    },
    [book.id],
  );
  const title = book.title.trim() || 'Untitled';

  return (
    <section class="card book-notebooks" aria-labelledby={making ? undefined : 'book-nb-h'} aria-label={making ? 'A notebook for this book' : undefined}>
      {!making && (
        <div class="card-head">
          <h2 id="book-nb-h">{list && list.length > 1 ? 'Notebooks for this book' : 'Notebook for this book'}</h2>
          {!making && !!list?.length && (
            <button type="button" class="btn btn-small" onClick={() => setMaking(true)}>
              + Another
            </button>
          )}
        </div>
      )}
      {!!list?.length && (
        <ul class="book-nb-list">
          {list.map(({ nb, count }) => (
            <li key={nb.id}>
              <a href={`#/notebook/${encodeURIComponent(nb.id)}`}>
                <span class="nb-mark" style={{ '--c': `var(--cover-${nb.cover})` }} aria-hidden="true" />
                <span class="book-nb-name">{nb.title.trim() || 'Untitled'}</span>
                <span class="caption">{pageCount(count)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {list && !list.length && !making && (
        <>
          <p class="caption">A notebook of its own for this book, on the paper you like: chapter notes, characters, things to look up. It sits with your other notebooks and links back here.</p>
          <button type="button" class="btn" onClick={() => setMaking(true)}>
            Start a notebook for this book
          </button>
        </>
      )}
      {making && (
        <NotebookForm
          heading={`A notebook for ${title}`}
          submitLabel="Make notebook"
          initial={{ title, cover: 'violet', paper: 'lined', size: 'a4', style: 'standard' }}
          onCancel={() => setMaking(false)}
          onSubmit={async (v) => {
            const nb = await store.create('notebook', { ...v, book: book.id });
            const first = await addPage(store, nb);
            go({ name: 'page', id: first.id });
          }}
        />
      )}
    </section>
  );
}
