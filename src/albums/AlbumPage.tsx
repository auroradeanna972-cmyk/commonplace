// A photo album page: 1, 2, 4 or 6 photos in set spots, each with a caption, and a date and
// place for the page, with the pen over everything. Used for album pages and album page
// templates (`target` is the page's or template's id).

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import type { Album, AlbumLayout, AlbumPhoto, PageSize } from '../db/model';
import type { Store } from '../db/store';
import type { InkLayer, InkState } from '../ink/layer';
import { newId } from '../lib/id';
import { savePicture } from '../boards/pictures';
import { InkHost, InkToolbar, usePenChoice, WriteSwitch, ZoomControls } from '../notebooks/InkTools';
import { Choice } from '../notebooks/NotebooksScreen';
import { pagesIn } from '../notebooks/notebooks';
import { PageZoom } from '../notebooks/zoom';
import { PAPERS, scrapSheet } from '../scrapbook/scrap';
import {
  albumText,
  clearSpot,
  dateLine,
  emptyAlbum,
  headerRect,
  hidden,
  LAYOUTS,
  moveHidden,
  placePhotos,
  setLayout,
  setSpot,
  spotRects,
  spots,
  swap,
  type NewPhoto,
  type Rect,
  type Sheet,
} from './album';
import { photoDate } from './photoDate';
import { PhotoViewer, type ViewerPhoto } from './PhotoViewer';
import '../scrapbook/scrapbook.css';
import './albums.css';

type Mode = 'photos' | 'write';

let saving: Promise<void> = Promise.resolve();

/** Saves a page's (or template's) album, one save at a time, with its words for search. */
function saveAlbum(store: Store, id: string, album: Album): Promise<void> {
  saving = saving.then(() => store.update(id, { album, text: albumText(album) } as never).then(() => undefined)).catch(() => undefined);
  return saving;
}

/** Pictures by id (their data addresses). */
export function usePictures(ids: string[]): Map<string, string> {
  return (
    useLive(async (s) => {
      const out = new Map<string, string>();
      for (const id of new Set(ids)) {
        const p = await s.get<'picture'>(id);
        if (p && p.kind === 'picture' && !p.deleted) out.set(id, p.data);
      }
      return out;
    }, [ids.join(',')]) ?? new Map<string, string>()
  );
}

const box = (r: Rect) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });

