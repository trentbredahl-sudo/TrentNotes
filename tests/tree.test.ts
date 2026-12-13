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
  const board: Board = { version: 3, items: {}, trash: [], links: [], lists: [] };
  for (const i of items) board.items[i.id] = i;
  return board;
}

describe('tree', () => {
  it('lists buckets first, then notes, each by name, expanded by default', () => {
    const rows = buildRows(sample(), new Set(), '');
    expect(rows.map((r) => r.id)).toEqual(['b', 'w', 't', 'n', 'a', 'z']);
    expect(rows[1].depth).toBe(1);
    expect(rows[2].depth).toBe(2);
  });

  it('hides children of a collapsed bucket', () => {
    const collapsed = buildRows(sample(), new Set(['b']), '');
    expect(collapsed.map((r) => r.id)).toEqual(['b', 'a', 'z']);
  });

  it('a filter shows matches with all their ancestors open even when collapsed', () => {
    const rows = buildRows(sample(), new Set(['b', 'w']), 'tap');
    expect(rows.map((r) => r.id)).toEqual(['b', 'w', 't']);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2]);
  });

  it('ancestorIds lists outermost first', () => {
    expect(ancestorIds(sample(), 't')).toEqual(['b', 'w']);
  });

  it('bucketOptions labels buckets with their path', () => {
    expect(bucketOptions(sample()).map((o) => o.label)).toEqual(['To-Do', 'To-Do > Wednesday']);
  });

  it('uses labelOf for multi-line pad rows and filtering', () => {
    const pad = mk('p1', 'note', null, '\n  Shopping list  \nMilk and bread');
    pad.mode = 'pad';
    const b: Board = { version: 3, items: { p1: pad }, trash: [], links: [], lists: [] };
    const rows = buildRows(b, new Set(), '');
    expect(rows[0].title).toBe('Shopping list');
    expect(rows[0].mode).toBe('pad');
    expect(buildRows(b, new Set(), 'shopping').map((r) => r.id)).toEqual(['p1']);
    expect(buildRows(b, new Set(), 'milk')).toEqual([]);
  });
});
