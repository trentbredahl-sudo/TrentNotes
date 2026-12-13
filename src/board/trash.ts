import type { Board, Id, Item } from './types';
import { adoptInto, childrenOf } from './model';
import { pruneLinks } from './links';
import { settle } from './settle';

/** Moves an item into the recycle bin (newest first). Bucket children move up to the bucket's parent. */
export function trashItem(board: Board, id: Id, now = Date.now()): Item | null {
  const item = board.items[id];
  if (!item) return null;
  for (const c of childrenOf(board, id)) c.parent = item.parent;
  delete board.items[id];
  const copy: Item = JSON.parse(JSON.stringify(item));
  board.trash.unshift({ item: copy, deletedAt: now });
  return copy;
}

/** Restores a trashed item by index to its old parent (if still a bucket) or top level, then settles. */
export function restoreItem(board: Board, index: number): Item | null {
  if (index < 0 || index >= board.trash.length) return null;
  const [entry] = board.trash.splice(index, 1);
  const item: Item = JSON.parse(JSON.stringify(entry.item));
  if (item.parent !== null) {
    const p = board.items[item.parent];
    if (!p || p.kind !== 'bucket') item.parent = null;
  }
  board.items[item.id] = item;
  if (item.kind === 'bucket') adoptInto(board, item.id);
  settle(board, item.id);
  return item;
}

export function emptyTrash(board: Board): void {
  board.trash = [];
  pruneLinks(board);
}
