// Ink strokes as vectors: every point keeps its pressure and tilt, so strokes stay
// sharp at any zoom and can be re-rendered, moved or recoloured later.

export type InkTool = 'pen' | 'highlighter';

export interface InkPoint {
  x: number; // CSS px within the page
  y: number;
  p: number; // pressure 0..1 (mouse and fingers report 0.5)
  tx: number; // tilt X, degrees
  ty: number; // tilt Y, degrees
  t: number; // ms, event time
}

export interface Stroke {
  id: string;
  tool: InkTool;
  colour: string;
  width: number; // base width in CSS px
  points: InkPoint[];
}

/** Line width at a point. Pen: thin at light pressure, full at firm. Highlighter: constant. */
export function widthAt(stroke: Pick<Stroke, 'tool' | 'width'>, pressure: number): number {
  if (stroke.tool === 'highlighter') return stroke.width;
  const p = Math.min(1, Math.max(0, pressure));
  return stroke.width * (0.25 + 0.75 * p);
}

/** Shortest distance from (px, py) to the segment a-b. */
export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/** Whether an eraser circle at (x, y) with radius r touches the stroke. */
export function strokeHit(stroke: Stroke, x: number, y: number, r: number): boolean {
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(pts[0].x - x, pts[0].y - y) <= r + widthAt(stroke, pts[0].p) / 2;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const half = widthAt(stroke, Math.max(a.p, b.p)) / 2;
    if (distanceToSegment(x, y, a.x, a.y, b.x, b.y) <= r + half) return true;
  }
  return false;
}

/** Draws segments from index `from` onwards (from = 1 draws the whole stroke). */
export function drawSegments(ctx: CanvasRenderingContext2D, stroke: Stroke, from = 1): void {
  const pts = stroke.points;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.colour;
  if (pts.length === 1) {
    const r = widthAt(stroke, pts[0].p) / 2;
    ctx.fillStyle = stroke.colour;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  for (let i = Math.max(1, from); i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    // Smooth through midpoints: each segment curves from the previous midpoint to the next.
    const prev = pts[i - 2];
    const startX = prev ? (prev.x + a.x) / 2 : a.x;
    const startY = prev ? (prev.y + a.y) / 2 : a.y;
    const endX = (a.x + b.x) / 2;
    const endY = (a.y + b.y) / 2;
    ctx.lineWidth = widthAt(stroke, (a.p + b.p) / 2);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(a.x, a.y, endX, endY);
    if (i === pts.length - 1) ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

/** Draws a whole stroke, with the highlighter drawn translucent in one pass. */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  if (stroke.tool === 'highlighter') {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.globalCompositeOperation = 'multiply';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.colour;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    stroke.points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    if (stroke.points.length === 1) ctx.lineTo(stroke.points[0].x + 0.1, stroke.points[0].y);
    ctx.stroke();
    ctx.restore();
    return;
  }
  drawSegments(ctx, stroke, 1);
}
