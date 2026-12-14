import { describe, expect, it } from 'vitest';
import type { Item } from '../src/board/types';
import { PAD_FACE, PORTAL_FACE, faceOf, fitSize, setFace } from '../src/board/face';

function note(mode?: 'portal' | 'pad'): Item {
  return { id: 'n1', kind: 'note', title: 'Hello', parent: null, x: 0, y: 0, w: 98, h: 42, mode };
}

describe('face', () => {
  it('returns portal defaults when mode is missing or portal, and pad defaults for pad', () => {
    expect(faceOf(note())).toEqual(PORTAL_FACE);
    expect(faceOf(note('portal'))).toEqual(PORTAL_FACE);
    expect(faceOf(note('pad'))).toEqual(PAD_FACE);
    expect(PAD_FACE).toMatchObject({ halign: 'center', valign: 'middle', wrap: 'wrap' });
  });

  it('fits notes to their text, font size and line count', () => {
    const measure = (s: string) => s.length * 8; // 8px per character
    const one = fitSize([{ text: 'abcdefghij', check: false }], PORTAL_FACE, measure);
    expect(one).toEqual({ w: 112, h: 42 }); // 80 + 28 padding + 2, up to 14s
    const three = fitSize(
      [{ text: 'a', check: false }, { text: 'b', check: true }, { text: 'c', check: false }],
      PAD_FACE,
      measure,
    );
    expect(three.h).toBe(84); // 3 lines x 19.5 + 12 = 70.5, up to 84
    const big = fitSize([{ text: 'abcdefghij', check: false }], { ...PORTAL_FACE, size: 30 }, (s) => s.length * 16);
    expect(big.w).toBe(196);
    expect(big.h).toBe(56);
    // A long wrapping line breaks at the width cap and grows taller instead.
    const long = fitSize([{ text: 'word '.repeat(30).trim(), check: false }], PAD_FACE, measure);
    expect(long.w).toBe(420);
    expect(long.h).toBeGreaterThan(42);
  });

  it('stores only fields that differ from defaults and deletes face when back to defaults', () => {
    const n = note();
    setFace(n, { shape: 'rect', halign: 'center', size: 20 });
    expect(n.face).toEqual({ shape: 'rect', halign: 'center', size: 20 });
    expect(faceOf(n)).toEqual({ shape: 'rect', halign: 'center', valign: 'middle', size: 20, wrap: 'clip' });

    setFace(n, { shape: 'round', halign: 'left', size: 15 });
    expect(n.face).toBeUndefined();
  });

  it('clamps font size to 1..48 and ignores buckets', () => {
    const n = note();
    setFace(n, { size: 99 });
    expect(n.face?.size).toBe(48);
    setFace(n, { size: 4 });
    expect(n.face?.size).toBe(4);
    setFace(n, { size: 0 });
    expect(n.face?.size).toBe(1);

    const b: Item = { id: 'b1', kind: 'bucket', title: 'Box', parent: null, x: 0, y: 0, w: 126, h: 84 };
    setFace(b, { shape: 'round' });
    expect(b.face).toBeUndefined();
  });
});
