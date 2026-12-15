// The Home board's agent parts: a log of recent agent changes with a Done bucket, and a bucket that
// repeats every urgent waiting question from the other boards. Pure; used by tools/board.mjs.
import type { Board, Id, Item } from './types';
import { childrenOf, labelOf, moveItem } from './model';
import { addLink } from './links';
import { addCard, alignRows, findBucket } from './project';
import { findAsks, isWaiting } from './asks';
import { GAP, settle } from './settle';
import { trashItem } from './trash';

export const LOG = 'Agent changes';
export const LOG_DONE = 'Done';
export const URGENT = 'Urgent questions';
const GIT_REVIEW = 'Git review';
const W = 168;
const H = 84;
const ROW_GAP = 28;

/** Adds a bucket below the given ones (or below everything) at their left edge. */
function bucketBelow(board: Board, id: Id, title: string, above: (Item | null)[]): Item {
  const known = above.filter((b): b is Item => b !== null);
  const all = known.length ? known : childrenOf(board, null);
  const x = all.length ? Math.min(...all.map((b) => b.x)) : 0;
  const y = all.length ? Math.max(...all.map((b) => b.y + b.h)) + ROW_GAP : 0;
  const b: Item = { id, kind: 'bucket', title, parent: null, x, y, w: W, h: H };
  board.items[id] = b;
  return b;
}

/** Makes the Home buckets that are missing. Existing ones stay where the owner put them. */
export function ensureHome(board: Board, makeId: () => Id): void {
  if (!findBucket(board, URGENT)) bucketBelow(board, makeId(), URGENT, [findBucket(board, GIT_REVIEW)]);
  if (!findBucket(board, LOG)) {
    const log = bucketBelow(board, makeId(), LOG, [findBucket(board, GIT_REVIEW), findBucket(board, URGENT)]);
    let done = findBucket(board, LOG_DONE);
    if (!done) {
      done = { ...log, id: makeId(), title: LOG_DONE, x: log.x + log.w + 56 };
      board.items[done.id] = done;
    }
    addLink(board, log.id, done.id, makeId());
  }
  settle(board);
}

/** Adds a change to the log, newest first. The details go inside the card. */
export function logChange(
  board: Board,
  what: { project: string; summary: string; detail: string[]; date: string },
  makeId: () => Id,
): Id {
  ensureHome(board, makeId);
  const id = addCard(board, LOG, `${what.project}: ${what.summary.trim()}`, [what.date, ...what.detail], makeId)!;
  const card = board.items[id];
  const others = childrenOf(board, card.parent).filter((k) => k.id !== id);
  if (others.length) {
    const top = Math.min(...others.map((k) => k.y));
    for (const k of others) moveItem(board, k.id, 0, card.h + GAP);
    moveItem(board, id, 0, top - card.y);
    settle(board, card.parent!);
  }
  return id;
}

export interface NamedBoard {
  id: string;
  name: string;
  board: Board;
}

const MIRROR = 'uq-';

/**
 * Keeps the Urgent questions bucket in step with the other boards. An answer typed on the Home copy
 * is carried back to the note that asked. Copies whose question is answered, gone or no longer
 * urgent go to Home's bin. Returns the ids of the boards that changed, Home as 'home'.
 */
export function syncUrgent(home: Board, others: NamedBoard[], makeId: () => Id): Set<string> {
  const changed = new Set<string>();
  const want = new Map<Id, { title: string; ask: NonNullable<Item['asks']>[number] }>();
  for (const o of others) {
    for (const { ask } of findAsks(o.board)) {
      const copy = home.items[MIRROR + ask.id];
      const typed = copy?.asks?.find((a) => a.id === ask.id)?.a.trim();
      if (typed && isWaiting(ask)) {
        ask.a = typed;
        changed.add(o.id);
      }
      if (ask.urgent && isWaiting(ask)) {
        const q = ask.q.trim().replace(/\s+/g, ' ');
        want.set(MIRROR + ask.id, { title: `${o.name}: ${q.length > 140 ? `${q.slice(0, 137)}...` : q}`, ask });
      }
    }
  }
  for (const item of Object.values(home.items)) {
    if (!item.id.startsWith(MIRROR) || want.has(item.id)) continue;
    trashItem(home, item.id);
    changed.add('home');
  }
  for (const [id, w] of want) {
    const have = home.items[id];
    if (have) {
      const ask = { ...w.ask };
      if (have.title === w.title && JSON.stringify(have.asks) === JSON.stringify([ask])) continue;
      have.title = w.title;
      have.asks = [ask];
    } else {
      // The owner threw this copy away: the question still waits on its own note.
      if (home.trash.some((t) => t.item.id === id)) continue;
      ensureHome(home, makeId);
      const made = addCard(home, URGENT, w.title, [], () => id)!;
      const card = home.items[made];
      delete card.flow;
      card.priority = 'urgent';
      card.asks = [{ ...w.ask }];
    }
    changed.add('home');
  }
  if (changed.has('home')) alignRows(home);
  return changed;
}

/** For messages: the note's title, shortened. */
export function shortLabel(item: Item): string {
  const t = labelOf(item);
  return t.length > 70 ? `${t.slice(0, 67)}...` : t;
}
