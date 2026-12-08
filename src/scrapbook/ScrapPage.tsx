// A scrapbook page: photos, stickers, washi tape and words placed on a sheet, with the pen
// over everything. Arrange moves, resizes and turns pieces; Write is the notebook pen.
// Used for scrapbook pages and for scrapbook page templates (`target` is the page's or template's id).

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import type { PageSize, Scrap, ScrapFrame, ScrapPiece } from '../db/model';
import type { Store } from '../db/store';
import type { InkLayer, InkState } from '../ink/layer';
import { newId } from '../lib/id';
import { savePicture } from '../boards/pictures';
import { InkHost, InkToolbar, usePenChoice, WriteSwitch, ZoomControls } from '../notebooks/InkTools';
import { PageZoom } from '../notebooks/zoom';
import {
  addPiece,
  COLOURS,
  duplicate,
  emptyScrap,
  FRAMES,
  inLayers,
  moveBy,
  PAPERS,
  PATTERNS,
  pieceDefaults,
  pieceLabel,
  removePiece,
  resizeTo,
  restack,
  rotateTo,
  scrapSheet,
  scrapText,
  TAPES,
  tornPath,
  update,
  WORD_STYLES,
  wordsHeight,
  type Sheet,
} from './scrap';
import { STICKERS, sticker } from './stickers';
import './scrapbook.css';

type Mode = 'arrange' | 'write';
type Drag = { kind: 'move' | 'resize' | 'rotate'; id: string; start: ScrapPiece; from: [number, number]; moved: boolean };

let saving: Promise<void> = Promise.resolve();

/** Saves a page's (or template's) pieces, one save at a time, with its words for search. */
function saveScrap(store: Store, id: string, scrap: Scrap): Promise<void> {
  saving = saving.then(() => store.update(id, { scrap, text: scrapText(scrap) } as never).then(() => undefined)).catch(() => undefined);
  return saving;
}

