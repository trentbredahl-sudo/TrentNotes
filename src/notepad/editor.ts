import { Editor, type JSONContent } from '@tiptap/core';
import { ListItem, TaskItem, TaskList } from '@tiptap/extension-list';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { newBlock, parseLine } from '../board/doc';
import { blocksToPM, pmToBlocks, type PMNode } from '../board/pmdoc';
import type { Block, OptionList } from '../board/types';
import { createBoardNodes } from './nodes';

export type ToolbarCommand =
  | 'text'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'check'
  | 'dropdown'
  | 'table';

export interface ToolbarState {
  text: boolean;
  h1: boolean;
  h2: boolean;
  h3: boolean;
  bullet: boolean;
  check: boolean;
  dropdownDisabled: boolean;
}

export interface NoteEditor {
  setDoc(doc: Block[]): void;
  run(cmd: ToolbarCommand): void;
  active(): ToolbarState;
  focus(): void;
  refreshLists(): void;
  destroy(): void;
}

const NoTabListItem = ListItem.extend({
  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitListItem(this.name),
    };
  },
});

export function createNoteEditor(opts: {
  element: HTMLElement;
  doc: Block[];
  onChange: (doc: Block[]) => void;
  onSelection?: () => void;
  lists: () => OptionList[];
}): NoteEditor {
  let blockCounter = 0;
  const makeId = () => `b${Date.now().toString(36)}${blockCounter++}`;
  let suppress = false;
  const refreshers = new Set<() => void>();

  const registerRefresh = (fn: () => void) => {
    refreshers.add(fn);
    return () => {
      refreshers.delete(fn);
    };
  };

  const boardNodes = createBoardNodes({
    lists: opts.lists,
    registerRefresh,
  });

  const editor = new Editor({
    element: opts.element,
    content: blocksToPM(opts.doc) as JSONContent,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        listItem: false,
        blockquote: false,
        bold: false,
        code: false,
        codeBlock: false,
        dropcursor: false,
        hardBreak: false,
        horizontalRule: false,
        italic: false,
        link: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        trailingNode: false,
        underline: false,
      }),
      NoTabListItem,
      TaskList,
      TaskItem.configure({ nested: false }),
      ...boardNodes,
    ],
    editorProps: {
      attributes: {
        class: 'notepad-pm',
        'aria-label': 'Note content',
      },
      handlePaste(_view, event) {
        const dt = event.clipboardData;
        if (!dt) return false;
        if (dt.getData('text/html')) return false;
        const text = dt.getData('text/plain');
        if (!text || (!text.includes('\n') && !text.includes('\r'))) return false;
        const lines = text.replace(/\r\n?/g, '\n').split('\n');
        const parsed = lines.map((line) => parseLine(line, makeId()));
        const pm = blocksToPM(parsed);
        const content = (pm.content ?? []) as JSONContent[];
        if (content.length === 0) return false;
        editor.commands.insertContent(content);
        return true;
      },
    },
    onUpdate({ editor: ed }) {
      if (suppress) return;
      const blocks = pmToBlocks(ed.getJSON() as PMNode, makeId);
      opts.onChange(blocks);
      opts.onSelection?.();
    },
    onSelectionUpdate() {
      opts.onSelection?.();
    },
    onFocus() {
      opts.onSelection?.();
    },
    onBlur() {
      opts.onSelection?.();
    },
  });

  function insertAtom(type: 'boardDropdown' | 'boardTable', block: Block) {
    const { state } = editor;
    const { $from } = state.selection;
    const insertPos = $from.depth >= 1 ? $from.after(1) : state.doc.content.size;
    const isLast = insertPos >= state.doc.content.size;
    const nodes: JSONContent[] = [{ type, attrs: { block } }];
    if (isLast) nodes.push({ type: 'paragraph' });

    editor.chain().focus().insertContentAt(insertPos, nodes).run();

    queueMicrotask(() => {
      const dom = editor.view.nodeDOM(insertPos);
      if (!(dom instanceof HTMLElement)) return;
      const target =
        dom.querySelector<HTMLElement>('[data-cell="0-0"]') ??
        dom.querySelector<HTMLElement>('input, select');
      target?.focus();
    });
  }

  return {
    setDoc(doc: Block[]) {
      const prevPos = editor.state.selection.from;
      suppress = true;
      try {
        editor.commands.setContent(blocksToPM(doc) as JSONContent, { emitUpdate: false });
        const maxPos = editor.state.doc.content.size;
        const clamped = Math.max(0, Math.min(prevPos, maxPos));
        const tr = editor.state.tr.setSelection(
          TextSelection.near(editor.state.doc.resolve(clamped)),
        );
        editor.view.dispatch(tr);
      } finally {
        suppress = false;
      }
      opts.onSelection?.();
    },

    run(cmd: ToolbarCommand) {
      if (cmd === 'text') {
        const chain = editor.chain().focus();
        if (editor.isActive('bulletList')) chain.toggleBulletList();
        if (editor.isActive('taskList')) chain.toggleTaskList();
        chain.setParagraph().run();
        return;
      }
      if (cmd === 'h1' || cmd === 'h2' || cmd === 'h3') {
        const level = cmd === 'h1' ? 1 : cmd === 'h2' ? 2 : 3;
        const chain = editor.chain().focus();
        if (editor.isActive('bulletList')) chain.toggleBulletList();
        if (editor.isActive('taskList')) chain.toggleTaskList();
        chain.toggleHeading({ level }).run();
        return;
      }
      if (cmd === 'bullet') {
        editor.chain().focus().toggleBulletList().run();
        return;
      }
      if (cmd === 'check') {
        editor.chain().focus().toggleTaskList().run();
        return;
      }
      if (cmd === 'dropdown') {
        const available = opts.lists();
        if (available.length === 0) return;
        const block: Block = {
          id: makeId(),
          type: 'select',
          text: '',
          list: available[0].id,
          value: '',
        };
        insertAtom('boardDropdown', block);
        return;
      }
      if (cmd === 'table') {
        insertAtom('boardTable', newBlock('table', makeId()));
      }
    },

    active(): ToolbarState {
      const h1 = editor.isActive('heading', { level: 1 });
      const h2 = editor.isActive('heading', { level: 2 });
      const h3 = editor.isActive('heading', { level: 3 });
      const bullet = editor.isActive('bulletList');
      const check = editor.isActive('taskList');
      const text = !h1 && !h2 && !h3 && !bullet && !check && editor.isActive('paragraph');
      return {
        text,
        h1,
        h2,
        h3,
        bullet,
        check,
        dropdownDisabled: opts.lists().length === 0,
      };
    },

    focus() {
      editor.commands.focus();
    },

    refreshLists() {
      for (const fn of refreshers) fn();
    },

    destroy() {
      refreshers.clear();
      editor.destroy();
    },
  };
}
