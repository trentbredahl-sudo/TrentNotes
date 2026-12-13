import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import {
  addList,
  addOption,
  optionsFor,
  removeList,
  removeOption,
  renameList,
  renameOption,
  starterLists,
} from '../src/board/lists';

function sample(): Board {
  return {
    version: 3,
    items: {
      n1: {
        id: 'n1',
        kind: 'note',
        title: 'Task',
        parent: null,
        x: 0,
        y: 0,
        w: 98,
        h: 42,
        doc: [
          { id: 'b1', type: 'select', text: 'Status', list: 'list-status', value: 'To do' },
          {
            id: 'b2',
            type: 'table',
            cols: [{ name: 'Item' }, { name: 'State', list: 'list-status' }],
            rows: [
              ['Paint', 'To do'],
              ['Tape', 'Done'],
            ],
          },
        ],
      },
    },
    trash: [],
    links: [],
    lists: starterLists(),
  };
}

describe('lists', () => {
  it('adds, renames, and removes lists and options while ignoring blanks and duplicates', () => {
    const b = sample();
    const l = addList(b, 'l-pri', 'Priority');
    expect(l).toEqual({ id: 'l-pri', name: 'Priority', options: [] });
    renameList(b, 'l-pri', 'Urgency');
    expect(b.lists[1].name).toBe('Urgency');

    addOption(b, 'l-pri', 'High');
    addOption(b, 'l-pri', '   ');
    addOption(b, 'l-pri', 'High');
    addOption(b, 'l-pri', 'Low');
    expect(b.lists[1].options).toEqual(['High', 'Low']);

    removeOption(b, 'l-pri', 'Low');
    expect(b.lists[1].options).toEqual(['High']);

    removeList(b, 'list-status');
    expect(b.lists.length).toBe(1);
    // Existing values in notes stay untouched when a list is deleted.
    expect(b.items.n1.doc?.[0]).toEqual({ id: 'b1', type: 'select', text: 'Status', list: 'list-status', value: 'To do' });
  });

  it('renameOption updates dropdown blocks and table cells across items', () => {
    const b = sample();
    renameOption(b, 'list-status', 'To do', 'Planned');
    expect(b.lists[0].options).toEqual(['Planned', 'In progress', 'Done', "Can't do"]);
    expect(b.items.n1.doc?.[0]).toEqual({
      id: 'b1',
      type: 'select',
      text: 'Status',
      list: 'list-status',
      value: 'Planned',
    });
    const tbl = b.items.n1.doc?.[1];
    expect(tbl?.type === 'table' && tbl.rows[0][1]).toBe('Planned');
    expect(tbl?.type === 'table' && tbl.rows[1][1]).toBe('Done');
  });

  it('optionsFor includes the current value even if it was removed from the list or list was deleted', () => {
    const b = sample();
    removeOption(b, 'list-status', 'To do');
    expect(optionsFor(b, 'list-status', 'To do')).toEqual(['In progress', 'Done', "Can't do", 'To do']);
    expect(optionsFor(b, 'missing-list', 'Archived')).toEqual(['Archived']);
    expect(optionsFor(b, 'missing-list', '')).toEqual([]);
  });
});
