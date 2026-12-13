import { describe, expect, it } from 'vitest';
import type { Item } from '../src/board/types';
import { PAD_FACE, PORTAL_FACE, faceOf, setFace } from '../src/board/face';

function note(mode?: 'portal' | 'pad'): Item {
  return { id: 'n1', kind: 'note', title: 'Hello', parent: null, x: 0, y: 0, w: 98, h: 42, mode };
}

describe('face', () => {
  it('returns portal defaults when mode is missing or portal, and pad defaults for pad', () => {
    expect(faceOf(note())).toEqual(PORTAL_FACE);
    expect(faceOf(note('portal'))).toEqual(PORTAL_FACE);
    expect(faceOf(note('pad'))).toEqual(PAD_FACE);
  });

  it('stores only fields that differ from defaults and deletes face when back to defaults', () => {
    const n = note();
    setFace(n, { shape: 'round', halign: 'center', size: 20 });
    expect(n.face).toEqual({ shape: 'round', halign: 'center', size: 20 });
    expect(faceOf(n)).toEqual({ shape: 'round', halign: 'center', valign: 'middle', size: 20, wrap: 'clip' });

    setFace(n, { shape: 'rect', halign: 'left', size: 15 });
    expect(n.face).toBeUndefined();
  });

  it('clamps font size to 10..48 and ignores buckets', () => {
    const n = note();
    setFace(n, { size: 99 });
    expect(n.face?.size).toBe(48);
    setFace(n, { size: 4 });
    expect(n.face?.size).toBe(10);

    const b: Item = { id: 'b1', kind: 'bucket', title: 'Box', parent: null, x: 0, y: 0, w: 126, h: 84 };
    setFace(b, { shape: 'round' });
    expect(b.face).toBeUndefined();
  });
});
