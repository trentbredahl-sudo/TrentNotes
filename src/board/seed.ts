import type { Board } from './types';
import { starterLists } from './lists';

// Demo board shown on load. The notes are usage hints, not sample data.
export function seedBoard(): Board {
  const note = (id: string, title: string, x: number, y: number, w: number) => ({
    id,
    kind: 'note' as const,
    title,
    parent: null,
    x,
    y,
    w,
    h: 36,
  });
  const items = [
    note('n1', 'Drag me', -60, -60, 92),
    note('n2', 'One finger or middle drag to pan', 60, 10, 200),
    note('n3', 'Wheel or pinch to zoom', -140, 70, 190),
  ];
  const board: Board = { version: 3, items: {}, trash: [], links: [], lists: starterLists() };
  for (const i of items) board.items[i.id] = i;
  return board;
}
