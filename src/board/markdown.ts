import type { Board, Id, Item } from './types';
import { childrenOf, labelOf } from './model';

const byName = (a: Item, b: Item) =>
  labelOf(a).localeCompare(labelOf(b), undefined, { sensitivity: 'base' });

function renderNotes(notes: Item[], out: string[]): void {
  for (const n of notes) {
    out.push(`- ${labelOf(n)}`);
    if (n.body) {
      for (const line of n.body) {
        const t = line.text.trim();
        if (!t) continue;
        if (line.check) {
          out.push(line.done ? `  - [x] ~~${t}~~` : `  - [ ] ${t}`);
        } else {
          out.push(`  - ${t}`);
        }
      }
    }
  }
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

  return out.join('\n') + '\n';
}
