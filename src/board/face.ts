import type { Face, Item } from './types';

export const PORTAL_FACE: Face = { shape: 'round', halign: 'left', valign: 'middle', size: 15, wrap: 'clip' };
export const PAD_FACE: Face = { shape: 'round', halign: 'left', valign: 'top', size: 15, wrap: 'wrap' };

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
    size: f.size !== undefined ? Math.min(48, Math.max(10, f.size)) : def.size,
    wrap: f.wrap ?? def.wrap,
  };
}

export function setFace(item: Item, patch: Partial<Face>): void {
  if (item.kind !== 'note') return;
  const def = defaultFace(item);
  const next: Face = { ...faceOf(item), ...patch };
  next.size = Math.min(48, Math.max(10, next.size));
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
