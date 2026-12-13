import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { boardToMarkdown } from '../src/board/markdown';

describe('markdown', () => {
  it('produces the exact expected format, includes empty buckets, and excludes trash', () => {
    const board: Board = {
      version: 3,
      items: {
        n0: { id: 'n0', kind: 'note', title: 'Loose note', parent: null, x: 0, y: 0, w: 100, h: 36 },
        b1: { id: 'b1', kind: 'bucket', title: 'To-Do', parent: null, x: 0, y: 0, w: 200, h: 150 },
        b2: { id: 'b2', kind: 'bucket', title: 'Wednesday', parent: 'b1', x: 0, y: 0, w: 200, h: 150 },
        b3: { id: 'b3', kind: 'bucket', title: 'In-Progress', parent: 'b2', x: 0, y: 0, w: 200, h: 150 },
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Fix the capture rig',
          parent: 'b3',
          x: 0,
          y: 0,
          w: 150,
          h: 36,
          doc: [
            { id: 'b1', type: 'check', text: 'Order the cable', done: true },
            { id: 'b2', type: 'check', text: 'Test the deck', done: false },
            { id: 'b3', type: 'text', text: '   ' },
            { id: 'b4', type: 'text', text: 'A plain line of text' },
          ],
        },
      },
      trash: [
        {
          item: { id: 'dead', kind: 'note', title: 'Deleted note', parent: null, x: 0, y: 0, w: 100, h: 36 },
          deletedAt: 1000,
        },
      ],
      links: [],
      lists: [],
    };

    const expected = [
      '# Trent Notes',
      '',
      '## Top level',
      '- Loose note',
      '',
      '## To-Do',
      '',
      '## To-Do > Wednesday',
      '',
      '## To-Do > Wednesday > In-Progress',
      '- Fix the capture rig',
      '  - [x] ~~Order the cable~~',
      '  - [ ] Test the deck',
      '  - A plain line of text',
      '',
    ].join('\n');

    expect(boardToMarkdown(board)).toBe(expected);
  });

  it('exports multi-line pads as indented plain lines and exports live links with paths sorted by name', () => {
    const board: Board = {
      version: 3,
      items: {
        top1: { id: 'top1', kind: 'note', title: 'Alpha', parent: null, x: 0, y: 0, w: 98, h: 42 },
        pad1: {
          id: 'pad1',
          kind: 'note',
          mode: 'pad',
          title: '\n  Shopping\n\n  Buy paint\n  Buy brushes  \n',
          parent: null,
          x: 0,
          y: 70,
          w: 196,
          h: 112,
          sized: true,
          doc: [{ id: 'h1', type: 'text', text: 'Hidden portal body' }],
        },
        b1: { id: 'b1', kind: 'bucket', title: 'To-Do', parent: null, x: 0, y: 0, w: 200, h: 150 },
        b2: { id: 'b2', kind: 'bucket', title: 'Wednesday', parent: 'b1', x: 0, y: 0, w: 200, h: 150 },
        b3: { id: 'b3', kind: 'bucket', title: 'Ideas', parent: null, x: 300, y: 0, w: 200, h: 150 },
        n1: { id: 'n1', kind: 'note', title: 'Buy paint', parent: 'b2', x: 0, y: 0, w: 98, h: 42 },
        n2: { id: 'n2', kind: 'note', title: 'Colours', parent: 'b3', x: 0, y: 0, w: 98, h: 42 },
      },
      trash: [
        {
          item: { id: 'dead', kind: 'note', title: 'Gone', parent: null, x: 0, y: 0, w: 98, h: 42 },
          deletedAt: 1000,
        },
      ],
      links: [
        { id: 'l1', a: 'n1', b: 'n2' },
        { id: 'l2', a: 'top1', b: 'pad1' },
        { id: 'l3', a: 'top1', b: 'dead' },
      ],
      lists: [],
    };

    const expected = [
      '# Trent Notes',
      '',
      '## Top level',
      '- Alpha',
      '- Shopping',
      '  Buy paint',
      '  Buy brushes',
      '',
      '## Ideas',
      '- Colours',
      '',
      '## To-Do',
      '',
      '## To-Do > Wednesday',
      '- Buy paint',
      '',
      '## Links',
      '- Alpha <-> Shopping',
      '- To-Do > Wednesday > Buy paint <-> Ideas > Colours',
      '',
    ].join('\n');

    expect(boardToMarkdown(board)).toBe(expected);
  });
});
