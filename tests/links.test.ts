import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { addLink, linksFor, liveLinks, pruneLinks, removeLink } from '../src/board/links';
import { emptyTrash, restoreItem, trashItem } from '../src/board/trash';

function sample(): Board {
  return {
    version: 3,
    items: {
      b1: { id: 'b1', kind: 'bucket', title: 'Box', parent: null, x: 0, y: 0, w: 200, h: 140 },
      n1: { id: 'n1', kind: 'note', title: 'One', parent: null, x: 0, y: 0, w: 98, h: 42 },
      n2: { id: 'n2', kind: 'note', title: 'Two', parent: null, x: 140, y: 0, w: 98, h: 42 },
      n3: { id: 'n3', kind: 'note', title: 'Three', parent: null, x: 280, y: 0, w: 98, h: 42 },
    },
    trash: [],
    links: [],
    lists: [],
  };
}

describe('links', () => {
  it('prevents self links, bucket links, and duplicates in either order', () => {
    const b = sample();
    expect(addLink(b, 'n1', 'n1', 'l0')).toBeNull();
    expect(addLink(b, 'n1', 'b1', 'l1')).toBeNull();
    expect(addLink(b, 'n1', 'missing', 'l2')).toBeNull();

    const added = addLink(b, 'n1', 'n2', 'l3');
    expect(added).toEqual({ id: 'l3', a: 'n1', b: 'n2' });
    expect(addLink(b, 'n1', 'n2', 'l4')).toBeNull();
    expect(addLink(b, 'n2', 'n1', 'l5')).toBeNull();

    expect(linksFor(b, 'n1')).toEqual([{ id: 'l3', a: 'n1', b: 'n2' }]);
    removeLink(b, 'l3');
    expect(b.links).toEqual([]);
  });

  it('survives trash and restore, and prunes after emptyTrash', () => {
    const b = sample();
    addLink(b, 'n1', 'n2', 'l1');
    addLink(b, 'n2', 'n3', 'l2');

    trashItem(b, 'n1', 1000);
    expect(b.links.length).toBe(2);
    expect(liveLinks(b)).toEqual([{ id: 'l2', a: 'n2', b: 'n3' }]);

    restoreItem(b, 0);
    expect(liveLinks(b).length).toBe(2);

    trashItem(b, 'n1', 2000);
    emptyTrash(b);
    expect(b.links).toEqual([{ id: 'l2', a: 'n2', b: 'n3' }]);

    // Direct pruneLinks drops dangling links
    b.links.push({ id: 'dead', a: 'n2', b: 'ghost' });
    pruneLinks(b);
    expect(b.links).toEqual([{ id: 'l2', a: 'n2', b: 'n3' }]);
  });
});
