import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { boardToMarkdown } from '../src/board/markdown';

describe('markdown', () => {
  it('produces the exact expected format, includes empty buckets, and excludes trash', () => {
    const board: Board = {
      version: 2,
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
          body: [
            { text: 'Order the cable', check: true, done: true },
            { text: 'Test the deck', check: true, done: false },
            { text: '   ', check: false, done: false },
            { text: 'A plain line of text', check: false, done: false },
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
});
