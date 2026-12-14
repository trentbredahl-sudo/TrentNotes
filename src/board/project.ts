// Project boards: the one place a project's state, features and bugs live.
// Layout: a State pad on top, then two rows of buckets joined by flow arrows:
//   Feature ideas -> Ready to test -> Done
//   Bugs -> Fix ready to test -> Fixed
// Pure: used by the app's "New project board" and by the agent writer script.

import type { Block, Board, Id, Item } from './types';
import { childrenOf, labelOf, moveItem } from './model';
import { addLink, nextInFlow } from './links';
import { moveIntoBucket } from './arrange';
import { parseLine } from './doc';
import { GAP, HEADER, PAD, settle } from './settle';
import { DEFAULT_SIZE } from './face';

export const FEATURE_STAGES = ['Feature ideas', 'Ready to test', 'Done'] as const;
export const BUG_STAGES = ['Bugs', 'Fix ready to test', 'Fixed'] as const;
export const STAGES: readonly string[] = [...FEATURE_STAGES, ...BUG_STAGES];
/** The first line of every State pad. */
export const STATE_HEAD = 'STATE';
/** The Home board's bucket for quick notes waiting to be sorted. */
export const DROP_BOX = 'Drop box';

// At the compact board scale (half the old sizes, text 8).
const COL_W = 168;
const COL_GAP = 56;
const ROW_GAP = 28;
const BUCKET_H = 84;
const CARD_H = 21;

export interface StateInfo {
  goal: string;
  date: string; // YYYY-MM-DD
  leftOff: string[];
  next: string[];
  waiting: string[];
}

/** The State pad text. Next steps and waiting items are checkboxes. */
export function stateText(s: StateInfo): string {
  const lines = [STATE_HEAD, `Goal: ${s.goal.trim()}`, '', `Where we left off (${s.date}):`];
  for (const l of s.leftOff) lines.push(`- ${l.trim()}`);
  lines.push('', 'Next:');
  for (const l of s.next) lines.push(`[ ] ${l.trim()}`);
  if (s.next.length === 0) lines.push('- Nothing planned');
  lines.push('', 'Waiting on you:');
  for (const l of s.waiting) lines.push(`[ ] ${l.trim()}`);
  if (s.waiting.length === 0) lines.push('- Nothing');
  return lines.join('\n');
}

/** A rough height for pad text of a given width; the app measures properly, this is for scripts. */
export function padHeight(text: string, w: number, size = DEFAULT_SIZE): number {
  const perLine = Math.max(8, Math.floor((w - size * 1.8) / (size * 0.55)));
  let rows = 0;
  for (const line of text.split('\n')) rows += Math.max(1, Math.ceil(line.length / perLine));
  const h = rows * size * 1.3 + size * 0.5 + 6;
  return Math.ceil(h / 7) * 7;
}

/** A card width that fits its title on one line, on the grid. */
export function cardWidth(title: string): number {
  const w = title.length * DEFAULT_SIZE * 0.56 + 20;
  return Math.min(COL_W - 2 * PAD, Math.max(56, Math.ceil(w / 7) * 7));
}

function bucket(id: Id, title: string, x: number, y: number, h = BUCKET_H): Item {
  return { id, kind: 'bucket', title, parent: null, x, y, w: COL_W, h };
}

/**
 * Adds the State pad, the six stage buckets and the four flow arrows, with the pad's top-left at
 * (x, y). Returns the State pad's id.
 */
