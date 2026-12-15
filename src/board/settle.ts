import type { Board, Id, Item } from './types';
import { depthOf, moveItem } from './model';
import { gridSize } from './grid';

// Compact scale: half the old sizes, so small text can use the space. Shrink board halves old boards to match.
export const GAP = 7;
export const PAD = 7;
export const HEADER = 14;
export const MIN_BUCKET_W = 63;
export const MIN_BUCKET_H = 42;
export const MIN_NOTE_W = 14;
export const MIN_NOTE_H = 7;

const EPS = 0.001;

function pinnedSet(board: Board, anchorId?: Id): Set<Id> {
  const s = new Set<Id>();
  let cur: Id | null = anchorId && board.items[anchorId] ? anchorId : null;
  while (cur) {
    s.add(cur);
    cur = board.items[cur]?.parent ?? null;
  }
  // Locked items never get pushed; their neighbours move instead.
  for (const i of Object.values(board.items)) if (i.locked) s.add(i.id);
  return s;
}

/** The way an item was last pushed. Used only when plain pushing cannot find room. */
interface Push {
  alongX: boolean;
  dir: number;
}

function pushGroup(board: Board, group: Item[], pinned: Set<Id>, pushed?: Map<Id, Push>): boolean {
  let changed = false;
  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) {
      const a = group[i];
      const b = group[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + GAP;
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + GAP;
      if (ox <= EPS || oy <= EPS) continue;
      const aPinned = pinned.has(a.id);
      const bPinned = pinned.has(b.id);
      if (aPinned && bPinned) continue;
      // An item already pushed passes the push on, the same way, instead of being pushed back.
      const pa = aPinned ? undefined : pushed?.get(a.id);
      const pb = bPinned ? undefined : pushed?.get(b.id);
      const sameWay = !pa || !pb || (pa.alongX === pb.alongX && pa.dir === pb.dir);
      const chain = aPinned || bPinned || !sameWay ? undefined : (pa ?? pb);
      const alongX = chain ? chain.alongX : ox < oy;
      const aBefore = alongX ? a.x + a.w / 2 <= b.x + b.w / 2 : a.y + a.h / 2 <= b.y + b.h / 2;
      const sign = aBefore ? 1 : -1; // direction b moves
      // The pushed item moves at least the overlap and lands on a whole grid square,
      // so pushes never leave things slightly off the grid.
      const move = (item: Item, dir: number) => {
        const pos = alongX ? item.x : item.y;
        const other = item === a ? b : a;
        const target = alongX
          ? dir > 0 ? other.x + other.w + GAP : other.x - item.w - GAP
          : dir > 0 ? other.y + other.h + GAP : other.y - item.h - GAP;
        const g = gridSize();
        const landed = dir > 0 ? Math.ceil(target / g - EPS) * g : Math.floor(target / g + EPS) * g;
        const amount = landed - pos;
        if (alongX) moveItem(board, item.id, amount, 0);
        else moveItem(board, item.id, 0, amount);
        pushed?.set(item.id, { alongX, dir });
      };
      // Both pushed the same way: the one further along goes on.
      if (chain) move(pa && pb ? (sign === chain.dir ? b : a) : pa ? b : a, chain.dir);
      else if (bPinned) move(a, -sign);
      else move(b, sign);
      changed = true;
    }
  }
  return changed;
}

function growBuckets(board: Board): boolean {
  let changed = false;
  const all = Object.values(board.items);
  const kidsOf = new Map<Id, Item[]>();
  for (const i of all) {
    if (i.parent === null) continue;
    const list = kidsOf.get(i.parent);
    if (list) list.push(i);
    else kidsOf.set(i.parent, [i]);
  }
  const buckets = all
    .filter((i) => i.kind === 'bucket')
    .map((b) => ({ b, d: depthOf(board, b.id) }))
    .sort((p, q) => q.d - p.d);
  for (const { b } of buckets) {
    const kids = kidsOf.get(b.id);
    if (!kids) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const k of kids) {
      minX = Math.min(minX, k.x);
      minY = Math.min(minY, k.y);
      maxX = Math.max(maxX, k.x + k.w);
      maxY = Math.max(maxY, k.y + k.h);
    }
    const needL = minX - PAD;
    const needT = minY - PAD - HEADER;
    const needR = maxX + PAD;
    const needB = maxY + PAD;
    const l = Math.min(b.x, needL);
    const t = Math.min(b.y, needT);
    const r = Math.max(b.x + b.w, needR);
    const bt = Math.max(b.y + b.h, needB);
    if (b.x - l > EPS || b.y - t > EPS || r - (b.x + b.w) > EPS || bt - (b.y + b.h) > EPS) {
      b.x = l;
      b.y = t;
      b.w = r - l;
      b.h = bt - t;
      changed = true;
    }
  }
  return changed;
}

/** Grows buckets and pushes overlapping siblings apart. Never changes a parent. */
export function settle(board: Board, anchorId?: Id): void {
  const pinned = pinnedSet(board, anchorId);
  const before = Object.values(board.items).map((i) => ({ i, x: i.x, y: i.y, w: i.w, h: i.h }));
  if (passes(board, pinned, 10)) return;
  // In a tight list an item can bounce between its neighbour and the anchor and never find room.
  // Start again, and let each push carry on down the list.
  for (const { i, x, y, w, h } of before) Object.assign(i, { x, y, w, h });
  passes(board, pinned, 60, new Map());
}

/** Returns true once nothing overlaps. */
function passes(board: Board, pinned: Set<Id>, limit: number, pushed?: Map<Id, Push>): boolean {
  for (let pass = 0; pass < limit; pass++) {
    let changed = false;
    const groups = new Map<Id | null, Item[]>();
    for (const i of Object.values(board.items)) {
      const g = groups.get(i.parent) ?? [];
      g.push(i);
      groups.set(i.parent, g);
    }
    for (const g of groups.values()) if (pushGroup(board, g, pinned, pushed)) changed = true;
    if (growBuckets(board)) changed = true;
    if (!changed) return true;
  }
  return false;
}
