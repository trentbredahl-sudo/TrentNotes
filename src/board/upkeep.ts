// Board upkeep run by scripts and agents: clearing Done buckets, dropping ticked checkbox lines,
// moving fully ticked cards on, replacing a bucket's pad and adding lines to a dated log card.

import type { Board, Id, Item } from './types';
import { childrenOf, descendantsOf } from './model';
import { pruneLinks } from './links';
import { HEADER, PAD, settle } from './settle';
import { trashItem } from './trash';
import { parsePadLines } from './checks';
import { addCard, detailDoc, findBucket, moveCardTo, padHeight } from './project';

/** Buckets whose cards the weekly clear removes. */
export const CLEARED_STAGES = ['Done', 'Fixed'] as const;

const COL_GAP = 56;
const BUCKET_W = 168;
const BUCKET_H = 84;

function insideAny(board: Board, item: Item, ids: Set<Id>): boolean {
  let p = item.parent;
  while (p !== null) {
    if (ids.has(p)) return true;
    p = board.items[p]?.parent ?? null;
  }
  return false;
}

/** Ticked and unticked checkbox counts across a card's text and its notepad. */
export function checkCounts(item: Item): { ticked: number; open: number } {
  let ticked = 0;
  let open = 0;
  for (const l of parsePadLines(item.title)) {
    if (l.check === true) ticked++;
    else if (l.check === false) open++;
  }
  for (const b of item.doc ?? []) {
    if (b.type !== 'check') continue;
    if (b.done) ticked++;
    else open++;
  }
  return { ticked, open };
}

/** True when a card has at least one checkbox and every one is ticked. */
export function isFullyTicked(item: Item): boolean {
  const { ticked, open } = checkCounts(item);
  return ticked > 0 && open === 0;
}

/**
 * Removes ticked checkbox lines from one card or pad. The card's text is left alone when removing
 * them would leave it blank. Returns how many lines were removed.
 */
export function dropTicked(item: Item): number {
  let removed = 0;
  const lines = item.title.split('\n');
  const parsed = parsePadLines(item.title);
  const kept = lines.filter((_, i) => parsed[i].check !== true);
  if (kept.length < lines.length && kept.some((l) => l.trim() !== '')) {
    removed += lines.length - kept.length;
    // Squash the blank lines a removed line can leave doubled up.
    item.title = kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
    if (item.mode === 'pad') item.h = padHeight(item.title, item.w);
  }
  if (item.doc) {
    const doc = item.doc.filter((b) => !(b.type === 'check' && b.done));
    removed += item.doc.length - doc.length;
    if (doc.length) item.doc = doc;
    else delete item.doc;
  }
  return removed;
}

/** Buckets whose ticks are left alone: the owner's ticks there are instructions a script reads later. */
export const KEEP_TICKS = ['Git review'] as const;

/** Drops ticked lines from every note on the board, except inside Done, Fixed and Git review. Returns lines removed. */
export function dropTickedOnBoard(board: Board): number {
  const skip = new Set<Id>();
  for (const name of [...CLEARED_STAGES, ...KEEP_TICKS]) {
    const b = findBucket(board, name);
    if (b) skip.add(b.id);
  }
  let removed = 0;
  for (const item of Object.values(board.items)) {
    if (item.kind !== 'note' || insideAny(board, item, skip)) continue;
    removed += dropTicked(item);
  }
  if (removed) settle(board);
  return removed;
}

/** Moves every fully ticked card in one bucket to another. Returns the moved cards' titles. */
export function finishTicked(board: Board, fromName: string, toName: string): string[] {
  const from = findBucket(board, fromName);
  if (!from || !findBucket(board, toName)) return [];
  const moved: string[] = [];
  for (const card of childrenOf(board, from.id)) {
    if (card.kind !== 'note' || !isFullyTicked(card)) continue;
    if (moveCardTo(board, card.id, toName)) moved.push(card.title.split('\n')[0]);
  }
  return moved;
}

/** Moves everything inside a top-level bucket to the board's recycle bin. Returns how many cards went. */
export function clearBucket(board: Board, name: string, now = Date.now()): number {
  const b = findBucket(board, name);
  if (!b) return 0;
  // Deepest first, so a nested bucket is never trashed before what it holds.
  const all = descendantsOf(board, b.id).reverse();
  let cards = 0;
  for (const item of all) {
    if (item.kind === 'note') cards++;
    trashItem(board, item.id, now);
  }
  if (all.length) {
    b.h = BUCKET_H;
    pruneLinks(board);
    settle(board, b.id);
  }
  return cards;
}

/** Replaces whatever is inside a top-level bucket with one pad holding `text`. Returns the pad id, or null. */
export function setPad(board: Board, bucketName: string, text: string, makeId: () => Id): Id | null {
  const b = findBucket(board, bucketName);
  if (!b) return null;
  const old = childrenOf(board, b.id);
  const face = old.find((i) => i.mode === 'pad')?.face ?? { shape: 'rect', halign: 'left', valign: 'top', wrap: 'wrap' };
  const gone = new Set(descendantsOf(board, b.id).map((i) => i.id));
  for (const id of gone) delete board.items[id];
  board.links = board.links.filter((l) => !gone.has(l.a) && !gone.has(l.b));
  const w = Math.max(BUCKET_W, b.w) - 2 * PAD;
  const id = makeId();
  board.items[id] = {
    id,
    kind: 'note',
    title: text.trim(),
    parent: b.id,
    x: b.x + PAD,
    y: b.y + HEADER + PAD,
    w,
    h: padHeight(text.trim(), w),
    mode: 'pad',
    sized: true,
    face,
  } as Item;
  settle(board, b.id);
  return id;
}

/**
 * Adds lines to the card named `day` inside the bucket `group`. Creates the bucket (right of the
 * last top-level bucket) and the card when missing. Returns the card id.
 */
export function addLogLines(board: Board, group: string, day: string, lines: string[], makeId: () => Id): Id {
  if (!findBucket(board, group)) {
    const tops = childrenOf(board, null).filter((i) => i.kind === 'bucket');
    const x = tops.length ? Math.max(...tops.map((t) => t.x + t.w)) + COL_GAP : 0;
    const y = tops.length ? Math.min(...tops.map((t) => t.y)) : 0;
    const id = makeId();
    board.items[id] = { id, kind: 'bucket', title: group, parent: null, x, y, w: BUCKET_W, h: BUCKET_H } as Item;
  }
  const b = findBucket(board, group)!;
  const want = day.trim().toLowerCase();
  const card = childrenOf(board, b.id).find((i) => i.kind === 'note' && i.title.trim().toLowerCase() === want);
  if (card) {
    card.doc = [...(card.doc ?? []), ...detailDoc(lines, makeId)];
    settle(board, b.id);
    return card.id;
  }
  const id = addCard(board, group, day, lines, makeId)!;
  delete board.items[id].flow;
  return id;
}
