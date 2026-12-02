// A page in a notebook: the page strip, this page's paper and size, and the sheet
// itself, laid out at real paper size and scaled to fit the screen.

import { useEffect, useState } from 'preact/hooks';
import type { PageItem } from '../db/model';
import { MentionedIn, PageBody } from '../pages/PageBody';
import { useLive, useStore } from '../app/context';
import { Icon } from '../app/icons';
import { go, setSection } from '../app/router';
import { addPage, Choice, deleteNotebook, NotebookForm } from './NotebooksScreen';
import { InkHost, InkToolbar, usePenChoice } from './InkTools';
import type { InkLayer, InkState } from '../ink/layer';
import { inkId } from '../ink/ink';
import { orderForMove, pageLabel, pagesIn, PAPERS, paperOf, SHEET, SIZES, sizeOf } from './notebooks';

/** How much to shrink a sheet of `width` px to fit the space it's given. */
function useFit(width: number) {
  const [el, ref] = useState<HTMLDivElement | null>(null); // a callback ref: the area appears after loading
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    if (!el) return;
    const fit = () => setZoom(Math.min(1, el.clientWidth / width));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, width]);
  return { ref, zoom };
}

export function NotebookPageScreen({ page }: { page: PageItem }) {
  const store = useStore();
  const data = useLive(async (s) => {
    const nb = await s.get<'notebook'>(page.notebook!);
    return { nb: nb && nb.kind === 'notebook' && !nb.deleted ? nb : undefined, pages: pagesIn(await s.all('page'), page.notebook!) };
  }, [page.id, page.notebook]);
  const [settings, setSettings] = useState(false);
  const [confirm, setConfirm] = useState<'page' | 'notebook' | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [pen, setPen] = usePenChoice();
  const [ink, setInk] = useState<InkLayer | null>(null);
  const [inkState, setInkState] = useState<InkState>({ canUndo: false, canRedo: false, strokes: 0 });

  const nb = data?.nb;
  const pages = data?.pages ?? [];
  const index = pages.findIndex((p) => p.id === page.id);
  const paper = paperOf(page, nb);
  const size = sizeOf(page, nb);
  const { ref, zoom } = useFit(SHEET[size].width);

  useEffect(() => {
    setSection('notebooks');
    return () => setSection(null);
  }, []);

  useEffect(() => {
    setConfirm(null);
    setSettings(false);
  }, [page.id]);

  if (!data) return null;

  const move = async (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    await store.update<'page'>(pages[from].id, { order: orderForMove(pages, from, to) });
  };

  const removePage = async () => {
    const next = pages[index + 1] ?? pages[index - 1];
    await store.remove(page.id);
    await store.remove(inkId(page.id));
    if (next) go({ name: 'page', id: next.id }, true);
    else go({ name: 'notebook', id: page.notebook! }, true);
  };

  const label = pageLabel(page, index);
  const prev = pages[index - 1];
  const next = pages[index + 1];

  return (
    <div class="nb-wrap">
      <header class="nb-head">
        <div>
          <a class="label back-link" href="#/notebooks">
            ‹ Notebooks
          </a>
          <h1 class="nb-title">
            <span class="nb-mark" style={{ '--c': `var(--cover-${nb?.cover ?? 'violet'})` }} aria-hidden="true" />
            {nb ? nb.title.trim() || 'Untitled' : 'Notebook not found'}
          </h1>
        </div>
        {nb && (
          <div class="day-nav">
            <a class={`btn icon-btn${prev ? '' : ' is-off'}`} href={prev ? `#/page/${encodeURIComponent(prev.id)}` : undefined} aria-label="Previous page" aria-disabled={!prev}>
              <Icon name="back" />
            </a>
            <span class="nb-count caption">
              Page {index + 1} of {pages.length}
            </span>
            <a class={`btn icon-btn flip${next ? '' : ' is-off'}`} href={next ? `#/page/${encodeURIComponent(next.id)}` : undefined} aria-label="Next page" aria-disabled={!next}>
              <Icon name="back" />
            </a>
            <button class="btn" aria-expanded={settings} onClick={() => setSettings(!settings)}>
              Notebook settings
            </button>
          </div>
        )}
      </header>

      {nb && settings && (
        <NotebookForm
          heading="Notebook settings"
          submitLabel="Save"
          initial={{ title: nb.title, cover: nb.cover, paper: nb.paper, size: nb.size }}
          onSubmit={async (v) => {
            await store.update<'notebook'>(nb.id, v);
            setSettings(false);
          }}
          onCancel={() => setSettings(false)}
        >
          <div class="danger-row nb-danger">
            {confirm === 'notebook' ? (
              <>
                <span>
                  Delete “{nb.title.trim() || 'Untitled'}” and its {pages.length === 1 ? 'page' : `${pages.length} pages`}?
                </span>
                <button
                  class="btn btn-primary"
                  type="button"
                  onClick={async () => {
                    await deleteNotebook(store, nb);
                    go({ name: 'notebooks' }, true);
                  }}
                >
                  Delete notebook
                </button>
                <button class="btn" type="button" onClick={() => setConfirm(null)}>
                  Keep it
                </button>
              </>
            ) : (
              <button class="btn" type="button" onClick={() => setConfirm('notebook')}>
                Delete notebook…
              </button>
            )}
          </div>
        </NotebookForm>
      )}

      <div class="nb-body">
        <nav class="nb-strip" aria-label="Pages">
          <ol>
            {pages.map((p, i) => (
              <li
                key={p.id}
                draggable
                class={dragFrom !== null && dragFrom !== i ? 'drop-ok' : undefined}
                onDragStart={(e) => {
                  setDragFrom(i);
                  e.dataTransfer?.setData('text/plain', p.id);
                }}
                onDragEnd={() => setDragFrom(null)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null) void move(dragFrom, i);
                  setDragFrom(null);
                }}
              >
                <a href={`#/page/${encodeURIComponent(p.id)}`} aria-current={p.id === page.id ? 'page' : undefined}>
                  <span class={`thumb paper paper-${paperOf(p, nb)} thumb-${sizeOf(p, nb)}`} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span class="strip-title">{pageLabel(p, i)}</span>
                </a>
              </li>
            ))}
            {nb && (
              <li>
                <button class="strip-add" onClick={async () => go({ name: 'page', id: (await addPage(store, nb)).id })}>
                  <Icon name="plus" size={20} />
                  <span>Page</span>
                </button>
              </li>
            )}
          </ol>
        </nav>

        <div class="nb-main">
          <div class="nb-tools">
            <Choice label="Paper" options={PAPERS} value={paper} onChange={(v) => void store.update<'page'>(page.id, { paper: v })} />
            <Choice label="Size" options={SIZES} value={size} onChange={(v) => void store.update<'page'>(page.id, { size: v })} />
          </div>

          <InkToolbar choice={pen} set={setPen} state={inkState} onUndo={() => ink?.undo()} onRedo={() => ink?.redo()} />

          <div class="nb-paper-area" ref={ref}>
            <div class="nb-zoom" style={{ zoom }}>
              <InkHost key={page.id} pageId={page.id} sheetWidth={SHEET[size].width} endless={size === 'endless'} choice={pen} onReady={setInk} onState={setInkState}>
                <PageBody key={page.id} page={page} sheet={{ paper, size }} titlePlaceholder={label} autofocus={!page.text && !page.title} />
              </InkHost>
            </div>
          </div>

          <div class="danger-row nb-page-actions">
            <button class="btn" disabled={index <= 0} onClick={() => void move(index, index - 1)}>
              Move earlier
            </button>
            <button class="btn" disabled={index >= pages.length - 1} onClick={() => void move(index, index + 1)}>
              Move later
            </button>
            {confirm === 'page' ? (
              <>
                <span>Delete {label}? Links to it will show as deleted.</span>
                <button class="btn btn-primary" onClick={() => void removePage()}>
                  Delete
                </button>
                <button class="btn" onClick={() => setConfirm(null)}>
                  Keep it
                </button>
              </>
            ) : (
              <button class="btn" onClick={() => setConfirm('page')}>
                Delete page
              </button>
            )}
          </div>

          <MentionedIn id={page.id} />
        </div>
      </div>
    </div>
  );
}
