import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { validateBoard } from '../src/board/storage';

describe('storage.validateBoard', () => {
  it('accepts a valid v2 board with face, mode, sized, and links and survives JSON round trip', () => {
    const board: Board = {
      version: 2,
      items: {
        b1: { id: 'b1', kind: 'bucket', title: 'To-Do', parent: null, x: 0, y: 0, w: 200, h: 150 },
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Call Sam',
          parent: 'b1',
          x: 20,
          y: 40,
          w: 140,
          h: 84,
          mode: 'pad',
          face: { shape: 'round', halign: 'center', valign: 'middle', size: 18, wrap: 'wrap' },
          sized: true,
          body: [{ text: 'Ask about Friday', check: true, done: false }],
        },
        n2: {
          id: 'n2',
          kind: 'note',
          title: 'Follow up',
          parent: null,
          x: 240,
          y: 40,
          w: 100,
          h: 42,
          mode: 'portal',
        },
      },
      trash: [],
      links: [{ id: 'l1', a: 'n1', b: 'n2' }],
    };
    const roundTripped = JSON.parse(JSON.stringify(board));
    expect(validateBoard(roundTripped)).toEqual(board);
  });

  it('upgrades a version 1 or versionless board to version 2 with empty links', () => {
    const v1 = {
      version: 1,
      items: {
        n1: { id: 'n1', kind: 'note', title: 'Old note', parent: null, x: 0, y: 0, w: 92, h: 36 },
      },
      trash: [],
    };
    const res = validateBoard(v1);
    expect(res).toEqual({
      version: 2,
      items: v1.items,
      trash: [],
      links: [],
    });

    const noVer = { items: v1.items };
    expect(validateBoard(noVer)).toEqual({
      version: 2,
      items: v1.items,
      trash: [],
      links: [],
    });
  });

  it('drops bad mode, face, and sized fields and clamps face.size without rejecting the board', () => {
    const raw = {
      version: 2,
      items: {
        b1: {
          id: 'b1',
          kind: 'bucket',
          title: 'Box',
          parent: null,
          x: 0,
          y: 0,
          w: 200,
          h: 150,
          mode: 'pad',
          face: { shape: 'round', size: 20 },
          sized: true,
        },
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Bad fields',
          parent: null,
          x: 10,
          y: 20,
          w: 100,
          h: 42,
          mode: 'bogus',
          face: { shape: 'triangle', halign: 'justify', valign: 'baseline', size: 999, wrap: 'scroll' },
          sized: false,
        },
        n2: {
          id: 'n2',
          kind: 'note',
          title: 'Tiny font',
          parent: null,
          x: 10,
          y: 80,
          w: 100,
          h: 42,
          face: { size: 3 },
        },
        n3: {
          id: 'n3',
          kind: 'note',
          title: 'Empty face',
          parent: null,
          x: 10,
          y: 140,
          w: 100,
          h: 42,
          face: { shape: 'star', size: Number.NaN },
        },
      },
      trash: [],
      links: [],
    };
    const res = validateBoard(raw);
    expect(res).not.toBeNull();
    expect(res!.items.b1.mode).toBeUndefined();
    expect(res!.items.b1.face).toBeUndefined();
    expect(res!.items.b1.sized).toBeUndefined();

    expect(res!.items.n1.mode).toBeUndefined();
    expect(res!.items.n1.sized).toBeUndefined();
    expect(res!.items.n1.face).toEqual({ size: 48 });

    expect(res!.items.n2.face).toEqual({ size: 10 });
    expect(res!.items.n3.face).toBeUndefined();
  });

  it('drops links with missing/bucket ends, self links, and duplicates in either order', () => {
    const raw = {
      version: 2,
      items: {
        b1: { id: 'b1', kind: 'bucket', title: 'B', parent: null, x: 0, y: 0, w: 200, h: 150 },
        n1: { id: 'n1', kind: 'note', title: 'N1', parent: null, x: 0, y: 0, w: 100, h: 42 },
        n2: { id: 'n2', kind: 'note', title: 'N2', parent: null, x: 140, y: 0, w: 100, h: 42 },
      },
      trash: [
        {
          item: { id: 'n3', kind: 'note', title: 'Trashed', parent: null, x: 0, y: 0, w: 100, h: 42 },
          deletedAt: 1000,
        },
      ],
      links: [
        { id: 'ok1', a: 'n1', b: 'n2' },
        { id: 'dup1', a: 'n1', b: 'n2' },
        { id: 'dup2', a: 'n2', b: 'n1' },
        { id: 'self', a: 'n1', b: 'n1' },
        { id: 'missing', a: 'n1', b: 'nope' },
        { id: 'bucket', a: 'n1', b: 'b1' },
        { id: 'trashed', a: 'n1', b: 'n3' },
        { id: '', a: 'n2', b: 'n3' },
      ],
    };
    const res = validateBoard(raw);
    expect(res).not.toBeNull();
    expect(res!.links).toEqual([
      { id: 'ok1', a: 'n1', b: 'n2' },
      { id: 'trashed', a: 'n1', b: 'n3' },
    ]);
  });

  it('returns null for bad shapes, non-finite numbers, unsupported version, or mismatched ids', () => {
    expect(validateBoard(null)).toBeNull();
    expect(validateBoard({})).toBeNull();
    expect(validateBoard({ version: 3, items: {}, trash: [], links: [] })).toBeNull();
    expect(
      validateBoard({
        version: 2,
        items: {
          n1: { id: 'wrong', kind: 'note', title: 'A', parent: null, x: 0, y: 0, w: 100, h: 36 },
        },
      }),
    ).toBeNull();
    expect(
      validateBoard({
        version: 2,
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
    expect(res!.items.b1.parent === null || res!.items.b2.parent === null).toBe(true);
  });
});
