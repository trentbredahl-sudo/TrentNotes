// The list of boards. Each board is its own JSON file; this list says which exist and what they are called.
// Two devices merge their lists without ever asking: per board, the entry changed last wins.

export interface BoardMeta {
  id: string;
  name: string;
  /** When the name or deleted state last changed (ms). 0 for the built-in first board. */
  updated: number;
  /** Set while the board sits in the board bin. */
  deletedAt?: number;
  /** Place in the owner's own order. Boards without one come after, by name. */
  order?: number;
  /** The group (nest) it sits in, by name. A group exists while a board is in it. */
  group?: string;
  /** On the back burner: agents and git sweeps skip this project. Only `true` is stored. */
  locked?: true;
}

export const MAIN_ID = 'main';

export function defaultIndex(): BoardMeta[] {
  return [{ id: MAIN_ID, name: 'My board', updated: 0 }];
}

export const GROUP_MAX = 60;

const ID_RE = /^[a-z0-9-]{1,40}$/;

/** Reads a board list from storage or GitHub. Always includes the first board. */
export function validateIndex(raw: unknown): BoardMeta[] | null {
  const list = Array.isArray(raw) ? raw : (raw as { boards?: unknown } | null)?.boards;
  if (!Array.isArray(list)) return null;
  const out: BoardMeta[] = [];
  const seen = new Set<string>();
  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    if (typeof r.id !== 'string' || !ID_RE.test(r.id) || seen.has(r.id)) continue;
    if (typeof r.name !== 'string') continue;
    const updated = typeof r.updated === 'number' && Number.isFinite(r.updated) ? r.updated : 0;
    const meta: BoardMeta = { id: r.id, name: r.name.trim() || 'Untitled board', updated };
    if (typeof r.deletedAt === 'number' && Number.isFinite(r.deletedAt)) meta.deletedAt = r.deletedAt;
    if (r.id !== MAIN_ID) {
      if (typeof r.order === 'number' && Number.isFinite(r.order)) meta.order = r.order;
      const group = typeof r.group === 'string' ? r.group.trim().slice(0, GROUP_MAX) : '';
      if (group) meta.group = group;
    }
    if (r.locked === true) meta.locked = true;
    seen.add(r.id);
    out.push(meta);
  }
  if (!seen.has(MAIN_ID)) out.unshift(defaultIndex()[0]);
  return sortIndex(out);
}

/** The first board first, then the owner's order, then by name. */
export function sortIndex(list: BoardMeta[]): BoardMeta[] {
  return [...list].sort((a, b) => {
    if (a.id === MAIN_ID) return -1;
    if (b.id === MAIN_ID) return 1;
    const oa = a.order ?? Infinity;
    const ob = b.order ?? Infinity;
    if (oa !== ob) return oa < ob ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id);
  });
}

/** One spelling per entry, so the order its fields were set in never looks like a change. */
const spell = (m: BoardMeta) => JSON.stringify([m.id, m.name, m.updated, m.deletedAt ?? null, m.order ?? null, m.group ?? null, m.locked ?? null]);

function newer(a: BoardMeta, b: BoardMeta): BoardMeta {
  if (a.updated !== b.updated) return a.updated > b.updated ? a : b;
  // Same time: pick one the same way on every device.
  return spell(a) >= spell(b) ? a : b;
}

export function mergeIndex(a: BoardMeta[], b: BoardMeta[]): BoardMeta[] {
  const byId = new Map<string, BoardMeta>();
  for (const m of [...a, ...b]) {
    const have = byId.get(m.id);
    byId.set(m.id, have ? newer(have, m) : m);
  }
  return sortIndex([...byId.values()]);
}

export function sameIndex(a: BoardMeta[], b: BoardMeta[]): boolean {
  return sortIndex(a).map(spell).join() === sortIndex(b).map(spell).join();
}

export function liveBoards(list: BoardMeta[]): BoardMeta[] {
  return list.filter((m) => m.deletedAt === undefined);
}

/** The board list as shown: the first board, then single boards and groups in order. */
export type ListEntry = { kind: 'board'; board: BoardMeta } | { kind: 'group'; name: string; boards: BoardMeta[] };