export function AlbumWorkspace({
  target,
  stored,
  size,
  title,
  notebook,
  allowPhotos = true,
  onSpill,
}: {
  target: string;
  stored: Album | undefined;
  size: PageSize;
  title: string;
  notebook?: string;
  allowPhotos?: boolean;
  onSpill?: (albums: Album[]) => Promise<void>;
}) {
  const store = useStore();
  const sheet = scrapSheet(size);
  const [album, setAlbum] = useState<Album>(stored ?? emptyAlbum());
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>('photos');
  const [pen, setPen] = usePenChoice();
  const [ink, setInk] = useState<InkLayer | null>(null);
  const [inkState, setInkState] = useState<InkState>({ canUndo: false, canRedo: false, strokes: 0, selected: 0 });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [viewing, setViewing] = useState<string | null>(null); // the photo id the viewer opens on
  const mine = useRef<string>(JSON.stringify(stored ?? null));

  // A change from elsewhere (another device) comes in.
  useEffect(() => {
    const now = JSON.stringify(stored ?? null);
    if (now === mine.current) return;
    mine.current = now;
    setAlbum(stored ?? emptyAlbum());
  }, [stored]);
  useEffect(() => {
    setSelected(null);
    setMode('photos');
    setNote('');
  }, [target]);

  const latest = useRef(album);
  latest.current = album;
  const commit = (next: Album) => {
    setAlbum(next);
    latest.current = next;
    mine.current = JSON.stringify(next);
    void saveAlbum(store, target, next);
  };

  /** Removes pictures no longer on this page. */
  const tidy = async (before: Album, after: Album) => {
    const still = new Set(after.photos.map((p) => p.picture));
    for (const p of before.photos) if (p.picture && !still.has(p.picture)) await store.remove(p.picture);
  };

  const addPhotos = async (files: FileList | null, into: number | null) => {
    if (!files?.length) return;
    setBusy(true);
    setNote('');
    try {
      const add: NewPhoto[] = [];
      for (const f of Array.from(files)) {
        const date = await photoDate(f).catch(() => null);
        const pic = await savePicture(store, target, f);
        add.push({ picture: pic.id, date });
      }
      const before = latest.current;
      let base = before;
      if (into !== null && add.length) {
        const first = add.shift()!;
        base = setSpot(base, into, { picture: first.picture }, newId);
        if (!base.date && first.date) base = { ...base, date: first.date };
      }
      const { album: next, spill } = placePhotos(base, add, newId);
      commit(next);
      await tidy(before, next);
      if (spill.length && onSpill) {
        await onSpill(spill);
        const n = spill.reduce((k, a) => k + a.photos.length, 0);
        setNote(`${n === 1 ? '1 photo' : `${n} photos`} didn't fit, so ${spill.length === 1 ? 'a new page was' : `${spill.length} new pages were`} added after this one.`);
      }
    } finally {
      setBusy(false);
    }
  };

  // Fit and zoom, as on notebook pages.
  const [area, areaRef] = useState<HTMLDivElement | null>(null);
  const [zoomEl, zoomRef] = useState<HTMLDivElement | null>(null);
  const [fit, setFit] = useState(1);
  const [userZoom, setUserZoom] = useState(1);
  const live = useRef({ fit, ink });
  live.current = { fit, ink };
  useEffect(() => {
    if (!area) return;
    const measure = () => setFit(Math.min(1, area.clientWidth / sheet.w));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(area);
    return () => ro.disconnect();
  }, [area, sheet.w]);
  const zoomer = useRef<PageZoom | null>(null);
  useEffect(() => {
    if (!area || !zoomEl) return;
    const z = new PageZoom(area, zoomEl, { fit: () => live.current.fit, start: () => live.current.ink?.startPinch() ?? true, end: () => live.current.ink?.endPinch(), commit: setUserZoom });
    zoomer.current = z;
    return () => {
      z.destroy();
      zoomer.current = null;
    };
  }, [area, zoomEl]);
  useEffect(() => {
    if (zoomer.current) zoomer.current.z = userZoom;
    ink?.refit();
  }, [userZoom, fit, ink]);

  const choice = mode === 'photos' ? { ...pen, off: true } : pen;
  const shown = spots(album);
  const pictures = usePictures(album.photos.map((p) => p.picture).filter((x): x is string => !!x));
  const viewerPhotos = useViewerPhotos(notebook, target, album, pictures);
  const kept = hidden(album);

  return (
    <div class="scrap-workspace album-workspace">
      <AlbumTitle target={target} title={title} />
      <div class="scrap-bar">
        <div class="segmented" role="group" aria-label="What a tap or the pen does">
          <button type="button" aria-pressed={mode === 'photos'} onClick={() => setMode('photos')}>
            Photos
          </button>
          <button
            type="button"
            aria-pressed={mode === 'write'}
            onClick={() => {
              setMode('write');
              setSelected(null);
            }}
          >
            Write
          </button>
        </div>
        <ZoomControls zoom={userZoom} onZoom={(z) => zoomer.current?.zoomTo(z)} />
      </div>

      {mode === 'photos' ? (
        <AlbumTools
          album={album}
          allowPhotos={allowPhotos}
          busy={busy}
          canView={viewerPhotos.length > 0}
          commit={commit}
          tidy={tidy}
          addPhotos={(files) => void addPhotos(files, null)}
          view={() => setViewing(viewerPhotos.find((p) => p.page === target)?.id ?? viewerPhotos[0]?.id ?? null)}
          selected={selected}
          select={setSelected}
          replace={(files, i) => void addPhotos(files, i)}
          openPhoto={(id) => setViewing(id)}
        />
      ) : (
        <>
          <div class="nb-ink-row">
            <InkToolbar choice={pen} set={setPen} state={inkState} layer={ink} />
          </div>
          <WriteSwitch choice={pen} set={setPen} floating />
        </>
      )}

      {busy && <p class="caption" role="status">Adding photos…</p>}
      {note && (
        <p class="caption" role="status">
          {note}
        </p>
      )}
      {!!kept.length && (
        <div class="album-kept" role="status">
          <span>
            {kept.length === 1 ? '1 photo isn’t shown in this layout.' : `${kept.length} photos aren’t shown in this layout.`} They’re kept: choose more photos a page to see them, or
          </span>
          {onSpill && (
            <button
              type="button"
              class="btn btn-small"
              onClick={async () => {
                const { album: next, spill } = moveHidden(latest.current);
                commit(next);
                await onSpill(spill);
                setNote(spill.length === 1 ? 'They’re on a new page after this one.' : `They’re on ${spill.length} new pages after this one.`);
              }}
            >
              Put them on a new page
            </button>
          )}
        </div>
      )}

      <div class="nb-paper-area" ref={areaRef}>
        <div class="nb-zoom" ref={zoomRef} style={{ zoom: fit * userZoom }}>
          <InkHost pageId={target} sheetWidth={sheet.w} endless={false} choice={choice} onReady={setInk} onState={setInkState}>
            <AlbumSheet
              album={album}
              sheet={sheet}
              photos={mode === 'photos'}
              shown={shown}
              pictures={pictures}
              selected={selected}
              allowPhotos={allowPhotos}
              onSpot={(i) => {
                const p = shown[i];
                if (selected === i && p?.picture) setViewing(p.id);
                else setSelected(i);
              }}
            />
          </InkHost>
        </div>
      </div>

      {viewing && viewerPhotos.length > 0 && <PhotoViewer photos={viewerPhotos} start={Math.max(0, viewerPhotos.findIndex((p) => p.id === viewing))} onClose={() => setViewing(null)} />}
    </div>
  );
}

