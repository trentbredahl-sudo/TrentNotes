import type { Block, Col, Id } from './types';

export type TableBlock = Extract<Block, { type: 'table' }>;
export type TextLikeBlock = Extract<Block, { type: 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'check' }>;

export function isTextLike(b: Block): b is TextLikeBlock {
  return (
    b.type === 'text' ||
    b.type === 'h1' ||
    b.type === 'h2' ||
    b.type === 'h3' ||
    b.type === 'bullet' ||
    b.type === 'check'
  );
}

export function newBlock(type: Block['type'], id: Id, text = ''): Block {
  if (type === 'check') return { id, type: 'check', text, done: false };
  if (type === 'select') return { id, type: 'select', text, list: '', value: '' };
  if (type === 'table') {
    return {
      id,
      type: 'table',
      cols: [{ name: 'Column 1' }, { name: 'Column 2' }],
      rows: [
        ['', ''],
        ['', ''],
      ],
    };
  }
  return { id, type, text };
}

/** Never empty: guarantees at least one empty text block. */
export function ensureDoc(doc: Block[] | undefined, makeId: () => Id): Block[] {
  if (!doc || doc.length === 0) return [newBlock('text', makeId(), '')];
  return doc;
}

/** True when no block has any content. */
export function isEmptyDoc(doc?: Block[]): boolean {
  if (!doc || doc.length === 0) return true;
  for (const b of doc) {
    if (b.type === 'table') return false;
    if (b.type === 'select') {
      if (b.text.trim() !== '' || b.value.trim() !== '') return false;
    } else if (b.type === 'check') {
      if (b.text.trim() !== '' || b.done) return false;
    } else {
      if (b.text.trim() !== '') return false;
    }
  }
  return true;
}

/** While typing in a text block: turns a leading marker into a block type. Returns null if there is no marker. */
export function shortcut(text: string): { type: Block['type']; text: string } | null {
  if (text.startsWith('### ')) return { type: 'h3', text: text.slice(4) };
  if (text.startsWith('## ')) return { type: 'h2', text: text.slice(3) };
  if (text.startsWith('# ')) return { type: 'h1', text: text.slice(2) };
  if (text.startsWith('- [ ] ')) return { type: 'check', text: text.slice(6) };
  if (text.startsWith('[] ')) return { type: 'check', text: text.slice(3) };
  if (text.startsWith('- ') || text.startsWith('* ')) return { type: 'bullet', text: text.slice(2) };
  return null;
}

/** One line of pasted or migrated text to a block. */
export function parseLine(line: string, id: Id): Block {
  if (line.startsWith('- [x] ') || line.startsWith('- [X] ')) {
    return { id, type: 'check', text: line.slice(6), done: true };
  }
  const m = shortcut(line);
  if (m) return newBlock(m.type, id, m.text);
  return { id, type: 'text', text: line };
}

export function splitBlock(
  doc: Block[],
  index: number,
  caret: number,
  makeId: () => Id,
): { doc: Block[]; focus: number; caret: number } {
  const cur = doc[index];
  if (!cur) return { doc, focus: Math.max(0, Math.min(index, doc.length - 1)), caret: 0 };

  if (!isTextLike(cur)) {
    const next = insertAfter(doc, index, newBlock('text', makeId(), ''));
    return { doc: next, focus: index + 1, caret: 0 };
  }

  // Enter on an empty bullet or check turns it into text instead of adding a block.
  if ((cur.type === 'bullet' || cur.type === 'check') && cur.text === '') {
    const next = doc.map((b, i) => (i === index ? { id: cur.id, type: 'text' as const, text: '' } : b));
    return { doc: next, focus: index, caret: 0 };
  }

  const pos = Math.max(0, Math.min(caret, cur.text.length));
  const before = cur.text.slice(0, pos);
  const after = cur.text.slice(pos);
  const nextType: Block['type'] = cur.type === 'bullet' || cur.type === 'check' ? cur.type : 'text';
  const updated: Block = { ...cur, text: before };
  const added = newBlock(nextType, makeId(), after);
  const next = [...doc.slice(0, index), updated, added, ...doc.slice(index + 1)];
  return { doc: next, focus: index + 1, caret: 0 };
}

export function backspaceAtStart(
  doc: Block[],
  index: number,
): { doc: Block[]; focus: number; caret: number } | null {
  const cur = doc[index];
  if (!cur) return null;

  if (
    cur.type === 'h1' ||
    cur.type === 'h2' ||
    cur.type === 'h3' ||
    cur.type === 'bullet' ||
    cur.type === 'check'
  ) {
    const next = doc.map((b, i) => (i === index ? { id: cur.id, type: 'text' as const, text: cur.text } : b));
    return { doc: next, focus: index, caret: 0 };
  }

  if (cur.type === 'select') {
    if (cur.text !== '') return null;
    if (doc.length === 1) {
      return { doc: [{ id: cur.id, type: 'text', text: '' }], focus: 0, caret: 0 };
    }
    const next = [...doc.slice(0, index), ...doc.slice(index + 1)];
    const focus = Math.max(0, index - 1);
    const target = next[focus];
    const caret = isTextLike(target) || target.type === 'select' ? target.text.length : 0;
    return { doc: next, focus, caret };
  }

  if (cur.type !== 'text' || index === 0) return null;

  const above = doc[index - 1];
  if (isTextLike(above)) {
    const joinAt = above.text.length;
    const merged: Block = { ...above, text: above.text + cur.text };
    const next = [...doc.slice(0, index - 1), merged, ...doc.slice(index + 1)];
    return { doc: next, focus: index - 1, caret: joinAt };
  }

  // Above is a dropdown or table: remove current only if empty.
  if (cur.text === '') {
    const next = [...doc.slice(0, index), ...doc.slice(index + 1)];
    const caret = above.type === 'select' ? above.text.length : 0;
    return { doc: next, focus: index - 1, caret };
  }
  return null;
}

