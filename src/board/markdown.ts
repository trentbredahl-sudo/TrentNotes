import type { Board, Id, Item } from './types';
import { childrenOf, labelOf, pathOf } from './model';
import { liveLinks } from './links';

const byName = (a: Item, b: Item) =>
  labelOf(a).localeCompare(labelOf(b), undefined, { sensitivity: 'base' });

function renderNotes(notes: Item[], out: string[]): void {
  for (const n of notes) {
    out.push(`- ${labelOf(n)}`);
    if (n.mode === 'pad') {
      const lines = n.title
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      for (let i = 1; i < lines.length; i++) {
        out.push(`  ${lines[i]}`);
      }
    } else if (n.doc) {
      for (const b of n.doc) {
        if (b.type === 'check') {
          const t = b.text.trim();
          if (!t) continue;
          out.push(b.done ? `  - [x] ~~${t}~~` : `  - [ ] ${t}`);
        } else if ('text' in b) {
          const t = b.text.trim();
          if (!t) continue;
          out.push(`  - ${t}`);
        }
      }
    }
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

  const topNotes = childrenOf(board, null)
    .filter((i) => i.kind === 'note')
    .sort(byName);
  if (topNotes.length) {
    out.push('', '## Top level');
    renderNotes(topNotes, out);
  }

  const walkBuckets = (parent: Id | null, prefix: string[]): void => {
    const buckets = childrenOf(board, parent)
      .filter((i) => i.kind === 'bucket')
      .sort(byName);
    for (const b of buckets) {
      const path = [...prefix, b.title];
      out.push('', `## ${path.join(' > ')}`);
      const notes = childrenOf(board, b.id)
        .filter((i) => i.kind === 'note')
        .sort(byName);
      renderNotes(notes, out);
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

  return out.join('\n') + '\n';
}