/** Every photo in the album (the notebook's album pages in order), for the viewer; or this page's alone. */
function useViewerPhotos(notebook: string | undefined, target: string, album: Album, pictures: Map<string, string>): ViewerPhoto[] {
  const others = useLive(
    async (s) => {
      if (!notebook) return [];
      return pagesIn(await s.all('page'), notebook)
        .filter((p) => p.album)
        .map((p) => ({ id: p.id, album: p.album! }));
    },
    [notebook],
  );
  const pages = others?.length ? others.map((p) => (p.id === target ? { id: p.id, album } : p)) : [{ id: target, album }];
  const all = pages.flatMap((p) =>
    spots(p.album)
      .filter((x): x is AlbumPhoto => !!x?.picture)
      .map((x) => ({ id: x.id, page: p.id, picture: x.picture!, caption: x.caption.trim(), line: dateLine(p.album) })),
  );
  // This page's pictures are loaded already; the viewer loads the rest itself.
  return all.map((p) => ({ ...p, data: pictures.get(p.picture) }));
}

/** The page's title, above the sheet (it names the page in the strip and in search). */
function AlbumTitle({ target, title }: { target: string; title: string }) {
  const store = useStore();
  const [t, setT] = useState(title);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => setT(title), [target]);
  return (
    <input
      class="field scrap-title"
      value={t}
      placeholder="Page title (optional)"
      aria-label="Page title"
      onInput={(e) => {
        const v = (e.target as HTMLInputElement).value;
        setT(v);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void store.update(target, { title: v } as never), 400);
      }}
    />
  );
}

/** A text box that saves a moment after typing stops. */
function useTyped(value: string, save: (v: string) => void, key: unknown): [string, (v: string) => void] {
  const [v, setV] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setV(value);
  }, [value, key]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [
    v,
    (next) => {
      setV(next);
      typing.current = true;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        typing.current = false;
        save(next);
      }, 400);
    },
  ];
}

