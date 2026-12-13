import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { boardToMarkdown } from '../src/board/markdown';

describe('markdown', () => {
  it('lists simple notes first, then detailed portal sections with all block types and pipe escaping', () => {
    const board: Board = {
      version: 3,
      items: {
        s1: { id: 's1', kind: 'note', title: 'Quick thought', parent: null, x: 0, y: 0, w: 98, h: 42 },
        s2: {
          id: 's2',
          kind: 'note',
          mode: 'pad',
          title: 'One-line pad',
          parent: null,
          x: 0,
          y: 0,
          w: 196,
          h: 112,
        },
        p1: {
          id: 'p1',
          kind: 'note',
          title: 'Buy paint',
          parent: null,
          x: 0,
          y: 0,
          w: 98,
          h: 42,
          doc: [
            { id: 'b0', type: 'text', text: '' },
            { id: 'b1', type: 'h1', text: 'Shopping' },
            { id: 'b2', type: 'h2', text: 'Tools' },
            { id: 'b3', type: 'h3', text: 'Small' },
            { id: 'b4', type: 'bullet', text: 'brushes' },
            { id: 'b5', type: 'check', text: 'masking tape', done: false },
            { id: 'b6', type: 'check', text: 'rollers', done: true },
            { id: 'b7', type: 'select', text: 'Status', list: 'list-status', value: 'Done' },
            { id: 'b8', type: 'select', text: '', list: 'list-status', value: 'In progress' },
            { id: 'b9', type: 'select', text: 'Owner', list: 'list-status', value: '' },
            { id: 'b10', type: 'text', text: '' },
            { id: 'b11', type: 'text', text: '' },
            {
              id: 'b12',
              type: 'table',
              cols: [{ name: 'Item' }, { name: 'Qty | Unit' }],
              rows: [['Paint | Blue', '2']],
            },
            { id: 'b13', type: 'text', text: '' },
          ],
        },
      },
      trash: [],
      links: [],
      lists: [],
    };

    const expected = [
      '# Trent Notes',
      '',
      '## Top level',
      '- One-line pad',
      '- Quick thought',
      '',
      '### Buy paint',
      '#### Shopping',
      '##### Tools',
      '###### Small',
      '- brushes',
      '- [ ] masking tape',
      '- [x] ~~rollers~~',
      'Status: Done',
      'In progress',
      'Owner: None',
      '',
      '| Item | Qty \\| Unit |',
      '| --- | --- |',
      '| Paint \\| Blue | 2 |',
      '',
    ].join('\n');

    expect(boardToMarkdown(board)).toBe(expected);
  });

  it('orders simple notes, multi-line pad sections, nested buckets, and links while excluding trash', () => {
    const board: Board = {
      version: 3,
      items: {
        topSimple: { id: 'topSimple', kind: 'note', title: 'Alpha', parent: null, x: 0, y: 0, w: 98, h: 42 },
        padMulti: {
          id: 'padMulti',
          kind: 'note',
          mode: 'pad',
          title: '\n  Shopping\n\n  Buy paint\n  Buy brushes  \n',
          parent: null,
          x: 0,
          y: 70,
          w: 196,
          h: 112,
          sized: true,
          doc: [{ id: 'hidden', type: 'text', text: 'Hidden portal doc' }],
        },
        b1: { id: 'b1', kind: 'bucket', title: 'To-Do', parent: null, x: 0, y: 0, w: 200, h: 150 },
        b2: { id: 'b2', kind: 'bucket', title: 'Wednesday', parent: 'b1', x: 0, y: 0, w: 200, h: 150 },
        b3: { id: 'b3', kind: 'bucket', title: 'Ideas', parent: null, x: 300, y: 0, w: 200, h: 150 },
        n1: {
          id: 'n1',
          kind: 'note',
          title: 'Buy paint',
          parent: 'b2',
          x: 0,
          y: 0,
          w: 98,
          h: 42,
          doc: [{ id: 'c1', type: 'text', text: 'Satin white' }],
        },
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
        { id: 'l2', a: 'topSimple', b: 'padMulti' },
        { id: 'l3', a: 'topSimple', b: 'dead' },
      ],
      lists: [],
    };

    const expected = [
      '# Trent Notes',
      '',
      '## Top level',
      '- Alpha',
      '',
      '### Shopping',
      'Buy paint',
      'Buy brushes',
      '',
      '## Ideas',
      '- Colours',
      '',
      '## To-Do',
      '',
      '## To-Do > Wednesday',
      '',
      '### Buy paint',
      'Satin white',
      '',
      '## Links',
      '- Alpha <-> Shopping',
      '- To-Do > Wednesday > Buy paint <-> Ideas > Colours',
      '',
    ].join('\n');

    expect(boardToMarkdown(board)).toBe(expected);
  });
});