/** A group sits where its first board sits; its boards stay together. */
export function listEntries(list: BoardMeta[]): ListEntry[] {
  const out: ListEntry[] = [];
  const groups = new Map<string, BoardMeta[]>();
  for (const board of sortIndex(liveBoards(list))) {
    if (!board.group) {
      out.push({ kind: 'board', board });
      continue;
    }
    const have = groups.get(board.group);
    if (have) {
      have.push(board);
      continue;
    }
    const boards = [board];
    groups.set(board.group, boards);
    out.push({ kind: 'group', name: board.group, boards });
  }
  return out;
}

/** What is being dragged, and what it is dropped next to. */
export type ListRef = { board: string } | { group: string };
export type DropSpot =
  | { at: ListRef; side: 'before' | 'after' }
  | { into: string } // first in a group
  | { end: true };

/** Writes the order and groups back. Only boards whose place changed get a new time. */
function saveEntries(list: BoardMeta[], entries: ListEntry[], now: number): BoardMeta[] {
  const place = new Map<string, { order: number; group?: string }>();
  let n = 0;
  for (const e of entries) {
    if (e.kind === 'board') place.set(e.board.id, { order: n++ });
    else for (const b of e.boards) place.set(b.id, { order: n++, group: e.name });
  }
  return sortIndex(
    list.map((m) => {
      const p = place.get(m.id);
      if (!p || m.id === MAIN_ID || (m.order === p.order && m.group === p.group)) return m;
      const next: BoardMeta = { ...m, order: p.order, updated: now };
      if (p.group) next.group = p.group;
      else delete next.group;
      return next;
    }),
  );
}

const isRef = (e: ListEntry, r: ListRef) =>
  e.kind === 'board' ? 'board' in r && e.board.id === r.board : 'group' in r && e.name === r.group;

/**
 * Moves a board or a whole group. A board dropped next to a board in a group joins that group.
 * A group dropped inside another group lands beside it: groups do not nest in groups.
 * The first board never moves and nothing goes above it.
 */
export function moveInList(list: BoardMeta[], what: ListRef, spot: DropSpot, now = Date.now()): BoardMeta[] {
  if ('board' in what && what.board === MAIN_ID) return list;
  if ('at' in spot && JSON.stringify(spot.at) === JSON.stringify(what)) return list;
  const entries = listEntries(list);

  // Take it out.
  let moved: ListEntry | null = null;
  for (const e of entries) {
    if (isRef(e, what)) moved = e;
    else if (e.kind === 'group' && 'board' in what) {
      const i = e.boards.findIndex((b) => b.id === what.board);
      if (i !== -1) moved = { kind: 'board', board: e.boards.splice(i, 1)[0] };
    }
  }
  if (!moved) return list;
  const item = moved;
  const rest = entries.filter((e) => e !== item);
  const done = () => saveEntries(list, rest.filter((e) => e.kind === 'board' || e.boards.length > 0), now);

  if ('end' in spot) {
    rest.push(item);
    return done();
  }
  if ('into' in spot) {
    const g = rest.find((e) => e.kind === 'group' && e.name === spot.into);
    if (!g || g.kind !== 'group' || item.kind !== 'board') return list;
    g.boards.unshift(item.board);
    return done();
  }
  const { at, side } = spot;
  let i = rest.findIndex((e) => isRef(e, at));
  if (i === -1 && 'board' in at) {
    // Next to a board inside a group.
    i = rest.findIndex((e) => e.kind === 'group' && e.boards.some((b) => b.id === at.board));
    const g = rest[i];
    if (g?.kind === 'group' && item.kind === 'board') {
      const k = g.boards.findIndex((b) => b.id === at.board);
      g.boards.splice(side === 'after' ? k + 1 : k, 0, item.board);
      return done();
    }
  }
  if (i === -1) return list;
  // Nothing goes above the first board.
  const first = 'board' in at && at.board === MAIN_ID;
  rest.splice(side === 'after' || first ? i + 1 : i, 0, item);
  return done();
}

