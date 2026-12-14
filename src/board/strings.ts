import type { Board, Id } from './types';
import type { Box } from './snap';

export interface Pt {
  x: number;
  y: number;
}

/** Where a string leaves a bubble: the point on the box edge (or oval edge) on the way to `toward`. */
export function edgePoint(box: Box, round: boolean, toward: Pt): Pt {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const rx = box.w / 2;
  const ry = box.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if ((dx === 0 && dy === 0) || rx <= 0 || ry <= 0) return { x: cx, y: cy };

  if (round) {
    const denom = Math.hypot(dx / rx, dy / ry);
    if (denom === 0) return { x: cx, y: cy };
    return { x: cx + dx / denom, y: cy + dy / denom };
  }

  const tx = dx !== 0 ? rx / Math.abs(dx) : Infinity;
  const ty = dy !== 0 ? ry / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t };
}

/** Where the middle control point of the string wants to rest: midpoint pulled down by sag (capped at 40). */
export function restPoint(a: Pt, b: Pt): Pt {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const sag = Math.min(40, 0.15 * dist);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + sag };
}

/** Visual midpoint of the quadratic curve a -> c -> b (at t = 0.5). */
export function curveMidpoint(a: Pt, c: Pt, b: Pt): Pt {
  return {
    x: 0.25 * a.x + 0.5 * c.x + 0.25 * b.x,
    y: 0.25 * a.y + 0.5 * c.y + 0.25 * b.y,
  };
}

function distToSegment(p: Pt, p0: Pt, p1: Pt): number {
  const vx = p1.x - p0.x;
  const vy = p1.y - p0.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) return Math.hypot(p.x - p0.x, p.y - p0.y);
  const t = Math.max(0, Math.min(1, ((p.x - p0.x) * vx + (p.y - p0.y) * vy) / lenSq));
  return Math.hypot(p.x - (p0.x + vx * t), p.y - (p0.y + vy * t));
}

/** Distance from p to the quadratic curve a -> control c -> b, sampled as 16 straight pieces. */
export function distToString(p: Pt, a: Pt, c: Pt, b: Pt): number {
  const STEPS = 16;
  let best = Infinity;
  let prev = a;
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS;
    const mt = 1 - t;
    const cur: Pt = {
      x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
      y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y,
    };
    const d = distToSegment(p, prev, cur);
    if (d < best) best = d;
    prev = cur;
  }
  return best;
}

/** Closest point on or inside a box to p. */
export function closestBoxPoint(box: Box, p: Pt): Pt {
  return {
    x: Math.max(box.x, Math.min(p.x, box.x + box.w)),
    y: Math.max(box.y, Math.min(p.y, box.y + box.h)),
  };
}

/**
 * The nearest item of `kind` to a point, by distance to its box (0 when inside), within maxDist.
 * When the point is inside several (nested buckets), the smallest one wins.
 */
export function nearestNote(
  board: Board,
  p: Pt,
  excludeId: Id,
  maxDist: number,
  kind: 'note' | 'bucket' = 'note',
): { id: Id; dist: number } | null {
  let best: { id: Id; dist: number; area: number } | null = null;
  for (const item of Object.values(board.items)) {
    if (item.kind !== kind || item.id === excludeId) continue;
    const dx = Math.max(item.x - p.x, 0, p.x - (item.x + item.w));
    const dy = Math.max(item.y - p.y, 0, p.y - (item.y + item.h));
    const dist = Math.hypot(dx, dy);
    const area = item.w * item.h;
    if (dist <= maxDist && (!best || dist < best.dist || (dist === best.dist && area < best.area))) {
      best = { id: item.id, dist, area };
    }
  }
  return best ? { id: best.id, dist: best.dist } : null;
}
