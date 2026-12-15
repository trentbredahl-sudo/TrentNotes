import type { Face, Item } from './types';

/** Font size limits for a note's text, in px. */
export const MIN_SIZE = 1;
export const MAX_SIZE = 48;

/** New notes start with small text; zoom in to read. Earlier defaults were 15, then 8. */
export const DEFAULT_SIZE = 4;

export const PORTAL_FACE: Face = { shape: 'round', halign: 'left', valign: 'middle', size: DEFAULT_SIZE, wrap: 'clip' };
export const PAD_FACE: Face = { shape: 'round', halign: 'center', valign: 'middle', size: DEFAULT_SIZE, wrap: 'wrap' };

export function defaultFace(item: Item): Face {
  return item.mode === 'pad' ? PAD_FACE : PORTAL_FACE;
}

export function faceOf(item: Item): Face {
  const def = defaultFace(item);
  const f = item.face;
  if (!f) return { ...def };
  return {
    shape: f.shape ?? def.shape,
    halign: f.halign ?? def.halign,
    valign: f.valign ?? def.valign,
    size: f.size !== undefined ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, f.size)) : def.size,
    wrap: f.wrap ?? def.wrap,
  };
}

const LINE_HEIGHT = 1.3; // matches .face-text
// Padding scales with the text, matching .face padding (0.9em by 0.25em), so tiny text gets tiny margins.
const PAD_X_EM = 0.9;
const PAD_Y_EM = 0.25;
const MAX_W = 210; // a fitted note never grows wider than this
const MIN_W = 14;
const MIN_H = 7; // small text can make a short note

/**
 * The size a note needs to show all its text at its font size: widest line wide, every line tall.
 * Wrapping notes break long lines at MAX_W. `measure` gives a string's width in px at that font size.
 */
export function fitSize(
  lines: { text: string; check: boolean }[],
  face: Face,
  measure: (s: string) => number,
  grid = 7,
): { w: number; h: number } {
  const up = (v: number) => Math.ceil(v / grid) * grid;
  const PAD_X = face.size * PAD_X_EM;
  const PAD_Y = face.size * PAD_Y_EM;
  const maxText = MAX_W - 2 * PAD_X;
  const box = face.size * 1.3; // checkbox plus its gap, 0.9em + 0.4em
  let widest = 0;
  let rows = 0;
  for (const line of lines) {
    const prefix = line.check ? box : 0;
    const full = measure(line.text) + prefix;
    if (face.wrap === 'clip' || full <= maxText) {
      widest = Math.max(widest, full);
      rows++;
      continue;
    }
    // Greedy word wrap, the way the browser does it.
    let row = '';
    let rowStart = prefix;
    for (const word of line.text.split(/(\s+)/)) {
      const next = row + word;
      if (row.trim() && rowStart + measure(next.trimEnd()) > maxText) {
        widest = Math.max(widest, rowStart + measure(row.trimEnd()));
        rows++;
        row = word.trimStart();
        rowStart = 0;
      } else {
        row = next;
      }
    }
    widest = Math.max(widest, Math.min(maxText, rowStart + measure(row.trimEnd())));
    rows++;
  }
  const w = Math.min(MAX_W, Math.max(MIN_W, up(Math.min(widest, maxText) + 2 * PAD_X + 2)));
  const h = Math.max(MIN_H, up(Math.max(1, rows) * face.size * LINE_HEIGHT + 2 * PAD_Y + 4));
  return { w, h };
}

export function setFace(item: Item, patch: Partial<Face>): void {
  if (item.kind !== 'note') return;
  const def = defaultFace(item);
  const next: Face = { ...faceOf(item), ...patch };
  next.size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, next.size));
  const diff: Partial<Face> = {};
  if (next.shape !== def.shape) diff.shape = next.shape;
  if (next.halign !== def.halign) diff.halign = next.halign;
  if (next.valign !== def.valign) diff.valign = next.valign;
  if (next.size !== def.size) diff.size = next.size;
  if (next.wrap !== def.wrap) diff.wrap = next.wrap;
  if (Object.keys(diff).length > 0) {
    item.face = diff;
  } else {
    delete item.face;
  }
}
