import type { Board, Id, Item, Link } from './types';

/** A link is either a string between two notes, or a flow arrow from one bucket to another. */
function fits(a: Item | undefined, b: Item | undefined, flow: boolean): boolean {
  if (!a || !b) return false;
  return flow ? a.kind === 'bucket' && b.kind === 'bucket' : a.kind === 'note' && b.kind === 'note';
}

/**
 * Adds a string between two distinct notes, or a flow arrow from bucket a to bucket b.
 * Returns null if invalid or a duplicate (a string in either direction, an arrow in the same one).
 */
export function addLink(board: Board, a: Id, b: Id, id: Id): Link | null {
  if (a === b) return null;
  const ia = board.items[a];
  const ib = board.items[b];
  const flow = ia?.kind === 'bucket';
  if (!fits(ia, ib, flow)) return null;
  for (const l of board.links) {
    // Strings have no direction. Flow arrows do, so a flow can loop back from b to a.
    if (l.a === a && l.b === b) return null;
    if (!flow && l.a === b && l.b === a) return null;
  }
  const link: Link = flow ? { id, a, b, flow: true } : { id, a, b };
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

/** Links whose both endpoints are live items of the right kind. */
export function liveLinks(board: Board): Link[] {
  return board.links.filter((l) => fits(board.items[l.a], board.items[l.b], Boolean(l.flow)));
}

/** Drops links with an end that is in neither board.items nor board.trash, or of the wrong kind. */
export function pruneLinks(board: Board): void {
  const kinds = new Map<Id, Item['kind']>();
  for (const it of Object.values(board.items)) kinds.set(it.id, it.kind);
  for (const entry of board.trash) kinds.set(entry.item.id, entry.item.kind);
  const want = (l: Link) => (l.flow ? 'bucket' : 'note');
  board.links = board.links.filter((l) => kinds.get(l.a) === want(l) && kinds.get(l.b) === want(l));
}

/**
 * Where a flow card in `bucketId` goes next: along the first flow arrow drawn out of that bucket.
 * Returns null when the bucket has no arrow out.
 */
export function nextInFlow(board: Board, bucketId: Id | null): Id | null {
  if (!bucketId) return null;
  for (const l of liveLinks(board)) {
    if (l.flow && l.a === bucketId) return l.b;
  }
  return null;
}
