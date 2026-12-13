import { dotSpacing } from './dots';

export const GRID = 14;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GuideLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function snapStep(zoom: number): number {
  return dotSpacing(zoom) / 2;
}

export function snapValue(v: number, step: number): number {
  const res = Math.round(v / step) * step;
  return Object.is(res, -0) ? 0 : res;
}

function xPoints(b: Box): [number, number, number] {
  return [b.x, b.x + b.w / 2, b.x + b.w];
}

function yPoints(b: Box): [number, number, number] {
  return [b.y, b.y + b.h / 2, b.y + b.h];
}

/** Moving a box. Returns the corrected top-left and the guide lines to draw. */
export function snapMove(
  box: Box,
  others: Box[],
  step: number,
  tol: number,
): { x: number; y: number; lines: GuideLine[] } {
  const mx = xPoints(box);
  let bestDx = Infinity;
  let bestXMatch: { delta: number; coord: number; other: Box } | null = null;

  const my = yPoints(box);
  let bestDy = Infinity;
  let bestYMatch: { delta: number; coord: number; other: Box } | null = null;

  for (const o of others) {
    const ox = xPoints(o);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const d = Math.abs(mx[i] - ox[j]);
        if (d <= tol && d < bestDx) {
          bestDx = d;
          bestXMatch = { delta: ox[j] - mx[i], coord: ox[j], other: o };
        }
      }
    }

    const oy = yPoints(o);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const d = Math.abs(my[i] - oy[j]);
        if (d <= tol && d < bestDy) {
          bestDy = d;
          bestYMatch = { delta: oy[j] - my[i], coord: oy[j], other: o };
        }
      }
    }
  }

  const x = bestXMatch ? box.x + bestXMatch.delta : snapValue(box.x, step);
  const y = bestYMatch ? box.y + bestYMatch.delta : snapValue(box.y, step);

  const lines: GuideLine[] = [];
  if (bestXMatch) {
    const o = bestXMatch.other;
    lines.push({
      x1: bestXMatch.coord,
      y1: Math.min(y, o.y),
      x2: bestXMatch.coord,
      y2: Math.max(y + box.h, o.y + o.h),
    });
  }
  if (bestYMatch) {
    const o = bestYMatch.other;
    lines.push({
      x1: Math.min(x, o.x),
      y1: bestYMatch.coord,
      x2: Math.max(x + box.w, o.x + o.w),
      y2: bestYMatch.coord,
    });
  }

  return { x, y, lines };
}

/** Resizing by the bottom-right corner. Returns the corrected right and bottom edges. */
export function snapResize(
  box: Box,
  others: Box[],
  step: number,
  tol: number,
): { right: number; bottom: number; lines: GuideLine[] } {
  const rawRight = box.x + box.w;
  const rawBottom = box.y + box.h;

  let bestDx = Infinity;
  let bestXMatch: { coord: number; other: Box } | null = null;

  let bestDy = Infinity;
  let bestYMatch: { coord: number; other: Box } | null = null;

  for (const o of others) {
    const ox = xPoints(o);
    for (let j = 0; j < 3; j++) {
      const d = Math.abs(rawRight - ox[j]);
      if (d <= tol && d < bestDx) {
        bestDx = d;
        bestXMatch = { coord: ox[j], other: o };
      }
    }

    const oy = yPoints(o);
    for (let j = 0; j < 3; j++) {
      const d = Math.abs(rawBottom - oy[j]);
      if (d <= tol && d < bestDy) {
        bestDy = d;
        bestYMatch = { coord: oy[j], other: o };
      }
    }
  }

  const right = bestXMatch ? bestXMatch.coord : snapValue(rawRight, step);
  const bottom = bestYMatch ? bestYMatch.coord : snapValue(rawBottom, step);

  const lines: GuideLine[] = [];
  if (bestXMatch) {
    const o = bestXMatch.other;
    lines.push({
      x1: right,
      y1: Math.min(box.y, o.y),
      x2: right,
      y2: Math.max(bottom, o.y + o.h),
    });
  }
  if (bestYMatch) {
    const o = bestYMatch.other;
    lines.push({
      x1: Math.min(box.x, o.x),
      y1: bottom,
      x2: Math.max(right, o.x + o.w),
      y2: bottom,
    });
  }

  return { right, bottom, lines };
}
