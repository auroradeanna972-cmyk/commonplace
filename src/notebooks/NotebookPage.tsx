// A page in a notebook: the page strip, this page's paper and size, and the sheet
// itself, laid out at real paper size and scaled to fit the screen.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Album, InkItem, NotebookItem, PageItem, Scrap } from '../db/model';
import { MentionedIn, PageBody } from '../pages/PageBody';
import { useLive, useStore } from '../app/context';
import { Icon } from '../app/icons';
import { go, setSection } from '../app/router';
import { addPage, Choice, deleteNotebook, NotebookForm } from './NotebooksScreen';
import { InkHost, InkToolbar, usePenChoice, WriteSwitch, ZoomControls } from './InkTools';
import { drawThumb } from '../ink/render';
import { titleEntry } from '../pages/titles';
import { PageZoom } from './zoom';
import { RecipeCard, removeRecipePhotos } from '../recipes/RecipeCard';
import { emptyRecipe } from '../recipes/recipes';
import { PutOnBoard } from '../boards/PutOnBoard';
import { OnTheMap } from '../map/OnTheMap';
import { ScrapWorkspace } from '../scrapbook/ScrapPage';
import { AlbumMini, AlbumWorkspace } from '../albums/AlbumPage';
import { albumText } from '../albums/album';
import { inLayers } from '../scrapbook/scrap';
import { scrapColours, scrapPapers } from '../theme/tokens';
import { copyInk, SaveAsTemplate, TemplateChooser, useTemplates } from '../templates/TemplateParts';
import { templateStyle } from '../templates/templates';
import type { InkLayer, InkState } from '../ink/layer';
import { inkId } from '../ink/ink';
import { orderBetween, orderForMove, pageLabel, pagesIn, PAPERS, paperOf, SHEET, SIZES, sizeOf } from './notebooks';

/** How much to shrink a sheet of `width` px to fit the space it's given. */
export function useFit(width: number) {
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
  return { el, ref, zoom };
}

/** A scrapbook page in the strip: its paper, and each piece as a block of its colour. */
function drawScrapThumb(ctx: CanvasRenderingContext2D, scrap: Scrap, k: number, w: number, h: number) {
  ctx.fillStyle = scrapPapers[scrap.paper];
  ctx.fillRect(0, 0, w, h);
  for (const p of inLayers(scrap.pieces)) {
    ctx.save();
    ctx.translate(p.cx * k, p.cy * k);
    ctx.rotate((p.rot * Math.PI) / 180);
    const c = scrapColours[(p.colour ?? 'navy') as keyof typeof scrapColours] ?? scrapColours.navy;
    ctx.globalAlpha = p.type === 'tape' ? 0.75 : 1;
    ctx.fillStyle = p.type === 'photo' ? (p.picture ? '#9CA3AF' : '#E5E7EB') : c;
    const bh = p.type === 'words' ? Math.min(p.h, (p.size ?? 32) * 0.7) : p.h;
    ctx.fillRect((-p.w / 2) * k, (-bh / 2) * k, p.w * k, bh * k);
    ctx.restore();
  }
}

/**
 * A page's handwriting, kept up to date from each save itself: read once, never again
 * while you write, since a full page is slow to read back on a small tablet.
 */
function usePageInk(pageId: string): InkItem | undefined {
  const store = useStore();
  const [ink, setInk] = useState<{ id: string; item: InkItem | undefined }>();
  useEffect(() => {
    let alive = true;
    const id = inkId(pageId);
    void store.get<'ink'>(id).then((item) => alive && setInk((now) => (now?.id === id ? now : { id, item })));
    const off = store.subscribe((changed) => {
      const item = changed.find((i): i is InkItem => i.id === id);
      if (item) setInk({ id, item });
    });
    return () => {
      alive = false;
      off();
    };
  }, [pageId]);
  return ink?.id === inkId(pageId) ? ink.item : undefined;
}

