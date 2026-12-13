import { describe, expect, it } from 'vitest';
import { blocksToPM, pmToBlocks, type PMNode } from '../src/board/pmdoc';
import type { Block } from '../src/board/types';

function makeCounter() {
  let n = 0;
  return () => `id-${++n}`;
}

function stripIds(blocks: Block[]) {
  return blocks.map(({ id: _id, ...rest }) => rest);
}

describe('pmdoc conversion', () => {
  it('round-trips a doc with every block type', () => {
    const doc: Block[] = [
      { id: 'b1', type: 'h1', text: 'Title' },
      { id: 'b2', type: 'h2', text: 'Section' },
      { id: 'b3', type: 'h3', text: 'Sub' },
      { id: 'b4', type: 'text', text: 'Hello world' },
      { id: 'b5', type: 'text', text: '' },
      { id: 'b6', type: 'bullet', text: 'First bullet' },
      { id: 'b7', type: 'bullet', text: 'Second bullet' },
      { id: 'b8', type: 'check', text: 'Open task', done: false },
      { id: 'b9', type: 'check', text: 'Done task', done: true },
      { id: 'b10', type: 'select', text: 'Status', list: 'list-1', value: 'In progress' },
      {
        id: 'b11',
        type: 'table',
        cols: [{ name: 'Item' }, { name: 'Status', list: 'list-1' }],
        rows: [
          ['Alpha', 'To do'],
          ['Beta', 'Done'],
        ],
      },
    ];

    const pm = blocksToPM(doc);
    const back = pmToBlocks(pm, makeCounter());

    expect(stripIds(back)).toEqual(stripIds(doc));
    // Fresh ids assigned
    expect(back.map((b) => b.id)).toEqual([
      'id-1',
      'id-2',
      'id-3',
      'id-4',
      'id-5',
      'id-6',
      'id-7',
      'id-8',
      'id-9',
      'id-10',
      'id-11',
    ]);
  });

  it('keeps two bullet runs separated by a paragraph as two bulletList nodes', () => {
    const doc: Block[] = [
      { id: 'b1', type: 'bullet', text: 'One' },
      { id: 'b2', type: 'bullet', text: 'Two' },
      { id: 'b3', type: 'text', text: 'Middle' },
      { id: 'b4', type: 'bullet', text: 'Three' },
    ];

    const pm = blocksToPM(doc);
    expect(pm.content?.map((n) => n.type)).toEqual(['bulletList', 'paragraph', 'bulletList']);

    const back = pmToBlocks(pm, makeCounter());
    expect(stripIds(back)).toEqual(stripIds(doc));
  });

  it('flattens a nested list in order keeping each item type', () => {
    const pm: PMNode = {
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Parent' }] },
                {
                  type: 'taskList',
                  content: [
                    {
                      type: 'taskItem',
                      attrs: { checked: true },
                      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Nested task' }] }],
                    },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Sibling' }] }],
            },
          ],
        },
      ],
    };

    const back = pmToBlocks(pm, makeCounter());
    expect(stripIds(back)).toEqual([
      { type: 'bullet', text: 'Parent' },
      { type: 'check', text: 'Nested task', done: true },
      { type: 'bullet', text: 'Sibling' },
    ]);
  });

  it('turns a list item with two paragraphs into two blocks of the same type', () => {
    const pm: PMNode = {
      type: 'doc',
      content: [
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Line A' }] },
                { type: 'paragraph', content: [{ type: 'text', text: 'Line B' }] },
              ],
            },
          ],
        },
      ],
    };

    const back = pmToBlocks(pm, makeCounter());
    expect(stripIds(back)).toEqual([
      { type: 'check', text: 'Line A', done: true },
      { type: 'check', text: 'Line B', done: true },
    ]);
  });

  it('turns unknown node types into text blocks and replaces newlines with spaces', () => {
    const pm: PMNode = {
      type: 'doc',
      content: [
        {
          type: 'blockquote',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Quoted\nline' }],
            },
          ],
        },
      ],
    };

    const back = pmToBlocks(pm, makeCounter());
    expect(stripIds(back)).toEqual([{ type: 'text', text: 'Quoted line' }]);
  });

  it('turns an empty doc into one empty text block', () => {
    const pm = blocksToPM([]);
    expect(pm).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });

    const back = pmToBlocks({ type: 'doc', content: [] }, makeCounter());
    expect(stripIds(back)).toEqual([{ type: 'text', text: '' }]);
  });
});
