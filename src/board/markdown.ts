import type { Block, Board, Id, Item } from './types';
import { childrenOf, labelOf, pathOf } from './model';
import { isEmptyDoc } from './doc';
import { liveLinks } from './links';
import { parsePadLines } from './checks';

const byName = (a: Item, b: Item) =>
  labelOf(a).localeCompare(labelOf(b), undefined, { sensitivity: 'base' });

function padLines(n: Item): string[] {
  return parsePadLines(n.title.replace(/\r\n/g, '\n'))
    .map((l) => (l.check === null ? l.text.trim() : `- [${l.check ? 'x' : ' '}] ${l.text.trim()}`))
    .filter((l) => l.length > 0);
}

function simpleLine(n: Item): string {
  if (n.mode === 'pad') {
    const only = padLines(n)[0] ?? '';
    if (only.startsWith('- [')) return only;
  }
  return `- ${labelOf(n)}`;
}

function isSimpleNote(n: Item): boolean {
  if (n.mode === 'pad') return padLines(n).length <= 1;
  return isEmptyDoc(n.doc);
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function cleanBlankLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out;
}

function renderBlockLines(doc: Block[]): string[] {
  const raw: string[] = [];
  for (const b of doc) {
    if (b.type === 'text') {
      raw.push(b.text.trim() === '' ? '' : b.text);
    } else if (b.type === 'h1') {
      raw.push(`#### ${b.text}`);
    } else if (b.type === 'h2') {
      raw.push(`##### ${b.text}`);
    } else if (b.type === 'h3') {
      raw.push(`###### ${b.text}`);
    } else if (b.type === 'bullet') {
      raw.push(`- ${b.text}`);
    } else if (b.type === 'check') {
      raw.push(b.done ? `- [x] ~~${b.text}~~` : `- [ ] ${b.text}`);
    } else if (b.type === 'select') {
      const label = b.text.trim();
      const val = b.value.trim();
      if (label && val) raw.push(`${label}: ${val}`);
      else if (label) raw.push(`${label}: None`);
      else if (val) raw.push(val);
      else raw.push('None');
    } else if (b.type === 'table') {
      raw.push('');
      raw.push(`| ${b.cols.map((c) => escapeCell(c.name)).join(' | ')} |`);
      raw.push(`| ${b.cols.map(() => '---').join(' | ')} |`);
      for (const row of b.rows) {
        const cells = b.cols.map((_, ci) => escapeCell(row[ci] ?? ''));
        raw.push(`| ${cells.join(' | ')} |`);
      }
      raw.push('');
    }
  }
  return cleanBlankLines(raw);
}

function renderBucketNotes(notes: Item[], out: string[]): void {
  const sorted = [...notes].sort(byName);
  const simple = sorted.filter(isSimpleNote);
  const detailed = sorted.filter((n) => !isSimpleNote(n));

  for (const n of simple) {
    out.push(simpleLine(n));
  }

  for (const n of detailed) {
    const body = n.mode === 'pad' ? padLines(n).slice(1) : renderBlockLines(n.doc ?? []);
    out.push('', `### ${labelOf(n)}`);
    for (const line of body) out.push(line);
  }
}

function noteRef(board: Board, id: Id): string {
  const item = board.items[id];
  const label = item ? labelOf(item) : 'Untitled';
  const path = pathOf(board, id);
  return path.length ? `${path.join(' > ')} > ${label}` : label;
}

/** One-way Markdown export of the board (excludes recycle bin). */
export function boardToMarkdown(board: Board): string {
  const out: string[] = ['# Trent Notes'];

  const topNotes = childrenOf(board, null).filter((i) => i.kind === 'note');
  if (topNotes.length) {
    out.push('', '## Top level');
    renderBucketNotes(topNotes, out);
  }

  const walkBuckets = (parent: Id | null, prefix: string[]): void => {
    const buckets = childrenOf(board, parent)
      .filter((i) => i.kind === 'bucket')
      .sort(byName);
    for (const b of buckets) {
      const path = [...prefix, b.title];
      out.push('', `## ${path.join(' > ')}`);
      const notes = childrenOf(board, b.id).filter((i) => i.kind === 'note');
      renderBucketNotes(notes, out);
      walkBuckets(b.id, path);
    }
  };
  walkBuckets(null, []);

  const links = liveLinks(board);
  if (links.length) {
    const linkLines = links
      .map((l) => `${noteRef(board, l.a)} <-> ${noteRef(board, l.b)}`)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    out.push('', '## Links');
    for (const line of linkLines) {
      out.push(`- ${line}`);
    }
  }

  return cleanBlankLines(out).join('\n') + '\n';
}
