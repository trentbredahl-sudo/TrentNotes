import type { Board, Id, Item } from './types';
import type { Point } from './camera';

export function centreOf(item: Item): Point {
  return { x: item.x + item.w / 2, y: item.y + item.h / 2 };
}

/** First non-blank line of an item's title, trimmed, or 'Untitled'. */
export function labelOf(item: Pick<Item, 'title'>): string {
  for (const line of item.title.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return 'Untitled';
}

export function childrenOf(board: Board, parentId: Id | null): Item[] {
  return Object.values(board.items).filter((i) => i.parent === parentId);
}

export function descendantsOf(board: Board, id: Id): Item[] {
  // One pass to index children, then a walk: this runs on every pointer move of a drag, and
  // calling childrenOf per bucket scanned the whole board once per level.
  const kids = new Map<Id, Item[]>();
  for (const i of Object.values(board.items)) {
    if (i.parent === null) continue;
    const list = kids.get(i.parent);
    if (list) list.push(i);
    else kids.set(i.parent, [i]);
  }
  const out: Item[] = [];
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const c of kids.get(cur) ?? []) {
      out.push(c);
      stack.push(c.id);
    }
  }
  return out;
}

export function depthOf(board: Board, id: Id): number {
  let depth = 0;
  let cur = board.items[id]?.parent ?? null;
  while (cur) {
    depth++;
    cur = board.items[cur]?.parent ?? null;
  }
  return depth;
}

/** The deepest bucket containing the point. Ties go to the smallest area. */
export function bucketAt(board: Board, point: Point, excludeIds: Id[] = []): Item | null {
  let best: Item | null = null;
  let bestDepth = -1;
  for (const b of Object.values(board.items)) {
    if (b.kind !== 'bucket' || excludeIds.includes(b.id)) continue;
    if (point.x < b.x || point.x > b.x + b.w || point.y < b.y || point.y > b.y + b.h) continue;
    const d = depthOf(board, b.id);
    if (
      d > bestDepth ||
      (d === bestDepth && best !== null && b.w * b.h < best.w * best.h)
    ) {
      best = b;
      bestDepth = d;
    }
  }
  return best;
}

/** Titles of the ancestor buckets, outermost first. */
export function pathOf(board: Board, id: Id): string[] {
  const path: string[] = [];
  let cur = board.items[id]?.parent ?? null;
  while (cur) {
    const p = board.items[cur];
    if (!p) break;
    path.unshift(p.title);
    cur = p.parent;
  }
  return path;
}

/** Moves the item and everything inside it. */
export function moveItem(board: Board, id: Id, dx: number, dy: number): void {
  const item = board.items[id];
  if (!item) return;
  item.x += dx;
  item.y += dy;
  for (const d of descendantsOf(board, id)) {
    d.x += dx;
    d.y += dy;
  }
}

/** The centre point of the item decides its parent. */
export function reparent(board: Board, id: Id): void {
  const item = board.items[id];
  if (!item) return;
  const exclude = [id, ...descendantsOf(board, id).map((d) => d.id)];
  item.parent = bucketAt(board, centreOf(item), exclude)?.id ?? null;
}

/** After drawing a bucket: siblings whose centre is inside it become its children. */
export function adoptInto(board: Board, bucketId: Id): void {
  const bucket = board.items[bucketId];
  if (!bucket) return;
  for (const i of Object.values(board.items)) {
    if (i.id === bucketId || i.parent !== bucket.parent) continue;
    const c = centreOf(i);
    if (c.x >= bucket.x && c.x <= bucket.x + bucket.w && c.y >= bucket.y && c.y <= bucket.y + bucket.h) {
      i.parent = bucketId;
    }
  }
}

/** Children move up to the item's parent, then the item is deleted. */
export function removeItem(board: Board, id: Id): void {
  const item = board.items[id];
  if (!item) return;
  for (const c of childrenOf(board, id)) c.parent = item.parent;
  delete board.items[id];
}

/**
 * Deep-copies an item and all its descendants with new ids, offset by 28 world units
 * right and down. Keeps the top copy's parent, rewires internal parents to the new
 * buckets, and leaves the original items and links untouched. Returns the top copy.
 */
export function duplicateTree(board: Board, id: Id, makeId: () => Id, offset = 28): Item | null {
  const root = board.items[id];
  if (!root) return null;
  const originals = [root, ...descendantsOf(board, id)];
  const idMap = new Map<Id, Id>();
  for (const orig of originals) {
    idMap.set(orig.id, makeId());
  }
  const copies: Item[] = originals.map((orig) => {
    const cloned: Item = JSON.parse(JSON.stringify(orig));
    cloned.id = idMap.get(orig.id)!;
    cloned.parent = orig.id === root.id ? root.parent : (orig.parent ? (idMap.get(orig.parent) ?? orig.parent) : null);
    cloned.x = orig.x + offset;
    cloned.y = orig.y + offset;
    return cloned;
  });
  for (const c of copies) {
    board.items[c.id] = c;
  }
  return copies[0];
}
