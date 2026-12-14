import type { Board, Item, Link } from './types';
import { starterLists } from './lists';
import { TINTS } from './tints';

/** Builds a 300-note, 30-bucket stress board nested 4 deep (~20,000 units wide). */
export function stressBoard(): Board {
  const items: Record<string, Item> = {};
  const buckets: Item[] = [];

  const addBucket = (id: string, title: string, parent: string | null, x: number, y: number, w: number, h: number) => {
    const idx = buckets.length;
    const b: Item = { id, kind: 'bucket', title, parent, x, y, w, h };
    if (idx > 0 && idx % 3 === 0) b.color = TINTS[idx % TINTS.length].key;
    if (idx > 0 && idx % 6 === 0) b.clear = true;
    items[id] = b;
    buckets.push(b);
    return b;
  };

  // Level 0 (1 bucket): 20,000 x 14,000
  const root = addBucket('sb0', 'Universe', null, 0, 0, 20000, 14000);

  // Level 1 (4 buckets): 2x2 grid inside root
  const l1: Item[] = [];
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    l1.push(
      addBucket(
        `sb${buckets.length}`,
        `Sector ${i + 1}`,
        root.id,
        200 + col * 9800,
        200 + row * 6800,
        9400,
        6400,
      ),
    );
  }

  // Level 2 (10 buckets): distributed across level 1
  const l2: Item[] = [];
  for (let i = 0; i < 10; i++) {
    const p = l1[i % l1.length];
    const slot = Math.floor(i / l1.length);
    l2.push(
      addBucket(
        `sb${buckets.length}`,
        `Group ${i + 1}`,
        p.id,
        p.x + 120 + slot * 3050,
        p.y + 120,
        2900,
        5900,
      ),
    );
  }

  // Level 3 (15 buckets): distributed across level 2 (4 levels deep total)
  for (let i = 0; i < 15; i++) {
    const p = l2[i % l2.length];
    const slot = Math.floor(i / l2.length);
    addBucket(
      `sb${buckets.length}`,
      `Subgroup ${i + 1}`,
      p.id,
      p.x + 100,
      p.y + 100 + slot * 2800,
      2600,
      2600,
    );
  }

  // 300 notes: 10 per bucket (a third pads, plus square and resized bubbles)
  for (let i = 0; i < 300; i++) {
    const b = buckets[i % buckets.length];
    const idx = Math.floor(i / buckets.length);
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const id = `sn${i}`;
    const isPad = i % 3 === 0;
    const isSquare = i % 10 === 0;
    const isResized = !isPad && !isSquare && i % 15 === 4;
    const note: Item = {
      id,
      kind: 'note',
      title: isPad ? `Stress pad ${i + 1}\nSecond line` : `Stress note ${i + 1}`,
      parent: b.id,
      x: b.x + 42 + col * 224,
      y: b.y + 56 + row * 112,
      w: isPad ? 196 : isSquare ? 154 : isResized ? 196 : 168,
      h: isPad ? 98 : isSquare ? 98 : isResized ? 70 : 42,
    };
    if (isPad) {
      note.mode = 'pad';
      note.sized = true;
    }
    if (isSquare) {
      note.sized = true;
      note.face = { shape: 'rect', halign: 'center', valign: 'middle', wrap: 'wrap' };
    } else if (isResized) {
      note.sized = true;
      note.face = { halign: 'left', valign: 'top', size: 18, wrap: 'wrap' };
    }
    if (i % 4 === 0) note.color = TINTS[i % TINTS.length].key;
    if (i % 8 === 0) note.clear = true;
    items[id] = note;
  }

  // 60 links between neighbouring notes (2 per bucket across 30 buckets)
  const links: Link[] = [];
  for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
    links.push({ id: `sl${bIdx * 2}`, a: `sn${bIdx}`, b: `sn${bIdx + 30}` });
    links.push({ id: `sl${bIdx * 2 + 1}`, a: `sn${bIdx + 30}`, b: `sn${bIdx + 60}` });
  }

  return { version: 3, items, trash: [], links, lists: starterLists() };
}
