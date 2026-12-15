import { describe, expect, it } from 'vitest';
import {
  listEntries,
  mergeIndex,
  moveInList,
  renameGroup,
  sameIndex,
  setGroup,
  stepInList,
  validateIndex,
  type BoardMeta,
} from '../src/board/boards';

const start = (): BoardMeta[] =>
  ['main', 'a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), updated: 1 }));

/** "A [G: B C] D" */
const show = (list: BoardMeta[]) =>
  listEntries(list)
    .map((e) => (e.kind === 'board' ? e.board.name : `[${e.name}: ${e.boards.map((b) => b.name).join(' ')}]`))
    .join(' ');

describe('board order and groups', () => {
  it('moves a board, and only touches the boards whose place changed', () => {
    const one = moveInList(start(), { board: 'd' }, { at: { board: 'a' }, side: 'before' }, 10);
    expect(show(one)).toBe('MAIN D A B C');
    const two = moveInList(one, { board: 'b' }, { at: { board: 'c' }, side: 'after' }, 20);
    expect(show(two)).toBe('MAIN D A C B');
    expect(two.filter((m) => m.updated === 20).map((m) => m.id).sort()).toEqual(['b', 'c']);
  });

  it('keeps the first board first', () => {
    const list = start();
    expect(moveInList(list, { board: 'main' }, { end: true }, 10)).toBe(list);
    expect(show(moveInList(list, { board: 'c' }, { at: { board: 'main' }, side: 'before' }, 10))).toBe('MAIN C A B D');
  });

  it('groups boards, drags them in and out, and a group goes when it is empty', () => {
    let l = setGroup(start(), 'b', 'Work', 10);
    expect(show(l)).toBe('MAIN A [Work: B] C D');
    l = setGroup(l, 'd', 'Work', 11);
    expect(show(l)).toBe('MAIN A [Work: B D] C');
    l = moveInList(l, { board: 'a' }, { at: { board: 'd' }, side: 'before' }, 12);
    expect(show(l)).toBe('MAIN [Work: B A D] C');
    l = moveInList(l, { board: 'c' }, { into: 'Work' }, 13);
    expect(show(l)).toBe('MAIN [Work: C B A D]');
    l = moveInList(l, { board: 'b' }, { end: true }, 14);
    expect(show(l)).toBe('MAIN [Work: C A D] B');
    for (const id of ['c', 'a', 'd']) l = setGroup(l, id, '', 15);
    expect(show(l)).not.toContain('[');
    expect(l).toHaveLength(5);
  });

  it('moves a whole group, and never puts a group in a group', () => {
    let l = setGroup(setGroup(start(), 'a', 'One', 10), 'c', 'Two', 11);
    expect(show(l)).toBe('MAIN [One: A] B [Two: C] D');
    l = moveInList(l, { group: 'Two' }, { at: { board: 'a' }, side: 'before' }, 12);
    expect(listEntries(l).filter((e) => e.kind === 'group')).toHaveLength(2);
    l = moveInList(l, { group: 'Two' }, { at: { group: 'One' }, side: 'before' }, 13);
    expect(show(l)).toBe('MAIN [Two: C] [One: A] B D');
    expect(show(renameGroup(l, 'Two', 'One', 14))).toBe('MAIN [One: C A] B D');
  });

  it('moves a board from one group straight to a new one', () => {
    const l = setGroup(setGroup(start(), 'a', 'One', 10), 'b', 'One', 11);
    expect(show(setGroup(l, 'b', 'Two', 12))).toBe('MAIN [One: A] [Two: B] C D');
  });

  it('steps with the keyboard into, through and out of a group', () => {
    let l = setGroup(setGroup(start(), 'b', 'W', 10), 'c', 'W', 11);
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      l = stepInList(l, { board: 'a' }, 1, 20 + i);
      seen.push(show(l));
    }
    expect(seen).toEqual([
      'MAIN [W: A B C] D',
      'MAIN [W: B A C] D',
      'MAIN [W: B C A] D',
      'MAIN [W: B C] A D',
      'MAIN [W: B C] D A',
    ]);
    expect(show(stepInList(start(), { board: 'a' }, -1, 9))).toBe('MAIN A B C D');
  });

  it('keeps deleted boards, survives saving, and field order is not a change', () => {
    const list = [...start(), { id: 'x', name: 'X', updated: 3, deletedAt: 3 }];
    const l = setGroup(list, 'b', 'Work', 10);
    expect(l.find((m) => m.id === 'x')).toEqual({ id: 'x', name: 'X', updated: 3, deletedAt: 3 });
    const back = validateIndex(JSON.parse(JSON.stringify({ boards: l })))!;
    expect(show(back)).toBe(show(l));
    expect(sameIndex(back, l)).toBe(true);
    const gone = l.map((m) => (m.id === 'b' ? { ...m, updated: 11, deletedAt: 11 } : m));
    expect(sameIndex(validateIndex(JSON.parse(JSON.stringify(gone)))!, gone)).toBe(true);
    // The newer side of a merge brings its order along.
    expect(show(mergeIndex(list, l))).toBe(show(l));
  });
});