export function addProjectLayout(board: Board, makeId: () => Id, state: string, x = 0, y = 0): Id {
  const fullW = 3 * COL_W + 2 * COL_GAP;
  const stateId = makeId();
  board.items[stateId] = {
    id: stateId,
    kind: 'note',
    title: state,
    parent: null,
    x,
    y,
    w: fullW,
    h: padHeight(state, fullW),
    mode: 'pad',
    sized: true,
    face: { halign: 'left', valign: 'top', wrap: 'wrap', shape: 'rect' },
  };
  let top = y + board.items[stateId].h + ROW_GAP;
  for (const row of [FEATURE_STAGES, BUG_STAGES]) {
    const ids = row.map((title, i) => {
      const id = makeId();
      board.items[id] = bucket(id, title, x + i * (COL_W + COL_GAP), top);
      return id;
    });
    for (let i = 0; i + 1 < ids.length; i++) addLink(board, ids[i], ids[i + 1], makeId());
    top += BUCKET_H + ROW_GAP;
  }
  return stateId;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Keeps the two stage rows tidy after a script adds or moves cards: the buckets in a row share
 * one top and one height, and the bug row sits below the feature row. Things only move down,
 * so a layout the owner arranged by hand is not pulled back. Rows with a missing bucket are left alone.
 */
export function alignRows(board: Board): void {
  const state = findState(board);
  let floor = state ? state.y + state.h + ROW_GAP : -Infinity;
  for (const row of [FEATURE_STAGES, BUG_STAGES]) {
    const bs = row.map((t) => findBucket(board, t));
    if (bs.some((b) => !b)) continue;
    const buckets = bs as Item[];
    const top = Math.max(floor, ...buckets.map((b) => b.y));
    const h = Math.max(...buckets.map((b) => b.h));
    for (const b of buckets) {
      if (b.y !== top) moveItem(board, b.id, 0, top - b.y);
      b.h = h;
    }
    floor = top + h + ROW_GAP;
  }
  settle(board);
}

/** A top-level bucket by name, ignoring case. */
export function findBucket(board: Board, name: string): Item | null {
  const want = norm(name);
  return childrenOf(board, null).find((i) => i.kind === 'bucket' && norm(i.title) === want) ?? null;
}

export function findState(board: Board): Item | null {
  return (
    Object.values(board.items).find(
      (i) => i.kind === 'note' && i.mode === 'pad' && norm(i.title.split('\n')[0]) === norm(STATE_HEAD),
    ) ?? null
  );
}

/** Replaces the State pad's text and fits its height; adds the full layout when the board has none. */
export function setState(board: Board, text: string, makeId: () => Id): Id {
  const pad = findState(board);
  if (!pad) return addProjectLayout(board, makeId, text);
  pad.title = text;
  const old = pad.h;
  pad.h = padHeight(text, pad.w);
  if (pad.h !== old) {
    settle(board, pad.id);
    alignRows(board);
  }
  return pad.id;
}

/**
 * A card by its title: an exact match (ignoring case) first, then the only card whose title contains
 * the text. Null when nothing or more than one card matches.
 */
export function findCard(board: Board, query: string): Item | null {
  const want = norm(query);
  const stateId = findState(board)?.id;
  const notes = Object.values(board.items).filter((i) => i.kind === 'note' && i.id !== stateId);
  const exact = notes.filter((i) => norm(labelOf(i)) === want);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const part = notes.filter((i) => norm(labelOf(i)).includes(want));
  return part.length === 1 ? part[0] : null;
}

/** Detail lines become the card's notepad: "- x" bullets, "- [ ] x" checks, "# x" headings, else text. */
export function detailDoc(lines: string[], makeId: () => Id): Block[] {
  return lines.filter((l) => l.trim() !== '').map((l) => parseLine(l, makeId()));
}

/** Closes the gap a card leaves behind: cards below it in the same column move up. */
function closeGap(board: Board, gone: Item, parent: Id | null): void {
  if (parent === null) return;
  for (const k of childrenOf(board, parent)) {
    if (k.id === gone.id || k.y <= gone.y) continue;
    if (k.x >= gone.x + gone.w || k.x + k.w <= gone.x) continue;
    moveItem(board, k.id, 0, -(gone.h + GAP));
  }
}

/** Adds a flow card to a top-level bucket. Returns its id, or null when the bucket is missing. */
export function addCard(
  board: Board,
  bucketName: string,
  title: string,
  detail: string[],
  makeId: () => Id,
): Id | null {
  const b = findBucket(board, bucketName);
  if (!b) return null;
  const id = makeId();
  const doc = detailDoc(detail, makeId);
  const card: Item = {
    id,
    kind: 'note',
    title: title.trim(),
    parent: null,
    x: b.x + PAD,
    y: b.y + HEADER + PAD,
    w: cardWidth(title.trim()),
    h: CARD_H,
    flow: true,
  };
  if (doc.length) card.doc = doc;
  board.items[id] = card;
  moveIntoBucket(board, id, b.id);
  settle(board, b.id);
  alignRows(board);
  return id;
}

/** Moves a card into a named top-level bucket. */
export function moveCardTo(board: Board, id: Id, bucketName: string): boolean {
  const card = board.items[id];
  const b = findBucket(board, bucketName);
  if (!card || !b || card.parent === b.id) return false;
  const from = card.parent;
  const before = { ...card };
  moveIntoBucket(board, id, b.id);
  closeGap(board, before, from);
  settle(board, b.id);
  alignRows(board);
  return true;
}

/** Moves a card one step along its bucket's flow arrow. Returns the new bucket's id, or null. */
export function advanceCard(board: Board, id: Id): Id | null {
  const card = board.items[id];
  if (!card) return null;
  const next = nextInFlow(board, card.parent);
  if (!next) return null;
  const name = board.items[next]?.title;
  return name !== undefined && moveCardTo(board, id, name) ? next : null;
}

/** Adds a note to the Drop box, creating the bucket at the top left when it is missing. */
export function addToDropBox(board: Board, text: string, makeId: () => Id): Id {
  if (!findBucket(board, DROP_BOX)) {
    const items = Object.values(board.items);
    const left = items.length ? Math.min(...items.map((i) => i.x)) : 0;
    const top = items.length ? Math.min(...items.map((i) => i.y)) : 0;
    const id = makeId();
    board.items[id] = bucket(id, DROP_BOX, left, top - BUCKET_H - ROW_GAP);
  }
  return addCard(board, DROP_BOX, text, [], makeId)!;
}
