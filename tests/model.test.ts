import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import {
  adoptInto,
  bucketAt,
  centreOf,
  labelOf,
  moveItem,
  pathOf,
  removeItem,
  reparent,
} from '../src/board/model';

function mk(
  id: string,
  kind: 'note' | 'bucket',
  parent: string | null,
  x: number,
  y: number,
  w: number,
  h: number,
  title = id,
): Item {
  return { id, kind, title, parent, x, y, w, h };
}

function board(...items: Item[]): Board {
  const b: Board = { version: 3, items: {}, trash: [], links: [], lists: [] };
  for (const i of items) b.items[i.id] = i;
  return b;
}

// Three nested buckets with a note in the innermost.
function nested(): Board {
  return board(
    mk('a', 'bucket', null, 0, 0, 600, 600, 'To-Do'),
    mk('b', 'bucket', 'a', 50, 50, 400, 400, 'Wednesday'),
    mk('c', 'bucket', 'b', 100, 100, 200, 200, 'In-Progress'),
    mk('n', 'note', 'c', 120, 160, 80, 36, 'Task'),
  );
}

describe('model', () => {
  it('bucketAt picks the deepest bucket', () => {
    const b = nested();
    expect(bucketAt(b, { x: 150, y: 200 })?.id).toBe('c');
    expect(bucketAt(b, { x: 400, y: 400 })?.id).toBe('b');
    expect(bucketAt(b, { x: 550, y: 550 })?.id).toBe('a');
    expect(bucketAt(b, { x: 900, y: 900 })).toBeNull();
  });

  it('bucketAt honours the exclude list', () => {
    expect(bucketAt(nested(), { x: 150, y: 200 }, ['c'])?.id).toBe('b');
  });

  it('pathOf returns three titles for an item three deep', () => {
    expect(pathOf(nested(), 'n')).toEqual(['To-Do', 'Wednesday', 'In-Progress']);
  });

  it('reparent never picks the item itself or its descendants', () => {
    const b = nested();
    // Bucket c sits over its own area; its centre is inside c and n, but those are excluded.
    reparent(b, 'c');
    expect(b.items.c.parent).toBe('b');
    reparent(b, 'b');
    expect(b.items.b.parent).toBe('a');
  });

  it('moveItem moves descendants by the same amount', () => {
    const b = nested();
    moveItem(b, 'b', 10, -5);
    expect(b.items.b.x).toBe(60);
    expect(b.items.c.x).toBe(110);
    expect(b.items.n.y).toBe(155);
    expect(b.items.a.x).toBe(0);
  });

  it('removeItem lifts children to the grandparent', () => {
    const b = nested();
    removeItem(b, 'c');
    expect(b.items.c).toBeUndefined();
    expect(b.items.n.parent).toBe('b');
  });

  it('adoptInto takes only items whose centre is inside', () => {
    const b = board(
      mk('in', 'note', null, 10, 10, 40, 36),
      mk('edge', 'note', null, 190, 10, 80, 36), // centre x = 230, outside
      mk('bk', 'bucket', null, 0, 0, 200, 200),
    );
    adoptInto(b, 'bk');
    expect(b.items.in.parent).toBe('bk');
    expect(b.items.edge.parent).toBeNull();
    expect(centreOf(b.items.edge).x).toBe(230);
  });

  it('labelOf returns first non-blank trimmed line or Untitled', () => {
    expect(labelOf({ title: 'Single line' })).toBe('Single line');
    expect(labelOf({ title: 'First line\nSecond line\nThird' })).toBe('First line');
    expect(labelOf({ title: '\n   \n  Actual heading  \nBody' })).toBe('Actual heading');
    expect(labelOf({ title: '' })).toBe('Untitled');
    expect(labelOf({ title: '  \n\t\n  ' })).toBe('Untitled');
  });
});
