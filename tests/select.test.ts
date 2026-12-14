import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import {
  applyBulkMove,
  applyBulkResize,
  deepestFirst,
  itemsInBox,
  matchSize,
  primaryOf,
  topLevelOf,
} from '../src/board/select';

function mk(id: string, kind: 'note' | 'bucket', parent: string | null, x: number, y: number, w: number, h: number): Item {
  return { id, kind, title: id, parent, x, y, w, h };
}

function board(...items: Item[]): Board {
  const b: Board = { version: 3, items: {}, trash: [], links: [], lists: [] };
  for (const i of items) b.items[i.id] = i;
  return b;
}

describe('itemsInBox', () => {
  const b = board(
    mk('B', 'bucket', null, 0, 0, 300, 200),
    mk('n1', 'note', 'B', 20, 40, 80, 40),
    mk('n2', 'note', null, 400, 0, 80, 40),
  );

  it('picks only items fully inside', () => {
    expect(itemsInBox(b, { x: 10, y: 30, w: 100, h: 60 })).toEqual(['n1']);
  });

  it('a box around a bucket takes the bucket and its contents', () => {
    expect(itemsInBox(b, { x: -10, y: -10, w: 320, h: 220 }).sort()).toEqual(['B', 'n1']);
  });

  it('a box that only touches an item misses it', () => {
    expect(itemsInBox(b, { x: 450, y: 0, w: 100, h: 100 })).toEqual([]);
  });
});

describe('group helpers', () => {
  it('topLevelOf drops items whose ancestor is selected', () => {
    const b = board(mk('B', 'bucket', null, 0, 0, 300, 200), mk('n1', 'note', 'B', 20, 40, 80, 40));
    expect(topLevelOf(b, ['n1', 'B'])).toEqual(['B']);
  });

  it('moving a bucket and its child does not move the child twice', () => {
    const b = board(mk('B', 'bucket', null, 0, 0, 300, 200), mk('n1', 'note', 'B', 20, 40, 80, 40));
    applyBulkMove(b, ['B', 'n1'], 10, 5);
    expect(b.items.B.x).toBe(10);
    expect(b.items.n1.x).toBe(30);
    expect(b.items.n1.y).toBe(45);
  });

  it('primaryOf picks the top-left item', () => {
    const b = board(mk('a', 'note', null, 50, 10, 10, 10), mk('b', 'note', null, 0, 10, 10, 10), mk('c', 'note', null, 0, 50, 10, 10));
    expect(primaryOf(b, ['a', 'b', 'c'])).toBe('b');
  });

  it('deepestFirst puts children before their bucket', () => {
    const b = board(mk('B', 'bucket', null, 0, 0, 300, 200), mk('n1', 'note', 'B', 20, 40, 80, 40));
    expect(deepestFirst(b, ['B', 'n1'])).toEqual(['n1', 'B']);
  });
});

describe('applyBulkResize', () => {
  it('applies the same change from each start size and clamps at the minimum', () => {
    const b = board(mk('a', 'note', null, 0, 0, 100, 50), mk('k', 'bucket', null, 200, 0, 200, 100));
    applyBulkResize(b, { a: { w: 100, h: 50 }, k: { w: 200, h: 100 } }, -95, 10);
    expect(b.items.a.w).toBe(14);
    expect(b.items.a.h).toBe(60);
    expect(b.items.a.sized).toBe(true);
    expect(b.items.k.w).toBe(105);
    expect(b.items.k.sized).toBeUndefined();
  });
});

describe('matchSize', () => {
  it('copies the primary note size to the other notes only', () => {
    const b = board(
      mk('p', 'note', null, 0, 0, 140, 70),
      mk('q', 'note', null, 0, 100, 84, 42),
      mk('k', 'bucket', null, 300, 0, 200, 100),
    );
    expect(matchSize(b, ['p', 'q', 'k'], 'p')).toEqual(['q']);
    expect(b.items.q.w).toBe(140);
    expect(b.items.q.h).toBe(70);
    expect(b.items.q.sized).toBe(true);
    expect(b.items.k.w).toBe(200);
  });

  it('does nothing when the primary is a bucket', () => {
    const b = board(mk('k', 'bucket', null, 0, 0, 200, 100), mk('q', 'note', null, 0, 200, 84, 42));
    expect(matchSize(b, ['k', 'q'], 'k')).toEqual([]);
  });
});
