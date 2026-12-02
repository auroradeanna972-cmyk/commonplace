// Zooming a notebook sheet: two fingers on the phone, Ctrl and the wheel (or a touchpad
// pinch) on the Surface, and the − / % / + buttons. Zoom is on top of "fit": 1 means
// the sheet fits the screen; you can go in to 4 times that, never smaller than fit.
//
// The page doesn't redraw while you pinch (the sheet is scaled as a picture, which is
// quick); the writing is redrawn sharp once you let go.

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export function clampZoom(z: number): number {
  if (!Number.isFinite(z)) return MIN_ZOOM;
  const c = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  return Math.abs(c - 1) < 0.03 ? 1 : Math.round(c * 1000) / 1000; // snaps back to fit when close
}

/**
 * Where to scroll so the point under your fingers stays under them while zooming.
 * `scroll` is the current scroll, `offset` where the sheet starts in the scrolled
 * content, `from` and `to` where the point is in the visible area before and after
 * (they differ when the fingers also move), and `ratio` new zoom ÷ old zoom.
 */
export function scrollFor(scroll: number, offset: number, from: number, to: number, ratio: number): number {
  return offset + (scroll + from - offset) * ratio - to;
}

export interface ZoomHooks {
  /** The zoom that fits the sheet to the screen. */
  fit: () => number;
  /** Called when a two-finger pinch starts; false means a pen or palm is down, so don't. */
  start: () => boolean;
  /** Called once the fingers have all lifted. */
  end: () => void;
  /** The zoom you settled on (kept by the page, and the writing redrawn sharp). */
  commit: (z: number) => void;
}

/** Pinch, Ctrl+wheel and button zoom for the area that holds the sheet. */
export class PageZoom {
  z = 1;
  private pinch: { d0: number; z0: number; mid: [number, number] } | null = null;
  private fingersDown = false;
  private frame = 0;
  private pending: (() => void) | null = null;
  private wheelTimer: ReturnType<typeof setTimeout> | undefined;
  private offs: (() => void)[] = [];

  constructor(
    private readonly area: HTMLElement, // scrolls sideways when zoomed in
    private readonly sheet: HTMLElement, // the element with the CSS zoom
    private readonly hooks: ZoomHooks,
  ) {
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      area.addEventListener(type, fn as EventListener, { capture: true, passive: false });
      this.offs.push(() => area.removeEventListener(type, fn as EventListener, { capture: true }));
    };
    on('touchstart', (e) => this.touchStart(e));
    on('touchmove', (e) => this.touchMove(e));
    on('touchend', (e) => this.touchEnd(e));
    on('touchcancel', (e) => this.touchEnd(e));
    on('wheel', (e) => this.wheel(e));
  }

  destroy(): void {
    this.offs.forEach((off) => off());
    cancelAnimationFrame(this.frame);
    clearTimeout(this.wheelTimer);
  }

  /** Zoom to `z`, keeping the middle of what you can see in place (the buttons). */
  zoomTo(z: number): void {
    const a = this.area.getBoundingClientRect();
    const s = this.scroller().getBoundingClientRect();
    const mx = a.left + a.width / 2;
    const my = Math.max(a.top, s.top) + (Math.min(a.bottom, s.bottom) - Math.max(a.top, s.top)) / 2;
    this.apply(clampZoom(z), [mx, my], [mx, my]);
    this.hooks.commit(this.z);
  }

  // ---- two fingers ----

  private touchStart(e: TouchEvent): void {
    this.fingersDown = true;
    if (e.touches.length !== 2 || this.pinch) return;
    if (!this.hooks.start()) return;
    e.preventDefault(); // the browser mustn't scroll or zoom the whole app
    const [p, q] = [e.touches[0], e.touches[1]];
    this.pinch = { d0: Math.max(1, Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY)), z0: this.z, mid: [(p.clientX + q.clientX) / 2, (p.clientY + q.clientY) / 2] };
  }

  private touchMove(e: TouchEvent): void {
    if (!this.pinch || e.touches.length < 2) {
      if (this.pinch) e.preventDefault();
      return;
    }
    e.preventDefault();
    const [p, q] = [e.touches[0], e.touches[1]];
    const d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY);
    const mid: [number, number] = [(p.clientX + q.clientX) / 2, (p.clientY + q.clientY) / 2];
    const z = clampZoom((this.pinch.z0 * d) / this.pinch.d0);
    this.later(() => {
      if (!this.pinch) return;
      this.apply(z, this.pinch.mid, mid);
      this.pinch.mid = mid;
    });
  }

  private touchEnd(e: TouchEvent): void {
    if (this.pinch && e.touches.length < 2) {
      this.flush();
      this.pinch = null;
      this.hooks.commit(this.z);
    }
    if (!e.touches.length && this.fingersDown) {
      this.fingersDown = false;
      this.hooks.end();
    }
  }

  // ---- Ctrl and the wheel, or a touchpad pinch (which arrives as Ctrl+wheel) ----

  private wheel(e: WheelEvent): void {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const step = Math.max(-50, Math.min(50, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
    const z = clampZoom(this.z * Math.exp(-step / 250));
    const at: [number, number] = [e.clientX, e.clientY];
    this.later(() => this.apply(z, at, at));
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => {
      this.flush();
      this.hooks.commit(this.z);
    }, 160);
  }

  // ---- applying it ----

  private later(fn: () => void): void {
    this.pending = fn;
    if (!this.frame) this.frame = requestAnimationFrame(() => this.flush());
  }

  private flush(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const fn = this.pending;
    this.pending = null;
    fn?.();
  }

  private scroller(): HTMLElement {
    return (this.area.closest('.screen') as HTMLElement | null) ?? (document.scrollingElement as HTMLElement);
  }

  /** Set zoom `z`, moving the scroll so the point at `from` (screen px) ends up at `to`. */
  private apply(z: number, from: [number, number], to: [number, number]): void {
    const fit = this.hooks.fit();
    const ratio = z / this.z;
    const sc = this.scroller();
    const a = this.area.getBoundingClientRect();
    const s = sc.getBoundingClientRect();
    const r = this.sheet.getBoundingClientRect();
    const ox = r.left - a.left + this.area.scrollLeft;
    const oy = r.top - s.top + sc.scrollTop;
    const x = scrollFor(this.area.scrollLeft, ox, from[0] - a.left, to[0] - a.left, ratio);
    const y = scrollFor(sc.scrollTop, oy, from[1] - s.top, to[1] - s.top, ratio);
    this.z = z;
    this.sheet.style.zoom = String(fit * z);
    this.area.scrollLeft = x;
    sc.scrollTop = y;
  }
}
