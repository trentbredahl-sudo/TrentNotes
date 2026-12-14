// The list of boards. Each board is its own JSON file; this list says which exist and what they are called.
// Two devices merge their lists without ever asking: per board, the entry changed last wins.

export interface BoardMeta {
  id: string;
  name: string;
  /** When the name or deleted state last changed (ms). 0 for the built-in first board. */
  updated: number;
  /** Set while the board sits in the board bin. */
  deletedAt?: number;
}

export const MAIN_ID = 'main';

export function defaultIndex(): BoardMeta[] {
  return [{ id: MAIN_ID, name: 'My board', updated: 0 }];
}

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
    seen.add(r.id);
    out.push(meta);
  }
  if (!seen.has(MAIN_ID)) out.unshift(defaultIndex()[0]);
  return sortIndex(out);
}

/** The first board first, then by name. */
export function sortIndex(list: BoardMeta[]): BoardMeta[] {
  return [...list].sort((a, b) => {
    if (a.id === MAIN_ID) return -1;
    if (b.id === MAIN_ID) return 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id);
  });
}

function newer(a: BoardMeta, b: BoardMeta): BoardMeta {
  if (a.updated !== b.updated) return a.updated > b.updated ? a : b;
  // Same time: pick one the same way on every device.
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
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
  return JSON.stringify(sortIndex(a)) === JSON.stringify(sortIndex(b));
}

export function liveBoards(list: BoardMeta[]): BoardMeta[] {
  return list.filter((m) => m.deletedAt === undefined);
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
