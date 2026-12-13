import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { validateBoard } from '../src/board/storage';

describe('storage.validateBoard', () => {
  it('accepts a valid board and survives a JSON round trip', () => {
    const board: Board = {
      version: 1,
      items: {
        b1: { id: 'b1', kind: 'bucket', title: 'To-Do', parent: null, x: 0, y: 0, w: 200, h: 150 },
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Call Sam',
          parent: 'b1',
          x: 20,
          y: 40,
          w: 100,
          h: 36,
          body: [{ text: 'Ask about Friday', check: true, done: false }],
        },
      },
      trash: [],
    };
    const roundTripped = JSON.parse(JSON.stringify(board));
    expect(validateBoard(roundTripped)).toEqual(board);
  });

  it('returns null for bad shapes, non-finite numbers, or mismatched ids', () => {
    expect(validateBoard(null)).toBeNull();
    expect(validateBoard({})).toBeNull();
    expect(validateBoard({ version: 2, items: {}, trash: [] })).toBeNull();
    expect(
      validateBoard({
        version: 1,
        items: {
          n1: { id: 'wrong', kind: 'note', title: 'A', parent: null, x: 0, y: 0, w: 100, h: 36 },
        },
      }),
    ).toBeNull();
    expect(
      validateBoard({
        version: 1,
        items: {
          n1: { id: 'n1', kind: 'note', title: 'A', parent: null, x: Number.NaN, y: 0, w: 100, h: 36 },
        },
      }),
    ).toBeNull();
  });

  it('repairs a dangling parent and a parent loop to null', () => {
    const raw = {
      version: 1,
      items: {
        n1: { id: 'n1', kind: 'note', title: 'Orphan', parent: 'missing', x: 0, y: 0, w: 100, h: 36 },
        b1: { id: 'b1', kind: 'bucket', title: 'A', parent: 'b2', x: 0, y: 0, w: 200, h: 150 },
        b2: { id: 'b2', kind: 'bucket', title: 'B', parent: 'b1', x: 0, y: 0, w: 200, h: 150 },
      },
      trash: [],
    };
    const res = validateBoard(raw);
    expect(res).not.toBeNull();
    expect(res!.items.n1.parent).toBeNull();
    // At least one side of the loop is broken so no cycle remains.
    expect(res!.items.b1.parent === null || res!.items.b2.parent === null).toBe(true);
  });
});
