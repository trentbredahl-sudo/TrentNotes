import type { Camera } from './types';
import { gridSize } from './grid';

const MIN_SCREEN_SPACING = 14;
const RIPPLE_RADIUS = 180;
const RIPPLE_MAX_PX = 4;

export interface Mover {
  x: number; // world centre
  y: number;
  speed: number; // world units per second
}

export function dotSpacing(zoom: number): number {
  let s = gridSize() * 2;
  while (s * zoom < MIN_SCREEN_SPACING) s *= 2;
  return s;
}

/** Screen-pixel shift for a dot at world (wx, wy), pushed away from moving items. At most 3px. */
export function rippleOffset(wx: number, wy: number, movers: Mover[]): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  for (const m of movers) {
    const ex = wx - m.x;
    const ey = wy - m.y;
    // Cheap reject before the square root: most dots are far from every mover.
    const d2 = ex * ex + ey * ey;
    if (d2 >= RIPPLE_RADIUS * RIPPLE_RADIUS || d2 === 0) continue;
    const d = Math.sqrt(d2);
    const f = 1 - d / RIPPLE_RADIUS;
    const amount = RIPPLE_MAX_PX * f * f * Math.min(m.speed / 1500, 1);
    dx += (ex / d) * amount;
    dy += (ey / d) * amount;
  }
  const mag = Math.hypot(dx, dy);
  if (mag > RIPPLE_MAX_PX) {
    dx = (dx / mag) * RIPPLE_MAX_PX;
    dy = (dy / mag) * RIPPLE_MAX_PX;
  }
  return { dx, dy };
}

export function drawDots(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  width: number,
  height: number,
  dpr: number,
  color: string,
  movers: Mover[] = [],
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const s = dotSpacing(cam.zoom);
  const x0 = Math.floor(-cam.x / cam.zoom / s) * s;
  const y0 = Math.floor(-cam.y / cam.zoom / s) * s;
  const x1 = (width - cam.x) / cam.zoom;
  const y1 = (height - cam.y) / cam.zoom;
  ctx.fillStyle = color;
  ctx.beginPath();
  // The box around every mover's ripple: dots outside it never move, so skip the ripple maths.
  let rl = Infinity;
  let rt = Infinity;
  let rr = -Infinity;
  let rb = -Infinity;
  for (const m of movers) {
    rl = Math.min(rl, m.x - RIPPLE_RADIUS);
    rt = Math.min(rt, m.y - RIPPLE_RADIUS);
    rr = Math.max(rr, m.x + RIPPLE_RADIUS);
    rb = Math.max(rb, m.y + RIPPLE_RADIUS);
  }
  for (let wx = x0; wx <= x1; wx += s) {
    const sx = wx * cam.zoom + cam.x;
    const colNear = wx > rl && wx < rr;
    for (let wy = y0; wy <= y1; wy += s) {
      let px = sx;
      let py = wy * cam.zoom + cam.y;
      if (colNear && wy > rt && wy < rb) {
        const o = rippleOffset(wx, wy, movers);
        px += o.dx;
        py += o.dy;
      }
      ctx.moveTo(px + 1.2, py);
      ctx.arc(px, py, 1.2, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}
