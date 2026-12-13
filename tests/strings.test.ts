import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { distToString, edgePoint, nearestNote, restPoint } from '../src/board/strings';

describe('strings', () => {
  it('edgePoint hits each side of a box and the boundary of an oval', () => {
    const box = { x: 0, y: 0, w: 100, h: 40 };
    expect(edgePoint(box, false, { x: 200, y: 20 })).toEqual({ x: 100, y: 20 });
    expect(edgePoint(box, false, { x: -100, y: 20 })).toEqual({ x: 0, y: 20 });
    expect(edgePoint(box, false, { x: 50, y: -50 })).toEqual({ x: 50, y: 0 });
    expect(edgePoint(box, false, { x: 50, y: 120 })).toEqual({ x: 50, y: 40 });

    // Oval boundary satisfies ((x-cx)/rx)^2 + ((y-cy)/ry)^2 === 1
    const ep = edgePoint(box, true, { x: 150, y: 100 });
    const norm = ((ep.x - 50) / 50) ** 2 + ((ep.y - 20) / 20) ** 2;
    expect(norm).toBeCloseTo(1, 5);
  });

  it('restPoint sags straight down by 0.15 * distance capped at 40', () => {
    expect(restPoint({ x: 0, y: 0 }, { x: 100, y: 0 })).toEqual({ x: 50, y: 15 });
    expect(restPoint({ x: 0, y: 0 }, { x: 1000, y: 0 })).toEqual({ x: 500, y: 40 });
  });

  it('distToString measures distance to a straight and a sagging string', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    // Straight string (control at midpoint)
    expect(distToString({ x: 50, y: 10 }, a, { x: 50, y: 0 }, b)).toBeCloseTo(10, 3);
    expect(distToString({ x: 50, y: 0 }, a, { x: 50, y: 0 }, b)).toBeCloseTo(0, 3);

    // Sagging string: control at (50, 40) -> midpoint of curve is at (50, 20)
    expect(distToString({ x: 50, y: 20 }, a, { x: 50, y: 40 }, b)).toBeCloseTo(0, 2);
    expect(distToString({ x: 50, y: 26 }, a, { x: 50, y: 40 }, b)).toBeCloseTo(6, 2);
  });

  it('nearestNote finds inside (0), near, and ignores excluded, buckets, or out of range', () => {
    const board: Board = {
      version: 3,
      items: {
        b1: { id: 'b1', kind: 'bucket', title: 'B', parent: null, x: 0, y: 0, w: 400, h: 300 },
        n1: { id: 'n1', kind: 'note', title: 'From', parent: null, x: 0, y: 0, w: 100, h: 40 },
        n2: { id: 'n2', kind: 'note', title: 'Target', parent: null, x: 200, y: 0, w: 100, h: 40 },
      },
      trash: [],
      links: [],
      lists: [],
    };
    expect(nearestNote(board, { x: 250, y: 20 }, 'n1', 30)).toEqual({ id: 'n2', dist: 0 });
    expect(nearestNote(board, { x: 185, y: 20 }, 'n1', 30)).toEqual({ id: 'n2', dist: 15 });
    expect(nearestNote(board, { x: 150, y: 20 }, 'n1', 30)).toBeNull();
    // Inside n1 is excluded
    expect(nearestNote(board, { x: 50, y: 20 }, 'n1', 30)).toBeNull();
  });
});
