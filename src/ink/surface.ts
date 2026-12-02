// A drawing surface: two stacked canvases (finished strokes below, the stroke being
// drawn on top), pen pressure and tilt, the pen's eraser end, palm rejection, and
// measurements for the pen test.

import { ignoreTouch, isBarrelButton, isEraserEnd, type PalmState } from './palm';
import { Rate, Samples } from './stats';
import { drawSegments, drawStroke, strokeHit, widthAt, type InkPoint, type InkTool, type Stroke } from './stroke';

export type SurfaceTool = InkTool | 'eraser';

export interface InkStats {
  kindsSeen: Set<string>;
  pressureLast: number | null;
  pressureMin: number | null;
  pressureMax: number | null;
  pressureLevels: Set<number>; // distinct pressure values seen (rounded), shows how fine it is
  tiltX: number | null;
  tiltY: number | null;
  eraserEndUsed: boolean;
  barrelUsed: boolean;
  palmIgnored: number;
  hoverSeen: boolean;
  delay: Samples; // ms from the event's timestamp to when it was handled
  rate: Rate; // points per second, coalesced points included
  coalescedSupported: boolean;
  desynchronized: boolean;
  inkTrail: 'on' | 'off' | 'not available';
}

interface InkPresenter {
  updateInkTrailStartPoint(event: PointerEvent, style: { color: string; diameter: number }): void;
}

const ERASER_RADIUS = 10;