function AlbumTools({
  album,
  allowPhotos,
  busy,
  canView,
  commit,
  tidy,
  addPhotos,
  view,
  selected,
  select,
  replace,
  openPhoto,
}: {
  album: Album;
  allowPhotos: boolean;
  busy: boolean;
  canView: boolean;
  commit: (a: Album) => void;
  tidy: (before: Album, after: Album) => Promise<void>;
  addPhotos: (files: FileList | null) => void;
  view: () => void;
  selected: number | null;
  select: (i: number | null) => void;
  replace: (files: FileList | null, i: number) => void;
  openPhoto: (id: string) => void;
}) {
  const many = useRef<HTMLInputElement>(null);
  const one = useRef<HTMLInputElement>(null);
  const latest = useRef(album);
  latest.current = album;
  const [place, setPlace] = useTyped(album.place, (v) => commit({ ...latest.current, place: v }), null);
  const shown = spots(album);
  const at = selected !== null && selected < album.layout ? selected : null;
  const picked = at !== null ? shown[at] : null;
  const [caption, setCaption] = useTyped(picked?.caption ?? '', (v) => at !== null && commit(setSpot(latest.current, at, { caption: v }, newId)), at);

  return (
    <div class="scrap-tools">
      <div class="scrap-add">
        {allowPhotos && (
          <>
            <button type="button" class="btn btn-primary" disabled={busy} onClick={() => many.current?.click()}>
              + Add photos
            </button>
            <input
              ref={many}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const input = e.target as HTMLInputElement;
                addPhotos(input.files);
                input.value = '';
              }}
            />
          </>
        )}
        {canView && (
          <button type="button" class="btn" onClick={view}>
            View album
          </button>
        )}
      </div>
      <div class="scrap-add">
        <Choice
          label="Photos a page"
          options={LAYOUTS.map((l) => ({ key: String(l.key), label: String(l.key) }))}
          value={String(album.layout)}
          onChange={(v) => {
            select(null);
            commit(setLayout(latest.current, Number(v) as AlbumLayout));
          }}
        />
        <label class="scrap-pick">
          <span class="label">Paper</span>
          <select class="field" value={album.paper} onChange={(e) => commit({ ...latest.current, paper: (e.target as HTMLSelectElement).value as Album['paper'] })}>
            {PAPERS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div class="scrap-add album-when">
        <label class="scrap-pick">
          <span class="label">Date</span>
          <input class="field" type="date" value={album.date} onChange={(e) => commit({ ...latest.current, date: (e.target as HTMLInputElement).value })} />
        </label>
        <label class="scrap-pick album-place">
          <span class="label">Place</span>
          <input class="field" value={place} placeholder="Where, if you like" onInput={(e) => setPlace((e.target as HTMLInputElement).value)} />
        </label>
      </div>

      {at !== null && (
        <div class="scrap-picked" role="group" aria-label={`Photo ${at + 1}`}>
          <div class="scrap-picked-row">
            <span class="label">Photo {at + 1}</span>
            {allowPhotos && (
              <>
                <button type="button" class="btn btn-small" disabled={busy} onClick={() => one.current?.click()}>
                  {picked?.picture ? 'Change photo' : 'Choose photo'}
                </button>
                <input
                  ref={one}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const input = e.target as HTMLInputElement;
                    replace(input.files, at);
                    input.value = '';
                  }}
                />
              </>
            )}
            {picked?.picture && (
              <button type="button" class="btn btn-small" onClick={() => openPhoto(picked.id)}>
                View
              </button>
            )}
            <button
              type="button"
              class="btn btn-small"
              disabled={at === 0}
              onClick={() => {
                commit(swap(latest.current, at, at - 1, newId));
                select(at - 1);
              }}
            >
              Move earlier
            </button>
            <button
              type="button"
              class="btn btn-small"
              disabled={at === album.layout - 1}
              onClick={() => {
                commit(swap(latest.current, at, at + 1, newId));
                select(at + 1);
              }}
            >
              Move later
            </button>
            {picked?.picture && (
              <button
                type="button"
                class="btn btn-small"
                onClick={async () => {
                  const before = latest.current;
                  const next = clearSpot(before, at, newId);
                  commit(next);
                  await tidy(before, next);
                }}
              >
                Remove photo
              </button>
            )}
            <button type="button" class="btn btn-small" onClick={() => select(null)}>
              Done
            </button>
          </div>
          <div class="scrap-picked-row">
            <Choice
              label="Show"
              options={[
                { key: 'fill', label: 'Fill the spot' },
                { key: 'whole', label: 'Whole photo' },
              ]}
              value={picked?.fit ?? 'fill'}
              onChange={(fit) => commit(setSpot(latest.current, at, { fit }, newId))}
            />
          </div>
          <div class="scrap-picked-row">
            <input class="field" value={caption} placeholder="Caption (optional)" aria-label={`Caption for photo ${at + 1}`} onInput={(e) => setCaption((e.target as HTMLInputElement).value)} />
          </div>
        </div>
      )}
    </div>
  );
}

