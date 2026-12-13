import type { Board, Camera, Face, Id, Item, Line, Link, TrashEntry } from './types';
import { seedBoard } from './seed';

export const BOARD_KEY = 'tna.board.v1';
export const CAMERA_KEY = 'tna.camera';
export const UI_KEY = 'tna.ui';

export function emptyBoard(): Board {
  return { version: 2, items: {}, trash: [], links: [] };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateLines(raw: unknown): Line[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Line[] = [];
  for (const entry of raw) {
    if (!isObj(entry)) return null;
    if (typeof entry.text !== 'string' || typeof entry.check !== 'boolean' || typeof entry.done !== 'boolean') {
      return null;
    }
    out.push({ text: entry.text, check: entry.check, done: entry.done });
  }
  return out;
}

function sanitizeFace(raw: unknown): Partial<Face> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Partial<Face> = {};
  if (raw.shape === 'rect' || raw.shape === 'round') out.shape = raw.shape;
  if (raw.halign === 'left' || raw.halign === 'center' || raw.halign === 'right') out.halign = raw.halign;
  if (raw.valign === 'top' || raw.valign === 'middle' || raw.valign === 'bottom') out.valign = raw.valign;
  if (typeof raw.size === 'number' && Number.isFinite(raw.size)) {
    out.size = Math.min(48, Math.max(10, raw.size));
  }
  if (raw.wrap === 'clip' || raw.wrap === 'wrap') out.wrap = raw.wrap;
  return Object.keys(out).length > 0 ? out : undefined;
}

function validateItem(raw: unknown, expectedId?: string): Item | null {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  if (expectedId !== undefined && raw.id !== expectedId) return null;
  if (raw.kind !== 'note' && raw.kind !== 'bucket') return null;
  if (typeof raw.title !== 'string') return null;
  if (raw.parent !== null && typeof raw.parent !== 'string') return null;
  if (
    typeof raw.x !== 'number' || !Number.isFinite(raw.x) ||
    typeof raw.y !== 'number' || !Number.isFinite(raw.y) ||
    typeof raw.w !== 'number' || !Number.isFinite(raw.w) ||
    typeof raw.h !== 'number' || !Number.isFinite(raw.h)
  ) {
    return null;
  }
  const item: Item = {
    id: raw.id,
    kind: raw.kind,
    title: raw.title,
    parent: raw.parent,
    x: raw.x,
    y: raw.y,
    w: raw.w,
    h: raw.h,
  };
  if (item.kind === 'note') {
    if (raw.mode === 'portal' || raw.mode === 'pad') item.mode = raw.mode;
    const face = sanitizeFace(raw.face);
    if (face) item.face = face;
    if (raw.sized === true) item.sized = true;
  }
  if (raw.body !== undefined) {
    const lines = validateLines(raw.body);
    if (!lines) return null;
    if (item.kind === 'note') item.body = lines;
  }
  return item;
}

/** Pure validator: checks shape, finite numbers, matching ids, and repairs bad/looping parents. */
export function validateBoard(raw: unknown): Board | null {
  if (!isObj(raw)) return null;
  if (raw.version !== undefined && raw.version !== 1 && raw.version !== 2) return null;
  if (!isObj(raw.items)) return null;

  const items: Record<Id, Item> = {};
  for (const [key, val] of Object.entries(raw.items)) {
    const item = validateItem(val, key);
    if (!item) return null;
    items[key] = item;
  }

  // Repair missing or non-bucket parents.
  for (const item of Object.values(items)) {
    if (item.parent !== null) {
      const p = items[item.parent];
      if (!p || p.kind !== 'bucket' || item.parent === item.id) {
        item.parent = null;
      }
    }
  }

  // Repair parent loops.
  for (const item of Object.values(items)) {
    const seen = new Set<Id>([item.id]);
    let cur = item.parent;
    while (cur !== null) {
      if (seen.has(cur)) {
        item.parent = null;
        break;
      }
      seen.add(cur);
      cur = items[cur]?.parent ?? null;
    }
  }

  const trash: TrashEntry[] = [];
  if (raw.trash !== undefined) {
    if (!Array.isArray(raw.trash)) return null;
    for (const entry of raw.trash) {
      if (!isObj(entry)) return null;
      if (typeof entry.deletedAt !== 'number' || !Number.isFinite(entry.deletedAt)) return null;
      const item = validateItem(entry.item);
      if (!item) return null;
      trash.push({ item, deletedAt: entry.deletedAt });
    }
  }

  const noteIds = new Set<Id>();
  for (const item of Object.values(items)) {
    if (item.kind === 'note') noteIds.add(item.id);
  }
  for (const entry of trash) {
    if (entry.item.kind === 'note') noteIds.add(entry.item.id);
  }

  const links: Link[] = [];
  if (raw.links !== undefined) {
    if (!Array.isArray(raw.links)) return null;
    const seenPairs = new Set<string>();
    for (const entry of raw.links) {
      if (!isObj(entry)) continue;
      if (typeof entry.id !== 'string' || !entry.id) continue;
      if (typeof entry.a !== 'string' || typeof entry.b !== 'string') continue;
      if (entry.a === entry.b) continue;
      if (!noteIds.has(entry.a) || !noteIds.has(entry.b)) continue;
      const pairKey = entry.a < entry.b ? `${entry.a}\0${entry.b}` : `${entry.b}\0${entry.a}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      links.push({ id: entry.id, a: entry.a, b: entry.b });
    }
  }

  return { version: 2, items, trash, links };
}

export function loadBoard(): { board: Board; status: 'loaded' | 'seed' | 'corrupt' } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(BOARD_KEY);
  } catch {
    return { board: seedBoard(), status: 'seed' };
  }
  if (raw === null) return { board: seedBoard(), status: 'seed' };
  try {
    const parsed = JSON.parse(raw);
    const valid = validateBoard(parsed);
    if (valid) return { board: valid, status: 'loaded' };
  } catch {
    // Fall through to corrupt handling.
  }
  try {
    localStorage.setItem(`tna.board.corrupt.${Date.now()}`, raw);
  } catch {
    // Ignore backup failure if storage is full.
  }
  return { board: emptyBoard(), status: 'corrupt' };
}

export function saveBoard(board: Board): boolean {
  try {
    localStorage.setItem(BOARD_KEY, JSON.stringify(board));
    return true;
  } catch {
    return false;
  }
}

export function loadCamera(): Camera | null {
  try {
    const raw = localStorage.getItem(CAMERA_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (
      isObj(p) &&
      typeof p.x === 'number' && Number.isFinite(p.x) &&
      typeof p.y === 'number' && Number.isFinite(p.y) &&
      typeof p.zoom === 'number' && Number.isFinite(p.zoom) && p.zoom > 0
    ) {
      return { x: p.x, y: p.y, zoom: p.zoom };
    }
  } catch {
    // Ignore invalid camera.
  }
  return null;
}

export function saveCamera(camera: Camera): void {
  try {
    localStorage.setItem(CAMERA_KEY, JSON.stringify(camera));
  } catch {
    // Ignore camera save errors.
  }
}
