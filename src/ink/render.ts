// Drawing strokes. Pen and pencil use perfect-freehand (MIT) for a natural, pressure-led
// line; the highlighter is a flat translucent band so overlaps stay even.
//
// A finished stroke never changes (a move or recolour makes a new copy), so its outline
// is worked out once and kept: busy pages redraw quickly while you erase, move or zoom.

import { getStroke } from 'perfect-freehand';
import type { InkStroke } from '../db/model';
import { inkColours } from '../theme/tokens';

export function colourOf(name: string): string {
  return (inkColours as Record<string, string>)[name] ?? inkColours.navy;
}

function outline(stroke: InkStroke, last: boolean): number[][] {
  const input: number[][] = [];
  for (let i = 0; i < stroke.pts.length; i += 3) input.push([stroke.pts[i], stroke.pts[i + 1], stroke.pts[i + 2]]);
  const pencil = stroke.tool === 'pencil';
  return getStroke(input, {
    size: stroke.width * 2,
    thinning: pencil ? 0.35 : 0.55,
    smoothing: 0.5,
    streamline: 0.25, // low, so the line keeps up with the tip
    simulatePressure: false,
    last,
  });
}

function outlinePath(pts: number[][]): Path2D {
  const path = new Path2D();
  if (!pts.length) return path;
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  path.closePath();
  return path;
}

function linePath(p: number[]): Path2D {
  const path = new Path2D();
  path.moveTo(p[0], p[1]);
  if (p.length <= 3) path.lineTo(p[0] + 0.1, p[1]);
  for (let i = 3; i < p.length; i += 3) path.lineTo(p[i], p[i + 1]);
  return path;
}

const kept = new WeakMap<InkStroke, Path2D>();

function pathOf(stroke: InkStroke, last: boolean): Path2D {
  const flat = stroke.tool === 'highlighter';
  if (!last) return flat ? linePath(stroke.pts) : outlinePath(outline(stroke, false)); // still being written: changes every frame
  let path = kept.get(stroke);
  if (!path) {
    path = flat ? linePath(stroke.pts) : outlinePath(outline(stroke, true));
    kept.set(stroke, path);
  }
  return path;
}

/** Draws one stroke; `last` is false while it's still being written. */
export function drawInk(ctx: CanvasRenderingContext2D, stroke: InkStroke, last = true): void {
  const colour = colourOf(stroke.colour);
  const path = pathOf(stroke, last);
  ctx.save();
  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = 0.32;
    ctx.globalCompositeOperation = 'multiply';
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.width;
    ctx.stroke(path);
  } else {
    ctx.fillStyle = colour;
    if (stroke.tool === 'pencil') ctx.globalAlpha = 0.78;
    ctx.fill(path);
  }
  ctx.restore();
}

/**
 * A quick sketch of a page's writing for the page strip: plain lines, no pressure.
 * `scale` turns page px into thumbnail px.
 */
export function drawThumb(ctx: CanvasRenderingContext2D, strokes: InkStroke[], scale: number): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const pass of ['highlighter', 'ink'] as const) {
    for (const s of strokes) {
      if ((s.tool === 'highlighter') !== (pass === 'highlighter')) continue;
      ctx.globalAlpha = s.tool === 'highlighter' ? 0.32 : s.tool === 'pencil' ? 0.78 : 1;
      ctx.strokeStyle = colourOf(s.colour);
      ctx.lineWidth = Math.max(s.width, 0.9 / scale); // stays visible when tiny
      ctx.stroke(linePath(s.pts));
    }
  }
  ctx.restore();
}