/** Puts a board in a group by name (made if it is new), or takes it out with ''. */
export function setGroup(list: BoardMeta[], id: string, name: string, now = Date.now()): BoardMeta[] {
  const group = name.trim().slice(0, GROUP_MAX);
  const board = list.find((m) => m.id === id);
  if (!board || id === MAIN_ID || (board.group ?? '') === group) return list;
  const entries = listEntries(list);
  const g = entries.find((e) => e.kind === 'group' && e.name === group);
  if (g?.kind === 'group') {
    const last = g.boards[g.boards.length - 1];
    return moveInList(list, { board: id }, { at: { board: last.id }, side: 'after' }, now);
  }
  if (!group && board.group) {
    return moveInList(list, { board: id }, { at: { group: board.group }, side: 'after' }, now);
  }
  // A new group starts where the board is.
  return saveEntries(
    list,
    entries.map((e): ListEntry => (e.kind === 'board' && e.board.id === id ? { kind: 'group', name: group, boards: [e.board] } : e)).flatMap((e): ListEntry[] => {
      if (e.kind !== 'group' || e.name === group || !e.boards.some((b) => b.id === id)) return [e];
      const left = e.boards.filter((b) => b.id !== id);
      const made: ListEntry = { kind: 'group', name: group, boards: [board] };
      return left.length ? [{ ...e, boards: left }, made] : [made];
    }),
    now,
  );
}

/** Renames a group; a name already in use joins the two. */
export function renameGroup(list: BoardMeta[], from: string, to: string, now = Date.now()): BoardMeta[] {
  const name = to.trim().slice(0, GROUP_MAX);
  if (!name || name === from) return list;
  return sortIndex(list.map((m) => (m.group === from && m.deletedAt === undefined ? { ...m, group: name, updated: now } : m)));
}

function withLock(m: BoardMeta, on: boolean, now: number): BoardMeta {
  if (!!m.locked === on) return m;
  const next: BoardMeta = { ...m, updated: now };
  if (on) next.locked = true;
  else delete next.locked;
  return next;
}

/** Locks or unlocks one board. Only a board that changes gets a new time. */
export function setLocked(list: BoardMeta[], id: string, on: boolean, now = Date.now()): BoardMeta[] {
  return list.map((m) => (m.id === id ? withLock(m, on, now) : m));
}

/** Locks or unlocks every live board in a group. */
export function setGroupLocked(list: BoardMeta[], group: string, on: boolean, now = Date.now()): BoardMeta[] {
  return list.map((m) => (m.group === group && m.deletedAt === undefined ? withLock(m, on, now) : m));
}

/** A group shows as locked when all its boards are. */
export function groupLocked(boards: BoardMeta[]): boolean {
  return boards.length > 0 && boards.every((b) => b.locked);
}

/** One step up or down the list as shown, for the keyboard: into, through and out of groups. */
export function stepInList(list: BoardMeta[], what: ListRef, dir: -1 | 1, now = Date.now()): BoardMeta[] {
  const entries = listEntries(list);
  const i = entries.findIndex((e) => isRef(e, what));
  if (i !== -1) {
    const next = entries[i + dir];
    if (!next || (next.kind === 'board' && next.board.id === MAIN_ID)) return list;
    if (next.kind === 'group' && 'board' in what) {
      return dir === 1
        ? moveInList(list, what, { into: next.name }, now)
        : moveInList(list, what, { at: { board: next.boards[next.boards.length - 1].id }, side: 'after' }, now);
    }
    const at: ListRef = next.kind === 'group' ? { group: next.name } : { board: next.board.id };
    return moveInList(list, what, { at, side: dir === 1 ? 'after' : 'before' }, now);
  }
  if (!('board' in what)) return list;
  const g = entries.find((e) => e.kind === 'group' && e.boards.some((b) => b.id === what.board));
  if (g?.kind !== 'group') return list;
  const next = g.boards[g.boards.findIndex((b) => b.id === what.board) + dir];
  const side = dir === 1 ? 'after' : 'before';
  return moveInList(list, what, next ? { at: { board: next.id }, side } : { at: { group: g.name }, side }, now);
}

/** The data repo file for a board. The first board keeps the original name. */
export function boardFile(id: string): string {
  return id === MAIN_ID ? 'board.json' : `boards/${id}.json`;
}

export function stateFile(id: string): string {
  return id === MAIN_ID ? 'state.md' : `boards/${id}.md`;
}

export function newBoardId(name: string, taken: BoardMeta[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'board';
  const ids = new Set(taken.map((m) => m.id));
  if (base !== MAIN_ID && !ids.has(base)) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!ids.has(id)) return id;
  }
}
