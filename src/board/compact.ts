import type { Board, Item } from './types';
import { MAX_SIZE, MIN_SIZE } from './face';
import { settle } from './settle';

/** Shrink board scales by this: the board moved from the old sizes (text 15) to the compact ones (text 8). */
export const SHRINK = 0.5;

function scaleItem(item: Item, f: number): void {
  item.x = Math.round(item.x * f);
  item.y = Math.round(item.y * f);
  item.w = Math.max(1, Math.round(item.w * f));
  item.h = Math.max(1, Math.round(item.h * f));
  // A note with its own text size keeps its look at the new scale. A note on the default size
  // already gets the new, smaller default.
  if (item.kind === 'note' && item.face?.size !== undefined) {
    item.face.size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(item.face.size * f)));
  }
}

/**
 * Scales a whole board around the origin: positions, sizes and set text sizes, trash included,
 * so the layout stays the same, only smaller. Parents never change. Settles afterwards.
 */
export function shrinkBoard(board: Board, f = SHRINK): void {
  for (const item of Object.values(board.items)) scaleItem(item, f);
  for (const entry of board.trash) scaleItem(entry.item, f);
  settle(board);
}
