import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { createHistory } from '../src/board/history';

function boardWith(title: string): Board {
  return {
    version: 3,
    items: {
      n1: { id: 'n1', kind: 'note', title, parent: null, x: 0, y: 0, w: 100, h: 36 },
    },
    trash: [],
    links: [],
    lists: [],
  };
}

describe('history', () => {
  it('undo and redo restore exact snapshots', () => {
    const h = createHistory();
    const b1 = boardWith('First');
    const b2 = boardWith('Second');
    h.push(b1, undefined, 1000);
    expect(h.canUndo()).toBe(true);
    expect(h.canRedo()).toBe(false);

    const undone = h.undo(b2);
    expect(undone).toEqual(b1);
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(true);

    const redone = h.redo(b1);
    expect(redone).toEqual(b2);
    expect(h.canUndo()).toBe(true);
    expect(h.canRedo()).toBe(false);
  });

  it('collapses matching tags inside 1500ms to one step', () => {
    const h = createHistory();
    h.push(boardWith('A'), 'edit-n1', 1000);
    h.push(boardWith('AB'), 'edit-n1', 2000);
    const undone = h.undo(boardWith('ABC'));
    expect(undone?.items.n1.title).toBe('A');
    expect(h.canUndo()).toBe(false);

    // Past 1500ms creates a new step
    h.push(boardWith('A'), 'edit-n1', 1000);
    h.push(boardWith('AB'), 'edit-n1', 3000);
    expect(h.undo(boardWith('ABC'))?.items.n1.title).toBe('AB');
    expect(h.undo(boardWith('AB'))?.items.n1.title).toBe('A');
  });

  it('caps the stack at 100 and clears redo on a new change', () => {
    const h = createHistory();
    for (let i = 0; i < 120; i++) {
      h.push(boardWith(`Step ${i}`), undefined, i * 2000);
    }
    let count = 0;
    let cur = boardWith('Current');
    while (h.canUndo()) {
      cur = h.undo(cur)!;
      count++;
    }
    expect(count).toBe(100);
    expect(cur.items.n1.title).toBe('Step 20');
    expect(h.canRedo()).toBe(true);

    h.push(cur, undefined, 999999);
    expect(h.canRedo()).toBe(false);
  });
});
