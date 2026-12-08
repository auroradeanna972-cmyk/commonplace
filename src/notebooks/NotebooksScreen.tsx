// Notebooks: covers on a shelf, the form for making or changing one, and opening one.

import { useState } from 'preact/hooks';
import type { CoverColour, NotebookItem, NotebookStyle, PageItem, PageSize, Paper } from '../db/model';
import { emptyRecipe, recipeCount } from '../recipes/recipes';
import { removeRecipePhotos } from '../recipes/RecipeCard';
import type { Store } from '../db/store';
import { useLive, useStore } from '../app/context';
import { go, type Route } from '../app/router';
import { inkId } from '../ink/ink';
import { emptyScrap } from '../scrapbook/scrap';
import { emptyAlbum } from '../albums/album';
import { NotebookTabs } from '../boards/BoardsScreen';
import { COVERS, orderAtEnd, pageCount, pagesIn, PAPERS, SIZES, STYLES } from './notebooks';

export function NotebooksScreen({ route }: { route: Extract<Route, { name: 'notebooks' | 'notebook' }> }) {
  if (route.name === 'notebook') return <OpenNotebook id={route.id} />;
  return <Shelf />;
}

/** Add a page at the end of a notebook and return it. */
export async function addPage(store: Store, notebook: NotebookItem, from?: Partial<Pick<PageItem, 'title' | 'doc' | 'text' | 'topics' | 'links' | 'paper' | 'size' | 'order' | 'scrap' | 'album'>>): Promise<PageItem> {
  const pages = pagesIn(await store.all('page'), notebook.id);
  // A new album page starts like the last one: its layout and paper.
  const last = pages.filter((p) => p.album).at(-1)?.album;
  return store.create('page', { title: '', day: null, doc: null, text: '', topics: [], links: [], notebook: notebook.id, order: orderAtEnd(pages), paper: null, size: null, ...(notebook.style === 'recipe' ? { recipe: emptyRecipe() } : notebook.style === 'scrapbook' ? { scrap: emptyScrap() } : notebook.style === 'album' ? { album: emptyAlbum(last?.layout ?? 4, last?.paper ?? 'cream') } : {}), ...from });
}

/** Delete a notebook and every page in it. */
export async function deleteNotebook(store: Store, notebook: NotebookItem): Promise<void> {
  for (const p of pagesIn(await store.all('page'), notebook.id)) {
    await removeRecipePhotos(store, p);
    await store.remove(p.id);
    await store.remove(inkId(p.id));
  }
  await store.remove(notebook.id);
}

