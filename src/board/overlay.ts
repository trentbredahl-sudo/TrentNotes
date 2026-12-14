import type { Camera } from './types';
import { snapStep, type Box, type GuideLine } from './snap';
import type { Pt } from './strings';

export interface OverlayState {
  box: Box;
  lines: GuideLine[];
  reveal: number; // 0..1 circle spread progress
  alpha: number; // 0..1 opacity
}

export interface DrawnString {
  a: Pt;
  c: Pt;
  b: Pt;
  selected?: boolean;
  arrow?: boolean; // a flow arrow: an arrowhead at b
}

/** Filled arrowhead at the end of a curve, pointing along the curve's last tangent (c to b). */
function arrowHead(ctx: CanvasRenderingContext2D, cam: Camera, s: DrawnString): void {
  const bx = s.b.x * cam.zoom + cam.x;
  const by = s.b.y * cam.zoom + cam.y;
  let dx = s.b.x - s.c.x;
  let dy = s.b.y - s.c.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  dx /= len;
  dy /= len;
  const size = 10;
  const half = 5;
  ctx.moveTo(bx, by);
  ctx.lineTo(bx - dx * size - dy * half, by - dy * size + dx * half);
  ctx.lineTo(bx - dx * size + dy * half, by - dy * size - dx * half);
  ctx.closePath();
}

export interface ReceptionDot {
  x: number; // world x
  y: number; // world y
  radius: number; // screen pixels (3..9)
  active: boolean;
}

export interface OverlayColors {
  guide: string;
  guideLine: string;
  string: string;
  accent: string;
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  width: number,
  height: number,
  dpr: number,
  colors: OverlayColors,
  state: OverlayState | null,
  strings: DrawnString[] = [],
  dots: ReceptionDot[] = [],
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // 1. Strings (drawn before snap grid and guide lines).
  if (strings.length > 0) {
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';

    ctx.strokeStyle = colors.string;
    ctx.beginPath();
    let hasNormal = false;
    for (const s of strings) {
      if (s.selected) continue;
      hasNormal = true;
      ctx.moveTo(s.a.x * cam.zoom + cam.x, s.a.y * cam.zoom + cam.y);
      ctx.quadraticCurveTo(
        s.c.x * cam.zoom + cam.x,
        s.c.y * cam.zoom + cam.y,
        s.b.x * cam.zoom + cam.x,
        s.b.y * cam.zoom + cam.y,
      );
    }
    if (hasNormal) ctx.stroke();

    ctx.strokeStyle = colors.accent;
    ctx.beginPath();
    let hasSelected = false;
    for (const s of strings) {
      if (!s.selected) continue;
      hasSelected = true;
      ctx.moveTo(s.a.x * cam.zoom + cam.x, s.a.y * cam.zoom + cam.y);
      ctx.quadraticCurveTo(
        s.c.x * cam.zoom + cam.x,
        s.c.y * cam.zoom + cam.y,
        s.b.x * cam.zoom + cam.x,
        s.b.y * cam.zoom + cam.y,
      );
    }
    if (hasSelected) ctx.stroke();

    // Arrowheads for flow arrows, in each one's own colour.
    for (const selected of [false, true]) {
      ctx.fillStyle = selected ? colors.accent : colors.string;
      ctx.beginPath();
      let any = false;
      for (const s of strings) {
        if (!s.arrow || Boolean(s.selected) !== selected) continue;
        any = true;
        arrowHead(ctx, cam, s);
      }
      if (any) ctx.fill();
    }
    ctx.restore();
  }

  // 2. Reception dots (when dragging a live string).
  if (dots.length > 0) {
    ctx.save();
    for (const dot of dots) {
      ctx.fillStyle = dot.active ? colors.accent : colors.string;
      ctx.beginPath();
      ctx.arc(dot.x * cam.zoom + cam.x, dot.y * cam.zoom + cam.y, dot.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (!state || state.alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = state.alpha;

  // 3. Local grid inside the held item's drawn box grown by two steps on each side, clipped to a growing circle.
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

    ctx.strokeStyle = colors.guide;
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

  // 4. Alignment guide lines.
  if (state.lines.length > 0) {
    ctx.strokeStyle = colors.guideLine;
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
