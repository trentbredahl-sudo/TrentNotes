import { describe, expect, it } from 'vitest';
import { emptyBoard, validateBoard } from '../src/board/storage';
import { addCard, addProjectLayout, findBucket } from '../src/board/project';
import { childrenOf } from '../src/board/model';
import {
  addLogLines,
  clearBucket,
  dropTicked,
  dropTickedOnBoard,
  finishTicked,
  isFullyTicked,
  setPad,
} from '../src/board/upkeep';

let n = 0;
const make = () => `u${n++}`;

function project() {
  const board = emptyBoard();
  addProjectLayout(board, make, 'STATE\nGoal: x');
  return board;
}

const valid = (board: ReturnType<typeof emptyBoard>) => expect(validateBoard(JSON.parse(JSON.stringify(board)))).not.toBeNull();

describe('ticked checkboxes', () => {
  it('drops ticked lines from card text and notepad, keeps the rest', () => {
    const board = project();
    const id = addCard(board, 'Bugs', 'Fix it\n[x] step one\n[ ] step two', ['- [x] done bit', '- [ ] open bit', 'plain'], make)!;
    const card = board.items[id];
    expect(dropTicked(card)).toBe(2);
    expect(card.title).toBe('Fix it\n[ ] step two');
    expect(card.doc!.map((b) => b.type === 'check' ? `${b.text}:${b.done}` : b.type)).toEqual(['open bit:false', 'text']);
    valid(board);
  });

  it('leaves card text alone when every line is ticked', () => {
    const board = project();
    const id = addCard(board, 'Bugs', '[x] only line', [], make)!;
    expect(dropTicked(board.items[id])).toBe(0);
    expect(board.items[id].title).toBe('[x] only line');
  });

  it('skips cards in Done and Fixed', () => {
    const board = project();
    const a = addCard(board, 'Done', 'Shipped', ['- [x] a', '- [ ] b'], make)!;
    const b = addCard(board, 'Ready to test', 'Testing', ['- [x] a', '- [ ] b'], make)!;
    expect(dropTickedOnBoard(board)).toBe(1);
    expect(board.items[a].doc!.length).toBe(2);
    expect(board.items[b].doc!.length).toBe(1);
    valid(board);
  });

  it('keeps ticks in the Git review bucket', () => {
    const board = emptyBoard();
    board.items.g = { id: 'g', kind: 'bucket', title: 'Git review', parent: null, x: 0, y: 0, w: 300, h: 100 };
    board.items.p = { id: 'p', kind: 'note', title: 'GIT TIDY\n[x] Merge it\n[ ] Push it', parent: 'g', x: 7, y: 21, w: 280, h: 60, mode: 'pad' };
    expect(dropTickedOnBoard(board)).toBe(0);
    expect(board.items.p.title).toContain('[x] Merge it');
  });

  it('fully ticked needs at least one box and none open', () => {
    const board = project();
    const none = addCard(board, 'Bugs', 'No boxes', [], make)!;
    const all = addCard(board, 'Bugs', 'All', ['- [x] a'], make)!;
    const some = addCard(board, 'Bugs', 'Some', ['- [x] a', '- [ ] b'], make)!;
    expect(isFullyTicked(board.items[none])).toBe(false);
    expect(isFullyTicked(board.items[all])).toBe(true);
    expect(isFullyTicked(board.items[some])).toBe(false);
    expect(finishTicked(board, 'Bugs', 'Fixed')).toEqual(['All']);
    expect(board.items[all].parent).toBe(findBucket(board, 'Fixed')!.id);
  });
});

describe('clearing Done', () => {
  it('moves every card to the recycle bin and keeps the bucket', () => {
    const board = project();
    addCard(board, 'Done', 'One', [], make);
    addCard(board, 'Done', 'Two', [], make);
    const keep = addCard(board, 'Ready to test', 'Keep', [], make)!;
    const done = findBucket(board, 'Done')!;
    expect(clearBucket(board, 'Done')).toBe(2);
    expect(childrenOf(board, done.id)).toEqual([]);
    expect(board.items[done.id]).toBeDefined();
    expect(board.items[keep]).toBeDefined();
    expect(board.trash.length).toBe(2);
    valid(board);
  });
});

describe('pads and log lines', () => {
  it('replaces a bucket pad', () => {
    const board = emptyBoard();
    board.items.b = { id: 'b', kind: 'bucket', title: "Today's updates", parent: null, x: 0, y: 0, w: 616, h: 126 };
    setPad(board, "Today's updates", 'first', make);
    const id = setPad(board, "Today's updates", 'second\nline', make)!;
    const kids = childrenOf(board, 'b');
    expect(kids.map((k) => k.id)).toEqual([id]);
    expect(kids[0].title).toBe('second\nline');
    valid(board);
  });

  it('makes the week bucket and day card, then adds to the same card', () => {
    const board = emptyBoard();
    board.items.w = { id: 'w', kind: 'bucket', title: 'Week of 2026-12-14', parent: null, x: 0, y: 0, w: 168, h: 84 };
    const a = addLogLines(board, 'Week of 2026-12-21', '2026-12-21', ['morning'], make);
    const b = addLogLines(board, 'Week of 2026-12-21', '2026-12-21', ['evening'], make);
    expect(a).toBe(b);
    expect(board.items[a].doc!.map((d) => ('text' in d ? d.text : ''))).toEqual(['morning', 'evening']);
    expect(board.items[a].flow).toBeUndefined();
    expect(findBucket(board, 'Week of 2026-12-21')!.x).toBeGreaterThan(168);
    valid(board);
  });
});