function AlbumSheet({
  album,
  sheet,
  photos,
  shown,
  pictures,
  selected,
  allowPhotos,
  onSpot,
}: {
  album: Album;
  sheet: Sheet;
  photos: boolean;
  shown: (AlbumPhoto | null)[];
  pictures: Map<string, string>;
  selected: number | null;
  allowPhotos: boolean;
  onSpot: (i: number) => void;
}) {
  const rects = spotRects(album.layout, sheet);
  const head = headerRect(sheet);
  const line = dateLine(album);
  return (
    <div class={`scrap-sheet album-sheet scrap-paper-${album.paper}${photos ? ' album-photos' : ''}`} style={{ width: `${sheet.w}px`, height: `${sheet.h}px` }}>
      <p class="album-line" style={{ ...box(head), fontSize: `${Math.round(head.h * 0.62)}px` }}>
        {line}
      </p>
      {rects.map((r, i) => {
        const p = shown[i];
        const data = p?.picture ? pictures.get(p.picture) : undefined;
        const name = p?.picture ? `Photo ${i + 1}${p.caption.trim() ? `: ${p.caption.trim()}` : ''}` : `Photo ${i + 1}: empty${allowPhotos ? ', add a photo' : ''}`;
        return (
          <div key={i}>
            <button
              type="button"
              class={`album-spot${selected === i ? ' picked' : ''}${p?.picture ? '' : ' empty'}`}
              style={box(r.photo)}
              aria-label={name}
              aria-pressed={selected === i}
              tabIndex={photos ? 0 : -1}
              onClick={() => onSpot(i)}
            >
              {p?.picture ? data ? <img src={data} alt="" draggable={false} class={`fit-${p.fit}`} /> : null : <span class="album-add">{allowPhotos ? 'Add a photo' : 'Photo'}</span>}
            </button>
            {!!p?.caption.trim() && (
              <p class="album-caption" style={{ ...box(r.caption), fontSize: `${Math.round(r.caption.h * 0.5)}px` }}>
                {p.caption}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A page's layout, small, for the notebook's page strip: its paper and photos. */
export function AlbumMini({ album, size }: { album: Album; size: PageSize }) {
  const sheet = scrapSheet(size);
  const shown = spots(album);
  const pictures = usePictures(shown.map((p) => p?.picture).filter((x): x is string => !!x));
  const pct = (r: Rect) => ({ left: `${(r.x / sheet.w) * 100}%`, top: `${(r.y / sheet.h) * 100}%`, width: `${(r.w / sheet.w) * 100}%`, height: `${(r.h / sheet.h) * 100}%` });
  return (
    <span class={`album-mini scrap-paper-${album.paper}`}>
      {spotRects(album.layout, sheet).map((r, i) => {
        const p = shown[i];
        const data = p?.picture ? pictures.get(p.picture) : undefined;
        return <span key={i} class={`album-mini-spot${p?.picture ? '' : ' empty'}`} style={pct(r.photo)}>{data && <img src={data} alt="" class={`fit-${p!.fit}`} />}</span>;
      })}
    </span>
  );
}
