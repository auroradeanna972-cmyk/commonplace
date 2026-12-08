// One board: an endless space you move about with a finger, the mouse or a touchpad,
// with sticky notes, text boxes, handwriting, arrows and frames.
//
// Tools: Select (tap, move and resize; drag the space to move about), Pen (the notebook
// pen: pen, pencil, highlighter, eraser, lasso, and shapes by holding still), Arrow
// (drag from one note to another) and Frame (drag out a labelled area; moving it by its
// label carries the notes and writing inside). Pinch, Ctrl and the wheel, or − / + zoom.
// + Add puts your pages, books, films, topics, quotes and pictures on it as cards.
// + Mind map starts a map: Enter adds a sibling, Tab a child, Shift+Tab moves up a level.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, setSection } from '../app/router';
import type { BoardArrow, BoardCard, BoardFrame, CardStyle, NoteItem, StickyColour } from '../db/model';
import { inkId } from '../ink/ink';
import { InkLayer, type InkState } from '../ink/layer';
import { InkToolbar, usePenChoice, WriteSwitch } from '../notebooks/InkTools';
import { editorIn } from '../pages/Editor';
import { openRef } from '../pages/PageBody';
import { docHtml } from '../pages/docHtml';
import { pictureIn } from '../library/covers';
import { quoteEntry, titleEntry } from '../pages/titles';
import { AddPicker } from './AddPicker';
import { savePicture } from './pictures';
import { embedWords, isEmbedCard, ThingCard, thingLabel, thingName } from './ThingCard';
import { openEmbed } from '../collections/LiveEmbed';
import { isViewRef } from '../collections/embeds';
import { NoteEditor } from './NoteEditor';
import { NotePlaces } from './NotePlaces';
import { newId } from '../lib/id';
import { OnTheMap } from '../map/OnTheMap';
import { branchColour, branchIds, branchPath, childPlace, childrenOf, hiddenIds, inMap, isRoot, nextBranchColour, NODE_H, NODE_W, ROOT_H, ROOT_W, rootOf, siblingPlace, sideOf, step, tidy } from './mindmap';
import {
  addArrow,
  allBoxes,
  arrowLine,
  arrowsFor,
  cardsInFrame,
  clampScale,
  fitView,
  findCards,
  FOCUS_KEY,
  frameFromDrag,
  MIN_FRAME,
  newCard,
  ownsItem,
  resizedKeeping,
  thingSize,
  type ThingKind,
  resized,
  STICKY_COLOURS,
  STICKY_SIZES,
  toBoard,
  toFront,
  topZ,
  updateCard,
  zoomAt,
  type Box,
  type View,
} from './boards';

const viewKey = (id: string) => `commonplace.boardView.${id}`;

/** Letters typed in the moment between Enter or Tab and the new node's editor appearing, put in once it's there. */
let typeAhead: { card: string; text: string } | null = null;
const TOOL_KEY = 'commonplace.boardTool';

type Tool = 'select' | 'ink' | 'arrow' | 'frame';
const TOOLS: { key: Tool; label: string; hint: string }[] = [
  { key: 'select', label: 'Select', hint: 'Tap, move and resize; drag the space to move about' },
  { key: 'ink', label: 'Pen', hint: 'Write and draw' },
  { key: 'arrow', label: 'Arrow', hint: 'Drag from one note to another' },
  { key: 'frame', label: 'Frame', hint: 'Drag out an area to group things' },
];

function savedView(id: string): View | null {
  try {
    const v = JSON.parse(localStorage.getItem(viewKey(id)) ?? 'null') as View | null;
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { ...v, scale: clampScale(v.scale) } : null;
  } catch {
    return null;
  }
}

function savedTool(): Tool {
  try {
    const t = localStorage.getItem(TOOL_KEY) as Tool | null;
    return t && TOOLS.some((x) => x.key === t) ? t : 'select';
  } catch {
    return 'select';
  }
}

type Picked = { kind: 'card' | 'arrow' | 'frame'; id: string } | null;

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; v: View; moved: boolean }
  | { kind: 'move'; card: string; sx: number; sy: number; group: { id: string; x: number; y: number }[]; moved: boolean; target: EventTarget | null }
  | { kind: 'resize'; card: string; sx: number; sy: number; w: number; h: number; ratio: number | null }
  | { kind: 'pinch'; d0: number; s0: number; mid: [number, number]; v: View }
  | { kind: 'link'; from: string }
  | { kind: 'draw-frame'; start: [number, number] }
  | { kind: 'move-frame'; frame: BoardFrame; sx: number; sy: number; cards: BoardCard[]; moved: boolean }
  | { kind: 'resize-frame'; frame: BoardFrame; sx: number; sy: number };

