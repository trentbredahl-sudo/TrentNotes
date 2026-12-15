import { describe, expect, it } from 'vitest';
import type { Board, Item } from '../src/board/types';
import { emptyBoard } from '../src/board/storage';
import { addCard, addProjectLayout, findBucket, findState, STAGES } from '../src/board/project';
import { tidyBoard, TIDY_GRID } from '../src/board/tidy';

function project(): { board: Board; make: () => string } {
  const board = emptyBoard();
  let n = 0;
  const make = () => `t${n++}`;
  addProjectLayout(board, make, 'STATE\nGoal: x');
  return { board, make };
}

const kidsOf = (board: Board, id: string) => Object.values(board.items).filter((i) => i.parent === id);
const overlap = (a: Item, b: Item) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('tidy', () => {
  it('drops set text sizes, keeps parents, and puts every corner on the medium grid', () => {
    const { board, make } = project();
    for (let i = 0; i < 11; i++) addCard(board, 'Ready to test', `Card ${i} ${'long words '.repeat(i * 2)}`, [], make);
    addCard(board, 'Bugs', 'One', [], make);
    const some = Object.values(board.items).find((i) => i.title === 'One')!;
    some.face = { size: 20 };
    some.x += 3.7;
    const parents = Object.fromEntries(Object.values(board.items).map((i) => [i.id, i.parent]));
    tidyBoard(board);
    expect(Object.fromEntries(Object.values(board.items).map((i) => [i.id, i.parent]))).toEqual(parents);
    for (const i of Object.values(board.items)) {
      expect(i.face?.size).toBeUndefined();
      expect(Math.abs(i.x % TIDY_GRID)).toBe(0);
      expect(Math.abs(i.y % TIDY_GRID)).toBe(0);
    }
  });

  it('matches column widths, row heights and bucket rows, with nothing overlapping', () => {
    const { board, make } = project();
    for (let i = 0; i < 11; i++) addCard(board, 'Ready to test', `Card ${i} ${'long words '.repeat(i * 2)}`, [], make);
    tidyBoard(board);
    const ready = findBucket(board, 'Ready to test')!;
    const cards = kidsOf(board, ready.id);
    expect(new Set(cards.map((c) => c.w)).size).toBe(1);
    expect(new Set(cards.map((c) => c.x)).size).toBe(2); // 11 cards: two columns
    for (const c of cards) {
      expect(cards.filter((d) => d.y === c.y).every((d) => d.h === c.h)).toBe(true);
      expect(cards.some((d) => d !== c && overlap(c, d))).toBe(false);
      expect(c.x + c.w).toBeLessThanOrEqual(ready.x + ready.w);
      expect(c.y + c.h).toBeLessThanOrEqual(ready.y + ready.h);
    }
    const row1 = STAGES.slice(0, 3).map((t) => findBucket(board, t)!);
    const row2 = STAGES.slice(3).map((t) => findBucket(board, t)!);
    for (const row of [row1, row2]) {
      expect(new Set(row.map((b) => b.y)).size).toBe(1);
      expect(new Set(row.map((b) => b.h)).size).toBe(1);
    }
    row1.forEach((b, i) => expect([row2[i].x, row2[i].w]).toEqual([b.x, b.w]));
    const state = findState(board)!;
    expect(state.x + state.w).toBe(row1[2].x + row1[2].w);
  });

  it('does nothing more the second time', () => {
    const { board, make } = project();
    for (let i = 0; i < 10; i++) addCard(board, 'Feature ideas', `Idea ${i}`, [], make);
    tidyBoard(board);
    const once = JSON.stringify(board);
    tidyBoard(board);
    expect(JSON.stringify(board)).toBe(once);
  });

  it('keeps a flow in one row after something big pushed its buckets apart', () => {
    const { board } = project();
    tidyBoard(board);
    const want = STAGES.map((t) => [findBucket(board, t)!.x, findBucket(board, t)!.y]);
    findBucket(board, 'Bugs')!.y += 112;
    tidyBoard(board);
    expect(STAGES.map((t) => [findBucket(board, t)!.x, findBucket(board, t)!.y])).toEqual(want);
  });

  it('leaves top-level places alone when one is locked', () => {
    const { board } = project();
    const done = findBucket(board, 'Done')!;
    done.locked = true;
    const at = [done.x, done.y];
    tidyBoard(board);
    expect([done.x, done.y]).toEqual(at);
  });
});
