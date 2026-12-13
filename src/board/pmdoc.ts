import { newBlock } from './doc';
import type { Block, Col, Id } from './types';

export interface PMNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  text?: string;
}

function paragraphNode(text: string): PMNode {
  return text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' };
}

function cloneBlock(b: Block): Block {
  if (b.type === 'table') {
    return {
      id: b.id,
      type: 'table',
      cols: b.cols.map((c) => (c.list ? { name: c.name, list: c.list } : { name: c.name })),
      rows: b.rows.map((r) => [...r]),
    };
  }
  return { ...b };
}

export function blocksToPM(doc: Block[]): PMNode {
  const content: PMNode[] = [];

  for (let i = 0; i < doc.length; ) {
    const b = doc[i];

    if (b.type === 'bullet') {
      const items: PMNode[] = [];
      while (i < doc.length) {
        const cur = doc[i];
        if (cur.type !== 'bullet') break;
        items.push({ type: 'listItem', content: [paragraphNode(cur.text)] });
        i++;
      }
      content.push({ type: 'bulletList', content: items });
      continue;
    }

    if (b.type === 'check') {
      const items: PMNode[] = [];
      while (i < doc.length) {
        const cur = doc[i];
        if (cur.type !== 'check') break;
        items.push({
          type: 'taskItem',
          attrs: { checked: Boolean(cur.done) },
          content: [paragraphNode(cur.text)],
        });
        i++;
      }
      content.push({ type: 'taskList', content: items });
      continue;
    }

    if (b.type === 'h1' || b.type === 'h2' || b.type === 'h3') {
      const level = b.type === 'h1' ? 1 : b.type === 'h2' ? 2 : 3;
      const node: PMNode = { type: 'heading', attrs: { level } };
      if (b.text) node.content = [{ type: 'text', text: b.text }];
      content.push(node);
      i++;
      continue;
    }

    if (b.type === 'select') {
      content.push({ type: 'boardDropdown', attrs: { block: cloneBlock(b) } });
      i++;
      continue;
    }

    if (b.type === 'table') {
      content.push({ type: 'boardTable', attrs: { block: cloneBlock(b) } });
      i++;
      continue;
    }

    content.push(paragraphNode(b.text));
    i++;
  }

  if (content.length === 0) content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}

function extractText(node: PMNode): string {
  if (typeof node.text === 'string') {
    return node.text.replace(/\r\n?|\n/g, ' ');
  }
  if (!node.content || node.content.length === 0) return '';
  let out = '';
  for (const child of node.content) {
    out += extractText(child);
  }
  return out;
}

function pushList(listNode: PMNode, kind: 'bullet' | 'check', out: Block[], makeId: () => Id): void {
  const items = listNode.content ?? [];
  for (const item of items) {
    const done = kind === 'check' ? Boolean(item.attrs?.checked) : false;
    const children = item.content ?? [];
    if (children.length === 0) {
      out.push(
        kind === 'check'
          ? { id: makeId(), type: 'check', text: '', done }
          : { id: makeId(), type: 'bullet', text: '' },
      );
      continue;
    }
    for (const child of children) {
      if (child.type === 'bulletList' || child.type === 'orderedList') {
        pushList(child, 'bullet', out, makeId);
      } else if (child.type === 'taskList') {
        pushList(child, 'check', out, makeId);
      } else {
        const text = extractText(child);
        out.push(
          kind === 'check'
            ? { id: makeId(), type: 'check', text, done }
            : { id: makeId(), type: 'bullet', text },
        );
      }
    }
  }
}

function readSelectBlock(raw: unknown, makeId: () => Id): Block {
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    return {
      id: makeId(),
      type: 'select',
      text: typeof r.text === 'string' ? r.text : '',
      list: typeof r.list === 'string' ? r.list : '',
      value: typeof r.value === 'string' ? r.value : '',
    };
  }
  return newBlock('select', makeId(), '');
}

function readTableBlock(raw: unknown, makeId: () => Id): Block {
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (Array.isArray(r.cols) && Array.isArray(r.rows)) {
      const cols: Col[] = r.cols.map((c) => {
        const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
        const name = typeof o.name === 'string' ? o.name : '';
        return typeof o.list === 'string' && o.list ? { name, list: o.list } : { name };
      });
      const rows: string[][] = r.rows.map((row) =>
        Array.isArray(row) ? row.map((cell) => (typeof cell === 'string' ? cell : '')) : cols.map(() => ''),
      );
      if (cols.length > 0 && rows.length > 0) {
        return { id: makeId(), type: 'table', cols, rows };
      }
    }
  }
  return newBlock('table', makeId());
}

export function pmToBlocks(node: PMNode, makeId: () => Id): Block[] {
  const out: Block[] = [];
  const children = node.content ?? [];

  for (const child of children) {
    if (child.type === 'paragraph') {
      out.push({ id: makeId(), type: 'text', text: extractText(child) });
    } else if (child.type === 'heading') {
      const level = Number(child.attrs?.level);
      const type = level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3';
      out.push({ id: makeId(), type, text: extractText(child) });
    } else if (child.type === 'bulletList' || child.type === 'orderedList') {
      pushList(child, 'bullet', out, makeId);
    } else if (child.type === 'taskList') {
      pushList(child, 'check', out, makeId);
    } else if (child.type === 'boardDropdown') {
      out.push(readSelectBlock(child.attrs?.block, makeId));
    } else if (child.type === 'boardTable') {
      out.push(readTableBlock(child.attrs?.block, makeId));
    } else {
      out.push({ id: makeId(), type: 'text', text: extractText(child) });
    }
  }

  if (out.length === 0) out.push(newBlock('text', makeId(), ''));
  return out;
}
