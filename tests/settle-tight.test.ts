import { describe, expect, it } from 'vitest';
import type { Item } from '../src/board/types';
import { emptyBoard } from '../src/board/storage';
import { GAP, settle } from '../src/board/settle';

/** A bucket with an evenly spaced list, as tidy leaves it, and one item dropped on top of it. */
function listWith(drop: { x: number; y: number; w: number; h: number }, order: number[]) {
  const board = emptyBoard();
  board.items.b = { id: 'b', kind: 'bucket', title: 'List', parent: null, x: 0, y: 98, w: 168, h: 224 };
  for (const i of order) {
    board.items[`c${i}`] = { id: `c${i}`, kind: 'note', title: `c${i}`, parent: 'b', x: 14, y: 126 + i * 28, w: 133, h: 21 };
  }
  board.items.p = { id: 'p', kind: 'note', title: 'p', parent: 'b', mode: 'pad', ...drop };
  settle(board, 'p');
  return board;
}

function overlaps(items: Item[]): string[] {
  const bad: string[] = [];
  items.forEach((a, i) => {
    for (const b of items.slice(i + 1)) {
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + GAP;
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + GAP;
      if (ox > 0.001 && oy > 0.001) bad.push(`${a.id}/${b.id}`);
    }
  });
  return bad;
}

describe('dropping into a tight list', () => {
  const orders = [
    [0, 1, 2, 3, 4, 5],
    [5, 4, 3, 2, 1, 0],
    [2, 0, 1, 3, 5, 4],
  ];
  for (const order of orders) {
    it(`leaves nothing overlapping, wherever it lands (saved order ${order.join('')})`, () => {
      for (let y = 112; y <= 308; y += 14) {
        for (const h of [21, 88, 140]) {
          const b = listWith({ x: 84, y, w: 140, h }, order);
          const kids = Object.values(b.items).filter((i) => i.parent === 'b');
          expect(overlaps(kids), `y ${y} h ${h}`).toEqual([]);
          expect(b.items.p).toMatchObject({ x: 84, y }); // the dropped item stays put
        }
      }
    });
  }
});
