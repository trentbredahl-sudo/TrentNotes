import type { Board, Item } from './types';

/** Builds a 300-note, 30-bucket stress board nested 4 deep (~20,000 units wide). */
export function stressBoard(): Board {
  const items: Record<string, Item> = {};
  const buckets: Item[] = [];

  const addBucket = (id: string, title: string, parent: string | null, x: number, y: number, w: number, h: number) => {
    const b: Item = { id, kind: 'bucket', title, parent, x, y, w, h };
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

  // 300 notes: 10 per bucket
  for (let i = 0; i < 300; i++) {
    const b = buckets[i % buckets.length];
    const idx = Math.floor(i / buckets.length);
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const id = `sn${i}`;
    items[id] = {
      id,
      kind: 'note',
      title: `Stress note ${i + 1}`,
      parent: b.id,
      x: b.x + 40 + col * 200,
      y: b.y + 60 + row * 56,
      w: 160,
      h: 36,
    };
  }

  return { version: 2, items, trash: [], links: [] };
}
