// Questions attached to a note: from the owner to agents, or from an agent to the owner.
// A question is waiting until its answer has text. Pure.
import type { Ask, Board, Id, Item } from './types';
import { labelOf } from './model';

export const isWaiting = (a: Ask): boolean => a.a.trim() === '';
/** Shown and listed only once there is something to answer. */
export const isReal = (a: Ask): boolean => a.q.trim() !== '';

/** What a note's marker shows: waiting questions first, else answered ones, else nothing. */
export function askState(item: Pick<Item, 'asks'>): { waiting: number; answered: number } | null {
  const real = (item.asks ?? []).filter(isReal);
  if (!real.length) return null;
  const waiting = real.filter(isWaiting).length;
  return { waiting, answered: real.length - waiting };
}

/** Reads saved questions. Returns undefined when there are none. */
export function sanitizeAsks(raw: unknown): Ask[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Ask[] = [];
  const seen = new Set<string>();
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id)) continue;
    if (r.from !== 'owner' && r.from !== 'agent') continue;
    if (typeof r.q !== 'string') continue;
    seen.add(r.id);
    const ask: Ask = { id: r.id, from: r.from, q: r.q, a: typeof r.a === 'string' ? r.a : '' };
    if (r.urgent === true) ask.urgent = true;
    out.push(ask);
  }
  return out.length ? out : undefined;
}

export interface FoundAsk {
  item: Item;
  ask: Ask;
}

/** Every question on a board with text in it, in title order. */
export function findAsks(board: Board): FoundAsk[] {
  return Object.values(board.items)
    .flatMap((item) => (item.asks ?? []).filter(isReal).map((ask) => ({ item, ask })))
    .sort((a, b) => labelOf(a.item).localeCompare(labelOf(b.item)));
}

export function addAsk(item: Item, ask: Ask): void {
  item.asks = [...(item.asks ?? []), ask];
}

/** Fills in an answer. False when the note has no such question. */
export function answerAsk(item: Item, askId: Id, text: string): boolean {
  const ask = item.asks?.find((a) => a.id === askId);
  if (!ask) return false;
  ask.a = text.trim();
  return true;
}
