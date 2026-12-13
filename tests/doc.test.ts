import { describe, expect, it } from 'vitest';
import {
  addCol,
  addRow,
  ensureDoc,
  isEmptyDoc,
  newBlock,
  parseLine,
  removeCol,
  removeRow,
  setCell,
  setCol,
  shortcut,
  type TableBlock,
} from '../src/board/doc';

function idGen() {
  let n = 1;
  return () => `k${n++}`;
}

describe('doc', () => {
  it('handles all markers in shortcut and parseLine', () => {
    expect(shortcut('# Title')).toEqual({ type: 'h1', text: 'Title' });
    expect(shortcut('## Sub')).toEqual({ type: 'h2', text: 'Sub' });
    expect(shortcut('### Small')).toEqual({ type: 'h3', text: 'Small' });
    expect(shortcut('- Item')).toEqual({ type: 'bullet', text: 'Item' });
    expect(shortcut('* Star')).toEqual({ type: 'bullet', text: 'Star' });
    expect(shortcut('[] Buy milk')).toEqual({ type: 'check', text: 'Buy milk' });
    expect(shortcut('- [ ] Buy eggs')).toEqual({ type: 'check', text: 'Buy eggs' });
    expect(shortcut('plain text')).toBeNull();
    expect(parseLine('- [x] Done task', 'b1')).toEqual({ id: 'b1', type: 'check', text: 'Done task', done: true });
    expect(parseLine('- [ ] Open task', 'b2')).toEqual({ id: 'b2', type: 'check', text: 'Open task', done: false });
    expect(parseLine('## Heading', 'b3')).toEqual({ id: 'b3', type: 'h2', text: 'Heading' });
    expect(parseLine('Plain', 'b4')).toEqual({ id: 'b4', type: 'text', text: 'Plain' });
  });

  it('ensureDoc and isEmptyDoc handle empty and populated docs', () => {
    const mk = idGen();
    const doc = ensureDoc(undefined, mk);
    expect(doc).toEqual([{ id: 'k1', type: 'text', text: '' }]);
    expect(isEmptyDoc(doc)).toBe(true);
    expect(isEmptyDoc([{ id: 'a', type: 'text', text: '   ' }])).toBe(true);
    expect(isEmptyDoc([{ id: 'a', type: 'text', text: 'hi' }])).toBe(false);
    expect(isEmptyDoc([newBlock('table', 't1')])).toBe(false);
  });

  it('handles all table operations and enforces 1-row and 1-column lower limits', () => {
    let t = newBlock('table', 't1') as TableBlock;
    expect(t.cols).toEqual([{ name: 'Column 1' }, { name: 'Column 2' }]);
    expect(t.rows).toEqual([
      ['', ''],
      ['', ''],
    ]);

    t = setCell(t, 0, 1, 'Paint');
    expect(t.rows[0][1]).toBe('Paint');

    t = setCol(t, 1, { name: 'Status', list: 'list-1' });
    expect(t.cols[1]).toEqual({ name: 'Status', list: 'list-1' });
    t = setCol(t, 1, { list: undefined });
    expect(t.cols[1]).toEqual({ name: 'Status' });

    t = addRow(t, 2);
    expect(t.rows.length).toBe(3);
    expect(t.rows.every((r) => r.length === t.cols.length)).toBe(true);

    t = addCol(t, 2);
    expect(t.cols.length).toBe(3);
    expect(t.cols[2].name).toBe('Column 3');
    expect(t.rows.every((r) => r.length === 3)).toBe(true);

    t = removeRow(t, 0);
    t = removeRow(t, 0);
    expect(t.rows.length).toBe(1);
    // Lower limit: stays at 1 row
    expect(removeRow(t, 0).rows.length).toBe(1);

    t = removeCol(t, 0);
    t = removeCol(t, 0);
    expect(t.cols.length).toBe(1);
    expect(t.rows.every((r) => r.length === 1)).toBe(true);
    // Lower limit: stays at 1 column
    expect(removeCol(t, 0).cols.length).toBe(1);
  });
});
