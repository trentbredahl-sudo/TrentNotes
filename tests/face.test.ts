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
    // Default text 4: padding is 0.9em a side (3.6) and 0.25em top and bottom (1).
    expect(one).toEqual({ w: 91, h: 14 }); // 80 + 7.2 + 2 = 89.2 and 5.2 + 2 + 4 = 11.2, up to 7s
    const three = fitSize(
      [{ text: 'a', check: false }, { text: 'b', check: true }, { text: 'c', check: false }],
      PAD_FACE,
      measure,
    );
    expect(three.h).toBe(28); // 3 lines x 5.2 + 6 = 21.6, up to 28
    const big = fitSize([{ text: 'abcdefghij', check: false }], { ...PORTAL_FACE, size: 20 }, (s) => s.length * 14);
    expect(big.w).toBe(182); // 140 + 36 + 2 = 178, up to 182
    expect(big.h).toBe(42); // 26 + 10 + 4 = 40, up to 42
    // A long wrapping line breaks at the width cap and grows taller instead.
    const long = fitSize([{ text: 'word '.repeat(30).trim(), check: false }], PAD_FACE, measure);
    expect(long.w).toBe(203); // the last whole word that fits under 210
    expect(long.h).toBeGreaterThan(14);
  });

  it('gives tiny text tiny margins', () => {
    const tiny = fitSize([{ text: 'ab', check: false }], { ...PORTAL_FACE, size: 1 }, (s) => s.length);
    expect(tiny).toEqual({ w: 14, h: 7 });
  });

  it('stores only fields that differ from defaults and deletes face when back to defaults', () => {
    const n = note();
    setFace(n, { shape: 'rect', halign: 'center', size: 20 });
    expect(n.face).toEqual({ shape: 'rect', halign: 'center', size: 20 });
    expect(faceOf(n)).toEqual({ shape: 'rect', halign: 'center', valign: 'middle', size: 20, wrap: 'clip' });

    setFace(n, { shape: 'round', halign: 'left', size: 4 });
    expect(n.face).toBeUndefined();
  });

  it('clamps font size to 1..48 and ignores buckets', () => {
    const n = note();
    setFace(n, { size: 99 });
    expect(n.face?.size).toBe(48);
    setFace(n, { size: 8 });
    expect(n.face?.size).toBe(8);
    setFace(n, { size: 0 });
    expect(n.face?.size).toBe(1);

    const b: Item = { id: 'b1', kind: 'bucket', title: 'Box', parent: null, x: 0, y: 0, w: 126, h: 84 };
    setFace(b, { shape: 'round' });
    expect(b.face).toBeUndefined();
  });
});