/** A small picture of a page for the strip: its writing, and grey lines where text is. */
function Thumb({ page, nb, n }: { page: PageItem; nb: NotebookItem | undefined; n: number }) {
  const ink = usePageInk(page.id);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = sizeOf(page, nb);
  const strokes = ink && !ink.deleted ? ink.strokes : [];
  const blank = !strokes.length && !page.title.trim() && !page.text.trim() && !page.scrap?.pieces.length && !page.album;

  useEffect(() => {
    // Drawn when the device is free, so a page full of writing never holds up the pen.
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 200));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const job = idle(() => draw(), { timeout: 1500 });
    return () => cancel(job);
  }, [ink, page.title, page.text, page.scrap, page.album, size, blank]);

  function draw() {
    const c = canvas.current;
    if (!c || blank) return;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const sheetW = SHEET[size].width;
    const k = w / sheetW;
    const left = size === 'a5' ? 48 : 72;
    const room = sheetW - left - (size === 'a5' ? 32 : 56);
    if (page.scrap) {
      drawScrapThumb(ctx, page.scrap, k, w, h);
      drawThumb(ctx, strokes, k);
      return;
    }
    if (page.album) {
      // The photos are drawn under the canvas (AlbumMini); only the writing goes on it.
      drawThumb(ctx, strokes, k);
      return;
    }
    // Text first, as faint bars on its lines (32 px apart), then the writing on top.
    ctx.fillStyle = 'rgba(31, 41, 55, 0.22)';
    if (page.title.trim()) ctx.fillRect(left * k, 66 * k, Math.min(room, page.title.trim().length * 16) * k, 18 * k);
    let y = 128;
    const perLine = Math.max(1, Math.floor(room / 8.6));
    for (const para of page.text.split('\n')) {
      let rest = para.trim().length;
      if (!rest) {
        y += 32;
        continue;
      }
      while (rest > 0 && y * k < h) {
        const n = Math.min(rest, perLine);
        ctx.fillRect(left * k, (y + 12) * k, n * 8.6 * k, 8 * k);
        rest -= n;
        y += 32;
      }
      if (y * k >= h) break;
    }
    drawThumb(ctx, strokes, k);
  }

  return (
    <span class={`thumb paper paper-${paperOf(page, nb)} thumb-${size}`} aria-hidden="true">
      {!blank && page.album && <AlbumMini album={page.album} size={size === 'a5' ? 'a5' : 'a4'} />}
      {blank ? n : <canvas ref={canvas} class="thumb-ink" />}
    </span>
  );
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
  const [fromTemplate, setFromTemplate] = useState(false);
  const templates = useTemplates('page');
  const isScrap = !page.recipe && !page.album && (data?.nb?.style === 'scrapbook' || !!page.scrap);
  const isAlbum = !page.recipe && !page.scrap && (data?.nb?.style === 'album' || !!page.album);
  const [pen, setPen] = usePenChoice();
  const [ink, setInk] = useState<InkLayer | null>(null);
  const [inkState, setInkState] = useState<InkState>({ canUndo: false, canRedo: false, strokes: 0, selected: 0 });
  const [userZoom, setUserZoom] = useState(1);
  const [sheetEl, sheetRef] = useState<HTMLDivElement | null>(null);
  const zoomer = useRef<PageZoom | null>(null);

  const nb = data?.nb;
  const pages = data?.pages ?? [];
  const index = pages.findIndex((p) => p.id === page.id);
  const paper = paperOf(page, nb);
  const size = sizeOf(page, nb);
  const { el: area, ref, zoom: fit } = useFit(SHEET[size].width);
  const live = useRef({ fit, ink });
  live.current = { fit, ink };

  // Zoom: two fingers, Ctrl and the wheel, or the buttons. Starts at fit on each page.
  useEffect(() => {
    if (!area || !sheetEl) return;
    const z = new PageZoom(area, sheetEl, {
      fit: () => live.current.fit,
      start: () => live.current.ink?.startPinch() ?? true,
      end: () => live.current.ink?.endPinch(),
      commit: setUserZoom,
    });
    zoomer.current = z;
    return () => {
      z.destroy();
      zoomer.current = null;
    };
  }, [area, sheetEl]);
  useEffect(() => setUserZoom(1), [page.id]);
  useEffect(() => {
    if (zoomer.current) zoomer.current.z = userZoom;
    ink?.refit();
  }, [userZoom, fit, ink, sheetEl]);

  useEffect(() => {
    setSection('notebooks');
    return () => setSection(null);
  }, []);

  useEffect(() => {
    setConfirm(null);
    setSettings(false);
  }, [page.id]);

  /** New album pages straight after this one, for photos that didn't fit. */
  const addAfter = async (albums: Album[]) => {
    if (!nb) return;
    let before = page.order ?? 0;
    const after = pages[index + 1]?.order;
    for (const album of albums) {
      const order = orderBetween(before, after);
      await addPage(store, nb, { order, album, text: albumText(album), size: page.size ?? null });
      before = order;
    }
  };

  if (!data) return null;

  const move = async (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    await store.update<'page'>(pages[from].id, { order: orderForMove(pages, from, to) });
  };

  const removePage = async () => {
    const next = pages[index + 1] ?? pages[index - 1];
    await removeRecipePhotos(store, page);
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
          {nb?.book && titleEntry(nb.book) && !titleEntry(nb.book)!.deleted && (
            <a class="label nb-for" href={`#/book/${encodeURIComponent(nb.book)}`}>
              For {titleEntry(nb.book)!.title} ›
            </a>
          )}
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
          initial={{ title: nb.title, cover: nb.cover, paper: nb.paper, size: nb.size, style: nb.style ?? 'standard' }}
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
                  <Thumb page={p} nb={nb} n={i + 1} />
                  <span class="strip-title">{pageLabel(p, i)}</span>
                </a>
              </li>
            ))}
            {nb && (
              <li>
                <button class="strip-add" onClick={async () => go({ name: 'page', id: (await addPage(store, nb)).id })}>
                  <Icon name="plus" size={20} />
                  <span>{nb.style === 'recipe' ? 'Recipe' : 'Page'}</span>
                </button>
              </li>
            )}
            {nb && nb.style !== 'recipe' && !!templates?.some((t) => templateStyle(t) === (nb.style ?? 'standard')) && (
              <li>
                <button class="strip-add" aria-expanded={fromTemplate} onClick={() => setFromTemplate(!fromTemplate)}>
                  <Icon name="plus" size={20} />
                  <span>From a template</span>
                </button>
              </li>
            )}
          </ol>
        </nav>

        <div class="nb-main">
          {fromTemplate && nb && (
            <TemplateChooser
              style={nb.style ?? 'standard'}
              onClose={() => setFromTemplate(false)}
              onMake={async (t, fields) => {
                const made = await addPage(store, nb, fields);
                await copyInk(store, t.id, made.id);
                setFromTemplate(false);
                go({ name: 'page', id: made.id });
              }}
            />
          )}
          {page.recipe && <RecipeCard key={page.id} page={page} />}
          {!page.recipe && nb?.style === 'recipe' && (
            <div class="card recipe-make">
              <p>This page isn't a recipe yet.</p>
              <button class="btn btn-primary" onClick={() => void store.update<'page'>(page.id, { recipe: emptyRecipe() })}>
                Make it a recipe
              </button>
            </div>
          )}
          {page.recipe && <h2 class="recipe-notes-head">Notes and handwriting</h2>}
          {isAlbum ? (
            <>
              <div class="nb-tools">
                <Choice label="Size" options={SIZES.filter((s) => s.key !== 'endless')} value={size === 'a5' ? 'a5' : 'a4'} onChange={(v) => void store.update<'page'>(page.id, { size: v })} />
              </div>
              <AlbumWorkspace key={page.id} target={page.id} stored={page.album} size={size} title={page.title} notebook={page.notebook ?? undefined} onSpill={addAfter} />
            </>
          ) : isScrap ? (
            <>
              <div class="nb-tools">
                <Choice label="Size" options={SIZES.filter((s) => s.key !== 'endless')} value={size === 'a5' ? 'a5' : 'a4'} onChange={(v) => void store.update<'page'>(page.id, { size: v })} />
              </div>
              <ScrapWorkspace key={page.id} target={page.id} stored={page.scrap} size={size} title={page.title} />
            </>
          ) : (
            <>
          <div class="nb-tools">
            <Choice label="Paper" options={PAPERS} value={paper} onChange={(v) => void store.update<'page'>(page.id, { paper: v })} />
            <Choice label="Size" options={SIZES} value={size} onChange={(v) => void store.update<'page'>(page.id, { size: v })} />
          </div>

          <div class="nb-ink-row">
            <InkToolbar choice={pen} set={setPen} state={inkState} layer={ink} />
            <ZoomControls zoom={userZoom} onZoom={(z) => zoomer.current?.zoomTo(z)} />
          </div>
          <WriteSwitch choice={pen} set={setPen} floating />

          <div class="nb-paper-area" ref={ref}>
            <div class="nb-zoom" ref={sheetRef} style={{ zoom: fit * userZoom }}>
              <InkHost key={page.id} pageId={page.id} sheetWidth={SHEET[size].width} endless={size === 'endless'} choice={pen} onReady={setInk} onState={setInkState}>
                <PageBody key={page.id} page={page} hideTitle={!!page.recipe} sheet={{ paper, size }} titlePlaceholder={label} autofocus={!page.text && !page.title} />
              </InkHost>
            </div>
          </div>
            </>
          )}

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
          {page.recipe && <PutOnBoard id={page.id} kind="page" />}
          {!page.recipe && <SaveAsTemplate page={page} />}
          <OnTheMap id={page.id} />
        </div>
      </div>
    </div>
  );
}