export function Board({ id }: { id: string }) {
  const store = useStore();
  const board = useLive((s) => s.get<'board'>(id), [id]);
  const notes = useLive(async (s) => new Map((await s.all('note')).map((n) => [n.id, n] as [string, NoteItem])), []);
  const [cards, setCards] = useState<BoardCard[]>([]);
  const [arrows, setArrows] = useState<BoardArrow[]>([]);
  const [frames, setFrames] = useState<BoardFrame[]>([]);
  const [view, setView] = useState<View | null>(() => savedView(id));
  const [picked, setPicked] = useState<Picked>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [tool, setToolState] = useState<Tool>(savedTool);
  const [pen, setPen] = usePenChoice();
  const [ink, setInk] = useState<InkLayer | null>(null);
  const [inkState, setInkState] = useState<InkState>({ canUndo: false, canRedo: false, strokes: 0, selected: 0 });
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [linkEnd, setLinkEnd] = useState<[number, number] | null>(null);
  const [draft, setDraft] = useState<BoardFrame | null>(null);
  const [frameTitleFocus, setFrameTitleFocus] = useState(0);
  const [adding, setAdding] = useState(false);
  const [placesFor, setPlacesFor] = useState<string | null>(null);
  const [find, setFind] = useState<string | null>(null);
  const [foundAt, setFoundAt] = useState(0);
  const findInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, [number, number]>());
  const viewRef = useRef(view);
  viewRef.current = view;
  const live = useRef({ cards, arrows, frames });
  live.current = { cards, arrows, frames };

  const selected = picked?.kind === 'card' ? picked.id : null;
  const setTool = (t: Tool) => {
    setToolState(t);
    setEditing(null);
    try {
      localStorage.setItem(TOOL_KEY, t);
    } catch {
      /* not kept: fine */
    }
  };

  useEffect(() => {
    setSection('board');
    return () => setSection(null);
  }, []);

  // The board's contents, unless you're in the middle of moving something.
  useEffect(() => {
    if (!board || gesture.current) return;
    setCards(board.cards);
    setArrows(board.arrows ?? []);
    setFrames(board.frames ?? []);
  }, [board]);

  // The handwriting: the notebook pen, in board px, following the board's pan and zoom.
  useEffect(() => {
    if (!board || !area.current) return;
    const l = new InkLayer(area.current, store, id, 1, false, setInkState, () => viewRef.current ?? { x: 0, y: 0, scale: 1 });
    setInk(l);
    return () => {
      l.destroy();
      setInk(null);
    };
  }, [!!board, id]);
  useEffect(() => ink?.setChoice({ ...pen, off: tool !== 'ink' }), [ink, pen, tool]);
  useEffect(() => ink?.viewChanged(), [ink, view]);

  // First visit: fit everything in. Coming from a link to a note: show that note.
  useLayoutEffect(() => {
    if (!board || !area.current) return;
    const focus = sessionStorage.getItem(FOCUS_KEY);
    const r = area.current.getBoundingClientRect();
    if (focus) {
      sessionStorage.removeItem(FOCUS_KEY);
      const c = board.cards.find((x) => x.item === focus);
      if (c) {
        setPicked({ kind: 'card', id: c.id });
        setTool('select');
        setView(fitView([c], r.width, r.height, 48));
        return;
      }
    }
    if (!viewRef.current) setView(fitView(allBoxes(board.cards, board.frames), r.width, r.height));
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

  const save = (fields: { cards?: BoardCard[]; arrows?: BoardArrow[]; frames?: BoardFrame[] }) => {
    if (fields.cards) setCards(fields.cards);
    if (fields.arrows) setArrows(fields.arrows);
    if (fields.frames) setFrames(fields.frames);
    void store.update<'board'>(id, fields);
  };
  const saveCards = (next: BoardCard[]) => save({ cards: next });

  // Scrolling pans; Ctrl and the wheel (or a touchpad pinch) zooms where the pointer is.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.board-card.editing, .board-tools')) return;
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

  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = area.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  /** A card's box as drawn (text can make it taller than its set height). */
  const boxOf = (c: BoardCard): Box => ({ x: c.x, y: c.y, w: c.w, h: Math.max(c.h, heights[c.id] ?? 0) });

  const pick = (p: Picked) => {
    setPicked(p);
    setConfirmRemove(false);
    if (p?.kind !== 'card' || p.id !== editing) setEditing(null);
  };

  const down = (e: PointerEvent) => {
    if (e.defaultPrevented || !view || e.button > 0) return; // the pen layer took it
    const target = e.target as Element;
    if (target.closest('.board-tools, .board-find')) return;
    const fold = target.closest<HTMLElement>('.node-fold');
    if (fold?.dataset.card) {
      toggleFold(fold.dataset.card);
      return;
    }
    const cardEl = target.closest<HTMLElement>('.board-card');
    const cardId = cardEl?.dataset.card ?? null;
    // Inside the note you're typing in, the editor has the pointer (except the grip and corner).
    if (cardId && cardId === editing && !target.closest('.card-grip, .card-resize')) return;
    pointers.current.set(e.pointerId, local(e));
    area.current!.setPointerCapture(e.pointerId);

    if (pointers.current.size === 2) {
      // A second finger: pinch to zoom (any move in progress is put back).
      const g = gesture.current;
      if (g?.kind === 'move' || g?.kind === 'resize') setCards(board?.cards ?? cards);
      if (g?.kind === 'move-frame') {
        setFrames(board?.frames ?? frames);
        setCards(board?.cards ?? cards);
        ink?.endShift(false);
      }
      setLinkEnd(null);
      setDraft(null);
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: 'pinch', d0: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), s0: view.scale, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: view };
      return;
    }
    const [x, y] = local(e);
    const [bx, by] = toBoard(view, x, y);
    const card = cardId ? cards.find((c) => c.id === cardId) : undefined;
    const arrowId = target.closest<SVGElement>('[data-arrow]')?.dataset.arrow;
    const frameEl = target.closest<HTMLElement>('[data-frame]');
    const frame = frameEl ? frames.find((f) => f.id === frameEl.dataset.frame) : undefined;

    if (tool === 'arrow' && card) {
      gesture.current = { kind: 'link', from: card.id };
      setLinkEnd([bx, by]);
    } else if (tool === 'frame' && !card && !frame) {
      gesture.current = { kind: 'draw-frame', start: [bx, by] };
    } else if (frame && target.closest('.frame-resize')) {
      gesture.current = { kind: 'resize-frame', frame, sx: x, sy: y };
    } else if (frame) {
      // Moving a frame by its label carries the notes and writing inside.
      const inside = new Set(cardsInFrame(frame, cards));
      ink?.beginShift(ink.strokesIn(frame));
      gesture.current = { kind: 'move-frame', frame, sx: x, sy: y, cards: cards.filter((c) => inside.has(c.id)), moved: false };
      pick({ kind: 'frame', id: frame.id });
    } else if (arrowId) {
      pick({ kind: 'arrow', id: arrowId });
      gesture.current = null;
    } else if (card && target.closest('.card-resize')) gesture.current = { kind: 'resize', card: card.id, sx: x, sy: y, w: card.w, h: card.h, ratio: cardEl?.classList.contains('picture') ? card.w / Math.max(1, card.h) : null };
    else if (card) {
      // A mind map node brings its branch along (the centre brings the whole map).
      const ids = new Set(inMap(card) ? branchIds(cards, card.id) : [card.id]);
      const group = cards.filter((c) => ids.has(c.id)).map((c) => ({ id: c.id, x: c.x, y: c.y }));
      gesture.current = { kind: 'move', card: card.id, sx: x, sy: y, group, moved: false, target: e.target };
    }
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
    if (g.kind === 'link') return setLinkEnd(toBoard(view, p[0], p[1]));
    if (g.kind === 'draw-frame') return setDraft(frameFromDrag(g.start, toBoard(view, p[0], p[1])));
    const dx = p[0] - g.sx;
    const dy = p[1] - g.sy;
    const cur = live.current;
    if (g.kind === 'pan') {
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      setView({ ...g.v, x: g.v.x + dx, y: g.v.y + dy });
    } else if (g.kind === 'move') {
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      const mx = Math.round(dx / view.scale);
      const my = Math.round(dy / view.scale);
      const from = new Map(g.group.map((p) => [p.id, p]));
      setCards(cur.cards.map((c) => (from.has(c.id) ? { ...c, x: from.get(c.id)!.x + mx, y: from.get(c.id)!.y + my } : c)));
    } else if (g.kind === 'resize') {
      const c = cur.cards.find((x) => x.id === g.card);
      if (c) {
        const base = { ...c, w: g.w, h: g.h };
        setCards(updateCard(cur.cards, g.card, g.ratio ? resizedKeeping(base, dx / view.scale, dy / view.scale, g.ratio) : resized(base, dx / view.scale, dy / view.scale)));
      }
    } else if (g.kind === 'move-frame') {
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      const mx = Math.round(dx / view.scale);
      const my = Math.round(dy / view.scale);
      setFrames(cur.frames.map((f) => (f.id === g.frame.id ? { ...f, x: g.frame.x + mx, y: g.frame.y + my } : f)));
      const moved = new Map(g.cards.map((c) => [c.id, c]));
      setCards(cur.cards.map((c) => (moved.has(c.id) ? { ...c, x: moved.get(c.id)!.x + mx, y: moved.get(c.id)!.y + my } : c)));
      ink?.shiftBy(mx, my);
    } else if (g.kind === 'resize-frame') {
      const w = Math.round(Math.max(MIN_FRAME, g.frame.w + dx / view.scale));
      const h = Math.round(Math.max(MIN_FRAME, g.frame.h + dy / view.scale));
      setFrames(cur.frames.map((f) => (f.id === g.frame.id ? { ...f, w, h } : f)));
    }
  };

  const up = (e: PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.kind === 'pinch') return; // lift both fingers before doing anything else
    const cur = live.current;
    if (g.kind === 'link') {
      setLinkEnd(null);
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.board-card')?.dataset.card;
      const next = over ? addArrow(cur.arrows, g.from, over) : null;
      if (next) save({ arrows: next });
      return;
    }
    if (g.kind === 'draw-frame') {
      const f = draftRef.current;
      setDraft(null);
      if (!f) return;
      save({ frames: [...cur.frames, f] });
      setTool('select');
      pick({ kind: 'frame', id: f.id });
      setFrameTitleFocus((n) => n + 1);
      return;
    }
    if (g.kind === 'move-frame') {
      ink?.endShift(g.moved);
      if (g.moved) save({ frames: cur.frames, cards: cur.cards });
      return;
    }
    if (g.kind === 'resize-frame') return save({ frames: cur.frames });
    if (g.kind === 'pan' && !g.moved) {
      pick(null);
    } else if (g.kind === 'move' && !g.moved) {
      // A tap on a link inside a note opens it; otherwise pick the note, then type in it.
      if ((g.target as Element | null)?.closest?.('a[href]') && editing !== g.card) return;
      const tapped = cur.cards.find((c) => c.id === g.card);
      if (selected === g.card) {
        if (tapped?.style !== 'thing') setEditing(g.card);
      }
      else {
        pick({ kind: 'card', id: g.card });
        const front = toFront(cur.cards, g.card);
        if (front) saveCards(front);
      }
    } else if (g.kind === 'move' || g.kind === 'resize') {
      saveCards(cur.cards);
    }
  };
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // A link in a note shouldn't open when the tap was really the start of a drag.
  const click = (e: MouseEvent) => {
    const a = (e.target as Element).closest('a[href]');
    if (a && (e.target as Element).closest('.board-card') && !(e.target as Element).closest('.board-card.editing')) {
      e.preventDefault();
      if (tool !== 'select') return;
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
    if (tool !== 'select') setTool('select');
    saveCards([...cards, card]);
    setPicked({ kind: 'card', id: card.id });
    setEditing(card.id);
  };

  /** Something of yours on the board as a card: in the middle of the screen (or where it was dropped). Already here? Show it. */
  const addThing = (item: string, kind: ThingKind, at?: [number, number], picture?: { w: number; h: number }) => {
    if (!view || !area.current) return;
    setAdding(false);
    const r = area.current.getBoundingClientRect();
    const there = kind !== 'picture' ? cards.find((c) => c.item === item) : undefined;
    if (tool !== 'select') setTool('select');
    if (there) {
      setView(fitView([there], r.width, r.height, 48));
      pick({ kind: 'card', id: there.id });
      return;
    }
    const cur = live.current.cards;
    const size = thingSize(kind, picture);
    const parent = !at && sel && inMap(sel) ? sel : undefined;
    let card: BoardCard;
    if (parent) {
      // With a mind map node picked, it goes on the map as that node's child.
      card = { id: newId(), item, ...childPlace(cur, parent, size, heights), ...size, z: topZ(cur) + 1, style: 'thing', colour: isRoot(parent) ? nextBranchColour(cur, parent.id) : parent.colour, parent: parent.id };
    } else {
      const [cx, cy] = toBoard(view, at?.[0] ?? r.width / 2, at?.[1] ?? r.height / 2);
      card = newCard(cur, item, cx, cy, 'thing', 'butter', size);
    }
    saveCards([...cur.map((c) => (c.id === parent?.id && c.folded ? { ...c, folded: false } : c)), card]);
    pick({ kind: 'card', id: card.id });
    reveal(card);
  };

  /** Moves the board so a box sits in the middle of the screen. */
  const centre = (b: Box) => {
    const v = viewRef.current;
    if (!v || !area.current) return;
    const r = area.current.getBoundingClientRect();
    setView({ ...v, x: r.width / 2 - (b.x + b.w / 2) * v.scale, y: r.height / 2 - (b.y + b.h / 2) * v.scale });
  };

  // Find on this board: notes by their writing, things by their name.
  const textOf = (c: BoardCard) => (c.style === 'thing' ? (titleEntry(c.item)?.title ?? quoteEntry(c.item)?.text ?? '') : (notes?.get(c.item)?.text ?? ''));
  const found = find ? findCards(cards, textOf, find, hiddenIds(cards)) : [];
  const goFound = (i: number) => {
    if (!found.length) return;
    const n = (i + found.length) % found.length;
    setFoundAt(n);
    const c = live.current.cards.find((x) => x.id === found[n]);
    if (!c) return;
    setEditing(null);
    setPicked({ kind: 'card', id: c.id });
    centre({ ...c, h: Math.max(c.h, heights[c.id] ?? 0) });
  };
  const openFind = () => {
    setFind((f) => f ?? '');
    setTimeout(() => findInput.current?.select());
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openFind();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  /** Pans just enough to show a box that's off screen. */
  const reveal = (b: Box) => {
    const v = viewRef.current;
    if (!v || !area.current) return;
    const r = area.current.getBoundingClientRect();
    const m = 24;
    // What's really visible: above the on-screen keyboard, and clear of the toolbar.
    const seen = Math.min(r.height, (window.visualViewport?.height ?? window.innerHeight) - r.top);
    const tools = area.current.querySelector<HTMLElement>('.board-tools')?.offsetHeight ?? 80;
    const left = b.x * v.scale + v.x;
    const top = b.y * v.scale + v.y;
    const right = left + b.w * v.scale;
    const bottom = top + b.h * v.scale;
    const dx = left < m ? m - left : right > r.width - m ? r.width - m - right : 0;
    const low = seen - tools - 32;
    const dy = top < m ? m - top : bottom > low ? Math.max(m - top, low - bottom) : 0;
    if (dx || dy) setView({ ...v, x: v.x + dx, y: v.y + dy });
  };

  // Something picked or being typed in stays in view (above the keyboard and the toolbar).
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  useEffect(() => {
    const id = editing ?? selected;
    if (!id) return;
    const t = window.setTimeout(() => {
      if (gesture.current) return;
      const c = live.current.cards.find((x) => x.id === id);
      if (c) revealRef.current({ ...c, h: Math.max(c.h, heights[c.id] ?? 0) });
    }, 120);
    return () => window.clearTimeout(t);
  }, [selected, editing]);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      const id = editingRef.current;
      const c = id && live.current.cards.find((x) => x.id === id);
      if (c) revealRef.current(c);
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  /** A mind map node: a new map's centre, or a child or sibling of a node, ready to type in. */
  const addNode = async (how: 'map' | 'child' | 'sibling', from?: BoardCard) => {
    if (!view || !area.current) return;
    // The card and its editor come at once (so typing straight after Tab isn't lost); the note is saved just after.
    const note = { id: newId() };
    let next = live.current.cards;
    let card: BoardCard;
    if (how === 'map' || !from) {
      const r = area.current.getBoundingClientRect();
      const [cx, cy] = toBoard(view, r.width / 2, r.height / 2);
      card = { ...newCard(next, note.id, cx, cy, 'node', 'butter', { w: ROOT_W, h: ROOT_H }), parent: null };
    } else {
      const parent = how === 'child' || isRoot(from) ? from : next.find((c) => c.id === from.parent);
      if (!parent) return;
      if (parent.folded) next = updateCard(next, parent.id, { folded: false });
      const size = { w: NODE_W, h: NODE_H };
      const at = how === 'child' || isRoot(from) ? childPlace(next, parent, size, heights) : siblingPlace(next, from, size, heights);
      card = { id: newId(), item: note.id, ...at, ...size, z: topZ(next) + 1, style: 'node', colour: isRoot(parent) ? nextBranchColour(next, parent.id) : parent.colour, parent: parent.id };
    }
    if (tool !== 'select') setTool('select');
    fresh.current.add(note.id);
    typeAhead = { card: card.id, text: '' };
    saveCards([...next, card]);
    setPicked({ kind: 'card', id: card.id });
    setConfirmRemove(false);
    setEditing(card.id);
    reveal(card);
    await store.create('note', { id: note.id, doc: null, text: '', links: [] });
  };
  /** Notes just made for new nodes, shown before the store has them. */
  const fresh = useRef(new Set<string>());

  /** Shift+Tab: a node moves up a level, beside its old parent, bringing its branch. */
  const outdent = (c: BoardCard) => {
    const cur = live.current.cards;
    const parent = cur.find((x) => x.id === c.parent);
    const grand = parent?.parent ? cur.find((x) => x.id === parent.parent) : undefined;
    if (!grand) return;
    const branch = new Set(branchIds(cur, c.id));
    const others = cur.filter((x) => !branch.has(x.id));
    const at = childPlace(others, grand, { w: c.w, h: c.h }, heights);
    const dx = at.x - c.x;
    const dy = at.y - c.y;
    const colour = isRoot(grand) ? nextBranchColour(others, grand.id) : grand.colour;
    saveCards(cur.map((x) => (x.id === c.id ? { ...x, parent: grand.id, x: at.x, y: at.y, colour } : branch.has(x.id) ? { ...x, x: x.x + dx, y: x.y + dy, colour } : x)));
  };

  const toggleFold = (cardId: string) => {
    const c = live.current.cards.find((x) => x.id === cardId);
    if (!c) return;
    saveCards(updateCard(live.current.cards, cardId, { folded: !c.folded }));
    if (!c.folded && editing && branchIds(live.current.cards, cardId).slice(1).includes(editing)) setEditing(null);
  };

  const tidyMap = (cardId: string) => {
    const root = rootOf(live.current.cards, cardId);
    if (!root) return;
    const to = tidy(live.current.cards, root.id, heights);
    saveCards(live.current.cards.map((c) => (to.has(c.id) ? { ...c, ...to.get(c.id)! } : c)));
  };
  const mapActs = useRef({ addNode, outdent });
  mapActs.current = { addNode, outdent };

  // Typing in a node: Enter adds a sibling, Tab a child, Shift+Tab moves it up a level
  // (Shift+Enter is a new line; the [[ # @ suggestions keep their own Enter and Tab).
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const keys = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Tab') return;
      const cardEl = (e.target as Element).closest?.<HTMLElement>('.board-card.node.editing');
      if (!cardEl || document.querySelector('.suggest')) return;
      if (e.key === 'Enter' && (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)) return;
      const c = live.current.cards.find((x) => x.id === cardEl.dataset.card);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Tab' && e.shiftKey) return mapActs.current.outdent(c);
      void mapActs.current.addNode(e.key === 'Tab' ? 'child' : 'sibling', c);
    };
    el.addEventListener('keydown', keys, true);
    return () => el.removeEventListener('keydown', keys, true);
  }, [!!board]);

  useEffect(() => {
    const hold = (e: KeyboardEvent) => {
      if (!typeAhead || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
      // Keys already in the new node's editor are fine; ones still reaching the old node's
      // editor (before the new one appears) are held for the new one.
      const t = e.target as Element;
      const inCard = t.closest?.<HTMLElement>('.board-card');
      if (inCard ? inCard.dataset.card === typeAhead.card : t.closest?.('input, textarea, .ProseMirror')) return;
      typeAhead.text += e.key;
      e.preventDefault();
    };
    window.addEventListener('keydown', hold, true);
    return () => window.removeEventListener('keydown', hold, true);
  }, []);

  // A new node left empty goes again when you move on (so Enter then Escape leaves nothing behind).
  const lastEditing = useRef<string | null>(null);
  useEffect(() => {
    const prev = lastEditing.current;
    lastEditing.current = editing;
    if (typeAhead && typeAhead.card !== editing) typeAhead = null;
    if (!prev || prev === editing) return;
    // Not cancelled when editing moves on again, and new nodes count even if editing skipped
    // past them (Enter then Escape at once still leaves nothing behind).
    window.setTimeout(async () => {
      const cur = live.current.cards;
      const maybe = cur.filter((c) => c.id === prev || fresh.current.has(c.item));
      const empty: string[] = [];
      for (const c of maybe) {
        if (c.style !== 'node' || !c.parent || childrenOf(cur, c.id).length || lastEditing.current === c.id) continue;
        const n = await store.get<'note'>(c.item);
        if (n && !n.text.trim()) empty.push(c.id);
        else if (n) fresh.current.delete(c.item);
      }
      if (empty.length) await removeCards(empty);
    }, 500);
  }, [editing]);
  const addPicture = async (file: File, at?: [number, number]) => {
    setAdding(false);
    try {
      const p = await savePicture(store, id, file);
      addThing(p.id, 'picture', at, { w: p.w, h: p.h });
    } catch {
      window.alert('That picture couldn’t be read. Try a JPEG, PNG or WebP.');
    }
  };
  const addPictureRef = useRef(addPicture);
  addPictureRef.current = addPicture;

  // Paste a picture anywhere on the board that isn't a text box.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      const file = pictureIn(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void addPictureRef.current(file);
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, []);
  const dragOver = (e: DragEvent) => {
    if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) e.preventDefault();
  };
  const drop = (e: DragEvent) => {
    const file = pictureIn(e.dataTransfer);
    if (!file) return;
    e.preventDefault();
    void addPicture(file, local(e));
  };

  const openThing = async (item: string) => {
    if (isViewRef(item)) return openEmbed(item);
    const it = await store.get(item);
    if (it?.kind === 'chart') return it.deleted ? undefined : openEmbed(item);
    if (!it || it.deleted || it.kind === 'picture') return;
    openRef(it.kind === 'quote' ? it.book : item);
  };

  const dbl = (e: MouseEvent) => {
    const t = e.target as Element;
    if (t.closest('.board-tools, .board-find')) return;
    const frameEl = t.closest<HTMLElement>('[data-frame]');
    if (frameEl?.dataset.frame) {
      pick({ kind: 'frame', id: frameEl.dataset.frame });
      setFrameTitleFocus((n) => n + 1);
      return;
    }
    const c = t.closest<HTMLElement>('.board-card');
    if (c?.dataset.card) {
      const dc = cards.find((x) => x.id === c.dataset.card);
      if (dc?.style === 'thing') return void openThing(dc.item);
      if (c.dataset.card !== editing) {
        setPicked({ kind: 'card', id: c.dataset.card });
        setEditing(c.dataset.card);
      }
      return;
    }
    if (tool === 'select') void add('sticky', local(e));
  };

  const zoomBy = (f: number) => {
    if (!view || !area.current) return;
    const r = area.current.getBoundingClientRect();
    setView(zoomAt(view, view.scale * f, r.width / 2, r.height / 2));
  };
  const fit = () => {
    if (!area.current) return;
    const r = area.current.getBoundingClientRect();
    const inkBox = ink?.extent();
    const boxes = allBoxes(cards, frames);
    if (inkBox) boxes.push({ ...inkBox, id: 'ink', item: '', z: 0, style: 'text', colour: 'butter' });
    setView(fitView(boxes, r.width, r.height));
  };

  const sel = cards.find((c) => c.id === selected);
  const selArrow = picked?.kind === 'arrow' ? arrows.find((a) => a.id === picked.id) : undefined;
  const selFrame = picked?.kind === 'frame' ? frames.find((f) => f.id === picked.id) : undefined;

  const selBranch = sel && inMap(sel) ? branchIds(cards, sel.id) : sel ? [sel.id] : [];
  /** Takes cards off the board; their notes and pictures go too unless they're somewhere else as well. Pages, books and the rest stay. */
  const removeCards = async (ids: string[]) => {
    const gone = new Set(ids);
    const cur = live.current;
    const removed = cur.cards.filter((c) => gone.has(c.id));
    const rest = cur.cards.filter((c) => !gone.has(c.id));
    save({ cards: rest, arrows: arrowsFor(cur.arrows, rest) });
    for (const c of removed) {
      const item = await store.get(c.item);
      if (!item || item.deleted || !ownsItem(item.kind)) continue;
      const elsewhere = (await store.referencedBy(c.item)).some((i) => (i.kind === 'board' && i.id !== id) || i.kind === 'page');
      if (!elsewhere && !rest.some((x) => x.item === c.item)) await store.remove(c.item);
    }
  };
  const removeCard = async () => {
    if (!sel) return;
    const item = await store.get(sel.item);
    // A note that's also somewhere else just comes off this board, so there's nothing to ask.
    const elsewhere = item?.kind === 'note' && (await store.referencedBy(sel.item)).some((i) => (i.kind === 'board' && i.id !== id) || i.kind === 'page');
    const asks = selBranch.length > 1 || (item?.kind === 'note' ? !!item.text.trim() && !elsewhere : item?.kind === 'picture' && !item.deleted);
    if (asks && !confirmRemove) return setConfirmRemove(true);
    await removeCards(selBranch);
    pick(null);
  };
  const removePicked = () => {
    if (sel) return void removeCard();
    if (selArrow) save({ arrows: arrows.filter((a) => a.id !== selArrow.id) });
    if (selFrame) save({ frames: frames.filter((f) => f.id !== selFrame.id) });
    pick(null);
  };

  // Keys: Escape stops typing (then lets go); Delete removes what's picked.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element).closest('input, textarea, [contenteditable="true"]');
      if (e.key === 'Escape') {
        if (editing) setEditing(null);
        else pick(null);
        setConfirmRemove(false);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && picked && !editing && !typing && !inkState.selected) {
        e.preventDefault();
        removePicked();
      } else if (sel && inMap(sel) && !editing && !typing && !adding && !(e.target as Element).closest('button, a, select')) {
        // Picked in a mind map: arrows move between nodes, Enter types, Tab adds a child.
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const to = step(cards, sel.id, e.key);
          e.preventDefault();
          if (to) {
            pick({ kind: 'card', id: to });
            const c = cards.find((x) => x.id === to);
            if (c) reveal(c);
          }
        } else if (e.key === 'Enter' && sel.style === 'node') {
          e.preventDefault();
          setEditing(sel.id);
        } else if (e.key === 'Tab' && !e.shiftKey) {
          e.preventDefault();
          void addNode('child', sel);
        }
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

  const hidden = hiddenIds(cards);
  const sorted = cards.filter((c) => !hidden.has(c.id)).sort((a, b) => a.z - b.z);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const linkFrom = gesture.current?.kind === 'link' ? byId.get(gesture.current.from) : undefined;
  const empty = !cards.length && !frames.length && !inkState.strokes;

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
          <button type="button" class="btn" onClick={() => setAdding(true)} title="Put a page, book, film, topic, quote or picture on the board">
            + Add
          </button>
          <button type="button" class="btn map-button" onClick={() => void addNode('map')} title="Start a mind map: Enter adds a sibling, Tab a child">
            + Mind map
          </button>
          <OnTheMap id={id} compact />
          <span class="board-zoom" role="group" aria-label="Zoom">
            <button type="button" class="btn icon-btn" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>
              −
            </button>
            <button type="button" class="btn zoom-level" aria-label="Fit everything on screen" title="Fit everything on screen" onClick={fit}>
              {view ? `${Math.round(view.scale * 100)}%` : ''}
            </button>
            <button type="button" class="btn icon-btn" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
              +
            </button>
          </span>
          <DeleteBoard id={id} cards={cards} />
        </div>
        <div class="board-modes">
          <span class="segmented" role="group" aria-label="Tool">
            {TOOLS.map((t) => (
              <button key={t.key} type="button" aria-pressed={tool === t.key} title={t.hint} onClick={() => {
                  setTool(t.key);
                  if (t.key !== tool) setPicked(null);
                }}>
                {t.label}
              </button>
            ))}
          </span>
          <button type="button" class="btn find-button" aria-pressed={find !== null} title="Find on this board (Ctrl F)" onClick={() => (find === null ? openFind() : setFind(null))}>
            Find
          </button>
          {tool === 'arrow' && <span class="caption">Drag from one note to another.</span>}
          {tool === 'frame' && <span class="caption">Drag out an area. Move a frame by its label to bring what’s inside.</span>}
        </div>
        {tool === 'ink' && <InkToolbar choice={pen} set={setPen} state={inkState} layer={ink} />}
      </header>
      {tool === 'ink' && <WriteSwitch choice={pen} set={setPen} floating />}
      {adding && <AddPicker onMap={() => {
        setAdding(false);
        void addNode('map');
      }} onPick={(item, kind) => addThing(item, kind)} onPicture={(f) => void addPicture(f)} onClose={() => setAdding(false)} />}

      <div class={`board-area tool-${tool}`} ref={area} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} onDblClick={dbl} onDragOver={dragOver} onDrop={drop}>
        {find !== null && (
          <div class="board-find" role="search">
            <input
              ref={findInput}
              type="search"
              value={find}
              placeholder="Find on this board"
              aria-label="Find on this board"
              autofocus
              onInput={(e) => {
                setFind((e.target as HTMLInputElement).value);
                setFoundAt(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setFind(null);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  goFound(e.shiftKey ? foundAt - 1 : found[foundAt] === selected ? foundAt + 1 : foundAt);
                }
              }}
            />
            <span class="caption" aria-live="polite">{find.trim() ? (found.length ? `${Math.min(foundAt + 1, found.length)} of ${found.length}` : 'None') : ''}</span>
            <button type="button" class="btn icon-btn" aria-label="Previous" disabled={!found.length} onClick={() => goFound(foundAt - 1)}>
              ↑
            </button>
            <button type="button" class="btn icon-btn" aria-label="Next" disabled={!found.length} onClick={() => goFound(found[foundAt] === selected ? foundAt + 1 : foundAt)}>
              ↓
            </button>
            <button type="button" class="btn icon-btn" aria-label="Close find" onClick={() => setFind(null)}>
              ×
            </button>
          </div>
        )}
        {view && (
          <div class="board-plane" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
            {[...frames, ...(draft ? [draft] : [])].map((f) => (
              <div key={f.id} class={`board-frame${selFrame?.id === f.id ? ' selected' : ''}${f === draft ? ' draft' : ''}`} style={{ left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` }}>
                <span class="frame-label" data-frame={f.id} title="Drag to move the frame and what’s inside">
                  {f.title.trim() || 'Frame'}
                </span>
                {selFrame?.id === f.id && <span class="frame-resize" data-frame={f.id} aria-hidden="true" />}
              </div>
            ))}
            <svg class="board-arrows" aria-hidden="true">
              <defs>
                <marker id={`head-${id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0 0 L10 5 L0 10 z" class="arrow-head" />
                </marker>
                <marker id={`head-sel-${id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M0 0 L10 5 L0 10 z" class="arrow-head picked" />
                </marker>
              </defs>
              {cards.map((c) => {
                const p = c.parent ? byId.get(c.parent) : undefined;
                if (!p || hidden.has(c.id)) return null;
                return <path key={`b${c.id}`} class="branch-line" d={branchPath(boxOf(p), boxOf(c))} style={{ stroke: `var(--sticky-${branchColour(cards, c.id) ?? 'sky'}-text)` }} />;
              })}
              {arrows.map((a) => {
                if (hidden.has(a.from) || hidden.has(a.to)) return null;
                const from = byId.get(a.from);
                const to = byId.get(a.to);
                const line = from && to ? arrowLine(boxOf(from), boxOf(to)) : null;
                if (!line) return null;
                const d = `M${line[0]} ${line[1]} L${line[2]} ${line[3]}`;
                return (
                  <g key={a.id} class={selArrow?.id === a.id ? 'arrow selected' : 'arrow'}>
                    <path d={d} class="arrow-hit" data-arrow={a.id} />
                    <path d={d} class="arrow-line" marker-end={`url(#${selArrow?.id === a.id ? 'head-sel' : 'head'}-${id})`} />
                  </g>
                );
              })}
              {linkFrom && linkEnd && (
                <path
                  class="arrow-line arrow-draft"
                  d={(() => {
                    const b = boxOf(linkFrom);
                    return `M${b.x + b.w / 2} ${b.y + b.h / 2} L${linkEnd[0]} ${linkEnd[1]}`;
                  })()}
                  marker-end={`url(#head-${id})`}
                />
              )}
            </svg>
            {found.map((fid) => {
              const c = byId.get(fid);
              if (!c) return null;
              return <div key={'find-' + fid} class={`find-mark${fid === found[foundAt] ? ' current' : ''}`} style={{ left: `${c.x - 6}px`, top: `${c.y - 6}px`, width: `${c.w + 12}px`, height: `${Math.max(c.h, heights[c.id] ?? 0) + 12}px` }} aria-hidden="true" />;
            })}
            {sorted.map((c) => {
              const onHeight = (h: number) => setHeights((m) => (m[c.id] === h ? m : { ...m, [c.id]: h }));
              return c.style === 'thing' ? (
                <ThingCard key={c.id} card={c} selected={c.id === selected} onHeight={onHeight} />
              ) : (
                <Card
                  key={c.id}
                  card={c}
                  note={notes?.get(c.item) ?? (fresh.current.has(c.item) ? blankNote(c.item) : undefined)}
                  selected={c.id === selected}
                  editing={c.id === editing}
                  onHeight={onHeight}
                  node={c.style === 'node' ? { root: !c.parent, colour: branchColour(cards, c.id), kids: childrenOf(cards, c.id).length, folded: !!c.folded, hiddenCount: c.folded ? branchIds(cards, c.id).length - 1 : 0, side: sideOf(cards, c.id) } : undefined}
                />
              );
            })}
          </div>
        )}
        {empty && (
          <div class="board-empty">
            <p>Add a sticky or some text, start a mind map, pick the Pen to write, or + Add your pages, books, films, pictures and charts.</p>
            <p class="caption">Drag the space to move about, pinch or Ctrl and scroll to zoom. Double-click anywhere for a sticky.</p>
          </div>
        )}
        {sel && sel.style === 'thing' && <ThingTools key={sel.id} card={sel} confirm={confirmRemove} branch={selBranch.length} onOpen={() => void openThing(sel.item)} onRemove={() => void removeCard()} onKeep={() => setConfirmRemove(false)} />}
        {sel && sel.style !== 'thing' && (
          <div class="board-tools" role="toolbar" aria-label="This note">
            {placesFor === sel.id ? (
              <NotePlaces card={sel} boardId={id} onDone={() => setPlacesFor(null)} />
            ) : confirmRemove ? (
              <>
                <span>{selBranch.length > 1 ? `Remove this branch (${selBranch.length} ideas) and its writing?` : `Remove this ${sel.style === 'node' ? 'idea' : 'note'} and its writing?`}</span>
                <button type="button" class="btn btn-primary" onClick={() => void removeCard()}>
                  Remove
                </button>
                <button type="button" class="btn" onClick={() => setConfirmRemove(false)}>
                  Keep it
                </button>
              </>
            ) : (
              sel.style === 'node' ? (
                <>
                  <button type="button" class="btn" onClick={() => void addNode('child', sel)} title="Tab">
                    + Child
                  </button>
                  {sel.parent && (
                    <button type="button" class="btn" onClick={() => void addNode('sibling', sel)} title="Enter">
                      + Sibling
                    </button>
                  )}
                  {editing !== sel.id && (
                    <button type="button" class="btn" onClick={() => setEditing(sel.id)}>
                      Edit
                    </button>
                  )}
                  {sel.parent && childrenOf(cards, sel.id).length > 0 && (
                    <button type="button" class="btn" onClick={() => toggleFold(sel.id)}>
                      {sel.folded ? 'Show branch' : 'Fold'}
                    </button>
                  )}
                  <button type="button" class="btn" onClick={() => tidyMap(sel.id)} title="Lay the map out neatly">
                    Tidy
                  </button>
                  <button type="button" class="btn" onClick={() => setPlacesFor(sel.id)} title="Put this idea on another board or today's page">
                    Also on…
                  </button>
                  <button type="button" class="btn" onClick={() => void removeCard()}>
                    Remove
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
                <button type="button" class="btn" onClick={() => setPlacesFor(sel.id)} title="Put this note on another board or today's page">
                  Also on…
                </button>
                <button type="button" class="btn" onClick={() => void removeCard()}>
                  Remove
                </button>
              </>
              )
            )}
          </div>
        )}
        {selArrow && (
          <div class="board-tools" role="toolbar" aria-label="This arrow">
            <span>Arrow</span>
            <button type="button" class="btn" onClick={() => save({ arrows: arrows.map((a) => (a.id === selArrow.id ? { ...a, from: a.to, to: a.from } : a)) })}>
              Turn it round
            </button>
            <button type="button" class="btn" onClick={removePicked}>
              Remove
            </button>
          </div>
        )}
        {selFrame && <FrameTools key={selFrame.id} frame={selFrame} focus={frameTitleFocus} onTitle={(t) => save({ frames: frames.map((f) => (f.id === selFrame.id ? { ...f, title: t } : f)) })} onRemove={removePicked} />}
      </div>
    </div>
  );
}

function ThingTools({ card, confirm, branch, onOpen, onRemove, onKeep }: { card: BoardCard; confirm: boolean; branch: number; onOpen: () => void; onRemove: () => void; onKeep: () => void }) {
  const item = useLive((s) => s.get(card.item), [card.item]);
  const embed = isEmbedCard(card.item, item ?? undefined);
  const words = embed ? embedWords(card.item) : null;
  const gone = words ? words.name === 'Removed' : item !== undefined && (!item || item.deleted);
  const picture = item?.kind === 'picture';
  return (
    <div class="board-tools" role="toolbar" aria-label={`This ${(words?.label ?? thingLabel(item ?? undefined)).toLowerCase()}`}>
      {confirm ? (
        <>
          <span>{branch > 1 ? `Remove this and the ${branch - 1} under it from the map?` : 'Remove this picture from the board?'}</span>
          <button type="button" class="btn btn-primary" onClick={onRemove}>
            Remove
          </button>
          <button type="button" class="btn" onClick={onKeep}>
            Keep it
          </button>
        </>
      ) : (
        <>
          <span class="thing-tools-name">{picture ? 'Picture' : words ? `${words.label} · ${words.name}` : `${thingLabel(item ?? undefined)} · ${thingName(item ?? undefined)}`}</span>
          {!gone && !picture && (
            <button type="button" class="btn" onClick={onOpen}>
              Open
            </button>
          )}
          <button type="button" class="btn" onClick={onRemove} title={picture || gone ? undefined : 'Takes it off this board; it stays in Commonplace'}>
            {picture ? 'Remove' : 'Remove from board'}
          </button>
        </>
      )}
    </div>
  );
}

function FrameTools({ frame, focus, onTitle, onRemove }: { frame: BoardFrame; focus: number; onTitle: (t: string) => void; onRemove: () => void }) {
  const [value, setValue] = useState(frame.title);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  const commit = () => value.trim() !== frame.title.trim() && onTitle(value.trim());
  return (
    <div class="board-tools" role="toolbar" aria-label="This frame">
      <input
        ref={input}
        class="field frame-title"
        value={value}
        placeholder="Frame name"
        aria-label="Frame name"
        onInput={(e) => setValue((e.target as HTMLInputElement).value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      <button type="button" class="btn" onClick={onRemove} title="The notes and writing inside stay on the board">
        Remove frame
      </button>
    </div>
  );
}

/** A new node's note before it's saved (only its id and empty writing are used). */
function blankNote(id: string): NoteItem {
  return { id, kind: 'note', doc: null, text: '', links: [], created: 0, updated: 0, deleted: false, source: 'app', refs: [] };
}

interface NodeLook {
  root: boolean;
  colour: StickyColour | null;
  kids: number;
  folded: boolean;
  hiddenCount: number;
  side: 'left' | 'right';
}

function Card({ card, note, selected, editing, onHeight, node }: { card: BoardCard; note: NoteItem | undefined; selected: boolean; editing: boolean; onHeight: (h: number) => void; node?: NodeLook }) {
  const html = useMemo(() => docHtml(note?.doc), [note?.doc]);
  const el = useRef<HTMLDivElement>(null);
  const report = useRef(onHeight);
  report.current = onHeight;
  useEffect(() => {
    const ro = new ResizeObserver(() => el.current && report.current(el.current.offsetHeight));
    ro.observe(el.current!);
    return () => ro.disconnect();
  }, []);
  const label = note?.text.trim() ? note.text.trim().slice(0, 80) : node ? (node.root ? 'Empty mind map centre' : 'Empty idea') : card.style === 'sticky' ? 'Empty sticky note' : 'Empty text box';
  const colour = node ? (node.colour ?? 'sky') : card.colour;
  useEffect(() => {
    if (!editing || typeAhead?.card !== card.id) return;
    let frames = 0;
    let raf = 0;
    const look = () => {
      const host = el.current?.querySelector('.editor');
      const ed = host ? editorIn(host) : undefined;
      if (!ed && frames++ < 60) {
        raf = requestAnimationFrame(look);
        return;
      }
      const text = typeAhead?.card === card.id ? typeAhead.text : '';
      typeAhead = null;
      // Held letters come before anything typed since, so they go at the start.
      if (ed && text) ed.chain().insertContentAt(1, text).focus('end').run();
      else ed?.commands.focus('end');
    };
    raf = requestAnimationFrame(look);
    return () => cancelAnimationFrame(raf);
  }, [editing]);
  return (
    <div
      ref={el}
      class={`board-card ${card.style}${node?.root ? ' root' : ''}${selected ? ' selected' : ''}${editing ? ' editing' : ''}`}
      data-card={card.id}
      style={{ left: `${card.x}px`, top: `${card.y}px`, width: `${card.w}px`, minHeight: `${card.h}px`, zIndex: card.z, '--sticky': `var(--sticky-${colour})`, '--sticky-text': `var(--sticky-${colour}-text)` }}
      role="group"
      aria-label={label}
    >
      {editing && <span class="card-grip" title="Drag to move" aria-hidden="true" />}
      {editing && note ? (
        <NoteEditor note={note} placeholder={node ? (node.root ? 'Main idea' : 'Idea') : undefined} />
      ) : html ? (
        <div class="prose card-text" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p class="card-text card-empty">{node ? (node.root ? 'Main idea' : 'Idea') : card.style === 'sticky' ? 'Tap again to write' : 'Text'}</p>
      )}
      {node && !node.root && node.kids > 0 && (
        <button type="button" class={`node-fold ${node.side}`} data-card={card.id} aria-label={node.folded ? `Show ${node.hiddenCount} hidden` : 'Fold this branch'} aria-expanded={!node.folded}>
          {node.folded ? node.hiddenCount : '−'}
        </button>
      )}
      {selected && <span class="card-resize" title="Drag to resize" aria-hidden="true" />}
    </div>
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
      <span>{cards.some((c) => c.style !== 'thing') ? 'Delete this board and its notes?' : 'Delete this board?'}</span>
      <button
        type="button"
        class="btn btn-primary"
        onClick={async () => {
          for (const c of cards) {
            const item = await store.get(c.item);
            if (!item || item.deleted || !ownsItem(item.kind)) continue; // pages, books and the rest stay
            const elsewhere = (await store.referencedBy(c.item)).some((i) => (i.kind === 'board' && i.id !== id) || i.kind === 'page');
            if (!elsewhere) await store.remove(c.item);
          }
          if (await store.get(inkId(id))) await store.remove(inkId(id));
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
