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
