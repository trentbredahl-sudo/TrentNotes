import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import { dropInSlot, moveIntoBucket, nearestSlot, readingOrder, sortBucket, sortGrid } from '../src/board/arrange';
import { addLink, liveLinks, nextInFlow, pruneLinks } from '../src/board/links';
import { validateBoard } from '../src/board/storage';
import { GAP, HEADER, PAD } from '../src/board/settle';

function mk(id: string, kind: 'note' | 'bucket', parent: string | null, x: number, y: number, w: number, h: number): Item {
  return { id, kind, title: id, parent, x, y, w, h };
}

function board(...items: Item[]): Board {
  const b: Board = { version: 3, items: {}, trash: [], links: [], lists: [] };
  for (const i of items) b.items[i.id] = i;
  return b;
}

describe('sort', () => {
  it('three cards become three same-size cards, not one wide one', () => {
    const g = sortGrid(476, 210, 3, 14);
    expect(g.slots).toHaveLength(g.cols * g.rows);
    const sizes = new Set(g.slots.map((s) => `${s.w}x${s.h}`));
    expect(sizes.size).toBe(1);
    expect(g.cols).toBe(3);
    for (const s of g.slots) {
      expect(s.w % 14).toBe(0);
      expect(s.x + s.w).toBeLessThanOrEqual(476 - PAD);
      expect(s.y).toBeGreaterThanOrEqual(HEADER + PAD);
    }
  });

  it('fills the bucket in reading order and leaves empty slots at the end', () => {
    const b = board(
      mk('bk', 'bucket', null, 0, 0, 336, 336),
      mk('c', 'note', 'bk', 200, 200, 80, 42),
      mk('a', 'note', 'bk', 20, 50, 80, 42),
      mk('b', 'note', 'bk', 150, 55, 80, 42),
    );
    const res = sortBucket(b, 'bk', 14)!;
    expect(res.order.filter(Boolean)).toEqual(['a', 'b', 'c']);
    expect(res.order.length).toBe(res.grid.slots.length);
    const [a, bb] = [b.items.a, b.items.b];
    expect(a.w).toBe(bb.w);
    expect(a.h).toBe(bb.h);
    expect(bb.x - (a.x + a.w)).toBe(GAP);
    expect(a.sized).toBe(true);
  });

  it('needs at least two cards', () => {
    const b = board(mk('bk', 'bucket', null, 0, 0, 300, 300), mk('a', 'note', 'bk', 20, 50, 80, 42));
    expect(sortBucket(b, 'bk', 14)).toBeNull();
  });

  it('reads rows top to bottom, left to right', () => {
    const items = [mk('r2', 'note', null, 0, 100, 50, 40), mk('r1b', 'note', null, 80, 5, 50, 40), mk('r1a', 'note', null, 0, 0, 50, 40)];
    expect(readingOrder(items).map((i) => i.id)).toEqual(['r1a', 'r1b', 'r2']);
  });
});

describe('reorder', () => {
  it('dropping on a card swaps, dropping on an empty slot moves', () => {
    expect(dropInSlot(['a', 'b', 'c', null], 'a', 2)).toEqual(['c', 'b', 'a', null]);
    expect(dropInSlot(['a', 'b', 'c', null], 'b', 3)).toEqual(['a', null, 'c', 'b']);
    expect(dropInSlot(['a', 'b'], 'zz', 1)).toEqual(['a', 'b']);
  });

  it('finds the slot nearest a point', () => {
    const slots = [
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 20, y: 0, w: 10, h: 10 },
    ];
    expect(nearestSlot(slots, 24, 6)).toBe(1);
    expect(nearestSlot(slots, 2, 2)).toBe(0);
  });
});

describe('flow', () => {
  it('links two buckets with an arrow, never a bucket and a note', () => {
    const b = board(mk('a', 'bucket', null, 0, 0, 200, 200), mk('b', 'bucket', null, 300, 0, 200, 200), mk('n', 'note', 'a', 14, 42, 80, 42));
    expect(addLink(b, 'a', 'n', 'x')).toBeNull();
    const l = addLink(b, 'a', 'b', 'f1')!;
    expect(l.flow).toBe(true);
    expect(addLink(b, 'a', 'b', 'dup')).toBeNull();
    expect(nextInFlow(b, 'b')).toBeNull();
    // A flow can loop back.
    expect(addLink(b, 'b', 'a', 'f2')?.flow).toBe(true);
    expect(liveLinks(b)).toHaveLength(2);
    expect(nextInFlow(b, 'a')).toBe('b');
    expect(nextInFlow(b, 'b')).toBe('a');
    pruneLinks(b);
    expect(b.links).toHaveLength(2);
  });

  it('a flow step moves the card into the next bucket, below what is there', () => {
    const b = board(
      mk('a', 'bucket', null, 0, 0, 200, 200),
      mk('b', 'bucket', null, 300, 0, 200, 200),
      mk('n', 'note', 'a', 14, 42, 80, 42),
      mk('m', 'note', 'b', 314, 42, 80, 42),
    );
    moveIntoBucket(b, 'n', 'b');
    expect(b.items.n.parent).toBe('b');
    expect(b.items.n.x).toBe(300 + 2 * PAD); // the first card starts two pads in, on the medium grid
    expect(b.items.n.y).toBe(42 + 42 + GAP);
  });

  it('flow arrows and flow cards survive saving and loading', () => {
    const b = board(mk('a', 'bucket', null, 0, 0, 200, 200), mk('b', 'bucket', null, 300, 0, 200, 200), mk('n', 'note', 'a', 14, 42, 80, 42));
    b.items.n.flow = true;
    addLink(b, 'a', 'b', 'f1');
    const back = validateBoard(JSON.parse(JSON.stringify(b)))!;
    expect(back.links).toEqual([{ id: 'f1', a: 'a', b: 'b', flow: true }]);
    expect(back.items.n.flow).toBe(true);
  });
});
