import { describe, expect, it } from 'vitest';
import type { Pic } from '../src/board/types';
import { aspectOf, cleanCrop, dragCrop, newPicSize, picFile, picsOf, placePic, sanitizePic } from '../src/board/pics';
import { decodeBytes, encodeBytes } from '../src/board/sync';
import { emptyBoard, validateBoard } from '../src/board/storage';

const pic: Pic = { id: 'ab'.repeat(20), type: 'png', w: 400, h: 200 };

describe('pictures', () => {
  it('checks saved pictures: names cannot leave the folder, crops stay inside', () => {
    expect(sanitizePic(pic)).toEqual(pic);
    expect(sanitizePic({ ...pic, id: '../../board' })).toBeUndefined();
    expect(sanitizePic({ ...pic, type: 'svg+xml' })).toBeUndefined();
    expect(sanitizePic({ ...pic, w: 0 })).toBeUndefined();
    expect(sanitizePic({ ...pic, crop: { x: 300, y: -5, w: 999, h: 50 } })?.crop).toEqual({ x: 300, y: 0, w: 100, h: 50 });
    expect(picFile({ id: 'ff', type: 'jpeg' })).toBe('pictures/ff.jpg');
  });

  it('a crop of the whole picture is no crop', () => {
    expect(cleanCrop({ x: 0, y: 0, w: 400, h: 200 }, 400, 200)).toBeNull();
  });

  it('keeps the shape, cropped or not', () => {
    expect(newPicSize(pic)).toEqual({ w: 140, h: 70 });
    expect(newPicSize({ ...pic, w: 200, h: 400 })).toEqual({ w: 70, h: 140 });
    expect(aspectOf({ ...pic, crop: { x: 0, y: 0, w: 100, h: 200 } })).toBe(0.5);
  });

  it('fits the shown part in a box and puts the rest outside the frame', () => {
    const { frame, img } = placePic({ ...pic, crop: { x: 100, y: 50, w: 100, h: 100 } }, 80, 50);
    expect(frame).toEqual({ x: 15, y: 0, w: 50, h: 50 });
    expect(img).toEqual({ x: -50, y: -25, w: 200, h: 100 });
  });

  it('drags corners and the whole crop without leaving the picture or turning inside out', () => {
    const r = { x: 100, y: 50, w: 100, h: 100 };
    expect(dragCrop(r, 'move', 999, -999, 400, 200)).toEqual({ x: 300, y: 0, w: 100, h: 100 });
    expect(dragCrop(r, 'nw', -20, 10, 400, 200)).toEqual({ x: 80, y: 60, w: 120, h: 90 });
    expect(dragCrop(r, 'se', -999, 999, 400, 200)).toEqual({ x: 100, y: 50, w: 8, h: 150 });
  });

  it('survives saving, and finds pictures in the bin too', () => {
    const b = emptyBoard();
    const item = { id: 'n', kind: 'note' as const, title: 'Shot', parent: null, x: 0, y: 0, w: 140, h: 70, mode: 'pad' as const, pic };
    b.items.n = item;
    b.trash.push({ item: { ...item, id: 't', pic: { ...pic, id: 'cd'.repeat(20) } }, deletedAt: 1 });
    const back = validateBoard(JSON.parse(JSON.stringify(b)))!;
    expect(back.items.n.pic).toEqual(pic);
    expect(picsOf(back).map((p) => p.id)).toEqual([pic.id, 'cd'.repeat(20)]);
  });

  it('turns bytes into GitHub text and back', () => {
    const bytes = new Uint8Array(70000).map((_, i) => (i * 7) % 256);
    expect(decodeBytes(encodeBytes(bytes))).toEqual(bytes);
  });
});
