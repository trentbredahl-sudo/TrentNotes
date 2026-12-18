import type { Block, Board, Camera, Col, Face, Id, Item, Link, OptionList, TrashEntry } from './types';
import { starterLists } from './lists';
import { seedBoard } from './seed';
import { isTint } from './tints';
import { MAX_SIZE, MIN_SIZE } from './face';
import { isPriority } from './priority';
import { sanitizeAsks } from './asks';
import { sanitizeRequest } from './requests';
import { sanitizePic } from './pics';
import { defaultIndex, MAIN_ID, validateIndex, type BoardMeta } from './boards';

export const BOARD_KEY = 'tna.board.v1';
export const CAMERA_KEY = 'tna.camera';
export const UI_KEY = 'tna.ui';
export const INDEX_KEY = 'tna.boards';
export const OPEN_KEY = 'tna.boards.open';

/** Storage keys per board. The first board keeps the original keys so old data still loads. */
function boardKey(id: string): string {
  return id === MAIN_ID ? BOARD_KEY : `tna.board.${id}`;
}

function cameraKey(id: string): string {
  return id === MAIN_ID ? CAMERA_KEY : `tna.camera.${id}`;
}

export function loadIndex(): BoardMeta[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    if (raw) return validateIndex(JSON.parse(raw)) ?? defaultIndex();
  } catch {
    // Fall back to the single first board.
  }
  return defaultIndex();
}

export function saveIndex(list: BoardMeta[]): void {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(list));
  } catch {
    // Ignore: the list is rebuilt from GitHub on the next sync.
  }
}

export function loadOpenId(): string {
  try {
    return localStorage.getItem(OPEN_KEY) || MAIN_ID;
  } catch {
    return MAIN_ID;
  }
}

export function saveOpenId(id: string): void {
  try {
    localStorage.setItem(OPEN_KEY, id);
  } catch {
    // Ignore.
  }
}