function Shelf() {
  const store = useStore();
  const [making, setMaking] = useState(false);
  const shelf = useLive(async (s) => {
    const pages = await s.all('page');
    return (await s.all('notebook'))
      .sort((a, b) => a.created - b.created)
      .map((nb) => ({ nb, count: pagesIn(pages, nb.id).length }));
  }, []);

  return (
    <div class="page-wrap">
      <header class="screen-head day-head">
        <h1>Notebooks</h1>
        {!making && (
          <button class="btn btn-primary" onClick={() => setMaking(true)}>
            + New notebook
          </button>
        )}
        {shelf?.some(({ nb }) => nb.style === 'recipe') && (
          <a class="btn wide-only" href="#/recipes">
            All recipes
          </a>
        )}
        <NotebookTabs current="notebooks" />
      </header>

      {making && (
        <NotebookForm
          heading="New notebook"
          submitLabel="Make notebook"
          onCancel={() => setMaking(false)}
          onSubmit={async (v) => {
            const nb = await store.create('notebook', v);
            const first = await addPage(store, nb);
            go({ name: 'page', id: first.id });
          }}
        />
      )}

      {shelf && !shelf.length && !making && (
        <div class="card empty">
          <h2>No notebooks yet</h2>
          <p>A notebook keeps pages in order on the paper you like: lined, squared, dotted or blank, A4, A5 or endless. Type on them now; writing with the pen comes next.</p>
        </div>
      )}

      {!!shelf?.length && (
        <ul class="shelf" aria-label="Your notebooks">
          {shelf.map(({ nb, count }) => (
            <li key={nb.id}>
              <a class="cover" href={`#/notebook/${encodeURIComponent(nb.id)}`} style={{ '--c': `var(--cover-${nb.cover})` }}>
                <span class="cover-label">
                  <span class="cover-title">{nb.title.trim() || 'Untitled'}</span>
                  <span class="caption">{nb.style === 'recipe' ? `Recipe book · ${recipeCount(count)}` : pageCount(count)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A notebook's address opens its first page (or offers one if it has none). */
function OpenNotebook({ id }: { id: string }) {
  const store = useStore();
  const found = useLive(async (s) => {
    const nb = await s.get<'notebook'>(id);
    return { nb, pages: nb ? pagesIn(await s.all('page'), nb.id) : [] };
  }, [id]);
  if (!found) return null;
  const { nb, pages } = found;
  if (!nb || nb.deleted || nb.kind !== 'notebook') {
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{nb?.deleted ? 'This notebook was deleted' : 'Notebook not found'}</h2>
          <p>
            <a href="#/notebooks">Back to Notebooks</a>
          </p>
        </div>
      </div>
    );
  }
  if (pages.length) {
    go({ name: 'page', id: pages[0].id }, true);
    return null;
  }
  return (
    <div class="page-wrap">
      <header class="screen-head">
        <a class="label back-link" href="#/notebooks">
          ‹ Notebooks
        </a>
        <h1>{nb.title.trim() || 'Untitled'}</h1>
      </header>
      <div class="card empty">
        <h2>No pages yet</h2>
        <div class="button-row">
          <button class="btn btn-primary" onClick={async () => go({ name: 'page', id: (await addPage(store, nb)).id })}>
            + Add a page
          </button>
        </div>
      </div>
    </div>
  );
}

export interface NotebookValues {
  title: string;
  cover: CoverColour;
  paper: Paper;
  size: PageSize;
  style: NotebookStyle;
}

export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div class="choice">
      <span class="label">{label}</span>
      <div class="segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.key} type="button" aria-pressed={o.key === value} onClick={() => onChange(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NotebookForm({
  heading,
  submitLabel,
  initial,
  onSubmit,
  onCancel,
  children,
}: {
  heading: string;
  submitLabel: string;
  initial?: NotebookValues;
  onSubmit: (v: NotebookValues) => Promise<void> | void;
  onCancel: () => void;
  children?: preact.ComponentChildren;
}) {
  const [v, setV] = useState<NotebookValues>(initial ?? { title: '', cover: 'violet', paper: 'lined', size: 'a4', style: 'standard' });
  const [busy, setBusy] = useState(false);
  return (
    <form
      class="card nb-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSubmit({ ...v, title: v.title.trim() });
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>{heading}</h2>
      <label class="choice">
        <span class="label">Name</span>
        <input class="field" value={v.title} required placeholder="Garden notes" autofocus={!initial} onInput={(e) => setV({ ...v, title: (e.target as HTMLInputElement).value })} />
      </label>
      <div class="choice">
        <span class="label">Cover</span>
        <div class="swatches" role="radiogroup" aria-label="Cover colour">
          {COVERS.map((c) => (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={v.cover === c.key}
              aria-label={c.label}
              title={c.label}
              class="swatch"
              style={{ '--c': `var(--cover-${c.key})` }}
              onClick={() => setV({ ...v, cover: c.key })}
            />
          ))}
        </div>
      </div>
      <Choice label="Kind" options={STYLES} value={v.style} onChange={(style) => setV({ ...v, style })} />
      {v.style === 'recipe' && <p class="caption">Each page is a recipe: ingredients that scale, the method, and the page below for notes and handwriting.</p>}
      {v.style === 'scrapbook' && <p class="caption">Each page is a sheet to arrange photos, stickers, washi tape and words on, with the pen over everything. Its paper is chosen on each page.</p>}
      {v.style === 'album' && <p class="caption">Each page holds 1, 2, 4 or 6 photos with captions, and a date and place, with the pen over everything. Add several photos at once and they fill the pages for you.</p>}
      <Choice label="Paper" options={PAPERS} value={v.paper} onChange={(paper) => setV({ ...v, paper })} />
      <Choice label="Size" options={SIZES} value={v.size} onChange={(size) => setV({ ...v, size })} />
      {initial && <p class="caption">Paper and size are what new pages start with; pages you've changed keep their own.</p>}
      <div class="button-row">
        <button class="btn btn-primary" type="submit" disabled={busy}>
          {submitLabel}
        </button>
        <button class="btn" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {children}
    </form>
  );
}
