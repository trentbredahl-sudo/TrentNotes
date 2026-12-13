import type { Board, Id, Link } from './types';

/** Adds a link between two distinct notes in items, or returns null if invalid or duplicate. */
export function addLink(board: Board, a: Id, b: Id, id: Id): Link | null {
  if (a === b) return null;
  const ia = board.items[a];
  const ib = board.items[b];
  if (!ia || !ib || ia.kind !== 'note' || ib.kind !== 'note') return null;
  for (const l of board.links) {
    if ((l.a === a && l.b === b) || (l.a === b && l.b === a)) return null;
  }
  const link: Link = { id, a, b };
  board.links.push(link);
  return link;
}

export function removeLink(board: Board, id: Id): void {
  const idx = board.links.findIndex((l) => l.id === id);
  if (idx !== -1) board.links.splice(idx, 1);
}

export function linksFor(board: Board, noteId: Id): Link[] {
  return board.links.filter((l) => l.a === noteId || l.b === noteId);
}

/** Links whose both endpoints are currently live notes in board.items. */
export function liveLinks(board: Board): Link[] {
  return board.links.filter((l) => {
    const a = board.items[l.a];
    const b = board.items[l.b];
    return a?.kind === 'note' && b?.kind === 'note';
  });
}

/** Drops links with an end that is in neither board.items nor board.trash. */
export function pruneLinks(board: Board): void {
  const noteIds = new Set<Id>();
  for (const it of Object.values(board.items)) {
    if (it.kind === 'note') noteIds.add(it.id);
  }
  for (const entry of board.trash) {
    if (entry.item.kind === 'note') noteIds.add(entry.item.id);
  }
  board.links = board.links.filter((l) => noteIds.has(l.a) && noteIds.has(l.b));
}