export function setType(doc: Block[], index: number, type: Block['type']): Block[] {
  const cur = doc[index];
  if (!cur || cur.type === type) return doc;
  const text = isTextLike(cur) || cur.type === 'select' ? cur.text : '';
  return doc.map((b, i) => (i === index ? newBlock(type, cur.id, text) : b));
}

export function toggleDone(doc: Block[], index: number): Block[] {
  const cur = doc[index];
  if (!cur || cur.type !== 'check') return doc;
  return doc.map((b, i) => (i === index ? { ...cur, done: !cur.done } : b));
}

export function insertAfter(doc: Block[], index: number, block: Block): Block[] {
  const at = Math.max(0, Math.min(index + 1, doc.length));
  return [...doc.slice(0, at), block, ...doc.slice(at)];
}

export function removeBlock(doc: Block[], index: number, makeId: () => Id): Block[] {
  if (index < 0 || index >= doc.length) return doc;
  const next = [...doc.slice(0, index), ...doc.slice(index + 1)];
  return next.length > 0 ? next : [newBlock('text', makeId(), '')];
}

export function pasteText(
  doc: Block[],
  index: number,
  caret: number,
  text: string,
  makeId: () => Id,
): { doc: Block[]; focus: number; caret: number } {
  const cur = doc[index];
  if (!cur || !isTextLike(cur)) {
    return { doc, focus: Math.max(0, Math.min(index, doc.length - 1)), caret: 0 };
  }

  const parts = text.replace(/\r\n?/g, '\n').split('\n');
  const pos = Math.max(0, Math.min(caret, cur.text.length));
  const before = cur.text.slice(0, pos);
  const after = cur.text.slice(pos);

  if (parts.length === 1) {
    const merged = before + parts[0] + after;
    const next = doc.map((b, i) => (i === index ? { ...cur, text: merged } : b));
    return { doc: next, focus: index, caret: pos + parts[0].length };
  }

  const first: Block = { ...cur, text: before + parts[0] };
  const added: Block[] = [];
  for (let i = 1; i < parts.length; i++) {
    added.push(parseLine(parts[i], makeId()));
  }

  let endCaret = 0;
  const lastIdx = added.length - 1;
  const lastBlock = added[lastIdx];
  if (isTextLike(lastBlock)) {
    endCaret = lastBlock.text.length;
    if (after) {
      added[lastIdx] = { ...lastBlock, text: lastBlock.text + after };
    }
  }

  const next = [...doc.slice(0, index), first, ...added, ...doc.slice(index + 1)];
  return { doc: next, focus: index + added.length, caret: endCaret };
}

// Tables. All return a new TableBlock without mutating the input.

export function addRow(t: TableBlock, at: number): TableBlock {
  const idx = Math.max(0, Math.min(at, t.rows.length));
  const emptyRow = t.cols.map(() => '');
  const rows = [...t.rows.slice(0, idx), emptyRow, ...t.rows.slice(idx)];
  return { ...t, rows };
}

export function removeRow(t: TableBlock, row: number): TableBlock {
  if (t.rows.length <= 1 || row < 0 || row >= t.rows.length) return t;
  const rows = [...t.rows.slice(0, row), ...t.rows.slice(row + 1)];
  return { ...t, rows };
}

export function addCol(t: TableBlock, at: number): TableBlock {
  const idx = Math.max(0, Math.min(at, t.cols.length));
  const newCol: Col = { name: `Column ${t.cols.length + 1}` };
  const cols = [...t.cols.slice(0, idx), newCol, ...t.cols.slice(idx)];
  const rows = t.rows.map((r) => [...r.slice(0, idx), '', ...r.slice(idx)]);
  return { ...t, cols, rows };
}

export function removeCol(t: TableBlock, col: number): TableBlock {
  if (t.cols.length <= 1 || col < 0 || col >= t.cols.length) return t;
  const cols = [...t.cols.slice(0, col), ...t.cols.slice(col + 1)];
  const rows = t.rows.map((r) => [...r.slice(0, col), ...r.slice(col + 1)]);
  return { ...t, cols, rows };
}

export function setCell(t: TableBlock, row: number, col: number, value: string): TableBlock {
  if (row < 0 || row >= t.rows.length || col < 0 || col >= t.cols.length) return t;
  const rows = t.rows.map((r, ri) => (ri === row ? r.map((c, ci) => (ci === col ? value : c)) : r));
  return { ...t, rows };
}

export function setCol(t: TableBlock, col: number, patch: Partial<Col>): TableBlock {
  if (col < 0 || col >= t.cols.length) return t;
  const cols = t.cols.map((c, ci) => {
    if (ci !== col) return c;
    const next: Col = { name: patch.name !== undefined ? patch.name : c.name };
    const list = 'list' in patch ? patch.list : c.list;
    if (list) next.list = list;
    return next;
  });
  return { ...t, cols };
}
