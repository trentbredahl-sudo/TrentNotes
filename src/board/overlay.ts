import type { Camera } from './types';
import { snapStep, type Box, type GuideLine } from './snap';

export interface OverlayState {
  box: Box;
  lines: GuideLine[];
  reveal: number; // 0..1 circle spread progress
  alpha: number; // 0..1 opacity
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  width: number,
  height: number,
  dpr: number,
  guideColor: string,
  guideLineColor: string,
  state: OverlayState | null,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (!state || state.alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = state.alpha;

  // 1. Local grid inside the held item's drawn box grown by two steps on each side, clipped to a growing circle.
  const step = snapStep(cam.zoom);
  const left = state.box.x - step * 2;
  const right = state.box.x + state.box.w + step * 2;
  const top = state.box.y - step * 2;
  const bottom = state.box.y + state.box.h + step * 2;

  const sLeft = left * cam.zoom + cam.x;
  const sRight = right * cam.zoom + cam.x;
  const sTop = top * cam.zoom + cam.y;
  const sBottom = bottom * cam.zoom + cam.y;
  const scx = (state.box.x + state.box.w / 2) * cam.zoom + cam.x;
  const scy = (state.box.y + state.box.h / 2) * cam.zoom + cam.y;
  const maxR = Math.hypot((sRight - sLeft) / 2, (sBottom - sTop) / 2);
  const r = maxR * state.reveal;

  if (r > 0.5) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(sLeft, sTop, sRight - sLeft, sBottom - sTop);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(scx, scy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.strokeStyle = guideColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const gx0 = Math.ceil(left / step) * step;
    for (let wx = gx0; wx <= right; wx += step) {
      const px = Math.round(wx * cam.zoom + cam.x) + 0.5;
      ctx.moveTo(px, sTop);
      ctx.lineTo(px, sBottom);
    }
    const gy0 = Math.ceil(top / step) * step;
    for (let wy = gy0; wy <= bottom; wy += step) {
      const py = Math.round(wy * cam.zoom + cam.y) + 0.5;
      ctx.moveTo(sLeft, py);
      ctx.lineTo(sRight, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 2. Alignment guide lines.
  if (state.lines.length > 0) {
    ctx.strokeStyle = guideLineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const l of state.lines) {
      const x1 = l.x1 * cam.zoom + cam.x;
      const y1 = l.y1 * cam.zoom + cam.y;
      const x2 = l.x2 * cam.zoom + cam.x;
      const y2 = l.y2 * cam.zoom + cam.y;
      if (l.x1 === l.x2) {
        const px = Math.round(x1) + 0.5;
        ctx.moveTo(px, y1);
        ctx.lineTo(px, y2);
      } else {
        const py = Math.round(y1) + 0.5;
        ctx.moveTo(x1, py);
        ctx.lineTo(x2, py);
      }
    }
    ctx.stroke();
  }

  ctx.restore();
}
