import type { Board, Camera, Id, Item, Line, TrashEntry } from './types';
import { seedBoard } from './seed';

export const BOARD_KEY = 'tna.board.v1';
export const CAMERA_KEY = 'tna.camera';
export const UI_KEY = 'tna.ui';

export function emptyBoard(): Board {
  return { version: 1, items: {}, trash: [] };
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
  if (raw.version !== undefined && raw.version !== 1) return null;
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

  return { version: 1, items, trash };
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
