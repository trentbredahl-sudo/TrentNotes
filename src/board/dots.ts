import type { Camera } from './types';

export const DOT_SPACING = 28;
const MIN_SCREEN_SPACING = 14;

export function dotSpacing(zoom: number): number {
  let s = DOT_SPACING;
  while (s * zoom < MIN_SCREEN_SPACING) s *= 2;
  return s;
}

export function drawDots(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  width: number,
  height: number,
  dpr: number,
  color: string,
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
  for (let wx = x0; wx <= x1; wx += s) {
    const sx = wx * cam.zoom + cam.x;
    for (let wy = y0; wy <= y1; wy += s) {
      const sy = wy * cam.zoom + cam.y;
      ctx.moveTo(sx + 1.2, sy);
      ctx.arc(sx, sy, 1.2, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}
