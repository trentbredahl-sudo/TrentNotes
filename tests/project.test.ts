import { describe, expect, it } from 'vitest';
import { emptyBoard, validateBoard } from '../src/board/storage';
import {
  addCard,
  addProjectLayout,
  addToDropBox,
  advanceCard,
  findBucket,
  findCard,
  findState,
  moveCardTo,
  setState,
  stateText,
  STAGES,
} from '../src/board/project';
import { boardToMarkdown } from '../src/board/markdown';
import { nextInFlow } from '../src/board/links';

function ids() {
  let n = 0;
  return () => `t${n++}`;
}

function project() {
  const board = emptyBoard();
  const make = ids();
  const text = stateText({ goal: 'Ship it', date: '2026-12-14', leftOff: ['Built the board'], next: ['Test it'], waiting: [] });
  addProjectLayout(board, make, text);
  return { board, make };
}

describe('project boards', () => {
  it('lays out the State pad, six stage buckets and four flow arrows', () => {
    const { board } = project();
    for (const s of STAGES) expect(findBucket(board, s)).not.toBeNull();
    expect(board.links.filter((l) => l.flow)).toHaveLength(4);
    const ideas = findBucket(board, 'feature ideas')!;
    expect(board.items[nextInFlow(board, ideas.id)!].title).toBe('Ready to test');
    expect(findState(board)?.title.startsWith('STATE\nGoal: Ship it')).toBe(true);
    expect(validateBoard(JSON.parse(JSON.stringify(board)))).not.toBeNull();
  });

  it('adds cards with details and moves them along the flow', () => {
    const { board, make } = project();
    const id = addCard(board, 'Bugs', 'Crash on save', ['Cause: null file', '- [ ] retest'], make)!;
    const card = board.items[id];
    expect(card.flow).toBe(true);
    expect(card.parent).toBe(findBucket(board, 'Bugs')!.id);
    expect(card.doc?.map((b) => b.type)).toEqual(['text', 'check']);

    expect(advanceCard(board, id)).toBe(findBucket(board, 'Fix ready to test')!.id);
    expect(advanceCard(board, id)).toBe(findBucket(board, 'Fixed')!.id);
    expect(advanceCard(board, id)).toBeNull();
  });

  it('closes the gap a moved card leaves', () => {
    const { board, make } = project();
    const a = addCard(board, 'Feature ideas', 'First', [], make)!;
    const b = addCard(board, 'Feature ideas', 'Second', [], make)!;
    const topA = board.items[a].y;
    expect(board.items[b].y).toBeGreaterThan(topA);
    moveCardTo(board, a, 'Done');
    expect(board.items[b].y).toBe(topA);
  });

  it('keeps both rows even when one bucket grows', () => {
    const { board, make } = project();
    for (let i = 0; i < 6; i++) addCard(board, 'Feature ideas', `Idea ${i}`, [], make);
    addCard(board, 'Bugs', 'One bug', [], make);
    const row1 = ['Feature ideas', 'Ready to test', 'Done'].map((t) => findBucket(board, t)!);
    const row2 = ['Bugs', 'Fix ready to test', 'Fixed'].map((t) => findBucket(board, t)!);
    expect(new Set(row1.map((b) => b.y)).size).toBe(1);
    expect(new Set(row1.map((b) => b.h)).size).toBe(1);
    expect(new Set(row2.map((b) => b.y)).size).toBe(1);
    expect(row2[0].y).toBeGreaterThan(row1[0].y + row1[0].h);
    const bug = Object.values(board.items).find((i) => i.title === 'One bug')!;
    expect(bug.y).toBeGreaterThan(row2[0].y);
  });

  it('finds cards by exact title, else a unique part', () => {
    const { board, make } = project();
    addCard(board, 'Bugs', 'Save fails', [], make);
    addCard(board, 'Bugs', 'Save fails twice', [], make);
    expect(findCard(board, 'save fails')?.title).toBe('Save fails');
    expect(findCard(board, 'twice')?.title).toBe('Save fails twice');
    expect(findCard(board, 'save')).toBeNull();
    expect(findCard(board, 'STATE')).toBeNull();
  });

  it('rewrites the State pad, and builds the layout on an empty board', () => {
    const { board, make } = project();
    const id = setState(board, 'STATE\nGoal: New', make);
    expect(board.items[id].title).toBe('STATE\nGoal: New');
    const fresh = emptyBoard();
    setState(fresh, 'STATE\nGoal: Fresh', ids());
    expect(findBucket(fresh, 'Fixed')).not.toBeNull();
  });

  it('adds to the Drop box, creating it once', () => {
    const board = emptyBoard();
    const make = ids();
    addToDropBox(board, 'call about tapes', make);
    addToDropBox(board, 'idea: dark mode', make);
    const box = findBucket(board, 'Drop box')!;
    expect(Object.values(board.items).filter((i) => i.parent === box.id)).toHaveLength(2);
  });

  it('writes State first and buckets in flow order in the text copy', () => {
    const { board, make } = project();
    addCard(board, 'Ready to test', 'Dark mode', ['Test: open at night'], make);
    const md = boardToMarkdown(board);
    expect(md.indexOf('## State')).toBeLessThan(md.indexOf('## Bugs'));
    const order = ['## Bugs', '## Fix ready to test', '## Fixed', '## Feature ideas', '## Ready to test', '## Done'];
    const at = order.map((h) => md.indexOf(`${h}\n`));
    expect(at.every((v) => v >= 0)).toBe(true);
    expect([...at].sort((x, y) => x - y)).toEqual(at);
    expect(md).toContain('Feature ideas -> Ready to test');
    expect(md).toContain('### Dark mode\nTest: open at night');
  });
});
