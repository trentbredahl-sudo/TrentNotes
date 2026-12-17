import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import { nextCardSpot, roomInBucket } from '../src/board/arrange';
import { GAP, HEADER, PAD, settle } from '../src/board/settle';

function mk(id: string, kind: 'note' | 'bucket', parent: string | null, x: number, y: number, w: number, h: number): Item {
  return { id, kind, title: id, parent, x, y, w, h };
}

function board(...items: Item[]): Board {
  const b: Board = { version: 3, items: {}, trash: [], links: [], lists: [] };
  for (const i of items) b.items[i.id] = i;
  return b;
}

/** True when the box sits inside the bucket's padding and at least GAP from every other card. */
function fits(b: Board, bucket: Item, box: { x: number; y: number; w: number; h: number }): boolean {
  if (box.x < bucket.x + PAD || box.y < bucket.y + HEADER + PAD) return false;
  if (box.x + box.w > bucket.x + bucket.w - PAD || box.y + box.h > bucket.y + bucket.h - PAD) return false;
  return Object.values(b.items)
    .filter((k) => k.parent === bucket.id)
    .every((k) => box.x + box.w + GAP <= k.x || k.x + k.w + GAP <= box.x || box.y + box.h + GAP <= k.y || k.y + k.h + GAP <= box.y);
}

describe('roomInBucket', () => {
  it('gives the full size when there is room', () => {
    const B = mk('B', 'bucket', null, 0, 0, 280, 140);
    const b = board(B);
    const room = roomInBucket(b, B, { x: 14, y: 28 }, 98, 35);
    expect(room).toMatchObject({ w: 98, h: 35 });
    expect(fits(b, B, room!)).toBe(true);
  });

  it('shrinks the pad to the space left under the cards', () => {
    const B = mk('B', 'bucket', null, 0, 0, 154, 84);
    const b = board(B, mk('a', 'note', 'B', 14, 28, 98, 21));
    const spot = nextCardSpot(b, B);
    const room = roomInBucket(b, B, spot, 98, 35)!;
    expect(room).not.toBeNull();
    expect(room).toMatchObject({ x: 14, y: spot.y });
    expect(room.h).toBeLessThan(35);
    expect(fits(b, B, room)).toBe(true);
  });

  it('finds a gap beside the cards when there is none below', () => {
    const B = mk('B', 'bucket', null, 0, 0, 252, 63);
    const b = board(B, mk('a', 'note', 'B', 14, 28, 98, 21));
    const room = roomInBucket(b, B, nextCardSpot(b, B), 98, 35)!;
    expect(room).not.toBeNull();
    expect(room.x).toBeGreaterThan(14 + 98);
    expect(fits(b, B, room)).toBe(true);
  });

  it('adding the pad then settling leaves the bucket the same size', () => {
    const B = mk('B', 'bucket', null, 0, 0, 252, 63);
    const b = board(B, mk('a', 'note', 'B', 14, 28, 98, 21));
    const room = roomInBucket(b, B, { x: 200, y: 40 }, 98, 35, true)!;
    expect(room.x).toBeLessThan(200);
    expect(room.x + room.w).toBeGreaterThan(200);
    b.items.n = { ...mk('n', 'note', 'B', 0, 0, 0, 0), ...room };
    settle(b, 'n');
    expect(b.items.B).toMatchObject({ x: 0, y: 0, w: 252, h: 63 });
    expect(b.items.a).toMatchObject({ x: 14, y: 28 });
  });

  it('is null for a full bucket, so the caller can grow it as before', () => {
    const B = mk('B', 'bucket', null, 0, 0, 119, 56);
    const b = board(B, mk('a', 'note', 'B', 7, 21, 105, 28));
    expect(roomInBucket(b, B, { x: 50, y: 40 }, 98, 35)).toBeNull();
  });
});