/**
 * crypto.randomUUID only exists on https and localhost pages, and the pen test is
 * opened over plain http on the home network, so fall back to getRandomValues.
 */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export class InkSurface {
  readonly base: HTMLCanvasElement;
  readonly live: HTMLCanvasElement;
  private baseCtx: CanvasRenderingContext2D;
  private liveCtx: CanvasRenderingContext2D;
  private strokes: Stroke[] = [];
  private current: Stroke | null = null;
  private activePointer: number | null = null;
  private erasing = false;
  private palm: PalmState = { penDown: false, penSeenAt: -Infinity };
  private dpr = 1;
  private presenter: InkPresenter | null = null;
  private trailWanted = false;

  tool: SurfaceTool = 'pen';
  colour = '#23305E';
  width = 3;
  onChange: () => void = () => {};

  readonly stats: InkStats = {
    kindsSeen: new Set(),
    pressureLast: null,
    pressureMin: null,
    pressureMax: null,
    pressureLevels: new Set(),
    tiltX: null,
    tiltY: null,
    eraserEndUsed: false,
    barrelUsed: false,
    palmIgnored: 0,
    hoverSeen: false,
    delay: new Samples(),
    rate: new Rate(),
    coalescedSupported: typeof PointerEvent !== 'undefined' && 'getCoalescedEvents' in PointerEvent.prototype,
    desynchronized: false,
    inkTrail: 'not available',
  };

  /**
   * Both speed-ups are off unless asked for: on some graphics drivers (seen on the
   * Surface Go 3, 2 Dec 2026) a desynchronized canvas shows as a solid black square.
   */
  constructor(
    private readonly host: HTMLElement,
    opts: { desynchronized?: boolean; inkTrail?: boolean } = {},
  ) {
    host.style.position = 'relative';
    this.base = this.makeCanvas();
    this.live = this.makeCanvas();
    this.live.style.touchAction = 'none';
    host.append(this.base, this.live);
    this.baseCtx = this.base.getContext('2d')!;
    // A desynchronized canvas can reach the screen without waiting for the page to repaint.
    this.liveCtx = opts.desynchronized
      ? ((this.live.getContext('2d', { desynchronized: true }) as CanvasRenderingContext2D | null) ?? this.live.getContext('2d')!)
      : this.live.getContext('2d')!;
    this.stats.desynchronized = !!this.liveCtx.getContextAttributes?.().desynchronized;

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.listen();
    this.trailWanted = !!opts.inkTrail;
    if (this.trailWanted) void this.setupInkTrail();
  }

  get strokeCount(): number {
    return this.strokes.length;
  }


  undo(): void {
    this.strokes.pop();
    this.redrawBase();
    this.onChange();
  }

  clear(): void {
    this.strokes = [];
    this.redrawBase();
    this.onChange();
  }

  resetStats(): void {
    const s = this.stats;
    s.kindsSeen.clear();
    s.pressureLast = s.pressureMin = s.pressureMax = s.tiltX = s.tiltY = null;
    s.pressureLevels.clear();
    s.eraserEndUsed = s.barrelUsed = s.hoverSeen = false;
    s.palmIgnored = 0;
    s.delay.clear();
    this.onChange();
  }

  private makeCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.style.position = 'absolute';
    c.style.inset = '0';
    c.style.width = '100%';
    c.style.height = '100%';
    return c;
  }

  private resize(): void {
    this.dpr = window.devicePixelRatio || 1;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    for (const c of [this.base, this.live]) {
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
    }
    this.baseCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.liveCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.redrawBase();
  }

  private redrawBase(): void {
    this.baseCtx.clearRect(0, 0, this.base.width, this.base.height);
    for (const s of this.strokes) drawStroke(this.baseCtx, s);
  }

  private clearLive(): void {
    this.liveCtx.clearRect(0, 0, this.live.width, this.live.height);
  }

  private async setupInkTrail(): Promise<void> {
    const ink = (navigator as unknown as { ink?: { requestPresenter(o: { presentationArea: Element }): Promise<InkPresenter> } }).ink;
    if (!ink?.requestPresenter) return;
    try {
      this.presenter = await ink.requestPresenter({ presentationArea: this.live });
      this.stats.inkTrail = this.trailWanted ? 'on' : 'off';
    } catch {
      this.presenter = null;
    }
    this.onChange();
  }

  private toPoint(e: PointerEvent): InkPoint {
    const r = this.live.getBoundingClientRect();
    const pressure = e.pointerType === 'pen' ? e.pressure : 0.5;
    return { x: e.clientX - r.left, y: e.clientY - r.top, p: pressure, tx: e.tiltX ?? 0, ty: e.tiltY ?? 0, t: e.timeStamp };
  }

  private notePen(e: PointerEvent): void {
    const s = this.stats;
    this.palm.penSeenAt = performance.now();
    if (isBarrelButton(e.buttons)) s.barrelUsed = true;
    if (e.buttons === 0) s.hoverSeen = true;
    if (e.buttons !== 0 && e.pressure > 0) {
      s.pressureLast = e.pressure;
      s.pressureMin = s.pressureMin == null ? e.pressure : Math.min(s.pressureMin, e.pressure);
      s.pressureMax = s.pressureMax == null ? e.pressure : Math.max(s.pressureMax, e.pressure);
      s.pressureLevels.add(Math.round(e.pressure * 1000));
    }
    s.tiltX = e.tiltX ?? null;
    s.tiltY = e.tiltY ?? null;
  }

  private listen(): void {
    const el = this.live;

    el.addEventListener('pointerdown', (e) => {
      this.stats.kindsSeen.add(e.pointerType);
      const now = performance.now();
      if (e.pointerType === 'pen') this.notePen(e);
      if (e.pointerType === 'touch' && (ignoreTouch(this.palm, now) || this.activePointer !== null)) {
        this.stats.palmIgnored++;
        this.onChange();
        return;
      }
      if (this.activePointer !== null) return;
      e.preventDefault();
      this.activePointer = e.pointerId;
      el.setPointerCapture(e.pointerId);
      if (e.pointerType === 'pen') this.palm.penDown = true;

      const eraserEnd = e.pointerType === 'pen' && isEraserEnd(e.button, e.buttons);
      if (eraserEnd) this.stats.eraserEndUsed = true;
      this.erasing = eraserEnd || this.tool === 'eraser';
      const pt = this.toPoint(e);
      if (this.erasing) {
        this.eraseAt(pt.x, pt.y);
      } else {
        const tool: InkTool = this.tool === 'highlighter' ? 'highlighter' : 'pen';
        this.current = {
          id: newId(),
          tool,
          colour: this.colour,
          width: tool === 'highlighter' ? Math.max(14, this.width * 5) : this.width,
          points: [pt],
        };
        this.drawLive();
      }
      this.onChange();
    });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'pen') this.notePen(e);
      if (e.pointerId !== this.activePointer) {
        if (e.pointerType === 'pen') this.onChange();
        return;
      }
      const handledAt = performance.now();
      this.stats.delay.add(handledAt - e.timeStamp);
      const events = this.stats.coalescedSupported ? e.getCoalescedEvents() : [];
      const list = events.length ? events : [e];
      this.stats.rate.add(handledAt, list.length);

      if (this.erasing) {
        for (const ce of list) {
          const pt = this.toPoint(ce);
          this.eraseAt(pt.x, pt.y);
        }
      } else if (this.current) {
        const from = this.current.points.length;
        for (const ce of list) this.current.points.push(this.toPoint(ce));
        this.drawLive(from);
        if (this.presenter && this.trailWanted && this.current.tool === 'pen') {
          try {
            this.presenter.updateInkTrailStartPoint(e, {
              color: this.current.colour,
              diameter: widthAt(this.current, e.pressure || 0.5),
            });
          } catch {
            /* the trail is a nice-to-have */
          }
        }
      }
      this.onChange();
    });

    const finish = (e: PointerEvent) => {
      if (e.pointerType === 'pen') {
        this.palm.penDown = false;
        this.palm.penSeenAt = performance.now();
      }
      if (e.pointerId !== this.activePointer) return;
      this.activePointer = null;
      if (this.current) {
        this.strokes.push(this.current);
        drawStroke(this.baseCtx, this.current);
        this.current = null;
      }
      this.erasing = false;
      this.clearLive();
      this.onChange();
    };
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Pen strokes draw only the new segments; the highlighter redraws so its overlaps stay even. */
  private drawLive(from = 1): void {
    const s = this.current;
    if (!s) return;
    if (s.tool === 'highlighter') {
      this.clearLive();
      drawStroke(this.liveCtx, s);
    } else {
      drawSegments(this.liveCtx, s, Math.max(1, from - 1));
    }
  }

  private eraseAt(x: number, y: number): void {
    const before = this.strokes.length;
    this.strokes = this.strokes.filter((s) => !strokeHit(s, x, y, ERASER_RADIUS));
    if (this.strokes.length !== before) this.redrawBase();
  }
}
