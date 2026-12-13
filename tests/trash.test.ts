import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { emptyTrash, restoreItem, trashItem } from '../src/board/trash';

function sample(): Board {
  return {
    version: 3,
    items: {
      b1: { id: 'b1', kind: 'bucket', title: 'To-Do', parent: null, x: 0, y: 0, w: 220, h: 160 },
      n1: { id: 'n1', kind: 'note', title: 'Call Sam', parent: 'b1', x: 20, y: 48, w: 100, h: 36 },
    },
    trash: [],
    links: [],
    lists: [],
  };
}

describe('trash', () => {
  it('moves a deleted item to the bin and lifts children when deleting a bucket', () => {
    const b = sample();
    trashItem(b, 'b1', 1000);
    expect(b.items.b1).toBeUndefined();
    expect(b.items.n1.parent).toBeNull();
    expect(b.trash.length).toBe(1);
    expect(b.trash[0].item.id).toBe('b1');
    expect(b.trash[0].deletedAt).toBe(1000);
  });

  it('restores an item to its old parent when it still exists, or to top level when gone', () => {
    const b = sample();
    trashItem(b, 'n1', 1000);
    expect(b.items.n1).toBeUndefined();

    restoreItem(b, 0);
    expect(b.items.n1).toBeDefined();
    expect(b.items.n1.parent).toBe('b1');
    expect(b.trash.length).toBe(0);

    // Delete note, then delete its parent bucket, then restore note -> top level.
    trashItem(b, 'n1', 2000);
    trashItem(b, 'b1', 3000);
    // trash[0] is b1, trash[1] is n1
    restoreItem(b, 1);
    expect(b.items.n1.parent).toBeNull();

    emptyTrash(b);
    expect(b.trash.length).toBe(0);
  });
});
