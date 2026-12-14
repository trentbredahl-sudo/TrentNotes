import { describe, expect, it } from 'vitest';
import { snapMove, snapResize, snapStep, snapValue } from '../src/board/snap';
import { gridSize, setGridSize } from '../src/board/grid';

describe('snap', () => {
  it('starts on the small grid', () => {
    expect(gridSize()).toBe(7);
  });

  it('step doubles as zoom drops', () => {
    setGridSize(14);
    expect(snapStep(1)).toBe(14);
    expect(snapStep(0.5)).toBe(14);
    expect(snapStep(0.49)).toBe(28);
    expect(snapStep(0.24)).toBe(56);
  });

  it('follows the chosen grid size, and rejects odd sizes', () => {
    setGridSize(7);
    expect(snapStep(1)).toBe(7);
    setGridSize(28);
    expect(snapStep(1)).toBe(28);
    setGridSize(112);
    expect(snapStep(1)).toBe(112);
    setGridSize(13);
    expect(gridSize()).toBe(7);
    setGridSize(14);
  });

  it('snaps to grid when no neighbours are in range', () => {
    expect(snapValue(20, 14)).toBe(14);
    expect(snapValue(22, 14)).toBe(28);
    const res = snapMove({ x: 19, y: 31, w: 98, h: 42 }, [], 14, 6);
    expect(res).toEqual({ x: 14, y: 28, lines: [] });
  });

  it('aligns left-to-left, centre-to-centre, and right-to-left with covering guide lines', () => {
    // Left-to-left (neighbour at x=100, y=0..42; moving box near x=103, y=100..142)
    const ll = snapMove(
      { x: 103, y: 100, w: 80, h: 42 },
      [{ x: 100, y: 0, w: 100, h: 42 }],
      14,
      6,
    );
    expect(ll.x).toBe(100);
    expect(ll.y).toBe(98); // fell back to grid (7 * 14 = 98)
    expect(ll.lines).toEqual([{ x1: 100, y1: 0, x2: 100, y2: 140 }]);

    // Centre-to-centre (neighbour centre x = 150; moving box w=60, centre near 152 -> x=120)
    const cc = snapMove(
      { x: 122, y: 200, w: 60, h: 40 },
      [{ x: 100, y: 0, w: 100, h: 40 }],
      14,
      6,
    );
    expect(cc.x).toBe(120);
    expect(cc.lines).toEqual([{ x1: 150, y1: 0, x2: 150, y2: 236 }]);

    // Right-to-left (neighbour left = 200; moving box w=80, right near 197 -> x=120)
    const rl = snapMove(
      { x: 117, y: 100, w: 80, h: 42 },
      [{ x: 200, y: 20, w: 100, h: 42 }],
      14,
      6,
    );
    expect(rl.x).toBe(120);
    expect(rl.lines).toEqual([{ x1: 200, y1: 20, x2: 200, y2: 140 }]);
  });

  it('a guide always beats the grid, and out-of-tolerance falls back to the grid', () => {
    // Neighbour at x=101 (off-grid), moving box at x=98 (exactly on grid 7*14=98), tol=6 -> guide wins!
    const guideWins = snapMove(
      { x: 98, y: 100, w: 80, h: 42 },
      [{ x: 101, y: 0, w: 80, h: 42 }],
      14,
      6,
    );
    expect(guideWins.x).toBe(101);
    expect(guideWins.lines.length).toBe(1);

    // Out of tolerance (distance 10 > tol 6) falls back to grid
    const fallback = snapMove(
      { x: 91, y: 100, w: 80, h: 42 },
      [{ x: 101, y: 0, w: 80, h: 42 }],
      14,
      6,
    );
    expect(fallback.x).toBe(98);
    expect(fallback.lines).toEqual([]);
  });

  it('resize snaps the right and bottom edges to a neighbour and covers both boxes', () => {
    // Neighbour right = 250, bottom = 180
    const res = snapResize(
      { x: 100, y: 40, w: 147, h: 138 },
      [{ x: 150, y: 120, w: 100, h: 60 }],
      14,
      6,
    );
    expect(res.right).toBe(250);
    expect(res.bottom).toBe(180);
    expect(res.lines).toEqual([
      { x1: 250, y1: 40, x2: 250, y2: 180 },
      { x1: 100, y1: 180, x2: 250, y2: 180 },
    ]);

    // No neighbour: snaps right & bottom to grid
    const gridOnly = snapResize({ x: 14, y: 14, w: 95, h: 45 }, [], 14, 6);
    expect(gridOnly.right).toBe(112); // rawRight=109 -> 8*14=112
    expect(gridOnly.bottom).toBe(56); // rawBottom=59 -> 4*14=56
    expect(gridOnly.lines).toEqual([]);
  });
});
