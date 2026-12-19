import { describe, expect, it } from 'vitest';
import {
  boardFile,
  defaultIndex,
  liveBoards,
  mergeIndex,
  newBoardId,
  sameIndex,
  setGroupLocked,
  setLocked,
  groupLocked,
  stateFile,
  validateIndex,
  type BoardMeta,
} from '../src/board/boards';

describe('board list', () => {
  it('always has the first board, first', () => {
    expect(validateIndex([])).toEqual(defaultIndex());
    const list = validateIndex({ boards: [{ id: 'zed', name: 'Zed', updated: 5 }, { id: 'main', name: 'Home', updated: 1 }] });
    expect(list?.map((m) => m.id)).toEqual(['main', 'zed']);
    expect(list?.[0].name).toBe('Home');
  });

  it('drops bad entries and rejects non-lists', () => {
    expect(validateIndex('nope')).toBeNull();
    const list = validateIndex([{ id: 'Bad Id', name: 'x' }, { id: 'ok', name: '  ' }, { id: 'ok', name: 'dupe' }]);
    expect(list?.map((m) => [m.id, m.name])).toEqual([
      ['main', 'My board'],
      ['ok', 'Untitled board'],
    ]);
  });

  it('merges two devices: union, newest entry wins', () => {
    const pc: BoardMeta[] = [...defaultIndex(), { id: 'projects', name: 'Projects', updated: 10 }];
    const phone: BoardMeta[] = [
      { id: 'main', name: 'Home', updated: 20 },
      { id: 'projects', name: 'Projects', updated: 30, deletedAt: 30 },
      { id: 'trip', name: 'Trip', updated: 5 },
    ];
    const merged = mergeIndex(pc, phone);
    expect(merged.map((m) => m.id)).toEqual(['main', 'projects', 'trip']);
    expect(merged[0].name).toBe('Home');
    expect(merged[1].deletedAt).toBe(30);
    expect(liveBoards(merged).map((m) => m.id)).toEqual(['main', 'trip']);
    expect(sameIndex(mergeIndex(phone, pc), merged)).toBe(true);
  });

  it('names files and new ids', () => {
    expect(boardFile('main')).toBe('board.json');
    expect(stateFile('main')).toBe('state.md');
    expect(boardFile('projects')).toBe('boards/projects.json');
    expect(stateFile('projects')).toBe('boards/projects.md');
    const list = [...defaultIndex(), { id: 'projects', name: 'Projects', updated: 1 }];
    expect(newBoardId('Projects', list)).toBe('projects-2');
    expect(newBoardId('Main', list)).toBe('main-2');
    expect(newBoardId('!!!', list)).toBe('board');
  });
});

describe('locked boards', () => {
  it('validate keeps only locked: true', () => {
    const list = validateIndex([
      { id: 'a', name: 'A', updated: 1, locked: true },
      { id: 'b', name: 'B', updated: 1, locked: 'yes' },
      { id: 'c', name: 'C', updated: 1, locked: false },
    ]);
    expect(list?.find((m) => m.id === 'a')?.locked).toBe(true);
    expect(list?.find((m) => m.id === 'b')).not.toHaveProperty('locked');
    expect(list?.find((m) => m.id === 'c')).not.toHaveProperty('locked');
  });

  it('merge and same see a lock change', () => {
    const a: BoardMeta[] = [{ id: 'main', name: 'Home', updated: 0 }, { id: 'x', name: 'X', updated: 5 }];
    const b: BoardMeta[] = [{ id: 'main', name: 'Home', updated: 0 }, { id: 'x', name: 'X', updated: 5, locked: true }];
    expect(sameIndex(a, b)).toBe(false);
    expect(mergeIndex(a, b)).toEqual(mergeIndex(b, a));
    const later = setLocked(a, 'x', true, 9);
    expect(mergeIndex(b, later).find((m) => m.id === 'x')).toEqual({ id: 'x', name: 'X', updated: 9, locked: true });
  });

  it('setLocked bumps only the board that changes', () => {
    const list: BoardMeta[] = [{ id: 'main', name: 'Home', updated: 0 }, { id: 'x', name: 'X', updated: 5, locked: true }];
    expect(setLocked(list, 'x', true, 9)).toEqual(list);
    const off = setLocked(list, 'x', false, 9);
    expect(off[1]).toEqual({ id: 'x', name: 'X', updated: 9 });
  });

  it('setGroupLocked locks a whole group', () => {
    const list: BoardMeta[] = [
      { id: 'main', name: 'Home', updated: 0 },
      { id: 'a', name: 'A', updated: 1, group: 'G', locked: true },
      { id: 'b', name: 'B', updated: 1, group: 'G' },
      { id: 'c', name: 'C', updated: 1 },
    ];
    expect(groupLocked(list.filter((m) => m.group === 'G'))).toBe(false);
    const on = setGroupLocked(list, 'G', true, 7);
    expect(on.map((m) => [m.id, m.updated, !!m.locked])).toEqual([
      ['main', 0, false],
      ['a', 1, true],
      ['b', 7, true],
      ['c', 1, false],
    ]);
    expect(groupLocked(on.filter((m) => m.group === 'G'))).toBe(true);
    const off = setGroupLocked(on, 'G', false, 8);
    expect(off.filter((m) => m.locked)).toEqual([]);
  });
});
