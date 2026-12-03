// "Bring notes from Notion" on a book's page: the book's Notion page and its subpages
// (from a Markdown & CSV export) become a notebook of pages, linked from your notes.

import { useState } from 'preact/hooks';
import { useStore } from '../app/context';
import type { BookItem } from '../db/model';
import type { DocNode } from '../pages/links';
import { bringNotes } from './notionImport';
import { planPages, readNotionPage, type PagePlan } from './notionPages';

export function NotionNotes({ book, before, onDone }: { book: BookItem; before: () => Promise<void>; onDone: (doc: DocNode) => void }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<PagePlan | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ notebook: string; pages: number } | null>(null);

  if (!open)
    return (
      <p class="caption notion-notes-open">
        Notes for this book in Notion?{' '}
        <button type="button" class="link-button" onClick={() => setOpen(true)}>
          Bring them across
        </button>
      </p>
    );

  return (
    <section class="card notion-notes" aria-labelledby="notion-notes-h">
      <h2 id="notion-notes-h">Bring notes from Notion</h2>
      {done ? (
        <>
          <p role="status">
            {done.pages === 1 ? '1 page' : `${done.pages} pages`} added to a new notebook, “{book.title}”, and linked from your notes above.
          </p>
          <div class="button-row">
            <a class="btn btn-primary" href={`#/notebook/${encodeURIComponent(done.notebook)}`}>
              Open the notebook
            </a>
            <button type="button" class="btn" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </>
      ) : (
        <>
          <p class="caption">
            In Notion, export the book’s page as Markdown &amp; CSV with subpages included, and unzip it. Then pick every .md file in its folder. The book’s own page adds its notes here; each subpage becomes a page in a new notebook named after the book, in the order the book’s page lists them.
          </p>
          <label class="choice">
            <span class="label">The .md files</span>
            <input
              class="field"
              type="file"
              accept=".md,text/markdown"
              multiple
              onChange={async (e) => {
                const files = Array.from((e.target as HTMLInputElement).files ?? []);
                const md = files.filter((f) => /\.md$/i.test(f.name));
                setLeft(files.length - md.length);
                const pages = await Promise.all(md.map(async (f) => readNotionPage(f.name, await f.text())));
                setPlan(pages.length ? planPages(pages, book.title) : null);
              }}
            />
          </label>
          {left > 0 && <p class="caption">{left === 1 ? '1 file that isn’t' : `${left} files that aren’t`} .md left out (pictures can’t go into notes yet).</p>}
          {plan && (
            <>
              <p>
                {plan.main ? (
                  <>
                    Notes from “{plan.main.title}” go under Your notes{book.text.trim() ? ', after what’s already there' : ''}.{' '}
                  </>
                ) : (
                  'No page for the book itself was found, so Your notes get a list of the pages. '
                )}
                {plan.pages.length === 1 ? '1 page goes' : `${plan.pages.length} pages go`} into a new notebook, “{book.title}”:
              </p>
              <ol class="notion-notes-list">
                {plan.pages.map((p) => (
                  <li key={p.file}>{p.title}</li>
                ))}
              </ol>
              <div class="button-row">
                <button
                  type="button"
                  class="btn btn-primary"
                  disabled={busy || (!plan.pages.length && !plan.main)}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await before();
                      const r = await bringNotes(store, book, plan);
                      onDone(r.doc);
                      setDone({ notebook: r.notebook, pages: plan.pages.length });
                      setPlan(null);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? 'Bringing them across…' : 'Bring them across'}
                </button>
                <button type="button" class="btn" onClick={() => setOpen(false)}>
                  Cancel
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
