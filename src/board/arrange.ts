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

/** Items grouped into rows, top to bottom, each row left to right. */
export function readingRows(items: Item[]): Item[][] {
  const byY = [...items].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x);
  const rows: Item[][] = [];
  for (const it of byY) {
    const row = rows[rows.length - 1];
    const cy = it.y + it.h / 2;
    // Same row when the centre is within half the first card's height.
    if (row && Math.abs(cy - (row[0].y + row[0].h / 2)) < row[0].h / 2) row.push(it);
    else rows.push([it]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

/** Top to bottom in rows, then left to right inside each row. */
export function readingOrder(items: Item[]): Item[] {
  return readingRows(items).flat();
}

/**
 * The even grid that fits `n` same-size cards into a bucket of size w x h.
 * Picks the column count that gives the largest cards (their shorter side), then the fewest empty
 * slots. Card sizes land on the grid. Cards never go below the note minimum; the bucket then grows.
 */
export function sortGrid(w: number, h: number, n: number, grid: number): SortGrid {
  let best: { cols: number; score: number; empty: number } | null = null;
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const { cw, ch, rows } = cellSize(w, h, n, cols, grid);
    const score = Math.min(cw, ch);
    const empty = cols * rows - n;
    if (!best || score > best.score || (score === best.score && empty < best.empty)) {
      best = { cols, score, empty };
    }
  }
  return gridWithCols(w, h, n, best!.cols, grid);
}

function inner(w: number, h: number): { iw: number; ih: number } {
  return { iw: w - 2 * PAD, ih: h - HEADER - 2 * PAD };
}

function cellSize(w: number, h: number, n: number, cols: number, grid: number) {
  const { iw, ih } = inner(w, h);
  const down = (v: number) => Math.floor(v / grid) * grid;
  const rows = Math.ceil(n / cols);
  const cw = Math.max(MIN_NOTE_W, down((iw - (cols - 1) * GAP) / cols));
  const ch = Math.max(MIN_NOTE_H, down((ih - (rows - 1) * GAP) / rows));
  return { cw, ch, rows };
}

/** An even grid with a fixed column count (fewer when there are fewer cards). */
function gridWithCols(w: number, h: number, n: number, cols: number, grid: number): SortGrid {
  const c = Math.max(1, Math.min(cols, n));
  const { cw, ch, rows } = cellSize(w, h, n, c, grid);
  const slots: Slot[] = [];
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < c; k++) {
      slots.push({ x: PAD + k * (cw + GAP), y: HEADER + PAD + r * (ch + GAP), w: cw, h: ch });
    }
  }
  return { cols: c, rows, slots };
}

/**
 * Snap layouts for Arrange, like window snapping: each is a set of slots in reading order.
 * auto picks the even grid with the biggest cards; the focus layouts give the first card a big slot.
 */
export const LAYOUTS = ['auto', 'list', 'row', 'two', 'three', 'focus-left', 'focus-top'] as const;
export type Layout = (typeof LAYOUTS)[number];

export const LAYOUT_NAMES: Record<Layout, string> = {
  auto: 'Best fit',
  list: 'One column',
  row: 'One row',
  two: 'Two columns',
  three: 'Three columns',
  'focus-left': 'Big left, list right',
  'focus-top': 'Big top, row below',
};

export function layoutSlots(layout: Layout, w: number, h: number, n: number, grid: number): SortGrid {
  const down = (v: number) => Math.floor(v / grid) * grid;
  switch (layout) {
    case 'list':
      return gridWithCols(w, h, n, 1, grid);
    case 'row':
      return gridWithCols(w, h, n, n, grid);
    case 'two':
      return gridWithCols(w, h, n, 2, grid);
    case 'three':
      return gridWithCols(w, h, n, 3, grid);
    case 'focus-left': {
      if (n < 2) return gridWithCols(w, h, n, 1, grid);
      const { iw, ih } = inner(w, h);
      const rest = n - 1;
      const sideW = Math.max(MIN_NOTE_W, down((iw - GAP) / 3));
      const bigW = Math.max(MIN_NOTE_W, down(iw - GAP - sideW));
      const ch = Math.max(MIN_NOTE_H, down((ih - (rest - 1) * GAP) / rest));
      const colH = rest * ch + (rest - 1) * GAP;
      const top = HEADER + PAD;
      const slots: Slot[] = [{ x: PAD, y: top, w: bigW, h: colH }];
      for (let i = 0; i < rest; i++) slots.push({ x: PAD + bigW + GAP, y: top + i * (ch + GAP), w: sideW, h: ch });
      return { cols: 2, rows: rest, slots };
    }
    case 'focus-top': {
      if (n < 2) return gridWithCols(w, h, n, 1, grid);
      const { iw, ih } = inner(w, h);
      const rest = n - 1;
      const rowH = Math.max(MIN_NOTE_H, down((ih - GAP) / 3));
      const bigH = Math.max(MIN_NOTE_H, down(ih - GAP - rowH));
      const cw = Math.max(MIN_NOTE_W, down((iw - (rest - 1) * GAP) / rest));
      const rowW = rest * cw + (rest - 1) * GAP;
      const top = HEADER + PAD;
      const slots: Slot[] = [{ x: PAD, y: top, w: rowW, h: bigH }];
      for (let i = 0; i < rest; i++) slots.push({ x: PAD + i * (cw + GAP), y: top + bigH + GAP, w: cw, h: rowH });
      return { cols: rest, rows: 2, slots };
    }
    default:
      return sortGrid(w, h, n, grid);
  }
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
  layout: Layout = 'auto',
): { grid: SortGrid; order: (Id | null)[] } | null {
  const bucket = board.items[bucketId];
  if (!bucket || bucket.kind !== 'bucket') return null;
  const cards = readingOrder(cardsOf(board, bucketId));
  if (cards.length < 2) return null;
  const g = layoutSlots(layout, bucket.w, bucket.h, cards.length, grid);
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

/** Where the next card in a bucket goes: under the cards there, in line with the leftmost one. */
export function nextCardSpot(board: Board, bucket: Item, skip?: Id): { x: number; y: number } {
  const kids = childrenOf(board, bucket.id).filter((k) => k.id !== skip);
  // An empty bucket starts two pads in, which keeps cards on the medium grid.
  if (!kids.length) return { x: bucket.x + 2 * PAD, y: bucket.y + HEADER + 2 * PAD };
  return { x: Math.min(...kids.map((k) => k.x)), y: Math.max(...kids.map((k) => k.y + k.h)) + GAP };
}

/**
 * Moves a card into another bucket (a flow step): it keeps its size and goes below the cards
 * already there, in line with them. The caller settles the board afterwards.
 */
export function moveIntoBucket(board: Board, id: Id, bucketId: Id): void {
  const item = board.items[id];
  const bucket = board.items[bucketId];
  if (!item || !bucket || bucket.kind !== 'bucket' || item.id === bucketId) return;
  const spot = nextCardSpot(board, bucket, id);
  moveItem(board, id, spot.x - item.x, spot.y - item.y);
  item.parent = bucketId;
}
