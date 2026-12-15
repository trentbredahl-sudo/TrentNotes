// Tidy: one look for every board, used by the agents' board writer.
// Text is the default size, every top-left lands on the medium grid, cards in a bucket share one
// width, cards in a row share one height, and buckets in a row share one top and one height.
// Pure. Parents never change.
import type { Board, Id, Item } from './types';
import { childrenOf, moveItem } from './model';
import { readingRows } from './arrange';
import { nextInFlow } from './links';
import { DEFAULT_SIZE } from './face';
import { HEADER, settle } from './settle';

/** Tidy boards sit on the medium grid, whatever grid the device uses. */
export const TIDY_GRID = 14;
/** Space between a bucket's edge and its cards, so cards land on the grid too. */
export const CARD_INSET = 14;
/** A card and its 7 gap fill ten grid squares. */
export const CARD_W = 133;
const CARD_STEP = 140;
const CARD_GAP = 7;
/** Above this many cards a bucket gets a second column. */
const ONE_COLUMN_MAX = 8;
const MIN_W = 2 * CARD_INSET + CARD_W + CARD_GAP; // 168
const MIN_H = 84;
const COL_GAP = 56; // room for flow arrows
const ROW_GAP = 28;

const up = (v: number) => Math.ceil(v / TIDY_GRID - 1e-6) * TIDY_GRID;

/** A height whose bottom edge plus the gap lands on the grid: 21, 35, 49... */
const cardStepHeight = (h: number) => Math.max(21, up(h + CARD_GAP) - CARD_GAP);

/** Rough number of drawn lines for text in a box of width w. The app measures; scripts estimate. */
export function textRows(text: string, w: number, size = DEFAULT_SIZE): number {
  const perLine = Math.max(8, Math.floor((w - size * 1.8) / (size * 0.55)));
  let rows = 0;
  for (const line of text.split('\n')) rows += Math.max(1, Math.ceil(line.length / perLine));
  return rows;
}

/** The height a note needs at width w, on the tidy steps. */
export function tidyHeight(item: Item, w: number): number {
  if (item.pic) {
    const c = item.pic.crop ?? { w: item.pic.w, h: item.pic.h };
    return cardStepHeight((w * c.h) / c.w);
  }
  const rows = textRows(item.title, w);
  return cardStepHeight(rows * DEFAULT_SIZE * 1.3 + (item.flow ? 5 : 2));
}

/** One size for a card: the shared width, and a title that does not fit on one line wraps. */
export function sizeCard(item: Item, w = CARD_W): void {
  item.w = w;
  item.h = tidyHeight(item, w);
  item.sized = true;
  if (!item.pic && item.mode !== 'pad' && textRows(item.title, w) > 1) item.face = { ...item.face, wrap: 'wrap' };
}

/** Lines up a bucket's cards and fits the bucket around them. Buckets holding buckets keep their inside. */
function tidyBucket(board: Board, bucket: Item): void {
  const kids = childrenOf(board, bucket.id);
  if (kids.some((k) => k.kind === 'bucket')) {
    for (const k of kids) if (k.kind === 'bucket') tidyBucket(board, k);
    return;
  }
  const cards = readingRows(kids).flat();
  const cols = cards.length > ONE_COLUMN_MAX ? 2 : 1;
  let y = bucket.y + HEADER + CARD_INSET;
  for (let i = 0; i < cards.length; i += cols) {
    const row = cards.slice(i, i + cols);
    for (const c of row) sizeCard(c);
    const h = Math.max(...row.map((c) => c.h));
    row.forEach((c, k) => {
      c.h = h;
      moveItem(board, c.id, bucket.x + CARD_INSET + k * CARD_STEP - c.x, y - c.y);
    });
    y += h + CARD_GAP;
  }
  bucket.w = MIN_W + (cols - 1) * CARD_STEP;
  bucket.h = Math.max(MIN_H, up(y - bucket.y));
}

/** Puts every note's text at the default size. Returns how many had their own size. */
export function resetTextSize(board: Board): number {
  let n = 0;
  const all = [...Object.values(board.items), ...board.trash.map((t) => t.item)];
  for (const item of all) {
    if (item.face?.size === undefined) continue;
    delete item.face.size;
    if (Object.keys(item.face).length === 0) delete item.face;
    n++;
  }
  return n;
}

/** Rows as they look on the board, except that a flow always stays together, in order, where it starts. */
function rowsWithFlows(board: Board, top: Item[]): Item[][] {
  const rows = readingRows(top);
  const ids = new Set(top.map((i) => i.id));
  const next = new Map<Id, Id>();
  for (const i of top) {
    const to = nextInFlow(board, i.id);
    if (to && ids.has(to)) next.set(i.id, to);
  }
  const targets = new Set(next.values());
  const placed = new Set<Id>();
  for (const head of top) {
    if (!next.has(head.id) || targets.has(head.id)) continue;
    const chain: Item[] = [];
    for (let id: Id | undefined = next.get(head.id); id && !placed.has(id); id = next.get(id)) {
      placed.add(id);
      chain.push(board.items[id]);
    }
    for (const r of rows) for (const c of chain) if (r.includes(c)) r.splice(r.indexOf(c), 1);
    const row = rows.find((r) => r.includes(head))!;
    row.splice(row.indexOf(head) + 1, 0, ...chain);
  }
  return rows.filter((r) => r.length > 0);
}

/**
 * Tidies a whole board. Top-level things keep their rows and their order in each row; rows become
 * columns of shared widths, and a wide pad or bucket alone in its row spans the board.
 */
export function tidyBoard(board: Board): void {
  resetTextSize(board);
  const top = childrenOf(board, null);
  if (!top.length) return;
  // Measured before anything changes size: which things share a row, and which span the board.
  const rows = rowsWithFlows(board, top);
  const rowWidth = (r: Item[]) => Math.max(...r.map((i) => i.x + i.w)) - Math.min(...r.map((i) => i.x));
  const widest = Math.max(...rows.map(rowWidth));
  const spans = new Set<Id>(rows.filter((r) => r.length === 1 && r[0].w >= widest * 0.6).map((r) => r[0].id));

  for (const i of top) if (i.kind === 'bucket') tidyBucket(board, i);
  // Something locked at the top level: the owner fixed it there, so only bucket insides change.
  if (top.some((i) => i.locked)) {
    settle(board);
    return;
  }

  const cols: number[] = [];
  for (const r of rows) {
    if (spans.has(r[0].id)) continue;
    r.forEach((i, k) => {
      if (i.kind === 'note') i.w = Math.max(CARD_W + CARD_GAP, up(i.w));
      cols[k] = Math.max(cols[k] ?? MIN_W, up(i.w));
    });
  }
  const colX: number[] = [];
  let x = 0;
  cols.forEach((w, k) => {
    colX[k] = x;
    x += w + COL_GAP;
  });
  const full = Math.max(MIN_W, x - COL_GAP);

  let y = 0;
  for (const r of rows) {
    r.forEach((i, k) => {
      const span = spans.has(i.id);
      i.w = span ? full : i.kind === 'bucket' ? cols[k] : i.w;
      if (i.kind === 'note') {
        i.h = up(tidyHeight(i, i.w));
        i.sized = true;
      }
      moveItem(board, i.id, (span ? 0 : colX[k]) - i.x, y - i.y);
    });
    const h = Math.max(...r.map((i) => i.h));
    for (const i of r) if (i.kind === 'bucket') i.h = h;
    y += h + ROW_GAP;
  }
  settle(board);
}
