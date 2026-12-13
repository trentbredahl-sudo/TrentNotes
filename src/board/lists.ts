import type { Board, Id, OptionList } from './types';

export function starterLists(): OptionList[] {
  return [
    {
      id: 'list-status',
      name: 'Status',
      options: ['To do', 'In progress', 'Done', "Can't do"],
    },
  ];
}

export function addList(board: Board, id: Id, name: string): OptionList {
  const list: OptionList = { id, name: name.trim() || 'List', options: [] };
  board.lists.push(list);
  return list;
}

export function renameList(board: Board, id: Id, name: string): void {
  const list = board.lists.find((l) => l.id === id);
  if (!list) return;
  const trimmed = name.trim();
  if (trimmed) list.name = trimmed;
}

/** Removes a list. Blocks and table columns keep their existing values. */
export function removeList(board: Board, id: Id): void {
  const idx = board.lists.findIndex((l) => l.id === id);
  if (idx !== -1) board.lists.splice(idx, 1);
}

/** Ignores blanks and duplicates. */
export function addOption(board: Board, listId: Id, option: string): void {
  const list = board.lists.find((l) => l.id === listId);
  if (!list) return;
  const v = option.trim();
  if (!v || list.options.includes(v)) return;
  list.options.push(v);
}

export function removeOption(board: Board, listId: Id, option: string): void {
  const list = board.lists.find((l) => l.id === listId);
  if (!list) return;
  const idx = list.options.indexOf(option);
  if (idx !== -1) list.options.splice(idx, 1);
}

/** Renames an option and updates every dropdown block and table cell that held the old value. */
export function renameOption(board: Board, listId: Id, from: string, to: string): void {
  const list = board.lists.find((l) => l.id === listId);
  if (!list) return;
  const next = to.trim();
  if (!next || next === from) return;
  const idx = list.options.indexOf(from);
  if (idx === -1) return;

  if (list.options.includes(next)) {
    list.options.splice(idx, 1);
  } else {
    list.options[idx] = next;
  }

  const updateItem = (doc?: Board['items'][string]['doc']) => {
    if (!doc) return;
    for (const block of doc) {
      if (block.type === 'select' && block.list === listId && block.value === from) {
        block.value = next;
      } else if (block.type === 'table') {
        for (let ci = 0; ci < block.cols.length; ci++) {
          if (block.cols[ci].list !== listId) continue;
          for (const row of block.rows) {
            if (row[ci] === from) row[ci] = next;
          }
        }
      }
    }
  };

  for (const item of Object.values(board.items)) updateItem(item.doc);
  for (const entry of board.trash) updateItem(entry.item.doc);
}

/** What a dropdown shows: the list's options, plus the current value if it is no longer in the list. */
export function optionsFor(board: Board, listId: Id | undefined, current: string): string[] {
  const list = listId ? board.lists.find((l) => l.id === listId) : undefined;
  const out = list ? [...list.options] : [];
  if (current && !out.includes(current)) {
    out.push(current);
  }
  return out;
}
