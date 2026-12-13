import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import { ancestorIds, bucketOptions, buildRows } from '../src/board/tree';

function mk(id: string, kind: 'note' | 'bucket', parent: string | null, title: string): Item {
  return { id, kind, title, parent, x: 0, y: 0, w: 100, h: 40 };
}

function sample(): Board {
  const items = [
    mk('z', 'note', null, 'Zebra note'),
    mk('b', 'bucket', null, 'To-Do'),
    mk('a', 'note', null, 'Apple note'),
    mk('w', 'bucket', 'b', 'Wednesday'),
    mk('t', 'note', 'w', 'Fix tap'),
    mk('n', 'note', 'b', 'Call Sam'),
  ];
  const board: Board = { items: {} };
  for (const i of items) board.items[i.id] = i;
  return board;
}

describe('tree', () => {
  it('lists buckets first, then notes, each by name', () => {
    expect(buildRows(sample(), new Set(), '').map((r) => r.id)).toEqual(['b', 'a', 'z']);
  });

  it('hides children of a collapsed bucket and shows them when open', () => {
    const open = buildRows(sample(), new Set(['b']), '');
    expect(open.map((r) => r.id)).toEqual(['b', 'w', 'n', 'a', 'z']);
    expect(open[1].depth).toBe(1);
  });

  it('a filter shows matches with all their ancestors open', () => {
    const rows = buildRows(sample(), new Set(), 'tap');
    expect(rows.map((r) => r.id)).toEqual(['b', 'w', 't']);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2]);
  });

  it('ancestorIds lists outermost first', () => {
    expect(ancestorIds(sample(), 't')).toEqual(['b', 'w']);
  });

  it('bucketOptions labels buckets with their path', () => {
    expect(bucketOptions(sample()).map((o) => o.label)).toEqual(['To-Do', 'To-Do > Wednesday']);
  });
});
