import type { Board, Id, Tint } from './types';
import { childrenOf, labelOf, pathOf } from './model';

export interface Row {
  id: Id;
  depth: number;
  kind: 'note' | 'bucket';
  mode?: 'portal' | 'pad';
  color?: Tint;
  title: string;
  hasChildren: boolean;
  open: boolean;
}

const byName = (a: { kind: string; title: string }, b: { kind: string; title: string }) => {
  if (a.kind !== b.kind) return a.kind === 'bucket' ? -1 : 1; // folders first, like a file tree
  return labelOf(a).localeCompare(labelOf(b), undefined, { sensitivity: 'base' });
};

export function ancestorIds(board: Board, id: Id): Id[] {
  const out: Id[] = [];
  let cur = board.items[id]?.parent ?? null;
  while (cur) {
    out.unshift(cur);
    cur = board.items[cur]?.parent ?? null;
  }
  return out;
}

/** Flat list of visible tree rows. The canvas is the root, buckets are folders, notes are files. */
export function buildRows(board: Board, collapsed: Set<Id>, filter: string): Row[] {
  const q = filter.trim().toLowerCase();
  let visible: Set<Id> | null = null;
  if (q) {
    visible = new Set();
    for (const i of Object.values(board.items)) {
      if (labelOf(i).toLowerCase().includes(q)) {
        visible.add(i.id);
        for (const a of ancestorIds(board, i.id)) visible.add(a);
      }
    }
  }
  const rows: Row[] = [];
  const walk = (parent: Id | null, depth: number): void => {
    const kids = childrenOf(board, parent)
      .filter((k) => !visible || visible.has(k.id))
      .sort(byName);
    for (const k of kids) {
      const hasChildren = childrenOf(board, k.id).some((c) => !visible || visible.has(c.id));
      const open = hasChildren && (visible !== null || !collapsed.has(k.id));
      rows.push({
        id: k.id,
        depth,
        kind: k.kind,
        mode: k.kind === 'note' ? k.mode : undefined,
        color: k.color,
        title: labelOf(k),
        hasChildren,
        open,
      });
      if (open) walk(k.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/** Every bucket as a path label, for the "Add to" picker. */
export function bucketOptions(board: Board): { id: Id; label: string }[] {
  return Object.values(board.items)
    .filter((i) => i.kind === 'bucket')
    .map((b) => ({ id: b.id, label: [...pathOf(board, b.id), b.title].join(' > ') }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
}
