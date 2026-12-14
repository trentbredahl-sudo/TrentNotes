import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import { shrinkBoard } from '../src/board/compact';
import { LAYOUTS, layoutSlots, sortBucket } from '../src/board/arrange';
import { GAP, HEADER, PAD } from '../src/board/settle';

function mk(id: string, kind: Item['kind'], parent: string | null, x: number, y: number, w: number, h: number): Item {
  return { id, kind, title: id, parent, x, y, w, h };
}

function board(...items: Item[]): Board {
  return { version: 3, items: Object.fromEntries(items.map((i) => [i.id, i])), trash: [], links: [], lists: [] };
}

describe('shrinkBoard', () => {
  it('halves positions, sizes and set text sizes, and keeps parents', () => {
    const n = mk('n', 'note', 'b', 28, 70, 112, 42);
    n.face = { size: 20 };
    const plain = mk('p', 'note', null, 400, 0, 98, 42);
    const b = board(mk('b', 'bucket', null, 0, 0, 280, 168), n, plain);
    b.trash.push({ item: mk('t', 'note', null, 56, 56, 56, 28), deletedAt: 1 });
    shrinkBoard(b);
    expect(b.items.b).toMatchObject({ x: 0, y: 0, w: 140, h: 84 });
    expect(b.items.n).toMatchObject({ parent: 'b', x: 14, y: 35, w: 56, h: 21 });
    expect(b.items.n.face?.size).toBe(10);
    expect(b.items.p).toMatchObject({ x: 200, w: 49, h: 21 });
    expect(b.items.p.face).toBeUndefined();
    expect(b.trash[0].item).toMatchObject({ x: 28, y: 28, w: 28, h: 14 });
  });

  it('never takes a text size below 1', () => {
    const n = mk('n', 'note', null, 0, 0, 14, 7);
    n.face = { size: 1 };
    const b = board(n);
    shrinkBoard(b);
    expect(b.items.n.face?.size).toBe(1);
  });
});

describe('layouts', () => {
  const W = 350;
  const H = 245;

  it('every layout gives one slot per card, inside the bucket padding, without overlaps', () => {
    for (const l of LAYOUTS) {
      const { slots } = layoutSlots(l, W, H, 5, 7);
      expect(slots.length, l).toBeGreaterThanOrEqual(5);
      for (const s of slots) {
        expect(s.x, l).toBeGreaterThanOrEqual(PAD);
        expect(s.y, l).toBeGreaterThanOrEqual(HEADER + PAD);
      }
      for (let i = 0; i < slots.length; i++) {
        for (let j = i + 1; j < slots.length; j++) {
          const a = slots[i];
          const c = slots[j];
          const apart = a.x + a.w + GAP <= c.x + 0.01 || c.x + c.w + GAP <= a.x + 0.01 || a.y + a.h + GAP <= c.y + 0.01 || c.y + c.h + GAP <= a.y + 0.01;
          expect(apart, `${l} slots ${i} and ${j}`).toBe(true);
        }
      }
    }
  });

  it('list is one column, row is one row, two and three have that many columns', () => {
    expect(new Set(layoutSlots('list', W, H, 4, 7).slots.map((s) => s.x)).size).toBe(1);
    expect(new Set(layoutSlots('row', W, H, 4, 7).slots.map((s) => s.y)).size).toBe(1);
    expect(layoutSlots('two', W, H, 4, 7).cols).toBe(2);
    expect(layoutSlots('three', W, H, 4, 7).cols).toBe(3);
  });

  it('focus layouts give the first card the biggest slot', () => {
    for (const l of ['focus-left', 'focus-top'] as const) {
      const { slots } = layoutSlots(l, W, H, 4, 7);
      expect(slots).toHaveLength(4);
      const area = slots.map((s) => s.w * s.h);
      expect(Math.max(...area.slice(1)), l).toBeLessThan(area[0]);
    }
  });

  it('sortBucket uses the chosen layout', () => {
    const b = board(
      mk('B', 'bucket', null, 0, 0, W, H),
      mk('a', 'note', 'B', 7, 21, 56, 21),
      mk('c', 'note', 'B', 70, 21, 56, 21),
      mk('d', 'note', 'B', 140, 21, 56, 21),
    );
    const res = sortBucket(b, 'B', 7, 'focus-left');
    expect(res?.order).toEqual(['a', 'c', 'd']);
    expect(b.items.a.h).toBeGreaterThan(b.items.c.h);
    expect(b.items.c.x).toBe(b.items.d.x);
  });
});
