import { Extension, Node } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import type { Component } from 'svelte';
import { newBlock, type TableBlock as TableBlockType } from '../board/doc';
import type { Block, OptionList } from '../board/types';
import DropdownBlock from './DropdownBlock.svelte';
import TableBlock from './TableBlock.svelte';
import { mountAtom } from './mountNode.svelte';

type SelectBlock = Extract<Block, { type: 'select' }>;

export interface BoardNodesOptions {
  lists: () => OptionList[];
  registerRefresh: (fn: () => void) => () => void;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('input, select, textarea, button'));
}

function makeAtomNode<B extends Block>(opts: {
  name: 'boardDropdown' | 'boardTable';
  attrTag: string;
  fallback: () => B;
  Comp: Component<{
    block: B;
    lists: OptionList[];
    onChange: (block: B) => void;
    onRemove: () => void;
  }>;
  lists: () => OptionList[];
  registerRefresh: (fn: () => void) => () => void;
}) {
  return Node.create({
    name: opts.name,
    group: 'block',
    atom: true,
    selectable: true,
    draggable: false,

    addAttributes() {
      return {
        block: {
          default: null,
          renderHTML: () => ({}),
        },
      };
    },

    parseHTML() {
      return [{ tag: `div[${opts.attrTag}]` }];
    },

    renderHTML() {
      return ['div', { [opts.attrTag]: '' }];
    },

    addKeyboardShortcuts() {
      return {
        Enter: ({ editor }) => {
          const sel = editor.state.selection;
          if (!(sel instanceof NodeSelection) || sel.node.type.name !== opts.name) {
            return false;
          }
          const dom = editor.view.nodeDOM(sel.from);
          if (!(dom instanceof HTMLElement)) return false;
          const target =
            dom.querySelector<HTMLElement>('[data-cell="0-0"]') ??
            dom.querySelector<HTMLElement>('input, select');
          if (!target) return false;
          target.focus();
          return true;
        },
      };
    },

    addNodeView() {
      return ({ node, editor, getPos }) => {
        const dom = document.createElement('div');
        dom.className = 'atom-node';
        dom.setAttribute(opts.attrTag, '');

        const readBlock = (raw: unknown): B =>
          raw && typeof raw === 'object' ? (raw as B) : opts.fallback();

        const handle = mountAtom<B>(opts.Comp, dom, {
          block: readBlock(node.attrs.block),
          lists: opts.lists(),
          onChange: (nextBlock) => {
            const pos = typeof getPos === 'function' ? getPos() : undefined;
            if (typeof pos !== 'number') return;
            const tr = editor.state.tr.setNodeMarkup(pos, undefined, { block: nextBlock });
            editor.view.dispatch(tr);
          },
          onRemove: () => {
            const pos = typeof getPos === 'function' ? getPos() : undefined;
            if (typeof pos !== 'number') return;
            const cur = editor.state.doc.nodeAt(pos);
            if (!cur) return;
            const tr = editor.state.tr.delete(pos, pos + cur.nodeSize);
            const targetPos = Math.max(0, Math.min(pos - 1, tr.doc.content.size));
            tr.setSelection(TextSelection.near(tr.doc.resolve(targetPos), -1));
            editor.view.dispatch(tr);
            editor.view.focus();
          },
        });

        const unregister = opts.registerRefresh(() => {
          handle.setLists(opts.lists());
        });

        return {
          dom,
          update(updatedNode) {
            if (updatedNode.type.name !== opts.name) return false;
            handle.setBlock(readBlock(updatedNode.attrs.block));
            return true;
          },
          stopEvent(event) {
            return isInteractiveTarget(event.target);
          },
          ignoreMutation() {
            return true;
          },
          destroy() {
            unregister();
            handle.destroy();
          },
        };
      };
    },
  });
}

const ATOM_NAMES = new Set(['boardDropdown', 'boardTable']);

const AtomNavigation = Extension.create({
  name: 'atomNavigation',
  addKeyboardShortcuts() {
    return {
      ArrowDown: ({ editor }) => {
        const { state, view } = editor;
        const { selection, doc } = state;
        if (selection instanceof NodeSelection && ATOM_NAMES.has(selection.node.type.name)) {
          if (selection.to >= doc.content.size) return false;
          const next = doc.nodeAt(selection.to);
          const tr =
            next && ATOM_NAMES.has(next.type.name)
              ? state.tr.setSelection(NodeSelection.create(doc, selection.to))
              : state.tr.setSelection(TextSelection.near(doc.resolve(selection.to), 1));
          view.dispatch(tr.scrollIntoView());
          return true;
        }
        if (!selection.empty || !view.endOfTextblock('down')) return false;
        const { $from } = selection;
        if ($from.depth < 1) return false;
        const topIndex = $from.index(0);
        if (topIndex + 1 >= doc.childCount) return false;
        const nextNode = doc.child(topIndex + 1);
        if (!ATOM_NAMES.has(nextNode.type.name)) return false;
        const pos = $from.after(1);
        view.dispatch(state.tr.setSelection(NodeSelection.create(doc, pos)).scrollIntoView());
        return true;
      },
      ArrowUp: ({ editor }) => {
        const { state, view } = editor;
        const { selection, doc } = state;
        if (selection instanceof NodeSelection && ATOM_NAMES.has(selection.node.type.name)) {
          if (selection.from <= 0) return false;
          const prev = doc.resolve(selection.from).nodeBefore;
          const tr =
            prev && ATOM_NAMES.has(prev.type.name)
              ? state.tr.setSelection(NodeSelection.create(doc, selection.from - prev.nodeSize))
              : state.tr.setSelection(TextSelection.near(doc.resolve(selection.from), -1));
          view.dispatch(tr.scrollIntoView());
          return true;
        }
        if (!selection.empty || !view.endOfTextblock('up')) return false;
        const { $from } = selection;
        if ($from.depth < 1) return false;
        const topIndex = $from.index(0);
        if (topIndex <= 0) return false;
        const prevNode = doc.child(topIndex - 1);
        if (!ATOM_NAMES.has(prevNode.type.name)) return false;
        const pos = $from.before(1) - prevNode.nodeSize;
        view.dispatch(state.tr.setSelection(NodeSelection.create(doc, pos)).scrollIntoView());
        return true;
      },
    };
  },
});

export function createBoardNodes(opts: BoardNodesOptions) {
  const BoardDropdown = makeAtomNode<SelectBlock>({
    name: 'boardDropdown',
    attrTag: 'data-board-dropdown',
    fallback: () => newBlock('select', 'd0', '') as SelectBlock,
    Comp: DropdownBlock,
    lists: opts.lists,
    registerRefresh: opts.registerRefresh,
  });

  const BoardTable = makeAtomNode<TableBlockType>({
    name: 'boardTable',
    attrTag: 'data-board-table',
    fallback: () => newBlock('table', 't0') as TableBlockType,
    Comp: TableBlock,
    lists: opts.lists,
    registerRefresh: opts.registerRefresh,
  });

  return [BoardDropdown, BoardTable, AtomNavigation];
}
