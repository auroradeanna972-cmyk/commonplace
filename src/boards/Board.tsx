// One board: an endless space you move about with a finger, the mouse or a touchpad,
// with sticky notes and text boxes you add, move, resize and type in.
//
// Moving about: drag the empty space (or scroll); pinch, Ctrl and the wheel, or the
// − / + buttons zoom. Notes: tap to pick one, tap it again (or double-click) to type,
// drag to move, drag the corner to resize. Double-click empty space for a new sticky.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, setSection } from '../app/router';
import type { BoardCard, CardStyle, NoteItem, StickyColour } from '../db/model';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { openRef } from '../pages/PageBody';
import { docHtml } from '../pages/docHtml';
import { createTopic } from '../topics/TopicPicker';
import { clampScale, fitView, newCard, resized, STICKY_COLOURS, STICKY_SIZES, FOCUS_KEY, toBoard, toFront, updateCard, zoomAt, type View } from './boards';

const viewKey = (id: string) => `commonplace.boardView.${id}`;

function savedView(id: string): View | null {
  try {
    const v = JSON.parse(localStorage.getItem(viewKey(id)) ?? 'null') as View | null;
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { ...v, scale: clampScale(v.scale) } : null;
  } catch {
    return null;
  }
}

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; v: View; moved: boolean }
  | { kind: 'move'; card: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; target: EventTarget | null }
  | { kind: 'resize'; card: string; sx: number; sy: number; w: number; h: number }
  | { kind: 'pinch'; d0: number; s0: number; mid: [number, number]; v: View };

