import { describe, expect, it } from 'vitest';
import {
  addCol,
  addRow,
  backspaceAtStart,
  ensureDoc,
  insertAfter,
  isEmptyDoc,
  newBlock,
  parseLine,
  pasteText,
  removeBlock,
  removeCol,
  removeRow,
  setCell,
  setCol,
  setType,
  shortcut,
  splitBlock,
  toggleDone,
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
    // - [x] is parseLine only, not shortcut (though startsWith('- ') would match if not careful? Wait: let's check!)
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

  it('splits text, heading, bullet, and check blocks, and converts empty bullet/check to text', () => {
    const mk = idGen();
    // Split in the middle
    const mid = splitBlock([{ id: 'a', type: 'text', text: 'Hello world' }], 0, 5, mk);
    expect(mid.doc).toEqual([
      { id: 'a', type: 'text', text: 'Hello' },
      { id: 'k1', type: 'text', text: ' world' },
    ]);
    expect(mid.focus).toBe(1);
    expect(mid.caret).toBe(0);

    // Split at start and at end
    const start = splitBlock([{ id: 'a', type: 'h1', text: 'Head' }], 0, 0, mk);
    expect(start.doc).toEqual([
      { id: 'a', type: 'h1', text: '' },
      { id: 'k2', type: 'text', text: 'Head' },
    ]);
    const end = splitBlock([{ id: 'a', type: 'h2', text: 'Head' }], 0, 4, mk);
    expect(end.doc).toEqual([
      { id: 'a', type: 'h2', text: 'Head' },
      { id: 'k3', type: 'text', text: '' },
    ]);

    // Split bullet keeps bullet; split checked item creates unchecked item
    const bul = splitBlock([{ id: 'a', type: 'bullet', text: 'One two' }], 0, 3, mk);
    expect(bul.doc[1].type).toBe('bullet');
    const chk = splitBlock([{ id: 'a', type: 'check', text: 'Done task', done: true }], 0, 4, mk);
    expect(chk.doc[1]).toEqual({ id: 'k5', type: 'check', text: ' task', done: false });

    // Enter on empty bullet or check converts to text in place
    const emptyBul = splitBlock([{ id: 'a', type: 'bullet', text: '' }], 0, 0, mk);
    expect(emptyBul).toEqual({ doc: [{ id: 'a', type: 'text', text: '' }], focus: 0, caret: 0 });
    const emptyChk = splitBlock([{ id: 'a', type: 'check', text: '', done: false }], 0, 0, mk);
    expect(emptyChk).toEqual({ doc: [{ id: 'a', type: 'text', text: '' }], focus: 0, caret: 0 });
  });

  it('handles every backspaceAtStart rule', () => {
    // Heading, bullet, check become text keeping their text
    expect(backspaceAtStart([{ id: 'a', type: 'h1', text: 'Title' }], 0)).toEqual({
      doc: [{ id: 'a', type: 'text', text: 'Title' }],
      focus: 0,
      caret: 0,
    });
    expect(backspaceAtStart([{ id: 'a', type: 'bullet', text: 'Item' }], 0)).toEqual({
      doc: [{ id: 'a', type: 'text', text: 'Item' }],
      focus: 0,
      caret: 0,
    });
    expect(backspaceAtStart([{ id: 'a', type: 'check', text: 'Task', done: true }], 0)).toEqual({
      doc: [{ id: 'a', type: 'text', text: 'Task' }],
      focus: 0,
      caret: 0,
    });

    // First text block -> null
    expect(backspaceAtStart([{ id: 'a', type: 'text', text: 'Hi' }], 0)).toBeNull();

    // Text below heading/text/bullet/check joins onto end of block above
    const joined = backspaceAtStart(
      [
        { id: 'a', type: 'h2', text: 'Hello' },
        { id: 'b', type: 'text', text: ' world' },
      ],
      1,
    );
    expect(joined).toEqual({
      doc: [{ id: 'a', type: 'h2', text: 'Hello world' }],
      focus: 0,
      caret: 5,
    });

    // Text below table or select: removed if empty, null if non-empty
    const tbl = newBlock('table', 't1');
    expect(backspaceAtStart([tbl, { id: 'b', type: 'text', text: 'keep' }], 1)).toBeNull();
    expect(backspaceAtStart([tbl, { id: 'b', type: 'text', text: '' }], 1)).toEqual({
      doc: [tbl],
      focus: 0,
      caret: 0,
    });
  });

  it('handles pasteText for single line and multi-line with markers', () => {
    const mk = idGen();
    const single = pasteText([{ id: 'a', type: 'text', text: 'Hello world' }], 0, 6, 'big ', mk);
    expect(single).toEqual({
      doc: [{ id: 'a', type: 'text', text: 'Hello big world' }],
      focus: 0,
      caret: 10,
    });

    const multi = pasteText(
      [{ id: 'a', type: 'text', text: 'Start end' }],
      0,
      6,
      'line1\n# Head\n- Bul\n- [x] Done\nlast ',
      mk,
    );
    expect(multi.doc).toEqual([
      { id: 'a', type: 'text', text: 'Start line1' },
      { id: 'k1', type: 'h1', text: 'Head' },
      { id: 'k2', type: 'bullet', text: 'Bul' },
      { id: 'k3', type: 'check', text: 'Done', done: true },
      { id: 'k4', type: 'text', text: 'last end' },
    ]);
    expect(multi.focus).toBe(4);
    expect(multi.caret).toBe(5);
  });

  it('handles setType, toggleDone, insertAfter, and removeBlock', () => {
    const mk = idGen();
    let doc = [{ id: 'a', type: 'text' as const, text: 'Task' }];
    doc = setType(doc, 0, 'check') as typeof doc;
    expect(doc[0]).toEqual({ id: 'a', type: 'check', text: 'Task', done: false });
    const toggled = toggleDone(doc, 0);
    expect(toggled[0]).toEqual({ id: 'a', type: 'check', text: 'Task', done: true });
    const withSecond = insertAfter(toggled, 0, newBlock('text', 'b', 'More'));
    expect(withSecond.length).toBe(2);
    const removed = removeBlock(withSecond, 1, mk);
    expect(removed.length).toBe(1);
    const neverEmpty = removeBlock(removed, 0, mk);
    expect(neverEmpty).toEqual([{ id: 'k1', type: 'text', text: '' }]);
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
