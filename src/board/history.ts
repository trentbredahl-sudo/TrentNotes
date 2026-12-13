import type { Board } from './types';

const MAX_STACK = 100;
const COALESCE_MS = 1500;

export interface History {
  push(board: Board, tag?: string, now?: number): void;
  undo(current: Board): Board | null;
  redo(current: Board): Board | null;
  canUndo(): boolean;
  canRedo(): boolean;
  clear(): void;
}

export function createHistory(): History {
  const past: string[] = [];
  const future: string[] = [];
  let lastTag: string | undefined;
  let lastTime = 0;

  return {
    push(board, tag, now = Date.now()) {
      if (tag !== undefined && tag === lastTag && now - lastTime < COALESCE_MS) {
        return;
      }
      past.push(JSON.stringify(board));
      if (past.length > MAX_STACK) past.shift();
      future.length = 0;
      lastTag = tag;
      lastTime = now;
    },
    undo(current) {
      if (!past.length) return null;
      future.push(JSON.stringify(current));
      lastTag = undefined;
      lastTime = 0;
      return JSON.parse(past.pop()!) as Board;
    },
    redo(current) {
      if (!future.length) return null;
      past.push(JSON.stringify(current));
      if (past.length > MAX_STACK) past.shift();
      lastTag = undefined;
      lastTime = 0;
      return JSON.parse(future.pop()!) as Board;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    clear() {
      past.length = 0;
      future.length = 0;
      lastTag = undefined;
      lastTime = 0;
    },
  };
}