export function Board({ id }: { id: string }) {
  const store = useStore();
  const board = useLive((s) => s.get<'board'>(id), [id]);
  const notes = useLive(async (s) => new Map((await s.all('note')).map((n) => [n.id, n] as [string, NoteItem])), []);
  const [cards, setCards] = useState<BoardCard[]>([]);
  const [view, setView] = useState<View | null>(() => savedView(id));
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, [number, number]>());
  const viewRef = useRef(view);
  viewRef.current = view;
  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  useEffect(() => {
    setSection('board');
    return () => setSection(null);
  }, []);

  // The board's cards, unless you're in the middle of moving one.
  useEffect(() => {
    if (board && !gesture.current) setCards(board.cards);
  }, [board]);

  // First visit: fit everything in. Coming from a link to a note: show that note.
  useLayoutEffect(() => {
    if (!board || !area.current) return;
    const focus = sessionStorage.getItem(FOCUS_KEY);
    const r = area.current.getBoundingClientRect();
    if (focus) {
      sessionStorage.removeItem(FOCUS_KEY);
      const c = board.cards.find((x) => x.item === focus);
      if (c) {
        setSelected(c.id);
        setView(fitView([c], r.width, r.height, 48));
        return;
      }
    }
    if (!viewRef.current) setView(fitView(board.cards, r.width, r.height));
  }, [!!board]);

  // Remember where you were on this board, on this device.
  useEffect(() => {
    if (!view) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(viewKey(id), JSON.stringify(view));
      } catch {
        /* not kept: fine */
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [view]);

  const saveCards = (next: BoardCard[]) => {
    setCards(next);
    void store.update<'board'>(id, { cards: next });
  };

  // Scrolling pans; Ctrl and the wheel (or a touchpad pinch) zooms where the pointer is.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.board-card.editing')) return; // scrolling inside a note you're typing in
      e.preventDefault();
      const v = viewRef.current;
      if (!v) return;
      const r = el.getBoundingClientRect();
      if (e.ctrlKey) {
        const step = Math.max(-50, Math.min(50, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
        setView(zoomAt(v, v.scale * Math.exp(-step / 250), e.clientX - r.left, e.clientY - r.top));
      } else {
        const k = e.deltaMode === 1 ? 16 : 1;
        setView({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX) * k, y: v.y - (e.shiftKey ? 0 : e.deltaY) * k });
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [!!board]);

  const local = (e: PointerEvent): [number, number] => {
    const r = area.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const down = (e: PointerEvent) => {
    if (!view || e.button > 0) return;
    const target = e.target as Element;
    const cardEl = target.closest<HTMLElement>('.board-card');
    const cardId = cardEl?.dataset.card ?? null;
    // Inside the note you're typing in, the editor has the pointer (except the grip and corner).
    if (cardId && cardId === editing && !target.closest('.card-grip, .card-resize')) return;
    if (target.closest('.board-tools')) return;
    pointers.current.set(e.pointerId, local(e));
    area.current!.setPointerCapture(e.pointerId);

    if (pointers.current.size === 2) {
      // A second finger: pinch to zoom (any move in progress is put back).
      if (gesture.current?.kind === 'move' && board) setCards(cardsRef.current);
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: 'pinch', d0: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), s0: view.scale, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: view };
      return;
    }
    const [x, y] = local(e);
    const card = cardId ? cards.find((c) => c.id === cardId) : undefined;
    if (card && target.closest('.card-resize')) gesture.current = { kind: 'resize', card: card.id, sx: x, sy: y, w: card.w, h: card.h };
    else if (card) gesture.current = { kind: 'move', card: card.id, sx: x, sy: y, ox: card.x, oy: card.y, moved: false, target: e.target };
    else gesture.current = { kind: 'pan', sx: x, sy: y, v: view, moved: false };
  };

  const move = (e: PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g || !view) return;
    if (g.kind === 'pinch') {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const z = zoomAt(g.v, (g.s0 * d) / g.d0, g.mid[0], g.mid[1]);
      setView({ ...z, x: z.x + mid[0] - g.mid[0], y: z.y + mid[1] - g.mid[1] });
      return;
    }
    const dx = p[0] - g.sx;
    const dy = p[1] - g.sy;
    if (g.kind === 'pan') {
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      setView({ ...g.v, x: g.v.x + dx, y: g.v.y + dy });
    } else if (g.kind === 'move') {
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      setCards(updateCard(cardsRef.current, g.card, { x: Math.round(g.ox + dx / view.scale), y: Math.round(g.oy + dy / view.scale) }));
    } else if (g.kind === 'resize') {
      const c = cardsRef.current.find((x) => x.id === g.card);
      if (c) setCards(updateCard(cardsRef.current, g.card, resized({ ...c, w: g.w, h: g.h }, dx / view.scale, dy / view.scale)));
    }
  };

  const up = (e: PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === 'pinch') {
      if (!pointers.current.size) gesture.current = null;
      else gesture.current = null; // lift both fingers before moving again
      return;
    }
    gesture.current = null;
    if (!g) return;
    if (g.kind === 'pan' && !g.moved) {
      setSelected(null);
      setEditing(null);
      setConfirmRemove(false);
    } else if (g.kind === 'move' && !g.moved) {
      // A tap on a link inside a note opens it; otherwise pick the note, then type in it.
      if ((g.target as Element | null)?.closest?.('a[href]') && editing !== g.card) return;
      if (selected === g.card) setEditing(g.card);
      else {
        setSelected(g.card);
        setEditing(null);
        setConfirmRemove(false);
        const front = toFront(cardsRef.current, g.card);
        if (front) saveCards(front);
      }
    } else if (g.kind === 'move' || g.kind === 'resize') {
      saveCards(cardsRef.current);
    }
  };

  // A link in a note shouldn't open when the tap was really the start of a drag.
  const click = (e: MouseEvent) => {
    const a = (e.target as Element).closest('a[href]');
    if (a && (e.target as Element).closest('.board-card') && !(e.target as Element).closest('.board-card.editing')) {
      e.preventDefault();
      const ref = a.getAttribute('data-ref');
      if (ref) openRef(ref);
      else window.open((a as HTMLAnchorElement).href, '_blank', 'noopener');
    }
  };

  /** A new note on the board, centred where you asked (or the middle of the screen), ready to type in. */
  const add = async (style: CardStyle, at?: [number, number]) => {
    if (!view || !area.current) return;
    const r = area.current.getBoundingClientRect();
    const [cx, cy] = toBoard(view, at?.[0] ?? r.width / 2, at?.[1] ?? r.height / 2);
    const note = await store.create('note', { doc: null, text: '', links: [] });
    const last = cards.filter((c) => c.style === 'sticky').sort((a, b) => b.z - a.z)[0];
    const card = newCard(cards, note.id, cx, cy, style, last?.colour);
    saveCards([...cards, card]);
    setSelected(card.id);
    setEditing(card.id);
  };

  const dbl = (e: MouseEvent) => {
    if ((e.target as Element).closest('.board-card, .board-tools')) {
      const c = (e.target as Element).closest<HTMLElement>('.board-card');
      if (c?.dataset.card && c.dataset.card !== editing) {
        setSelected(c.dataset.card);
        setEditing(c.dataset.card);
      }
      return;
    }
    void add('sticky', local(e as PointerEvent));
  };

  const zoomBy = (f: number) => {
    if (!view || !area.current) return;
    const r = area.current.getBoundingClientRect();
    setView(zoomAt(view, view.scale * f, r.width / 2, r.height / 2));
  };
  const fit = () => {
    if (!area.current) return;
    const r = area.current.getBoundingClientRect();
    setView(fitView(cards, r.width, r.height));
  };

  const sel = cards.find((c) => c.id === selected);
  const selNote = sel ? notes?.get(sel.item) : undefined;

  const remove = async () => {
    if (!sel) return;
    if (selNote?.text.trim() && !confirmRemove) return setConfirmRemove(true);
    saveCards(cards.filter((c) => c.id !== sel.id));
    // The note goes too unless it's somewhere else as well.
    const elsewhere = (await store.referencedBy(sel.item)).some((i) => i.kind === 'board' && i.id !== id);
    if (!elsewhere && !cards.some((c) => c.id !== sel.id && c.item === sel.item)) await store.remove(sel.item);
    setSelected(null);
    setEditing(null);
    setConfirmRemove(false);
  };

  // Keys: Escape stops typing (then lets go of the note); Delete removes the picked note.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editing) setEditing(null);
        else setSelected(null);
        setConfirmRemove(false);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !editing && !(e.target as Element).closest('input, textarea, [contenteditable="true"]')) {
        e.preventDefault();
        void remove();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  if (board === undefined) return null;
  if (!board || board.deleted)
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>This board isn’t here</h2>
          <p>
            It may have been deleted. <a href="#/boards">Go to Boards</a>
          </p>
        </div>
      </div>
    );

  const sorted = cards.slice().sort((a, b) => a.z - b.z);

  return (
    <div class="board-screen">
      <header class="board-bar">
        <a class="back-link" href="#/boards">
          ‹ Boards
        </a>
        <TitleField id={id} title={board.title} />
        <div class="board-actions">
          <button type="button" class="btn btn-primary" onClick={() => void add('sticky')}>
            + Sticky
          </button>
          <button type="button" class="btn" onClick={() => void add('text')}>
            + Text
          </button>
          <span class="board-zoom" role="group" aria-label="Zoom">
            <button type="button" class="btn icon-btn" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>
              −
            </button>
            <button type="button" class="btn zoom-level" aria-label="Fit everything on screen" onClick={fit}>
              {view ? `${Math.round(view.scale * 100)}%` : ''}
            </button>
            <button type="button" class="btn icon-btn" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
              +
            </button>
          </span>
          <DeleteBoard id={id} cards={cards} />
        </div>
      </header>

      <div class="board-area" ref={area} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} onDblClick={dbl}>
        {view && (
          <div class="board-plane" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
            {sorted.map((c) => (
              <Card key={c.id} card={c} note={notes?.get(c.item)} selected={c.id === selected} editing={c.id === editing} />
            ))}
          </div>
        )}
        {!cards.length && (
          <div class="board-empty">
            <p>Add a sticky or some text to start.</p>
            <p class="caption">Drag the space to move about, pinch or Ctrl and scroll to zoom. Double-click anywhere for a sticky.</p>
          </div>
        )}
        {sel && (
          <div class="board-tools" role="toolbar" aria-label="This note">
            {confirmRemove ? (
              <>
                <span>Remove this note and its writing?</span>
                <button type="button" class="btn btn-primary" onClick={() => void remove()}>
                  Remove
                </button>
                <button type="button" class="btn" onClick={() => setConfirmRemove(false)}>
                  Keep it
                </button>
              </>
            ) : (
              <>
                <span class="segmented" role="group" aria-label="Kind">
                  {(['sticky', 'text'] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={sel.style === s} onClick={() => saveCards(updateCard(cards, sel.id, { style: s, ...(s === 'text' ? {} : { w: Math.max(sel.w, STICKY_SIZES[0].w), h: Math.max(sel.h, STICKY_SIZES[0].h) }) }))}>
                      {s === 'sticky' ? 'Sticky' : 'Text'}
                    </button>
                  ))}
                </span>
                {sel.style === 'sticky' && (
                  <>
                    <span class="swatches" role="group" aria-label="Colour">
                      {STICKY_COLOURS.map((c) => (
                        <button key={c.key} type="button" class="swatch" aria-label={c.label} aria-pressed={sel.colour === c.key} style={{ background: `var(--sticky-${c.key})` }} onClick={() => saveCards(updateCard(cards, sel.id, { colour: c.key as StickyColour }))} />
                      ))}
                    </span>
                    <span class="segmented" role="group" aria-label="Size">
                      {STICKY_SIZES.map((z) => (
                        <button key={z.key} type="button" aria-label={z.label} aria-pressed={sel.w === z.w && sel.h === z.h} onClick={() => saveCards(updateCard(cards, sel.id, { w: z.w, h: z.h }))}>
                          {z.key.toUpperCase()}
                        </button>
                      ))}
                    </span>
                  </>
                )}
                {editing !== sel.id && (
                  <button type="button" class="btn" onClick={() => setEditing(sel.id)}>
                    Edit
                  </button>
                )}
                <button type="button" class="btn" onClick={() => void remove()}>
                  Remove
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Card({ card, note, selected, editing }: { card: BoardCard; note: NoteItem | undefined; selected: boolean; editing: boolean }) {
  const html = useMemo(() => docHtml(note?.doc), [note?.doc]);
  const label = note?.text.trim() ? note.text.trim().slice(0, 80) : card.style === 'sticky' ? 'Empty sticky note' : 'Empty text box';
  return (
    <div
      class={`board-card ${card.style}${selected ? ' selected' : ''}${editing ? ' editing' : ''}`}
      data-card={card.id}
      style={{ left: `${card.x}px`, top: `${card.y}px`, width: `${card.w}px`, minHeight: `${card.h}px`, zIndex: card.z, '--sticky': `var(--sticky-${card.colour})`, '--sticky-text': `var(--sticky-${card.colour}-text)` }}
      role="group"
      aria-label={label}
    >
      {editing && <span class="card-grip" title="Drag to move" aria-hidden="true" />}
      {editing && note ? (
        <NoteEditor note={note} />
      ) : html ? (
        <div class="prose card-text" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p class="card-text card-empty">{card.style === 'sticky' ? 'Tap again to write' : 'Text'}</p>
      )}
      {selected && <span class="card-resize" title="Drag to resize" aria-hidden="true" />}
    </div>
  );
}

/** Typing in a note; saved a moment after you stop, and when you're done. */
function NoteEditor({ note }: { note: NoteItem }) {
  const store = useStore();
  const pending = useRef<Partial<NoteItem> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const flush = () => {
    window.clearTimeout(timer.current);
    const fields = pending.current;
    pending.current = null;
    if (fields) void store.update<'note'>(note.id, fields);
  };
  useEffect(() => () => flush(), []);
  return (
    <PageEditor
      key={note.id}
      doc={note.doc}
      label="Note"
      placeholder="Write… [[ links a page, # a topic, @ a book or film"
      autofocus
      onChange={(c: EditorChange) => {
        pending.current = { doc: c.doc, text: c.text, links: c.links };
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 400);
      }}
      createPage={async (t) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id}
      createTopic={(t) => createTopic(store, t)}
      open={(target) => {
        flush();
        openRef(target);
      }}
    />
  );
}

function TitleField({ id, title }: { id: string; title: string }) {
  const store = useStore();
  const [value, setValue] = useState(title);
  useEffect(() => setValue(title), [title]);
  const save = () => {
    if (value.trim() !== title.trim()) void store.update<'board'>(id, { title: value.trim() });
  };
  return (
    <input
      class="board-title"
      value={value}
      placeholder="Untitled board"
      aria-label="Board name"
      autofocus={!title}
      onInput={(e) => setValue((e.target as HTMLInputElement).value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function DeleteBoard({ id, cards }: { id: string; cards: BoardCard[] }) {
  const store = useStore();
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" class="btn" onClick={() => setAsking(true)}>
        Delete
      </button>
    );
  return (
    <span class="board-confirm" role="group" aria-label="Delete this board?">
      <span>{cards.length ? 'Delete this board and its notes?' : 'Delete this board?'}</span>
      <button
        type="button"
        class="btn btn-primary"
        onClick={async () => {
          for (const c of cards) {
            const elsewhere = (await store.referencedBy(c.item)).some((i) => i.kind === 'board' && i.id !== id);
            if (!elsewhere) await store.remove(c.item);
          }
          await store.remove(id);
          go({ name: 'boards' }, true);
        }}
      >
        Delete
      </button>
      <button type="button" class="btn" onClick={() => setAsking(false)}>
        Keep it
      </button>
    </span>
  );
}
