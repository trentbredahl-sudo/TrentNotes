import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import { settle, GAP, PAD, HEADER } from '../src/board/settle';

function mk(
  id: string,
  kind: 'note' | 'bucket',
  parent: string | null,
  x: number,
  y: number,
  w: number,
  h: number,
): Item {
  return { id, kind, title: id, parent, x, y, w, h };
}

function board(...items: Item[]): Board {
  const b: Board = { version: 3, items: {}, trash: [], links: [], lists: [] };
  for (const i of items) b.items[i.id] = i;
  return b;
}

describe('settle', () => {
  it('grows a bucket around a child that sticks out, and the child does not move', () => {
    const b = board(mk('bk', 'bucket', null, 0, 0, 200, 150), mk('n', 'note', 'bk', 150, 100, 120, 36));
    settle(b);
    expect(b.items.n.x).toBe(150);
    expect(b.items.n.y).toBe(100);
    expect(b.items.bk.x + b.items.bk.w).toBeGreaterThanOrEqual(150 + 120 + PAD);
    expect(b.items.bk.y + b.items.bk.h).toBeGreaterThanOrEqual(100 + 36 + PAD);
  });

  it('leaves room for the title strip at the top', () => {
    const b = board(mk('bk', 'bucket', null, 0, 0, 200, 150), mk('n', 'note', 'bk', 20, 5, 80, 36));
    settle(b);
    expect(b.items.bk.y).toBeLessThanOrEqual(5 - PAD - HEADER);
  });

  it('growth carries up to a grandparent', () => {
    const b = board(
      mk('g', 'bucket', null, 0, 0, 300, 300),
      mk('p', 'bucket', 'g', 20, 60, 200, 150),
      mk('n', 'note', 'p', 180, 120, 150, 36),
    );
    settle(b);
    const p = b.items.p;
    const g = b.items.g;
    expect(p.x + p.w).toBeGreaterThanOrEqual(330 + PAD);
    expect(g.x + g.w).toBeGreaterThanOrEqual(p.x + p.w + PAD);
  });

  it('pushes two overlapping sibling notes at least GAP apart', () => {
    const b = board(mk('a', 'note', null, 0, 0, 100, 36), mk('b', 'note', null, 30, 10, 100, 36));
    settle(b);
    const a = b.items.a;
    const c = b.items.b;
    const gapX = Math.max(c.x - (a.x + a.w), a.x - (c.x + c.w));
    const gapY = Math.max(c.y - (a.y + a.h), a.y - (c.y + c.h));
    expect(Math.max(gapX, gapY)).toBeGreaterThanOrEqual(GAP - 0.01);
  });

  it('a pushed note lands on whole grid squares', () => {
    const b = board(mk('a', 'note', null, 0, 0, 112, 42), mk('b', 'note', null, 98, 0, 112, 42));
    settle(b, 'a');
    expect(b.items.b.x % 14).toBe(0);
    expect(b.items.b.x).toBeGreaterThanOrEqual(112 + GAP);
    expect(b.items.b.y).toBe(0);
  });

  it('never pushes a locked item; its neighbour moves instead', () => {
    const b = board(mk('a', 'note', null, 0, 0, 112, 42), mk('b', 'note', null, 98, 0, 112, 42));
    b.items.b.locked = true;
    settle(b, 'b');
    settle(b);
    expect(b.items.b.x).toBe(98);
    expect(b.items.a.x + b.items.a.w).toBeLessThanOrEqual(98 - GAP);
  });

  it('does not move the anchor', () => {
    const b = board(mk('a', 'note', null, 0, 0, 100, 36), mk('b', 'note', null, 30, 10, 100, 36));
    settle(b, 'a');
    expect(b.items.a.x).toBe(0);
    expect(b.items.a.y).toBe(0);
    expect(b.items.b.x !== 30 || b.items.b.y !== 10).toBe(true);
  });

  it('never changes a parent', () => {
    const b = board(
      mk('bk', 'bucket', null, 0, 0, 200, 150),
      mk('n1', 'note', 'bk', 20, 50, 100, 36),
      mk('n2', 'note', 'bk', 30, 55, 100, 36),
      mk('out', 'note', null, 100, 60, 100, 36),
    );
    const before = Object.values(b.items).map((i) => i.parent);
    settle(b, 'n1');
    expect(Object.values(b.items).map((i) => i.parent)).toEqual(before);
  });

  it('is idempotent', () => {
    const b = board(
      mk('bk', 'bucket', null, 0, 0, 200, 150),
      mk('n1', 'note', 'bk', 20, 50, 100, 36),
      mk('n2', 'note', 'bk', 30, 55, 100, 36),
      mk('x', 'note', null, 150, 100, 100, 36),
    );
    settle(b, 'n1');
    const snap = JSON.stringify(b);
    settle(b, 'n1');
    expect(JSON.stringify(b)).toBe(snap);
  });
});
