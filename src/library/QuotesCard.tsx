// A book's quotes, in page order, with your thoughts on each. Type @ in any note to
// pull one in; it stays linked to the book.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import type { QuoteItem } from '../db/model';
import { cleanPage, pageLabel, sortQuotes } from './quotes';

export function QuotesCard({ bookId }: { bookId: string }) {
  const store = useStore();
  const quotes = useLive(async (s) => sortQuotes((await s.all('quote')).filter((q) => q.book === bookId)), [bookId]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [said, setSaid] = useState('');

  if (!quotes) return null;
  return (
    <section class="card quotes-card" aria-labelledby="quotes-h">
      <div class="quotes-head">
        <h2 id="quotes-h">
          Quotes {quotes.length > 0 && <span class="chip-count">{quotes.length}</span>}
        </h2>
        {!adding && (
          <button type="button" class="btn btn-small" onClick={() => setAdding(true)}>
            + Add a quote
          </button>
        )}
      </div>

      {adding && (
        <QuoteForm
          onSave={async (f) => {
            await store.create('quote', { book: bookId, ...f });
            setSaid(f.page ? `Quote from ${pageLabel(f.page)} added.` : 'Quote added.');
          }}
          onDone={() => setAdding(false)}
          keepOpen
        />
      )}

      {!quotes.length && !adding && <p class="caption">Passages you want to keep, with their page. Type @ in any note to pull one in; it stays linked to this book.</p>}

      {quotes.length > 0 && (
        <ul class="quote-list">
          {quotes.map((q) => (
            <li key={q.id}>
              {editing === q.id ? (
                <QuoteForm
                  quote={q}
                  onSave={async (f) => {
                    await store.update<'quote'>(q.id, f);
                    setSaid('Quote saved.');
                  }}
                  onDone={() => setEditing(null)}
                />
              ) : (
                <figure class="quote-entry">
                  <blockquote>{q.text}</blockquote>
                  {q.page && <figcaption class="caption">{pageLabel(q.page)}</figcaption>}
                  {q.note && <p class="quote-note">{q.note}</p>}
                  <div class="button-row quote-actions">
                    {confirming === q.id ? (
                      <>
                        <span class="caption">Delete this quote? Notes it was pulled into keep their copy of the words.</span>
                        <button
                          type="button"
                          class="btn btn-small btn-primary"
                          onClick={async () => {
                            await store.remove(q.id);
                            setConfirming(null);
                            setSaid('Quote deleted.');
                          }}
                        >
                          Delete
                        </button>
                        <button type="button" class="btn btn-small" onClick={() => setConfirming(null)}>
                          Keep it
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" class="btn btn-small" onClick={() => setEditing(q.id)}>
                          Edit
                        </button>
                        <button type="button" class="btn btn-small" onClick={() => setConfirming(q.id)}>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </figure>
              )}
            </li>
          ))}
        </ul>
      )}
      {quotes.length > 0 && <p class="caption">Type @ in any note and a few of the words to pull a quote in.</p>}
      <p class="sr-only" role="status">
        {said}
      </p>
    </section>
  );
}

type Fields = Pick<QuoteItem, 'text' | 'page' | 'note'>;

function QuoteForm({ quote, onSave, onDone, keepOpen = false }: { quote?: QuoteItem; onSave: (f: Fields) => Promise<void>; onDone: () => void; keepOpen?: boolean }) {
  const [text, setText] = useState(quote?.text ?? '');
  const [page, setPage] = useState(quote?.page ?? '');
  const [note, setNote] = useState(quote?.note ?? '');
  return (
    <form
      class="nb-form quote-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t) return;
        await onSave({ text: t, page: cleanPage(page), note: note.trim() });
        if (keepOpen) {
          // Ready for the next one; the page often carries on from the last.
          setText('');
          setNote('');
          (e.target as HTMLFormElement).querySelector('textarea')?.focus();
        } else onDone();
      }}
    >
      <label class="choice">
        <span class="label">The words</span>
        <textarea class="field quote-text" rows={4} value={text} required autofocus onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      </label>
      <label class="choice">
        <span class="label">Page</span>
        <input class="field short-field" value={page} placeholder="42" inputMode="text" onInput={(e) => setPage((e.target as HTMLInputElement).value)} />
      </label>
      <label class="choice">
        <span class="label">Your thoughts (optional)</span>
        <textarea class="field" rows={2} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
      </label>
      <div class="button-row">
        <button class="btn btn-primary" type="submit">
          {quote ? 'Save' : 'Add quote'}
        </button>
        <button class="btn" type="button" onClick={onDone}>
          {quote ? 'Cancel' : 'Done'}
        </button>
      </div>
    </form>
  );
}
