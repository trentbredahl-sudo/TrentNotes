import { describe, expect, it } from 'vitest';
import {
  boardFile,
  defaultIndex,
  liveBoards,
  mergeIndex,
  newBoardId,
  sameIndex,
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
