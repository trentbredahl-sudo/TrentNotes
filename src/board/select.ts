import type { Board, Id, Item } from './types';
import { depthOf, moveItem } from './model';
import { MIN_BUCKET_H, MIN_BUCKET_W, MIN_NOTE_H, MIN_NOTE_W } from './settle';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Items lying fully inside the box. A bucket fully inside brings its contents too. */
export function itemsInBox(board: Board, box: Rect): Id[] {
  const r = box.x + box.w;
  const b = box.y + box.h;
  return Object.values(board.items)
    .filter((i) => i.x >= box.x && i.y >= box.y && i.x + i.w <= r && i.y + i.h <= b)
    .map((i) => i.id);
}

/** The ids that have no ancestor in the set, so a group move or resize never acts twice. */
export function topLevelOf(board: Board, ids: Id[]): Id[] {
  const set = new Set(ids);
  return ids.filter((id) => {
    let cur = board.items[id]?.parent ?? null;
    while (cur) {
      if (set.has(cur)) return false;
      cur = board.items[cur]?.parent ?? null;
    }
    return Boolean(board.items[id]);
  });
}

/** The item nearest the top left: smallest y, then smallest x. */
export function primaryOf(board: Board, ids: Id[]): Id | null {
  let best: Item | null = null;
  for (const id of ids) {
    const i = board.items[id];
    if (!i) continue;
    if (!best || i.y < best.y || (i.y === best.y && i.x < best.x)) best = i;
  }
  return best ? best.id : null;
}

/** Deepest first, so trashing a bucket never meets a selected child still inside it. */
export function deepestFirst(board: Board, ids: Id[]): Id[] {
  return [...ids].sort((a, b) => depthOf(board, b) - depthOf(board, a));
}

/** Moves every top-level selected item (and its contents) by the same amount. */
export function applyBulkMove(board: Board, ids: Id[], dx: number, dy: number): void {
  for (const id of topLevelOf(board, ids)) moveItem(board, id, dx, dy);
}

/** Sets each top-level item to its start size plus the same change, clamped to its minimum. */
export function applyBulkResize(
  board: Board,
  starts: Record<Id, { w: number; h: number }>,
  dw: number,
  dh: number,
): void {
  for (const id of topLevelOf(board, Object.keys(starts))) {
    const item = board.items[id];
    const s = starts[id];
    if (!item || !s) continue;
    const minW = item.kind === 'bucket' ? MIN_BUCKET_W : MIN_NOTE_W;
    const minH = item.kind === 'bucket' ? MIN_BUCKET_H : MIN_NOTE_H;
    item.w = Math.max(minW, s.w + dw);
    item.h = Math.max(minH, s.h + dh);
    if (item.kind === 'note') item.sized = true;
  }
}

/** Gives every selected note the primary note's size. Returns the ids that changed. */
export function matchSize(board: Board, ids: Id[], primaryId: Id): Id[] {
  const primary = board.items[primaryId];
  if (!primary || primary.kind !== 'note') return [];
  const changed: Id[] = [];
  for (const id of ids) {
    const item = board.items[id];
    if (!item || item.kind !== 'note' || id === primaryId) continue;
    if (item.w === primary.w && item.h === primary.h) continue;
    item.w = primary.w;
    item.h = primary.h;
    item.sized = true;
    changed.push(id);
  }
  return changed;
}