/** A stored board, or null when this device has none for that id (or it cannot be read). */
export function readStoredBoard(id: string): Board | null {
  try {
    const raw = localStorage.getItem(boardKey(id));
    return raw === null ? null : validateBoard(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function emptyBoard(): Board {
  return { version: 3, items: {}, trash: [], links: [], lists: starterLists() };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function migrateBody(raw: unknown): Block[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Block[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isObj(entry)) continue;
    if (typeof entry.text !== 'string' || typeof entry.check !== 'boolean' || typeof entry.done !== 'boolean') {
      continue;
    }
    const id = `m${i}`;
    if (entry.check) {
      out.push({ id, type: 'check', text: entry.text, done: entry.done });
    } else {
      out.push({ id, type: 'text', text: entry.text });
    }
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeDoc(raw: unknown): Block[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Block[] = [];
  const usedIds = new Set<string>();
  let fallbackCounter = 0;
  for (const entry of raw) {
    if (!isObj(entry)) continue;
    if (typeof entry.id !== 'string' || !entry.id) continue;
    let id = entry.id;
    while (usedIds.has(id)) id = `${entry.id}_${++fallbackCounter}`;
    const type = entry.type;
    if (type === 'text' || type === 'h1' || type === 'h2' || type === 'h3' || type === 'bullet') {
      if (typeof entry.text !== 'string') continue;
      usedIds.add(id);
      out.push({ id, type, text: entry.text });
    } else if (type === 'check') {
      if (typeof entry.text !== 'string' || typeof entry.done !== 'boolean') continue;
      usedIds.add(id);
      out.push({ id, type: 'check', text: entry.text, done: entry.done });
    } else if (type === 'select') {
      if (typeof entry.text !== 'string' || typeof entry.list !== 'string' || typeof entry.value !== 'string') {
        continue;
      }
      usedIds.add(id);
      out.push({ id, type: 'select', text: entry.text, list: entry.list, value: entry.value });
    } else if (type === 'table') {
      if (!Array.isArray(entry.cols) || !Array.isArray(entry.rows)) continue;
      const cols: Col[] = [];
      for (const c of entry.cols) {
        if (!isObj(c) || typeof c.name !== 'string') continue;
        const col: Col = { name: c.name };
        if (typeof c.list === 'string' && c.list) col.list = c.list;
        cols.push(col);
      }
      if (cols.length === 0) continue;
      const rows: string[][] = [];
      for (const r of entry.rows) {
        if (!Array.isArray(r)) continue;
        const row: string[] = [];
        for (let ci = 0; ci < cols.length; ci++) {
          row.push(typeof r[ci] === 'string' ? r[ci] : '');
        }
        rows.push(row);
      }
      if (rows.length === 0) rows.push(cols.map(() => ''));
      usedIds.add(id);
      out.push({ id, type: 'table', cols, rows });
    }
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeFace(raw: unknown): Partial<Face> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Partial<Face> = {};
  if (raw.shape === 'rect' || raw.shape === 'round') out.shape = raw.shape;
  if (raw.halign === 'left' || raw.halign === 'center' || raw.halign === 'right') out.halign = raw.halign;
  if (raw.valign === 'top' || raw.valign === 'middle' || raw.valign === 'bottom') out.valign = raw.valign;
  if (typeof raw.size === 'number' && Number.isFinite(raw.size)) {
    out.size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, raw.size));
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
  if (isTint(raw.color)) item.color = raw.color;
  if (raw.clear === true) item.clear = true;
  if (raw.locked === true) item.locked = true;
  if (item.kind === 'note') {
    if (raw.mode === 'portal' || raw.mode === 'pad') item.mode = raw.mode;
    if (raw.flow === true) item.flow = true;
    if (isPriority(raw.priority)) item.priority = raw.priority;
    const asks = sanitizeAsks(raw.asks);
    if (asks) item.asks = asks;
    const request = sanitizeRequest(raw.request);
    if (request) item.request = request;
    const pic = sanitizePic(raw.pic);
    if (pic) item.pic = pic;
    const face = sanitizeFace(raw.face);
    if (face) item.face = face;
    if (raw.sized === true) item.sized = true;
    if (raw.doc !== undefined) {
      const doc = sanitizeDoc(raw.doc);
      if (doc) item.doc = doc;
    } else if (raw.body !== undefined) {
      const migrated = migrateBody(raw.body);
      if (migrated) item.doc = migrated;
    }
  }
  return item;
}

/** Pure validator: checks shape, finite numbers, matching ids, upgrades to v3, and repairs bad/looping parents. */
export function validateBoard(raw: unknown): Board | null {
  if (!isObj(raw)) return null;
  if (raw.version !== undefined && raw.version !== 1 && raw.version !== 2 && raw.version !== 3) {
    return null;
  }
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

  const kinds = new Map<Id, Item['kind']>();
  for (const item of Object.values(items)) kinds.set(item.id, item.kind);
  for (const entry of trash) kinds.set(entry.item.id, entry.item.kind);

  const links: Link[] = [];
  if (raw.links !== undefined) {
    if (!Array.isArray(raw.links)) return null;
    const seenPairs = new Set<string>();
    for (const entry of raw.links) {
      if (!isObj(entry)) continue;
      if (typeof entry.id !== 'string' || !entry.id) continue;
      if (typeof entry.a !== 'string' || typeof entry.b !== 'string') continue;
      if (entry.a === entry.b) continue;
      // Strings join two notes; flow arrows join two buckets.
      const flow = entry.flow === true;
      const want = flow ? 'bucket' : 'note';
      if (kinds.get(entry.a) !== want || kinds.get(entry.b) !== want) continue;
      const pairKey = flow
        ? `flow\0${entry.a}\0${entry.b}`
        : entry.a < entry.b
          ? `${entry.a}\0${entry.b}`
          : `${entry.b}\0${entry.a}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      links.push(flow ? { id: entry.id, a: entry.a, b: entry.b, flow: true } : { id: entry.id, a: entry.a, b: entry.b });
    }
  }

  let lists: OptionList[];
  if (raw.lists === undefined) {
    lists = starterLists();
  } else {
    if (!Array.isArray(raw.lists)) return null;
    lists = [];
    const seenListIds = new Set<string>();
    for (const entry of raw.lists) {
      if (!isObj(entry)) continue;
      if (typeof entry.id !== 'string' || !entry.id || seenListIds.has(entry.id)) continue;
      if (typeof entry.name !== 'string') continue;
      if (!Array.isArray(entry.options)) continue;
      const options = entry.options.filter((o): o is string => typeof o === 'string');
      seenListIds.add(entry.id);
      lists.push({ id: entry.id, name: entry.name, options });
    }
  }

  return { version: 3, items, trash, links, lists };
}

export function loadBoard(id: string = MAIN_ID): { board: Board; status: 'loaded' | 'seed' | 'corrupt' } {
  // Only the first board starts with the hint notes; a new board starts empty.
  const fresh = () => (id === MAIN_ID ? seedBoard() : emptyBoard());
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(boardKey(id));
  } catch {
    return { board: fresh(), status: 'seed' };
  }
  if (raw === null) return { board: fresh(), status: 'seed' };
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

export function saveBoard(board: Board, id: string = MAIN_ID): boolean {
  try {
    localStorage.setItem(boardKey(id), JSON.stringify(board));
    return true;
  } catch {
    return false;
  }
}

export function loadCamera(id: string = MAIN_ID): Camera | null {
  try {
    const raw = localStorage.getItem(cameraKey(id));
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

export function saveCamera(camera: Camera, id: string = MAIN_ID): void {
  try {
    localStorage.setItem(cameraKey(id), JSON.stringify(camera));
  } catch {
    // Ignore camera save errors.
  }
}