function usePictures(ids: string[]) {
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

export function ScrapWorkspace({ target, stored, size, title, allowPhotos = true }: { target: string; stored: Scrap | undefined; size: PageSize; title: string; allowPhotos?: boolean }) {
  const store = useStore();
  const sheet = scrapSheet(size);
  const [scrap, setScrap] = useState<Scrap>(stored ?? emptyScrap());
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('arrange');
  const [pen, setPen] = usePenChoice();
  const [ink, setInk] = useState<InkLayer | null>(null);
  const [inkState, setInkState] = useState<InkState>({ canUndo: false, canRedo: false, strokes: 0, selected: 0 });
  const dragging = useRef(false);
  const mine = useRef<string>(JSON.stringify(stored ?? null)); // what this screen last saved

  // A change from elsewhere (another device) comes in when nothing is being moved here.
  useEffect(() => {
    const now = JSON.stringify(stored ?? null);
    if (now === mine.current || dragging.current) return;
    mine.current = now;
    setScrap(stored ?? emptyScrap());
  }, [stored]);
  useEffect(() => {
    setSelected(null);
    setMode('arrange');
  }, [target]);

  const commit = (next: Scrap) => {
    setScrap(next);
    mine.current = JSON.stringify(next);
    void saveScrap(store, target, next);
  };
  const setPieces = (pieces: ScrapPiece[]) => commit({ ...scrap, pieces });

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

  const choice = mode === 'arrange' ? { ...pen, off: true } : pen;
  const picked = scrap.pieces.find((p) => p.id === selected) ?? null;

  return (
    <div class="scrap-workspace">
      <ScrapTitle target={target} title={title} />
      <div class="scrap-bar">
        <div class="segmented" role="group" aria-label="What a tap or the pen does">
          <button type="button" aria-pressed={mode === 'arrange'} onClick={() => setMode('arrange')}>
            Arrange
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

      {mode === 'arrange' ? (
        <ScrapTools
          scrap={scrap}
          sheet={sheet}
          target={target}
          picked={picked}
          allowPhotos={allowPhotos}
          commit={commit}
          setPieces={setPieces}
          select={setSelected}
        />
      ) : (
        <>
          <div class="nb-ink-row">
            <InkToolbar choice={pen} set={setPen} state={inkState} layer={ink} />
          </div>
          <WriteSwitch choice={pen} set={setPen} floating />
        </>
      )}

      <div class="nb-paper-area" ref={areaRef}>
        <div class="nb-zoom" ref={zoomRef} style={{ zoom: fit * userZoom }}>
          <InkHost pageId={target} sheetWidth={sheet.w} endless={false} choice={choice} onReady={setInk} onState={setInkState}>
            <ScrapSheet
              scrap={scrap}
              sheet={sheet}
              arrange={mode === 'arrange'}
              scale={fit * userZoom}
              selected={selected}
              select={setSelected}
              preview={(pieces) => {
                dragging.current = true;
                setScrap({ ...scrap, pieces });
              }}
              done={(pieces) => {
                dragging.current = false;
                setPieces(pieces);
              }}
            />
          </InkHost>
        </div>
      </div>
    </div>
  );
}

/** The page's title, above the sheet (it names the page in the strip and in search). */
function ScrapTitle({ target, title }: { target: string; title: string }) {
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

function ScrapSheet({
  scrap,
  sheet,
  arrange,
  scale,
  selected,
  select,
  preview,
  done,
}: {
  scrap: Scrap;
  sheet: Sheet;
  arrange: boolean;
  scale: number;
  selected: string | null;
  select: (id: string | null) => void;
  preview: (pieces: ScrapPiece[]) => void;
  done: (pieces: ScrapPiece[]) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const latest = useRef(scrap.pieces);
  latest.current = scrap.pieces;
  const pictures = usePictures(scrap.pieces.map((p) => p.picture ?? '').filter(Boolean));

  const toPage = (e: PointerEvent): [number, number] => {
    const r = el.current!.getBoundingClientRect();
    return [((e.clientX - r.left) * sheet.w) / r.width, ((e.clientY - r.top) * sheet.h) / r.height];
  };

  const start = (e: PointerEvent, kind: Drag['kind'], p: ScrapPiece) => {
    if (!arrange || e.button > 0) return;
    e.stopPropagation();
    e.preventDefault();
    select(p.id);
    drag.current = { kind, id: p.id, start: p, from: toPage(e), moved: false };
    el.current!.setPointerCapture(e.pointerId);
  };

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = toPage(e);
    if (!d.moved && Math.hypot(x - d.from[0], y - d.from[1]) < 3) return;
    d.moved = true;
    const change = d.kind === 'move' ? moveBy(d.start, x - d.from[0], y - d.from[1], sheet) : d.kind === 'resize' ? resizeTo(d.start, x, y, d.start) : { rot: rotateTo(d.start, x, y) };
    preview(update(latest.current, d.id, change));
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) done(latest.current);
  };

  const keys = (e: KeyboardEvent, p: ScrapPiece) => {
    const step = e.shiftKey ? 20 : 4;
    const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (by[e.key]) {
      e.preventDefault();
      done(update(latest.current, p.id, moveBy(p, by[e.key][0], by[e.key][1], sheet)));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      select(null);
      done(removePiece(latest.current, p.id));
    }
  };

  const handle = Math.round(30 / Math.max(0.2, scale)); // stays about 30 px on screen
  const sel = arrange ? scrap.pieces.find((p) => p.id === selected) : undefined;

  return (
    <div
      ref={el}
      class={`scrap-sheet scrap-paper-${scrap.paper} scrap-pattern-${scrap.pattern} ${arrange ? 'is-arrange' : 'is-write'}`}
      style={{ width: `${sheet.w}px`, height: `${sheet.h}px`, '--handle': `${handle}px` }}
      onPointerDown={() => arrange && select(null)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {inLayers(scrap.pieces).map((p) => (
        <div
          key={p.id}
          class={`scrap-piece piece-${p.type}${p.id === selected && arrange ? ' is-picked' : ''}`}
          style={box(p)}
          tabIndex={arrange ? 0 : -1}
          role={arrange ? 'button' : 'img'}
          aria-label={pieceLabel(p, p.type === 'sticker' ? sticker(p.sticker).label : undefined)}
          aria-pressed={arrange ? p.id === selected : undefined}
          onPointerDown={(e) => start(e, 'move', p)}
          onFocus={() => arrange && select(p.id)}
          onKeyDown={(e) => keys(e, p)}
        >
          <PieceBody p={p} picture={p.picture ? pictures.get(p.picture) : undefined} />
        </div>
      ))}
      {sel && (
        <div class="scrap-handles" style={{ ...box(sel), zIndex: 100000 }} aria-hidden="true">
          <span class="scrap-rotate" onPointerDown={(e) => start(e, 'rotate', sel)} title="Drag to turn" />
          <span class="scrap-resize" onPointerDown={(e) => start(e, 'resize', sel)} title="Drag to resize" />
        </div>
      )}
      {!scrap.pieces.length && arrange && <p class="scrap-empty">Add a photo, a sticker, some tape or words from the bar above, then drag them about. Write switches to the pen.</p>}
    </div>
  );
}

function box(p: ScrapPiece) {
  return { left: `${p.cx - p.w / 2}px`, top: `${p.cy - p.h / 2}px`, width: `${p.w}px`, height: `${p.h}px`, transform: `rotate(${p.rot}deg)`, zIndex: p.z };
}

function PieceBody({ p, picture }: { p: ScrapPiece; picture?: string }) {
  if (p.type === 'photo') {
    const frame = p.frame ?? 'plain';
    return (
      <div class={`scrap-photo frame-${frame}`} style={frame === 'torn' ? { clipPath: tornPath(p.id) } : undefined}>
        {picture ? <img src={picture} alt="" draggable={false} /> : <span class="scrap-photo-empty">Add a photo</span>}
        {frame === 'instant' && (
          <span class="scrap-caption" style={{ fontSize: `${Math.max(10, Math.round(p.h * 0.065))}px` }}>
            {p.caption}
          </span>
        )}
      </div>
    );
  }
  if (p.type === 'sticker') return <svg class="scrap-sticker" viewBox="0 0 100 100" style={{ color: `var(--scrap-c-${p.colour ?? 'sun'})` }} dangerouslySetInnerHTML={{ __html: sticker(p.sticker).svg }} />;
  if (p.type === 'tape') return <div class={`scrap-tape tape-${p.pattern ?? 'plain'}`} style={{ '--c': `var(--scrap-c-${p.colour ?? 'rose'})` }} />;
  return (
    <div class={`scrap-words words-${p.style ?? 'plain'}`} style={{ fontSize: `${p.size ?? 32}px`, color: `var(--scrap-c-${p.colour ?? 'navy'})` }}>
      {p.words}
    </div>
  );
}

function Swatches({ value, onPick, label }: { value: string | undefined; onPick: (c: string) => void; label: string }) {
  return (
    <div class="swatches" role="radiogroup" aria-label={label}>
      {COLOURS.map((c) => (
        <button key={c.key} type="button" role="radio" aria-checked={value === c.key} aria-label={c.label} title={c.label} class="swatch" style={{ '--c': `var(--scrap-c-${c.key})` }} onClick={() => onPick(c.key)} />
      ))}
    </div>
  );
}

function Pick<T extends string>({ label, options, value, onPick }: { label: string; options: { key: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <label class="scrap-pick">
      <span class="label">{label}</span>
      <select class="field" value={value} onChange={(e) => onPick((e.target as HTMLSelectElement).value as T)}>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ScrapTools({
  scrap,
  sheet,
  target,
  picked,
  allowPhotos,
  commit,
  setPieces,
  select,
}: {
  scrap: Scrap;
  sheet: Sheet;
  target: string;
  picked: ScrapPiece | null;
  allowPhotos: boolean;
  commit: (s: Scrap) => void;
  setPieces: (p: ScrapPiece[]) => void;
  select: (id: string | null) => void;
}) {
  const store = useStore();
  const [stickers, setStickers] = useState<'add' | 'change' | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const replace = useRef<HTMLInputElement>(null);

  const add = (type: ScrapPiece['type'], extra: Partial<ScrapPiece> = {}) => {
    const id = newId();
    setPieces(addPiece(scrap.pieces, pieceDefaults(type, sheet, extra), sheet, id));
    select(id);
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      let pieces = scrap.pieces;
      let last = '';
      for (const f of Array.from(files)) {
        const pic = await savePicture(store, target, f);
        last = newId();
        pieces = addPiece(pieces, pieceDefaults('photo', sheet, { picture: pic.id, w: pic.w, h: pic.h }), sheet, last);
      }
      setPieces(pieces);
      select(last);
    } finally {
      setBusy(false);
    }
  };

  const change = (c: Partial<ScrapPiece>) => picked && setPieces(update(scrap.pieces, picked.id, c));

  /** A circle frame squares the photo; leaving it gives the photo its own shape back. */
  const pickFrame = async (frame: ScrapFrame) => {
    if (!picked) return;
    if (frame === 'circle') return change({ frame, h: picked.w });
    if (picked.frame !== 'circle') return change({ frame });
    const pic = picked.picture ? await store.get<'picture'>(picked.picture) : undefined;
    const ratio = pic && pic.w && pic.h ? pic.h / pic.w : 3 / 4;
    change({ frame, h: Math.round(picked.w * ratio) });
  };

  /** Takes a photo piece away, and its picture if nothing else on the page shows it. */
  const removePicked = async () => {
    if (!picked) return;
    const rest = removePiece(scrap.pieces, picked.id);
    select(null);
    setPieces(rest);
    if (picked.picture && !rest.some((p) => p.picture === picked.picture)) await store.remove(picked.picture);
  };

  const setPhoto = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f || !picked) return;
    setBusy(true);
    try {
      const old = picked.picture;
      const pic = await savePicture(store, target, f);
      const h = Math.round((picked.w * pic.h) / pic.w);
      const rest = update(scrap.pieces, picked.id, { picture: pic.id, h: picked.frame === 'circle' ? picked.w : h });
      setPieces(rest);
      if (old && !rest.some((p) => p.picture === old)) await store.remove(old);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="scrap-tools">
      <div class="scrap-add" role="group" aria-label="Add to the page">
        {allowPhotos && (
          <>
            <button type="button" class="btn" disabled={busy} onClick={() => file.current?.click()}>
              {busy ? 'Adding…' : '+ Photo'}
            </button>
            <input
              ref={file}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void addPhotos((e.target as HTMLInputElement).files);
                (e.target as HTMLInputElement).value = '';
              }}
            />
          </>
        )}
        <button type="button" class="btn" onClick={() => add('photo')}>
          + Photo frame
        </button>
        <button type="button" class="btn" aria-expanded={stickers === 'add'} onClick={() => setStickers(stickers === 'add' ? null : 'add')}>
          + Sticker
        </button>
        <button type="button" class="btn" onClick={() => add('tape')}>
          + Tape
        </button>
        <button type="button" class="btn" onClick={() => add('words')}>
          + Words
        </button>
        <Pick label="Paper" options={PAPERS} value={scrap.paper} onPick={(paper) => commit({ ...scrap, paper })} />
        <Pick label="Pattern" options={PATTERNS} value={scrap.pattern} onPick={(pattern) => commit({ ...scrap, pattern })} />
      </div>

      {stickers && (
        <div class="sticker-grid" role="group" aria-label="Stickers">
          {STICKERS.map((s) => (
            <button
              key={s.key}
              type="button"
              class="sticker-choice"
              aria-label={s.label}
              title={s.label}
              onClick={() => {
                if (stickers === 'change' && picked) change({ sticker: s.key });
                else add('sticker', { sticker: s.key });
                setStickers(null);
              }}
            >
              <svg viewBox="0 0 100 100" style={{ color: `var(--scrap-c-${stickers === 'change' && picked?.colour ? picked.colour : 'violet'})` }} dangerouslySetInnerHTML={{ __html: s.svg }} />
            </button>
          ))}
        </div>
      )}

      {picked && (
        <div class="scrap-picked" role="group" aria-label={`Chosen: ${pieceLabel(picked, picked.type === 'sticker' ? sticker(picked.sticker).label : undefined)}`}>
          <div class="scrap-picked-row">
            <span class="label">{pieceLabel(picked, picked.type === 'sticker' ? sticker(picked.sticker).label : undefined)}</span>
            <button type="button" class="btn btn-small" onClick={() => setPieces(restack(scrap.pieces, picked.id, 'front'))}>
              Front
            </button>
            <button type="button" class="btn btn-small" onClick={() => setPieces(restack(scrap.pieces, picked.id, 'back'))}>
              Back
            </button>
            <button
              type="button"
              class="btn btn-small"
              onClick={() => {
                const id = newId();
                setPieces(duplicate(scrap.pieces, picked.id, id, sheet));
                select(id);
              }}
            >
              Copy
            </button>
            <button type="button" class="btn btn-small" onClick={() => change({ rot: 0 })} disabled={!picked.rot}>
              Straighten
            </button>
            <button type="button" class="btn btn-small" onClick={() => void removePicked()}>
              Delete
            </button>
          </div>

          {picked.type === 'photo' && (
            <div class="scrap-picked-row">
              <Pick label="Frame" options={FRAMES} value={picked.frame ?? 'plain'} onPick={(frame) => void pickFrame(frame as ScrapFrame)} />
              {allowPhotos && (
                <>
                  <button type="button" class="btn btn-small" disabled={busy} onClick={() => replace.current?.click()}>
                    {picked.picture ? 'Change photo' : 'Choose photo'}
                  </button>
                  <input
                    ref={replace}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      void setPhoto((e.target as HTMLInputElement).files);
                      (e.target as HTMLInputElement).value = '';
                    }}
                  />
                </>
              )}
              {picked.frame === 'instant' && (
                <input class="field" value={picked.caption ?? ''} placeholder="Caption" aria-label="Caption" onInput={(e) => change({ caption: (e.target as HTMLInputElement).value })} />
              )}
            </div>
          )}
          {picked.type === 'sticker' && (
            <div class="scrap-picked-row">
              <Swatches label="Sticker colour" value={picked.colour} onPick={(colour) => change({ colour })} />
              <button type="button" class="btn btn-small" aria-expanded={stickers === 'change'} onClick={() => setStickers(stickers === 'change' ? null : 'change')}>
                Change sticker
              </button>
            </div>
          )}
          {picked.type === 'tape' && (
            <div class="scrap-picked-row">
              <Pick label="Tape" options={TAPES} value={picked.pattern ?? 'plain'} onPick={(pattern) => change({ pattern })} />
              <Swatches label="Tape colour" value={picked.colour} onPick={(colour) => change({ colour })} />
            </div>
          )}
          {picked.type === 'words' && (
            <div class="scrap-picked-row">
              <textarea
                class="field scrap-words-field"
                rows={2}
                value={picked.words ?? ''}
                aria-label="Words"
                onInput={(e) => {
                  const words = (e.target as HTMLTextAreaElement).value;
                  change({ words, h: wordsHeight(words, picked.size ?? 32, picked.style ?? 'plain') });
                }}
              />
              <Pick label="Style" options={WORD_STYLES} value={picked.style ?? 'plain'} onPick={(style) => change({ style, h: wordsHeight(picked.words ?? '', picked.size ?? 32, style) })} />
              <Swatches label="Words colour" value={picked.colour} onPick={(colour) => change({ colour })} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
