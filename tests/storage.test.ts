import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { validateBoard } from '../src/board/storage';
import { starterLists } from '../src/board/lists';

describe('storage.validateBoard', () => {
  it('accepts a valid v3 board with doc, lists, face, mode, sized, and links and survives JSON round trip', () => {
    const board: Board = {
      version: 3,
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
          mode: 'portal',
          face: { shape: 'rect', halign: 'center', valign: 'middle', size: 18, wrap: 'wrap' },
          sized: true,
          doc: [
            { id: 'd1', type: 'h1', text: 'Plan' },
            { id: 'd2', type: 'check', text: 'Ask about Friday', done: false },
            { id: 'd3', type: 'select', text: 'State', list: 'list-status', value: 'To do' },
            {
              id: 'd4',
              type: 'table',
              cols: [{ name: 'Item' }, { name: 'Status', list: 'list-status' }],
              rows: [['Paint', 'Done']],
            },
          ],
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
          mode: 'pad',
        },
      },
      trash: [],
      links: [{ id: 'l1', a: 'n1', b: 'n2' }],
      lists: starterLists(),
    };
    const roundTripped = JSON.parse(JSON.stringify(board));
    expect(validateBoard(roundTripped)).toEqual(board);
  });

  it('migrates v1 and v2 boards with body lines to v3 blocks (including trash) and adds starter list only when lists is missing', () => {
    const v1 = {
      version: 1,
      items: {
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Old note',
          parent: null,
          x: 0,
          y: 0,
          w: 92,
          h: 36,
          body: [
            { text: 'Plain line', check: false, done: false },
            { text: 'Checked task', check: true, done: true },
          ],
        },
      },
      trash: [
        {
          item: {
            id: 't1',
            kind: 'note',
            title: 'Trashed',
            parent: null,
            x: 0,
            y: 0,
            w: 92,
            h: 36,
            body: [{ text: 'Old check', check: true, done: false }],
          },
          deletedAt: 1000,
        },
      ],
    };
    const res1 = validateBoard(v1);
    expect(res1).not.toBeNull();
    expect(res1!.version).toBe(3);
    expect(res1!.items.n1.doc).toEqual([
      { id: 'm0', type: 'text', text: 'Plain line' },
      { id: 'm1', type: 'check', text: 'Checked task', done: true },
    ]);
    expect(res1!.trash[0].item.doc).toEqual([{ id: 'm0', type: 'check', text: 'Old check', done: false }]);
    expect(res1!.lists).toEqual(starterLists());

    // v2 board with explicit empty lists stays empty
    const v2EmptyLists = {
      version: 2,
      items: {
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'V2',
          parent: null,
          x: 0,
          y: 0,
          w: 98,
          h: 42,
          body: [{ text: 'Line', check: false, done: false }],
        },
      },
      trash: [],
      links: [],
      lists: [],
    };
    const res2 = validateBoard(v2EmptyLists);
    expect(res2!.version).toBe(3);
    expect(res2!.items.n1.doc).toEqual([{ id: 'm0', type: 'text', text: 'Line' }]);
    expect(res2!.lists).toEqual([]);
  });

  it('drops malformed doc blocks and fixes table row lengths without rejecting the board', () => {
    const raw = {
      version: 3,
      items: {
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Mixed',
          parent: null,
          x: 0,
          y: 0,
          w: 98,
          h: 42,
          doc: [
            { id: 'ok', type: 'text', text: 'Keep' },
            { id: '', type: 'text', text: 'Drop empty id' },
            { id: 'bad', type: 'check', text: 'Missing done' },
            {
              id: 't1',
              type: 'table',
              cols: [{ name: 'A' }, { name: 'B' }],
              rows: [['only one'], ['a', 'b', 'extra']],
            },
          ],
        },
      },
      trash: [],
      links: [],
      lists: [],
    };
    const res = validateBoard(raw);
    expect(res!.items.n1.doc).toEqual([
      { id: 'ok', type: 'text', text: 'Keep' },
      {
        id: 't1',
        type: 'table',
        cols: [{ name: 'A' }, { name: 'B' }],
        rows: [
          ['only one', ''],
          ['a', 'b'],
        ],
      },
    ]);
  });

  it('drops bad mode, face, and sized fields and clamps face.size without rejecting the board', () => {
    const raw = {
      version: 3,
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
          face: { size: 0.2 },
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
      lists: [],
    };
    const res = validateBoard(raw);
    expect(res).not.toBeNull();
    expect(res!.items.b1.mode).toBeUndefined();
    expect(res!.items.b1.face).toBeUndefined();
    expect(res!.items.b1.sized).toBeUndefined();
    expect(res!.items.n1.face).toEqual({ size: 48 });
    expect(res!.items.n2.face).toEqual({ size: 1 });
    expect(res!.items.n3.face).toBeUndefined();
  });

  it('drops links with missing/bucket ends, self links, and duplicates in either order', () => {
    const raw = {
      version: 3,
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
      lists: [],
    };
    const res = validateBoard(raw);
    expect(res!.links).toEqual([
      { id: 'ok1', a: 'n1', b: 'n2' },
      { id: 'trashed', a: 'n1', b: 'n3' },
    ]);
  });

  it('returns null for bad shapes, non-finite numbers, unsupported version, or mismatched ids', () => {
    expect(validateBoard(null)).toBeNull();
    expect(validateBoard({})).toBeNull();
    expect(validateBoard({ version: 4, items: {}, trash: [], links: [], lists: [] })).toBeNull();
    expect(
      validateBoard({
        version: 3,
        items: {
          n1: { id: 'wrong', kind: 'note', title: 'A', parent: null, x: 0, y: 0, w: 100, h: 36 },
        },
      }),
    ).toBeNull();
    expect(
      validateBoard({
        version: 3,
        items: {
          n1: { id: 'n1', kind: 'note', title: 'A', parent: null, x: Number.NaN, y: 0, w: 100, h: 36 },
        },
      }),
    ).toBeNull();
  });

  it('keeps valid tint color and clear: true on notes and buckets, drops invalid values, and survives round trip', () => {
    const raw = {
      version: 3,
      items: {
        b1: {
          id: 'b1',
          kind: 'bucket',
          title: 'Work',
          parent: null,
          x: 0,
          y: 0,
          w: 200,
          h: 150,
          color: 'dusk',
          clear: true,
        },
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Valid',
          parent: 'b1',
          x: 14,
          y: 42,
          w: 98,
          h: 42,
          color: 'rose',
          clear: true,
        },
        n2: {
          id: 'n2',
          kind: 'note',
          title: 'Invalid color',
          parent: null,
          x: 0,
          y: 200,
          w: 98,
          h: 42,
          color: 'neon-pink',
          clear: false,
        },
        n3: {
          id: 'n3',
          kind: 'note',
          title: 'Invalid clear',
          parent: null,
          x: 120,
          y: 200,
          w: 98,
          h: 42,
          color: 'sage',
          clear: 'yes',
        },
      },
      trash: [],
      links: [],
      lists: [],
    };
    const res = validateBoard(raw);
    expect(res).not.toBeNull();
    expect(res!.items.b1.color).toBe('dusk');
    expect(res!.items.b1.clear).toBe(true);
    expect(res!.items.n1.color).toBe('rose');
    expect(res!.items.n1.clear).toBe(true);
    expect(res!.items.n2.color).toBeUndefined();
    expect(res!.items.n2.clear).toBeUndefined();
    expect(res!.items.n3.color).toBe('sage');
    expect(res!.items.n3.clear).toBeUndefined();
    expect(validateBoard(JSON.parse(JSON.stringify(res)))).toEqual(res);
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
    expect(res!.items.n1.parent).toBeNull();
    expect(res!.items.b1.parent === null || res!.items.b2.parent === null).toBe(true);
  });
});
