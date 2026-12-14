import type { Board, Id, Item } from './types';
import { childrenOf, moveItem } from './model';
import { GAP, HEADER, MIN_NOTE_H, MIN_NOTE_W, PAD } from './settle';

/** A slot in a sorted bucket, relative to the bucket's top-left corner. */
export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SortGrid {
  cols: number;
  rows: number;
  slots: Slot[]; // cols * rows, in reading order
}

/** The cards a sort arranges: the notes directly inside the bucket. */
export function cardsOf(board: Board, bucketId: Id): Item[] {
  return childrenOf(board, bucketId).filter((i) => i.kind === 'note');
}

/** Top to bottom in rows, then left to right inside each row. */
export function readingOrder(items: Item[]): Item[] {
  const byY = [...items].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x);
  const rows: Item[][] = [];
  for (const it of byY) {
    const row = rows[rows.length - 1];
    const cy = it.y + it.h / 2;
    // Same row when the centre is within half the first card's height.
    if (row && Math.abs(cy - (row[0].y + row[0].h / 2)) < row[0].h / 2) row.push(it);
    else rows.push([it]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}

/**
 * The even grid that fits `n` same-size cards into a bucket of size w x h.
 * Picks the column count that gives the largest cards (their shorter side), then the fewest empty
 * slots. Card sizes land on the grid. Cards never go below the note minimum; the bucket then grows.
 */
export function sortGrid(w: number, h: number, n: number, grid: number): SortGrid {
  const innerW = w - 2 * PAD;
  const innerH = h - HEADER - 2 * PAD;
  const down = (v: number) => Math.floor(v / grid) * grid;
  let best: { cols: number; rows: number; cw: number; ch: number; score: number; empty: number } | null = null;
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols);
    const cw = Math.max(MIN_NOTE_W, down((innerW - (cols - 1) * GAP) / cols));
    const ch = Math.max(MIN_NOTE_H, down((innerH - (rows - 1) * GAP) / rows));
    const score = Math.min(cw, ch);
    const empty = cols * rows - n;
    if (!best || score > best.score || (score === best.score && empty < best.empty)) {
      best = { cols, rows, cw, ch, score, empty };
    }
  }
  const { cols, rows, cw, ch } = best!;
  const slots: Slot[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({ x: PAD + c * (cw + GAP), y: HEADER + PAD + r * (ch + GAP), w: cw, h: ch });
    }
  }
  return { cols, rows, slots };
}

/** Puts card `id` into slot `slot` of `bucket`: same size as the slot, its top-left on the slot. */
export function placeInSlot(board: Board, bucketId: Id, id: Id, slot: Slot): void {
  const bucket = board.items[bucketId];
  const item = board.items[id];
  if (!bucket || !item) return;
  item.w = slot.w;
  item.h = slot.h;
  if (item.kind === 'note') item.sized = true;
  moveItem(board, id, bucket.x + slot.x - item.x, bucket.y + slot.y - item.y);
}

/**
 * Sorts a bucket: its cards become one size and fill it in an even grid, in reading order.
 * Returns the grid and which card sits in each slot (null for an empty slot), or null when the
 * bucket has fewer than 2 cards.
 */
export function sortBucket(
  board: Board,
  bucketId: Id,
  grid: number,
): { grid: SortGrid; order: (Id | null)[] } | null {
  const bucket = board.items[bucketId];
  if (!bucket || bucket.kind !== 'bucket') return null;
  const cards = readingOrder(cardsOf(board, bucketId));
  if (cards.length < 2) return null;
  const g = sortGrid(bucket.w, bucket.h, cards.length, grid);
  const order: (Id | null)[] = g.slots.map((_, i) => cards[i]?.id ?? null);
  cards.forEach((c, i) => placeInSlot(board, bucketId, c.id, g.slots[i]));
  return { grid: g, order };
}

/** The slot whose centre is nearest a point given relative to the bucket. */
export function nearestSlot(slots: Slot[], rx: number, ry: number): number {
  let best = 0;
  let bestD = Infinity;
  slots.forEach((s, i) => {
    const d = Math.hypot(s.x + s.w / 2 - rx, s.y + s.h / 2 - ry);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/**
 * Moves card `id` to slot `to` in a reorder: onto another card swaps the two, onto an empty slot
 * just moves it. Returns the new order. Unknown cards change nothing.
 */
export function dropInSlot(order: (Id | null)[], id: Id, to: number): (Id | null)[] {
  const from = order.indexOf(id);
  if (from === -1 || to < 0 || to >= order.length || from === to) return order;
  const next = [...order];
  next[from] = next[to];
  next[to] = id;
  return next;
}

/**
 * Moves a card into another bucket (a flow step): it keeps its size and goes below the cards
 * already there, at the left edge. The caller settles the board afterwards.
 */
export function moveIntoBucket(board: Board, id: Id, bucketId: Id): void {
  const item = board.items[id];
  const bucket = board.items[bucketId];
  if (!item || !bucket || bucket.kind !== 'bucket' || item.id === bucketId) return;
  const kids = childrenOf(board, bucketId).filter((k) => k.id !== id);
  const top = kids.length ? Math.max(...kids.map((k) => k.y + k.h)) + GAP : bucket.y + HEADER + PAD;
  moveItem(board, id, bucket.x + PAD - item.x, top - item.y);
  item.parent = bucketId;
}
