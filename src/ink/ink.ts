// Handwriting on a page: tools, widths, tidying points, the eraser and undo.
// Pure, so it's tested without a browser. Points are page px (A4 = 794 wide).

import type { InkStroke, InkTool } from '../db/model';

export type Tool = InkTool | 'eraser' | 'lasso';
export type WidthName = 'fine' | 'medium' | 'bold';

export const TOOLS: { key: Tool; label: string }[] = [
  { key: 'pen', label: 'Pen' },
  { key: 'pencil', label: 'Pencil' },
  { key: 'highlighter', label: 'Highlighter' },
  { key: 'eraser', label: 'Eraser' },
  { key: 'lasso', label: 'Lasso' },
];

export const WIDTHS: { key: WidthName; label: string }[] = [
  { key: 'fine', label: 'Fine' },
  { key: 'medium', label: 'Medium' },
  { key: 'bold', label: 'Bold' },
];

/** Base width in page px for each tool and width. */
export function widthFor(tool: InkTool, w: WidthName): number {
  const i = w === 'fine' ? 0 : w === 'medium' ? 1 : 2;
  if (tool === 'highlighter') return [14, 20, 28][i];
  if (tool === 'pencil') return [1.4, 2.2, 3.4][i];
  return [1.8, 2.8, 4.4][i];
}

export const ERASER_RADIUS = 8;

export function inkId(pageId: string): string {
  return `ink:${pageId}`;
}

/** Round a point for storage: 0.1 px is finer than any screen, pressure to 0.01. */
export function addPoint(pts: number[], x: number, y: number, pressure: number): void {
  const p = Math.min(1, Math.max(0.05, pressure || 0.5));
  const rx = Math.round(x * 10) / 10;
  const ry = Math.round(y * 10) / 10;
  const n = pts.length;
  // Skip a point that doesn't move: they add size without changing the line.
  if (n >= 3 && pts[n - 3] === rx && pts[n - 2] === ry) {
    pts[n - 1] = Math.max(pts[n - 1], Math.round(p * 100) / 100);
    return;
  }
  pts.push(rx, ry, Math.round(p * 100) / 100);
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Whether an eraser circle at (x, y) touches the stroke. */
export function hits(stroke: InkStroke, x: number, y: number, r = ERASER_RADIUS): boolean {
  const pts = stroke.pts;
  const reach = r + stroke.width / 2;
  if (pts.length <= 3) return Math.hypot(pts[0] - x, pts[1] - y) <= reach;
  for (let i = 3; i < pts.length; i += 3) {
    if (distToSegment(x, y, pts[i - 3], pts[i - 2], pts[i], pts[i + 1]) <= reach) return true;
  }
  return false;
}

/** The area a stroke covers, for redrawing only what changed. */
export function bounds(stroke: InkStroke): { x: number; y: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < stroke.pts.length; i += 3) {
    minX = Math.min(minX, stroke.pts[i]);
    maxX = Math.max(maxX, stroke.pts[i]);
    minY = Math.min(minY, stroke.pts[i + 1]);
    maxY = Math.max(maxY, stroke.pts[i + 1]);
  }
  const pad = stroke.width;
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

/** The lowest point any stroke reaches, so an endless page can grow to fit. */
export function lowest(strokes: InkStroke[]): number {
  let y = 0;
  for (const s of strokes) for (let i = 1; i < s.pts.length; i += 3) y = Math.max(y, s.pts[i] + s.width);
  return y;
}

// ---- undo and redo ----

type Step = { add: InkStroke[]; remove: InkStroke[] };

/** What you've done on this page since opening it: drawing adds strokes, erasing removes them. */
export class History {
  private done: Step[] = [];
  private undone: Step[] = [];

  record(step: Step): void {
    if (!step.add.length && !step.remove.length) return;
    this.done.push(step);
    this.undone = [];
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  undo(strokes: InkStroke[]): InkStroke[] {
    const step = this.done.pop();
    if (!step) return strokes;
    this.undone.push(step);
    return apply(strokes, { add: step.remove, remove: step.add });
  }

  redo(strokes: InkStroke[]): InkStroke[] {
    const step = this.undone.pop();
    if (!step) return strokes;
    this.done.push(step);
    return apply(strokes, step);
  }

  clear(): void {
    this.done = [];
    this.undone = [];
  }
}

function apply(strokes: InkStroke[], step: Step): InkStroke[] {
  const gone = new Set(step.remove.map((s) => s.id));
  const kept = strokes.filter((s) => !gone.has(s.id));
  const have = new Set(kept.map((s) => s.id));
  return [...kept, ...step.add.filter((s) => !have.has(s.id))];
}
