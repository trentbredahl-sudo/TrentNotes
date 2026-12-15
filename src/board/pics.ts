// Picture rules: validation, crop maths and which files a board uses. Pure: no DOM.
import type { Board, Pic } from './types';

export const PIC_TYPES = ['png', 'jpeg', 'webp', 'gif'] as const;
export const MAX_PIC_BYTES = 20 * 1024 * 1024;
/** A new picture's longer side, in world units. */
const NEW_PIC = 140;
const MIN_CROP = 8; // px of the original

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ID_RE = /^[a-f0-9]{16,64}$/;
const size = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1;

/** Keeps a crop inside the picture, in whole pixels. Null when it is the whole picture. */
export function cleanCrop(r: Rect, w: number, h: number): Rect | null {
  const minW = Math.min(MIN_CROP, w);
  const minH = Math.min(MIN_CROP, h);
  const x = Math.round(Math.min(Math.max(0, r.x), w - minW));
  const y = Math.round(Math.min(Math.max(0, r.y), h - minH));
  const cw = Math.round(Math.min(Math.max(minW, r.w), w - x));
  const ch = Math.round(Math.min(Math.max(minH, r.h), h - y));
  return x === 0 && y === 0 && cw === w && ch === h ? null : { x, y, w: cw, h: ch };
}

export function sanitizePic(raw: unknown): Pic | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID_RE.test(r.id)) return undefined;
  if (!PIC_TYPES.includes(r.type as Pic['type']) || !size(r.w) || !size(r.h)) return undefined;
  const pic: Pic = { id: r.id, type: r.type as Pic['type'], w: r.w, h: r.h };
  const c = r.crop as Record<string, unknown> | undefined;
  if (c && [c.x, c.y, c.w, c.h].every((v) => typeof v === 'number' && Number.isFinite(v))) {
    const crop = cleanCrop(c as unknown as Rect, r.w, r.h);
    if (crop) pic.crop = crop;
  }
  return pic;
}

/** The part of the original that is shown. */
export const shownPart = (p: Pic): Rect => p.crop ?? { x: 0, y: 0, w: p.w, h: p.h };

/** Width over height of what is shown. */
export const aspectOf = (p: Pic): number => {
  const s = shownPart(p);
  return s.w / s.h;
};

/** A new picture's size on the board: its own shape, longer side 140. */
export function newPicSize(p: Pic): { w: number; h: number } {
  const a = aspectOf(p);
  const w = a >= 1 ? NEW_PIC : NEW_PIC * a;
  return { w: Math.max(14, Math.round(w)), h: Math.max(7, Math.round(w / a)) };
}

/** Where the shown part and the whole picture sit in a box of w x h, so the part fits without stretching. */
export function placePic(p: Pic, w: number, h: number): { frame: Rect; img: Rect } {
  const s = shownPart(p);
  const k = Math.min(w / s.w, h / s.h);
  const frame = { x: (w - s.w * k) / 2, y: (h - s.h * k) / 2, w: s.w * k, h: s.h * k };
  return { frame, img: { x: -s.x * k, y: -s.y * k, w: p.w * k, h: p.h * k } };
}

export type CropHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

/** Drags a crop's corner, or the whole crop, by dx, dy in picture px. */
export function dragCrop(r: Rect, handle: CropHandle, dx: number, dy: number, w: number, h: number): Rect {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  if (handle === 'move') return { ...r, x: clamp(r.x + dx, 0, w - r.w), y: clamp(r.y + dy, 0, h - r.h) };
  let { x, y } = r;
  let right = r.x + r.w;
  let bottom = r.y + r.h;
  if (handle.includes('w')) x = clamp(x + dx, 0, right - MIN_CROP);
  else right = clamp(right + dx, x + MIN_CROP, w);
  if (handle.includes('n')) y = clamp(y + dy, 0, bottom - MIN_CROP);
  else bottom = clamp(bottom + dy, y + MIN_CROP, h);
  return { x, y, w: right - x, h: bottom - y };
}

/** The data repo file of a picture. */
export const picFile = (p: Pick<Pic, 'id' | 'type'>): string => `pictures/${p.id}.${p.type === 'jpeg' ? 'jpg' : p.type}`;

/** Every picture a board uses, its bin included. */
export function picsOf(board: Board): Pic[] {
  const out = new Map<string, Pic>();
  for (const i of [...Object.values(board.items), ...board.trash.map((t) => t.item)]) if (i.pic) out.set(i.pic.id, i.pic);
  return [...out.values()];
}
