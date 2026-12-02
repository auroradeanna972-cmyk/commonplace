// Drawing strokes. Pen and pencil use perfect-freehand (MIT) for a natural, pressure-led
// line; the highlighter is a flat translucent band so overlaps stay even.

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

function fillOutline(ctx: CanvasRenderingContext2D, pts: number[][]): void {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  ctx.closePath();
  ctx.fill();
}

/** Draws one stroke; `last` is false while it's still being written. */
export function drawInk(ctx: CanvasRenderingContext2D, stroke: InkStroke, last = true): void {
  const colour = colourOf(stroke.colour);
  if (stroke.tool === 'highlighter') {
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.globalCompositeOperation = 'multiply';
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    const p = stroke.pts;
    ctx.moveTo(p[0], p[1]);
    if (p.length <= 3) ctx.lineTo(p[0] + 0.1, p[1]);
    for (let i = 3; i < p.length; i += 3) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.fillStyle = colour;
  if (stroke.tool === 'pencil') ctx.globalAlpha = 0.78;
  fillOutline(ctx, outline(stroke, last));
  ctx.restore();
}
