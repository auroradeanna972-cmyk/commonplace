// The handwriting layer over a notebook sheet. Two canvases (finished strokes below,
// the stroke being written on top), drawn in page px and scaled with the sheet.
//
// Who writes: the pen always does (its back end or barrel button erases). A finger or
// the mouse writes only when Write is on; otherwise they scroll, tap and type as usual.
// While the pen is near the screen, a resting hand is ignored (palm rejection).

import type { InkItem, InkStroke, InkTool } from '../db/model';
import type { Store } from '../db/store';
import { newId } from '../lib/id';
import { addPoint, hits, History, inkId, lowest, widthFor, type Tool, type WidthName } from './ink';
import { ignoreTouch, isBarrelButton, isEraserEnd, PEN_NEAR_MS, type PalmState } from './palm';
import { drawInk } from './render';
import { boxOf, HOLD_MS, HOLD_SLOP, lassoed, neaten, recognise, transform, type Box } from './shapes';
import { editorIn } from '../pages/Editor';
import { color } from '../theme/tokens';

/** Whether two lists hold the same strokes (a copy from the store or the server). */
function sameStrokes(a: InkStroke[], b: InkStroke[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((s, i) => s === b[i] || JSON.stringify(s) === JSON.stringify(b[i]));
}

type Drag = { mode: 'move' | 'resize'; from: [number, number]; box: Box; originals: InkStroke[]; moved: boolean };

export interface PenChoice {
  tool: Tool;
  colour: string;
  width: WidthName;
  write: boolean; // a finger or the mouse writes too
  off?: boolean; // the layer stands aside (a board's Select, Arrow or Frame tool): nothing writes, the pen acts like the mouse
}

/** On a board the ink is in board px, shown through the board's pan and zoom: screen = board × scale + (x, y). */
export interface InkView {
  x: number;
  y: number;
  scale: number;
}

export interface InkState {
  canUndo: boolean;
  canRedo: boolean;
  strokes: number;
  selected: number; // strokes chosen with the lasso
}

// Saved once you stop writing for a moment, not after every word: a full page takes a
// while to write out on a small tablet. Leaving the page or the app saves straight away.
const SAVE_AFTER_MS = 2000;
const BOX_PAD = 6; // page px between the selection and its box
const HANDLE = 22; // screen px: the resize handle's size (a comfortable target)
const ENDLESS_SPACE = 480; // room below the lowest stroke on an endless page

export class InkLayer {
  private base: HTMLCanvasElement;
  private live: HTMLCanvasElement;
  private baseCtx: CanvasRenderingContext2D;
  private liveCtx: CanvasRenderingContext2D;
  private strokes: InkStroke[] = [];
  private item: InkItem | null = null; // the saved copy, so saving needn’t read it back first
  private history = new History();
  private current: InkStroke | null = null;
  private erased: InkStroke[] = [];
  private erasing = false;
  private active: number | null = null;
  private activeTouch = false;
  private palm: PalmState = { penDown: false, penSeenAt: -Infinity };
  private nearTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private dirty = false;
  private justWrote = 0;
  private scale = 1;
  private ox = 0; // screen px from the host's corner to page px 0, 0 (a board's pan)
  private oy = 0;
  private offs: (() => void)[] = [];
  // Shapes: hold the pen still at the end of a stroke to neaten it.
  private holdAt: [number, number] = [0, 0];
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private snapped = false;
  // The lasso: the loop being drawn, what's selected, and a move or resize under way.
  private loop: number[] | null = null;
  private selected: string[] = [];
  private drag: Drag | null = null;

  choice: PenChoice = { tool: 'pen', colour: 'navy', width: 'medium', write: false };

  constructor(
    private readonly host: HTMLElement,
    private readonly store: Store,
    private readonly pageId: string,
    private readonly sheetWidth: number,
    private readonly endless: boolean,
    private readonly onState: (s: InkState) => void,
    private readonly view?: () => InkView, // a board: follows its pan and zoom instead of fitting the host
  ) {
    this.base = this.canvas();
    this.live = this.canvas();
    host.append(this.base, this.live);
    this.baseCtx = this.base.getContext('2d')!;
    this.liveCtx = this.live.getContext('2d')!;

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    this.offs.push(() => ro.disconnect());
    this.listen();
    this.offs.push(
      store.subscribe((items) => {
        const mine = items.find((i): i is InkItem => i.kind === 'ink' && i.page === pageId);
        if (mine) void this.takeIn(mine);
      }),
    );
    const flush = () => void this.save();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    this.offs.push(() => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    });
    // Start with the text locked: Edge may claim the pen before the page sees it
    // hover, and it can only convert writing on a typing area.
    this.setTyping(false);
    // The editor finishes setting up a moment later; apply the lock again once it has.
    const again = setTimeout(() => this.applyTyping(), 60);
    this.offs.push(() => clearTimeout(again));
    void this.load();
  }

  destroy(): void {
    void this.save();
    this.offs.forEach((off) => off());
    clearTimeout(this.nearTimer);
    clearTimeout(this.holdTimer);
    cancelAnimationFrame(this.frame);
    this.base.remove();
    this.live.remove();
  }

  setChoice(c: PenChoice): void {
    this.choice = c;
    this.host.classList.toggle('write-on', c.write);
    this.host.classList.toggle('lasso-on', c.tool === 'lasso' && !c.off);
    this.host.classList.toggle('ink-off', !!c.off);
    if (c.tool !== 'lasso' || c.off) this.select([]);
    if (c.off) this.setTyping(true); // standing aside: notes can be typed in as usual
  }

  undo(): void {
    this.strokes = this.history.undo(this.strokes);
    this.keepSelection();
    this.changed();
  }

  redo(): void {
    this.strokes = this.history.redo(this.strokes);
    this.keepSelection();
    this.changed();
  }

  /** Let go of the lasso selection. */
  deselect(): void {
    this.select([]);
  }

  /** Give the selected strokes a new colour. */
  recolour(colour: string): void {
    const chosen = this.chosen();
    if (!chosen.length) return;
    this.replace(chosen, chosen.map((s) => ({ ...s, colour })));
  }

  /** Remove the selected strokes. */
  deleteSelected(): void {
    const chosen = this.chosen();
    if (!chosen.length) return;
    const ids = new Set(this.selected);
    this.strokes = this.strokes.filter((s) => !ids.has(s.id));
    this.history.record({ add: [], remove: chosen });
    this.selected = [];
    this.drawLive();
    this.changed();
  }

  // ---- the selection ----

  private chosen(): InkStroke[] {
    const ids = new Set(this.selected);
    return this.strokes.filter((s) => ids.has(s.id));
  }

  private select(ids: string[]): void {
    if (!ids.length && !this.selected.length) return;
    this.selected = ids;
    this.host.classList.toggle('has-selection', ids.length > 0);
    this.drawLive();
    this.report();
  }

  /** After undo, redo or a copy from another device, keep only selected strokes that still exist. */
  private keepSelection(): void {
    const have = new Set(this.strokes.map((s) => s.id));
    const still = this.selected.filter((id) => have.has(id));
    if (still.length !== this.selected.length) this.select(still);
    else this.drawLive();
  }

  /** Swap strokes for changed copies (same ids, same place in the order), as one undo step. */
  private replace(before: InkStroke[], after: InkStroke[]): void {
    const next = new Map(after.map((s) => [s.id, s]));
    this.strokes = this.strokes.map((s) => next.get(s.id) ?? s);
    this.history.record({ add: after, remove: before });
    this.drawLive();
    this.changed();
  }

  /** The selection's box in page px, with a little room round it. */
  private selectionBox(): Box | null {
    const b = boxOf(this.chosen());
    return b && { x: b.x - BOX_PAD, y: b.y - BOX_PAD, w: b.w + BOX_PAD * 2, h: b.h + BOX_PAD * 2 };
  }

  /** What a press at (x, y) would take hold of: the resize handle, the selection, or nothing. */
  private grabAt(x: number, y: number): 'move' | 'resize' | null {
    const b = this.selectionBox();
    if (!b) return null;
    const reach = HANDLE / this.scale;
    if (Math.abs(x - (b.x + b.w)) <= reach && Math.abs(y - (b.y + b.h)) <= reach) return 'resize';
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return 'move';
    return null;
  }

  // ---- loading and saving ----

  private async load(): Promise<void> {
    const item = await this.store.get<'ink'>(inkId(this.pageId));
    if (item) this.item = item;
    if (item && !item.deleted) this.strokes = item.strokes;
    this.redraw();
    this.report();
  }

  /** A newer copy from another device, taken in unless you're writing here. */
  private async takeIn(item: InkItem): Promise<void> {
    if (this.dirty || this.active !== null) return;
    if (!this.item || item.updated > this.item.updated) this.item = item;
    const box = await this.store.outbox();
    if (box.some((e) => e.id === item.id)) return; // saved here
    const theirs = item.deleted ? [] : item.strokes;
    if (sameStrokes(theirs, this.strokes)) return; // our own save coming back: keep undo
    this.strokes = theirs;
    this.history.clear();
    this.redraw();
    this.keepSelection();
    this.report();
  }

  private changed(): void {
    this.dirty = true;
    this.redraw();
    this.report();
    clearTimeout(this.saveTimer);
    this.saveSoon();
  }

  private saveSoon(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      if (this.active !== null) this.saveSoon(); // never in the middle of a stroke
      else void this.save();
    }, SAVE_AFTER_MS);
  }

  private async save(): Promise<void> {
    clearTimeout(this.saveTimer);
    if (!this.dirty) return;
    this.dirty = false;
    const id = inkId(this.pageId);
    const strokes = this.strokes;
    // Written straight out: reading a full page of handwriting back first is slow on a small tablet.
    this.item = this.item ? await this.store.put<InkItem>({ ...this.item, strokes, deleted: false }) : await this.store.create('ink', { id, page: this.pageId, strokes });
  }

  private report(): void {
    this.onState({ canUndo: this.history.canUndo, canRedo: this.history.canRedo, strokes: this.strokes.length, selected: this.selected.length });
  }

  // ---- drawing ----

  private canvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.className = 'ink-canvas';
    c.setAttribute('aria-hidden', 'true');
    return c;
  }

  private resize(): void {
    const r = this.host.getBoundingClientRect();
    if (!r.width) return;
    const dpr = window.devicePixelRatio || 1;
    for (const c of [this.base, this.live]) {
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
    }
    this.applyView();
    this.redraw();
    this.drawLive();
  }

  private applyView(): void {
    const dpr = window.devicePixelRatio || 1;
    if (this.view) {
      const v = this.view();
      [this.scale, this.ox, this.oy] = [v.scale, v.x, v.y];
    } else this.scale = this.host.getBoundingClientRect().width / this.sheetWidth;
    const k = this.scale * dpr;
    this.baseCtx.setTransform(k, 0, 0, k, this.ox * dpr, this.oy * dpr);
    this.liveCtx.setTransform(k, 0, 0, k, this.ox * dpr, this.oy * dpr);
  }

  /** The box round all the writing (page px), or null when there's none. */
  extent(): Box | null {
    return boxOf(this.strokes);
  }

  /** The board was moved or zoomed: draw the ink where it now is. */
  viewChanged(): void {
    this.applyView();
    this.paint(true);
  }

  // ---- moving strokes for the board (a frame carries what's inside it) ----

  private shifting: { originals: InkStroke[] } | null = null;

  /** Strokes lying wholly inside a box (page px). */
  strokesIn(box: Box): string[] {
    return this.strokes.filter((s) => {
      const b = boxOf([s]);
      return !!b && b.x >= box.x && b.y >= box.y && b.x + b.w <= box.x + box.w && b.y + b.h <= box.y + box.h;
    }).map((s) => s.id);
  }

  beginShift(ids: string[]): void {
    const set = new Set(ids);
    this.shifting = { originals: this.strokes.filter((s) => set.has(s.id)) };
  }

  shiftBy(dx: number, dy: number): void {
    if (!this.shifting?.originals.length) return;
    const next = new Map(transform(this.shifting.originals, dx, dy).map((s) => [s.id, s]));
    this.strokes = this.strokes.map((s) => next.get(s.id) ?? s);
    this.paint(true);
  }

  /** Keep the move (one undo step), or put the strokes back. */
  endShift(keep: boolean): void {
    const sh = this.shifting;
    this.shifting = null;
    if (!sh?.originals.length) return;
    const ids = new Set(sh.originals.map((s) => s.id));
    if (!keep) {
      const back = new Map(sh.originals.map((s) => [s.id, s]));
      this.strokes = this.strokes.map((s) => back.get(s.id) ?? s);
      this.paint(true);
      return;
    }
    this.history.record({ add: this.strokes.filter((s) => ids.has(s.id)), remove: sh.originals });
    this.changed();
  }

  private redraw(): void {
    const ctx = this.baseCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    ctx.restore();
    // Highlighter under the writing, as on paper.
    for (const s of this.strokes) if (s.tool === 'highlighter') drawInk(ctx, s);
    for (const s of this.strokes) if (s.tool !== 'highlighter') drawInk(ctx, s);
    if (this.endless) this.host.style.minHeight = `${Math.ceil(lowest(this.strokes) + ENDLESS_SPACE)}px`; // page px: the sheet is scaled as a whole
  }

  private drawLive(): void {
    const ctx = this.liveCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
    ctx.restore();
    if (this.current) drawInk(ctx, this.current, false);
    const px = 1 / this.scale; // one screen px, in page px
    if (this.loop && this.loop.length >= 4) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.loop[0], this.loop[1]);
      for (let i = 2; i < this.loop.length; i += 2) ctx.lineTo(this.loop[i], this.loop[i + 1]);
      ctx.closePath();
      ctx.fillStyle = 'rgba(75, 68, 214, 0.06)';
      ctx.fill();
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.lineWidth = 1.5 * px;
      ctx.strokeStyle = color.accent;
      ctx.stroke();
      ctx.restore();
    }
    const b = this.selectionBox();
    if (b) {
      ctx.save();
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.lineWidth = 1.5 * px;
      ctx.strokeStyle = color.accent;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      // The resize handle: a filled square on the bottom-right corner.
      const h = 14 * px;
      ctx.setLineDash([]);
      ctx.fillStyle = color.accent;
      ctx.fillRect(b.x + b.w - h / 2, b.y + b.h - h / 2, h, h);
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeRect(b.x + b.w - h / 2, b.y + b.h - h / 2, h, h);
      ctx.restore();
    }
  }

  // ---- shapes ----

  private startHold(x: number, y: number): void {
    this.holdAt = [x, y];
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.snap(), HOLD_MS);
  }

  /** Held still: if the stroke looks like a line, box, circle or arrow, make it a neat one. */
  private snap(): void {
    const s = this.current;
    if (!s || this.active === null || this.snapped) return;
    const kind = recognise(s.pts);
    if (!kind) return;
    s.pts = neaten(s.pts, kind);
    this.snapped = true;
    this.drawLive();
  }

  // ---- moving and resizing a selection ----

  private dragTo(x: number, y: number): void {
    const d = this.drag!;
    const { box, originals } = d;
    let after: InkStroke[];
    if (d.mode === 'move') {
      after = transform(originals, x - d.from[0], y - d.from[1]);
    } else {
      // Keep the shape: scale evenly about the top-left corner.
      const k = Math.min(8, Math.max(0.2, (x - box.x + (y - box.y)) / (box.w + box.h)));
      after = transform(originals, 0, 0, k, box.x + BOX_PAD, box.y + BOX_PAD);
    }
    d.moved = true;
    const next = new Map(after.map((s) => [s.id, s]));
    this.strokes = this.strokes.map((s) => next.get(s.id) ?? s);
    this.paint(true);
  }

  // ---- drawing at most once a frame ----
  // Pens send far more points than the screen shows; drawing once per frame keeps long
  // strokes and busy pages smooth.

  private frame = 0;
  private baseDue = false;

  private paint(base = false): void {
    if (base) this.baseDue = true;
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.baseDue) {
        this.baseDue = false;
        this.redraw();
      }
      this.drawLive();
    });
  }

  // ---- two-finger zoom (see notebooks/zoom.ts) ----

  private pinching = false;

  /** Two fingers are down: stop any finger writing, and ignore fingers until they lift. */
  startPinch(): boolean {
    if (this.palm.penDown || this.active !== null && !this.activeTouch) return false;
    this.pinching = true;
    clearTimeout(this.holdTimer);
    if (this.drag) {
      const back = new Map(this.drag.originals.map((s) => [s.id, s]));
      this.strokes = this.strokes.map((s) => back.get(s.id) ?? s);
      this.drag = null;
      this.redraw();
    }
    if (this.erasing && this.erased.length) {
      this.history.record({ add: [], remove: this.erased });
      this.report();
    }
    this.erasing = false;
    this.erased = [];
    this.current = null;
    this.loop = null;
    this.active = null;
    this.drawLive();
    return true;
  }

  endPinch(): void {
    this.pinching = false;
  }

  /** Redraw sharp at the new size (after zooming). */
  refit(): void {
    this.resize();
  }

  // ---- the pen, fingers and mouse ----

  private at(e: PointerEvent): [number, number] {
    const r = this.host.getBoundingClientRect();
    return [(e.clientX - r.left - this.ox) / this.scale, (e.clientY - r.top - this.oy) / this.scale];
  }

  /**
   * Edge turns pen writing on a typing area into text. So while the pen is near, the
   * page has no typing area: the text and title stop being editable, and a tap with a
   * finger, the mouse or the touchpad makes them editable again.
   */
  private typing = true; // set to false (locked) as soon as the layer starts

  private setTyping(on: boolean): void {
    if (this.typing === on) return;
    this.typing = on;
    this.applyTyping();
  }

  private applyTyping(): void {
    const on = this.typing;
    this.host.dataset.typing = on ? 'on' : 'off'; // an editor made later (a newer copy arriving) starts the same way
    this.host.querySelectorAll('.editor').forEach((el) => editorIn(el)?.setEditable(on, false));
    this.host.querySelectorAll('input, textarea').forEach((el) => ((el as HTMLInputElement).readOnly = !on));
    if (!on && this.host.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  private penNear(): void {
    this.setTyping(false);
    this.palm.penSeenAt = performance.now();
    this.host.classList.add('pen-near');
    clearTimeout(this.nearTimer);
    this.nearTimer = setTimeout(() => {
      if (!this.palm.penDown) this.host.classList.remove('pen-near');
    }, PEN_NEAR_MS);
  }

  private listen(): void {
    const h = this.host;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      h.addEventListener(type, fn as EventListener, { capture: true });
      this.offs.push(() => h.removeEventListener(type, fn as EventListener, { capture: true }));
    };

    // With strokes selected: Delete or Backspace removes them, Escape lets go.
    const keys = (e: KeyboardEvent) => {
      if (!this.selected.length) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        this.deleteSelected();
      } else if (e.key === 'Escape') this.deselect();
    };
    document.addEventListener('keydown', keys);
    this.offs.push(() => document.removeEventListener('keydown', keys));

    on('pointerover', (e) => {
      if (e.pointerType === 'pen' && !this.choice.off) this.penNear();
    });
    // Tapping away from the page locks its text again.
    on('focusout', (e) => {
      const to = e.relatedTarget as Node | null;
      if (this.choice.off) return;
      if (!to || !h.contains(to)) setTimeout(() => !h.contains(document.activeElement) && this.setTyping(false), 0);
    });

    on('pointerdown', (e) => {
      if (this.choice.off) return;
      if (e.pointerType === 'touch' && this.pinching) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const pen = e.pointerType === 'pen';
      if (pen) this.penNear();
      else if (!this.choice.write && !(e.pointerType === 'touch' && ignoreTouch(this.palm, performance.now()))) this.setTyping(true);
      const writes = pen || (this.choice.write && (e.pointerType === 'touch' || (e.pointerType === 'mouse' && e.button === 0)));
      if (e.pointerType === 'touch' && (this.active !== null || (!this.choice.write && ignoreTouch(this.palm, performance.now())))) {
        // A palm while the pen is near, or a second finger while writing.
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const [x, y] = this.at(e);
      // A selection can be moved or resized with the pen, a finger or the mouse, Write on or off.
      const grab = this.active === null && (pen || e.pointerType === 'touch' || e.button === 0) ? this.grabAt(x, y) : null;
      if (!writes && !grab) return;
      if (!grab && (e.target as Element).closest('button, a, input, select, label')) return; // chips and the title stay tappable
      e.preventDefault();
      e.stopPropagation();
      if (this.active !== null) return;
      this.active = e.pointerId;
      this.activeTouch = e.pointerType === 'touch';
      try {
        h.setPointerCapture(e.pointerId);
      } catch {
        /* not a live pointer (some synthetic events); moves still arrive while over the page */
      }
      if (pen) this.palm.penDown = true;

      if (grab) {
        this.drag = { mode: grab, from: [x, y], box: this.selectionBox()!, originals: this.chosen(), moved: false };
        return;
      }
      this.erasing = (pen && (isEraserEnd(e.button, e.buttons) || isBarrelButton(e.buttons))) || this.choice.tool === 'eraser';
      if (this.erasing) {
        this.erased = [];
        this.eraseAt(x, y);
      } else if (this.choice.tool === 'lasso') {
        this.select([]);
        this.loop = [x, y];
      } else {
        const tool = this.choice.tool as InkTool;
        this.current = { id: newId(), tool, colour: this.choice.colour, width: widthFor(tool, this.choice.width), pts: [] };
        addPoint(this.current.pts, x, y, pen ? e.pressure : 0.5);
        this.snapped = false;
        this.startHold(x, y);
        this.drawLive();
      }
    });

    on('pointermove', (e) => {
      if (e.pointerType === 'pen' && !this.choice.off) this.penNear();
      if (e.pointerId !== this.active) return;
      e.preventDefault();
      const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      if (this.drag) {
        const [x, y] = this.at(e);
        this.dragTo(x, y);
        return;
      }
      for (const ce of list.length ? list : [e]) {
        const [x, y] = this.at(ce);
        if (this.erasing) this.eraseAt(x, y);
        else if (this.loop) {
          const n = this.loop.length;
          if (Math.hypot(x - this.loop[n - 2], y - this.loop[n - 1]) > 2) this.loop.push(Math.round(x), Math.round(y));
        } else if (this.current && !this.snapped) {
          addPoint(this.current.pts, x, y, e.pointerType === 'pen' ? ce.pressure : 0.5);
          if (Math.hypot(x - this.holdAt[0], y - this.holdAt[1]) > HOLD_SLOP) this.startHold(x, y);
        }
      }
      if (this.current || this.loop) this.paint();
    });

    const finish = (e: PointerEvent) => {
      if (e.pointerType === 'pen') {
        this.palm.penDown = false;
        if (!this.choice.off) this.penNear();
      }
      if (e.pointerId !== this.active) return;
      this.active = null;
      this.justWrote = performance.now();
      clearTimeout(this.holdTimer);
      if (this.drag) {
        const d = this.drag;
        this.drag = null;
        if (d.moved) {
          const ids = new Set(this.selected);
          this.history.record({ add: this.strokes.filter((s) => ids.has(s.id)), remove: d.originals });
          this.changed();
        }
        this.drawLive();
        return;
      }
      if (this.loop) {
        const loop = this.loop;
        this.loop = null;
        this.drawLive();
        this.select(lassoed(this.strokes, loop));
        return;
      }
      if (this.current) {
        const s = this.current;
        this.current = null;
        this.strokes = [...this.strokes, s];
        this.history.record({ add: [s], remove: [] });
        this.drawLive();
        this.changed();
      } else if (this.erasing) {
        this.history.record({ add: [], remove: this.erased });
        this.erased = [];
        this.report();
      }
      this.erasing = false;
    };
    on('pointerup', finish);
    on('pointercancel', finish);
    // A stroke that starts on a link mustn't open it, and the pen's side button shouldn't open a menu.
    on('click', (e) => {
      if (performance.now() - this.justWrote < 350) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    on('contextmenu', (e) => {
      if (performance.now() - this.palm.penSeenAt < PEN_NEAR_MS) e.preventDefault();
    });
  }

  private eraseAt(x: number, y: number): void {
    const gone = this.strokes.filter((s) => hits(s, x, y));
    if (!gone.length) return;
    this.erased.push(...gone);
    const ids = new Set(gone.map((s) => s.id));
    this.strokes = this.strokes.filter((s) => !ids.has(s.id));
    this.dirty = true;
    this.paint(true);
    clearTimeout(this.saveTimer);
    this.saveSoon();
  }
}
