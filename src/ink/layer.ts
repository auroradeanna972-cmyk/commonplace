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
import { editorIn } from '../pages/Editor';

export interface PenChoice {
  tool: Tool;
  colour: string;
  width: WidthName;
  write: boolean; // a finger or the mouse writes too
}

export interface InkState {
  canUndo: boolean;
  canRedo: boolean;
  strokes: number;
}

const SAVE_AFTER_MS = 600;
const ENDLESS_SPACE = 480; // room below the lowest stroke on an endless page

export class InkLayer {
  private base: HTMLCanvasElement;
  private live: HTMLCanvasElement;
  private baseCtx: CanvasRenderingContext2D;
  private liveCtx: CanvasRenderingContext2D;
  private strokes: InkStroke[] = [];
  private history = new History();
  private current: InkStroke | null = null;
  private erased: InkStroke[] = [];
  private erasing = false;
  private active: number | null = null;
  private palm: PalmState = { penDown: false, penSeenAt: -Infinity };
  private nearTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private dirty = false;
  private justWrote = 0;
  private scale = 1;
  private offs: (() => void)[] = [];

  choice: PenChoice = { tool: 'pen', colour: 'navy', width: 'medium', write: false };

  constructor(
    private readonly host: HTMLElement,
    private readonly store: Store,
    private readonly pageId: string,
    private readonly sheetWidth: number,
    private readonly endless: boolean,
    private readonly onState: (s: InkState) => void,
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
    this.base.remove();
    this.live.remove();
  }

  setChoice(c: PenChoice): void {
    this.choice = c;
    this.host.classList.toggle('write-on', c.write);
  }

  undo(): void {
    this.strokes = this.history.undo(this.strokes);
    this.changed();
  }

  redo(): void {
    this.strokes = this.history.redo(this.strokes);
    this.changed();
  }

  // ---- loading and saving ----

  private async load(): Promise<void> {
    const item = await this.store.get<'ink'>(inkId(this.pageId));
    if (item && !item.deleted) this.strokes = item.strokes;
    this.redraw();
    this.report();
  }

  /** A newer copy from another device, taken in unless you're writing here. */
  private async takeIn(item: InkItem): Promise<void> {
    if (this.dirty || this.active !== null) return;
    const box = await this.store.outbox();
    if (box.some((e) => e.id === item.id)) return; // saved here
    this.strokes = item.deleted ? [] : item.strokes;
    this.history.clear();
    this.redraw();
    this.report();
  }

  private changed(): void {
    this.dirty = true;
    this.redraw();
    this.report();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), SAVE_AFTER_MS);
  }

  private async save(): Promise<void> {
    clearTimeout(this.saveTimer);
    if (!this.dirty) return;
    this.dirty = false;
    const id = inkId(this.pageId);
    const strokes = this.strokes;
    const prev = await this.store.get<'ink'>(id);
    if (prev) await this.store.update<'ink'>(id, { strokes, deleted: false });
    else await this.store.create('ink', { id, page: this.pageId, strokes });
  }

  private report(): void {
    this.onState({ canUndo: this.history.canUndo, canRedo: this.history.canRedo, strokes: this.strokes.length });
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
    this.scale = r.width / this.sheetWidth;
    const dpr = window.devicePixelRatio || 1;
    for (const c of [this.base, this.live]) {
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
    }
    const k = this.scale * dpr;
    this.baseCtx.setTransform(k, 0, 0, k, 0, 0);
    this.liveCtx.setTransform(k, 0, 0, k, 0, 0);
    this.redraw();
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
  }

  // ---- the pen, fingers and mouse ----

  private at(e: PointerEvent): [number, number] {
    const r = this.host.getBoundingClientRect();
    return [(e.clientX - r.left) / this.scale, (e.clientY - r.top) / this.scale];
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

    on('pointerover', (e) => {
      if (e.pointerType === 'pen') this.penNear();
    });
    // Tapping away from the page locks its text again.
    on('focusout', (e) => {
      const to = e.relatedTarget as Node | null;
      if (!to || !h.contains(to)) setTimeout(() => !h.contains(document.activeElement) && this.setTyping(false), 0);
    });

    on('pointerdown', (e) => {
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
      if (!writes) return;
      if ((e.target as Element).closest('button, a, input, select, label')) return; // chips and the title stay tappable
      e.preventDefault();
      e.stopPropagation();
      if (this.active !== null) return;
      this.active = e.pointerId;
      try {
        h.setPointerCapture(e.pointerId);
      } catch {
        /* not a live pointer (some synthetic events); moves still arrive while over the page */
      }
      if (pen) this.palm.penDown = true;

      this.erasing = (pen && (isEraserEnd(e.button, e.buttons) || isBarrelButton(e.buttons))) || this.choice.tool === 'eraser';
      const [x, y] = this.at(e);
      if (this.erasing) {
        this.erased = [];
        this.eraseAt(x, y);
      } else {
        const tool: InkTool = this.choice.tool === 'eraser' ? 'pen' : this.choice.tool;
        this.current = { id: newId(), tool, colour: this.choice.colour, width: widthFor(tool, this.choice.width), pts: [] };
        addPoint(this.current.pts, x, y, pen ? e.pressure : 0.5);
        this.drawLive();
      }
    });

    on('pointermove', (e) => {
      if (e.pointerType === 'pen') this.penNear();
      if (e.pointerId !== this.active) return;
      e.preventDefault();
      const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      for (const ce of list.length ? list : [e]) {
        const [x, y] = this.at(ce);
        if (this.erasing) this.eraseAt(x, y);
        else if (this.current) addPoint(this.current.pts, x, y, e.pointerType === 'pen' ? ce.pressure : 0.5);
      }
      if (this.current) this.drawLive();
    });

    const finish = (e: PointerEvent) => {
      if (e.pointerType === 'pen') {
        this.palm.penDown = false;
        this.penNear();
      }
      if (e.pointerId !== this.active) return;
      this.active = null;
      this.justWrote = performance.now();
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
    this.redraw();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), SAVE_AFTER_MS);
  }
}
