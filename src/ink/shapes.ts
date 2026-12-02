// Shapes and selection. Pure, so it's tested without a browser.
//
// Hold the pen still at the end of a stroke and a rough line, rectangle, circle or
// arrow becomes a neat one. Anything that isn't clearly one of those stays as written.

import type { InkStroke } from '../db/model';

export type ShapeKind = 'line' | 'arrow' | 'rectangle' | 'ellipse';

type Pt = [number, number];

export const HOLD_MS = 550; // still for this long → snap
export const HOLD_SLOP = 4; // page px of wobble allowed while holding
const MIN_SIZE = 24; // page px: smaller marks (dots, letters) never snap

function pointsOf(pts: number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i += 3) out.push([pts[i], pts[i + 1]]);
  return out;
}

function pathLength(p: Pt[]): number {
  let len = 0;
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return len;
}

function box(p: Pt[]) {
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Evenly spaced points along a polyline, so the drawn shape has an even line. */
function resample(corners: Pt[], step = 4): Pt[] {
  const out: Pt[] = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1];
    const [bx, by] = corners[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

function toPts(p: Pt[]): number[] {
  const out: number[] = [];
  for (const [x, y] of p) out.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, 0.5);
  return out;
}

/** What shape a stroke looks like, or null if it isn't clearly one. */
export function recognise(pts: number[]): ShapeKind | null {
  const p = pointsOf(pts);
  if (p.length < 3) return null;
  const b = box(p);
  const size = Math.hypot(b.w, b.h);
  if (size < MIN_SIZE) return null;
  const len = pathLength(p);
  const start = p[0];
  const end = p[p.length - 1];
  const gap = Math.hypot(end[0] - start[0], end[1] - start[1]);

  // Open strokes: a line, or a line with a head at the far end.
  if (gap > size * 0.3) {
    if (gap / len > 0.92) return 'line';
    const far = farthestFrom(p, start);
    const shaft = Math.hypot(p[far][0] - start[0], p[far][1] - start[1]);
    const shaftLen = pathLength(p.slice(0, far + 1));
    const head = len - shaftLen;
    if (shaft / shaftLen > 0.92 && head > shaft * 0.08 && head < shaft * 0.9) return 'arrow';
    return null;
  }

  // Closed strokes: compare with an ellipse and a rectangle in the same box.
  if (b.w < MIN_SIZE / 2 || b.h < MIN_SIZE / 2) return null;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const rx = b.w / 2;
  const ry = b.h / 2;
  let ellipseErr = 0;
  let rectErr = 0;
  for (const [x, y] of p) {
    const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
    ellipseErr += Math.abs(d - 1);
    const edge = Math.min(Math.abs(x - b.x), Math.abs(x - b.x - b.w), Math.abs(y - b.y), Math.abs(y - b.y - b.h));
    rectErr += edge / Math.min(rx, ry);
  }
  ellipseErr /= p.length;
  rectErr /= p.length;
  if (rectErr < 0.1 && rectErr < ellipseErr) return 'rectangle';
  if (ellipseErr < 0.14) return 'ellipse';
  if (rectErr < 0.14) return 'rectangle';
  return null;
}

function farthestFrom(p: Pt[], from: Pt): number {
  let best = 0;
  let bestD = -1;
  p.forEach(([x, y], i) => {
    const d = Math.hypot(x - from[0], y - from[1]);
    if (d > bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** The neat version of a stroke as the given shape (points with even pressure). */
export function neaten(pts: number[], kind: ShapeKind): number[] {
  const p = pointsOf(pts);
  const b = box(p);
  const start = p[0];
  switch (kind) {
    case 'line':
      return toPts(resample([start, p[p.length - 1]]));
    case 'arrow': {
      const tip = p[farthestFrom(p, start)];
      const ang = Math.atan2(tip[1] - start[1], tip[0] - start[0]);
      const headLen = Math.min(28, Math.max(10, Math.hypot(tip[0] - start[0], tip[1] - start[1]) * 0.22));
      const wing = (a: number): Pt => [tip[0] - headLen * Math.cos(ang + a), tip[1] - headLen * Math.sin(ang + a)];
      return toPts(resample([start, tip, wing(0.45), tip, wing(-0.45)]));
    }
    case 'rectangle': {
      const { x, y, w, h } = b;
      return toPts(resample([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]));
    }
    case 'ellipse': {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const n = Math.max(32, Math.round((Math.PI * (b.w + b.h)) / 2 / 4));
      const ring: Pt[] = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        ring.push([cx + (b.w / 2) * Math.cos(a), cy + (b.h / 2) * Math.sin(a)]);
      }
      return toPts(ring);
    }
  }
}

// ---- selection ----

/** Whether (x, y) is inside a closed loop of points (x, y, x, y, ...). */
export function inside(loop: number[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = loop.length - 2; i < loop.length; j = i, i += 2) {
    const xi = loop[i];
    const yi = loop[i + 1];
    const xj = loop[j];
    const yj = loop[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Strokes mostly inside a lasso loop (at least half their points). */
export function lassoed(strokes: InkStroke[], loop: number[]): string[] {
  if (loop.length < 6) return [];
  return strokes
    .filter((s) => {
      let n = 0;
      let inn = 0;
      for (let i = 0; i < s.pts.length; i += 3) {
        n++;
        if (inside(loop, s.pts[i], s.pts[i + 1])) inn++;
      }
      return n > 0 && inn / n >= 0.5;
    })
    .map((s) => s.id);
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box round some strokes (their lines, not just their points). */
export function boxOf(strokes: InkStroke[]): Box | null {
  if (!strokes.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    const pad = s.width / 2;
    for (let i = 0; i < s.pts.length; i += 3) {
      minX = Math.min(minX, s.pts[i] - pad);
      maxX = Math.max(maxX, s.pts[i] + pad);
      minY = Math.min(minY, s.pts[i + 1] - pad);
      maxY = Math.max(maxY, s.pts[i + 1] + pad);
    }
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Strokes moved by (dx, dy) and scaled by `scale` about (ax, ay). Widths scale too. */
export function transform(strokes: InkStroke[], dx: number, dy: number, scale = 1, ax = 0, ay = 0): InkStroke[] {
  return strokes.map((s) => {
    const pts = s.pts.slice();
    for (let i = 0; i < pts.length; i += 3) {
      pts[i] = Math.round((ax + (pts[i] - ax) * scale + dx) * 10) / 10;
      pts[i + 1] = Math.round((ay + (pts[i + 1] - ay) * scale + dy) * 10) / 10;
    }
    return { ...s, pts, width: Math.round(s.width * scale * 100) / 100 };
  });
}
