<script lang="ts">
  import { untrack } from 'svelte';
  import type { Block, OptionList } from './board/types';
  import { ensureDoc, isEmptyDoc } from './board/doc';
  import Settings from './Settings.svelte';
  import {
    createNoteEditor,
    type NoteEditor,
    type ToolbarCommand,
    type ToolbarState,
  } from './notepad/editor';

  export interface NotepadNote {
    id: string;
    title: string;
    label: string;
    path: string;
    doc?: Block[];
  }

  interface Props {
    note: NotepadNote;
    lists: OptionList[];
    phone: boolean;
    panel?: HTMLElement;
    onClose: () => void;
    onRename: (id: string, title: string, tag?: string) => void;
    onUpdateDoc: (id: string, doc: Block[], tag?: string) => void;
    onAddList: (name: string) => void;
    onRenameList: (id: string, name: string) => void;
    onRemoveList: (id: string) => void;
    onAddOption: (listId: string, opt: string) => void;
    onRemoveOption: (listId: string, opt: string) => void;
    onRenameOption: (listId: string, from: string, to: string) => void;
  }

  let {
    note,
    lists,
    phone,
    panel = $bindable(),
    onClose,
    onRename,
    onUpdateDoc,
    onAddList,
    onRenameList,
    onRemoveList,
    onAddOption,
    onRemoveOption,
    onRenameOption,
  }: Props = $props();

  let editorHost = $state<HTMLDivElement | undefined>();
  let editor: NoteEditor | null = null;
  let mountedNoteId = '';
  let lastSent = '';
  let emptyPage = $state(true);
  let settingsOpen = $state(false);
  let blockCounter = 0;
  const makeId = () => `b${Date.now().toString(36)}${blockCounter++}`;

  let toolbar = $state<ToolbarState>({
    text: true,
    h1: false,
    h2: false,
    h3: false,
    bullet: false,
    check: false,
    dropdownDisabled: false,
  });

  const typeButtons: { cmd: 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'check'; label: string }[] = [
    { cmd: 'text', label: 'Text' },
    { cmd: 'h1', label: 'Heading 1' },
    { cmd: 'h2', label: 'Heading 2' },
    { cmd: 'h3', label: 'Heading 3' },
    { cmd: 'bullet', label: 'Bullet' },
    { cmd: 'check', label: 'Checkbox' },
  ];

  function syncToolbar() {
    if (editor) toolbar = editor.active();
  }

  function mountEditor(host: HTMLDivElement, noteId: string, initialDoc: Block[]) {
    editor?.destroy();
    mountedNoteId = noteId;
    lastSent = JSON.stringify(initialDoc);
    emptyPage = isEmptyDoc(initialDoc);

    editor = createNoteEditor({
      element: host,
      doc: initialDoc,
      lists: () => lists,
      onChange: (nextBlocks) => {
        lastSent = JSON.stringify(nextBlocks);
        emptyPage = isEmptyDoc(nextBlocks);
        onUpdateDoc(noteId, nextBlocks, `doc-${noteId}`);
      },
      onSelection: () => {
        syncToolbar();
      },
    });
    syncToolbar();
    editor.focus();
  }

  // Mount or recreate the editor when switching notes, and destroy on unmount.
  $effect(() => {
    const host = editorHost;
    const id = note.id;
    if (!host) return;
    if (id !== mountedNoteId || !editor) {
      settingsOpen = false;
      const initial = untrack(() => ensureDoc(note.doc, makeId));
      mountEditor(host, id, initial);
    }
  });

  $effect(() => {
    return () => {
      editor?.destroy();
      editor = null;
      mountedNoteId = '';
    };
  });

  // Sync external doc changes (e.g. app Undo/Redo or Settings option rename).
  $effect(() => {
    const incoming = note.doc;
    const id = note.id;
    if (!editor || id !== mountedNoteId) return;
    const serialized = JSON.stringify(incoming ?? []);
    if (serialized === lastSent) return;
    const normalized = ensureDoc(incoming, makeId);
    lastSent = JSON.stringify(normalized);
    emptyPage = isEmptyDoc(normalized);
    editor.setDoc(normalized);
  });

  // Refresh dropdowns and tables when option lists change.
  $effect(() => {
    void lists;
    if (!editor) return;
    editor.refreshLists();
    syncToolbar();
  });

  function runCommand(cmd: ToolbarCommand) {
    editor?.run(cmd);
    syncToolbar();
  }

  function closeSettings() {
    settingsOpen = false;
    editor?.refreshLists();
    syncToolbar();
    editor?.focus();
  }

  function toggleSettings() {
    if (settingsOpen) closeSettings();
    else settingsOpen = true;
  }

  function onWindowKey(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    const active = document.activeElement as HTMLElement | null;
    if (active?.tagName === 'SELECT') return;
    e.preventDefault();
    e.stopPropagation();
    if (settingsOpen) {
      closeSettings();
      return;
    }
    onClose();
  }
</script>

<svelte:window onkeydown={onWindowKey} />

<div
  class="notepad"
  class:phone
  bind:this={panel}
  role="dialog"
  aria-label={`Notepad: ${note.label}`}
>
  <header class="notepad-head">
    <div class="notepad-top">
      <button type="button" class="close-btn" onclick={onClose}>
        {phone ? 'Back' : 'Close'}
      </button>
      <button type="button" class="settings-btn" onclick={toggleSettings}>
        {settingsOpen ? 'Done' : 'Settings'}
      </button>
    </div>
    <div class="notepad-meta">
      <label for="notepad-label">Bubble label</label>
      <input
        id="notepad-label"
        type="text"
        value={note.title}
        oninput={(e) => onRename(note.id, e.currentTarget.value, `title-${note.id}`)}
      />
      <div class="notepad-path">{note.path}</div>
    </div>
  </header>

  <div class="notepad-content">
    <div class="notepad-toolbar" role="toolbar" aria-label="Block formatting">
      {#each typeButtons as btn}
        <button
          type="button"
          aria-pressed={toolbar[btn.cmd]}
          onpointerdown={(e) => e.preventDefault()}
          onclick={() => runCommand(btn.cmd)}
        >{btn.label}</button>
      {/each}
      <button
        type="button"
        disabled={toolbar.dropdownDisabled}
        title={toolbar.dropdownDisabled ? 'Add a list in Settings first' : undefined}
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => runCommand('dropdown')}
      >Dropdown</button>
      <button
        type="button"
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => runCommand('table')}
      >Table</button>
    </div>

    <div class="notepad-body">
      <div class="editor-wrap" class:is-empty={emptyPage} bind:this={editorHost}></div>
    </div>

    {#if settingsOpen}
      <div class="settings-overlay" role="region" aria-label="Dropdown lists">
        <div class="settings-head">Dropdown lists</div>
        <Settings
          {lists}
          {onAddList}
          {onRenameList}
          {onRemoveList}
          {onAddOption}
          {onRemoveOption}
          {onRenameOption}
        />
      </div>
    {/if}
  </div>
</div>

<style>
  @keyframes slideIn {
    from {
      transform: translateX(100%);
    }
    to {
      transform: translateX(0);
    }
  }

  .notepad {
    position: fixed;
    top: var(--bar-h, 64px);
    right: 0;
    bottom: 0;
    width: min(560px, 50vw);
    background: var(--bar);
    border-left: 1px solid var(--bar-border);
    box-shadow: -8px 0 24px rgba(0, 0, 0, 0.4);
    z-index: 28;
    display: flex;
    flex-direction: column;
    animation: slideIn 180ms ease-out;
  }

  .notepad.phone {
    top: 0;
    left: 0;
    width: 100%;
    border-left: 0;
    z-index: 35;
  }

  @media (prefers-reduced-motion: reduce) {
    .notepad {
      animation: none;
    }
  }

  .notepad-head {
    flex: none;
    border-bottom: 1px solid var(--bar-border);
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .notepad-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .close-btn,
  .settings-btn {
    min-height: 44px;
    padding: 0 14px;
    background: var(--btn-face);
    color: var(--btn-text);
    border: 1px solid;
    border-color: var(--bevel);
    border-radius: var(--btn-radius);
    font: inherit;
    cursor: pointer;
    transition: var(--btn-ease);
  }

  .close-btn:hover,
  .settings-btn:hover {
    background: var(--btn-face-hover);
  }

  .close-btn:active,
  .settings-btn:active {
    border-color: var(--bevel-pressed);
  }

  .close-btn:focus-visible,
  .settings-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .notepad-content {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .settings-overlay {
    position: absolute;
    inset: 0;
    background: var(--bar);
    display: flex;
    flex-direction: column;
    z-index: 5;
  }

  .settings-head {
    flex: none;
    padding: 10px 14px 6px;
    font-weight: 600;
    color: var(--text);
    border-bottom: 1px solid var(--bar-border);
  }

  .notepad-meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .notepad-meta label {
    font-size: 13px;
    color: var(--text-dim);
  }

  .notepad-meta input {
    min-height: 44px;
    padding: 0 12px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
    font-size: 16px;
    font-weight: 600;
  }

  .notepad-meta input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .notepad-path {
    font-size: 13px;
    color: var(--text-dim);
  }

  .notepad-toolbar {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--bar-border);
    background: var(--bar);
  }

  .notepad.phone .notepad-toolbar {
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .notepad-toolbar button {
    flex: none;
    min-height: 44px;
    padding: 0 12px;
    background: var(--btn-face);
    color: var(--btn-text);
    border: 1px solid;
    border-color: var(--bevel);
    border-radius: var(--btn-radius);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
    transition: var(--btn-ease);
  }

  .notepad-toolbar button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  .notepad-toolbar button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  .notepad-toolbar button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .notepad-toolbar button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .notepad-toolbar button[aria-pressed='true'] {
    background: var(--btn-primary);
    color: var(--btn-primary-text);
    font-weight: 600;
  }

  .notepad-toolbar button[aria-pressed='true']:hover:not(:disabled) {
    background: var(--btn-primary-hover);
  }

  .notepad-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 12px 14px 48px 10px;
    font-size: 16px;
  }

  .editor-wrap {
    min-height: 100%;
    padding-left: 10px;
    border-left: 2px solid transparent;
    transition: border-color 120ms ease-out;
  }

  .editor-wrap:focus-within {
    border-left-color: var(--accent);
  }

  @media (prefers-reduced-motion: reduce) {
    .editor-wrap {
      transition: none;
    }
  }

  .editor-wrap :global(.notepad-pm) {
    min-height: 220px;
    color: var(--text);
    line-height: 1.55;
    caret-color: var(--accent);
    outline: none;
    word-break: break-word;
  }

  .editor-wrap :global(.notepad-pm ::selection) {
    background: color-mix(in srgb, var(--accent) 32%, transparent);
  }

  .editor-wrap :global(.notepad-pm p) {
    margin: 0 0 0.35em;
  }

  .editor-wrap.is-empty :global(.notepad-pm > p:only-child) {
    position: relative;
  }

  .editor-wrap.is-empty :global(.notepad-pm > p:only-child::before) {
    content: 'Write something...';
    color: var(--text-dim);
    opacity: 0.7;
    pointer-events: none;
    position: absolute;
    left: 0;
    top: 0;
  }

  .editor-wrap :global(.notepad-pm h1),
  .editor-wrap :global(.notepad-pm h2),
  .editor-wrap :global(.notepad-pm h3) {
    margin: 0.6em 0 0.35em;
    font-weight: 700;
    line-height: 1.3;
  }

  .editor-wrap :global(.notepad-pm h1:first-child),
  .editor-wrap :global(.notepad-pm h2:first-child),
  .editor-wrap :global(.notepad-pm h3:first-child) {
    margin-top: 0;
  }

  .editor-wrap :global(.notepad-pm h1) {
    font-size: 1.5em;
  }

  .editor-wrap :global(.notepad-pm h2) {
    font-size: 1.25em;
  }

  .editor-wrap :global(.notepad-pm h3) {
    font-size: 1.1em;
  }

  .editor-wrap :global(.notepad-pm ul:not([data-type='taskList'])) {
    margin: 0 0 0.35em;
    padding-left: 1.4em;
    list-style-type: disc;
  }

  .editor-wrap :global(.notepad-pm ul:not([data-type='taskList']) li) {
    margin: 0 0 0.2em;
  }

  .editor-wrap :global(.notepad-pm ul:not([data-type='taskList']) li > p) {
    margin: 0;
  }

  .editor-wrap :global(.notepad-pm ul[data-type='taskList']) {
    margin: 0 0 0.35em;
    padding-left: 0;
    list-style: none;
  }

  .editor-wrap :global(.notepad-pm ul[data-type='taskList'] > li) {
    display: flex;
    align-items: flex-start;
    margin: 0 0 0.25em;
  }

  .editor-wrap :global(.notepad-pm ul[data-type='taskList'] > li > label) {
    flex: none;
    width: 1.4em;
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    padding-top: 0.22em;
    user-select: none;
  }

  .editor-wrap :global(.notepad-pm ul[data-type='taskList'] > li > label input[type='checkbox']) {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .editor-wrap
    :global(.notepad-pm ul[data-type='taskList'] > li > label input[type='checkbox']:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .editor-wrap :global(.notepad-pm ul[data-type='taskList'] > li > div) {
    flex: 1;
    min-width: 0;
  }

  .editor-wrap :global(.notepad-pm ul[data-type='taskList'] > li > div > p) {
    margin: 0;
  }

  .editor-wrap :global(.notepad-pm ul[data-type='taskList'] > li[data-checked='true'] > div) {
    text-decoration: line-through;
    color: var(--text-dim);
  }

  .editor-wrap :global(.notepad-pm .atom-node) {
    margin: 0.5em 0;
  }

  .editor-wrap :global(.notepad-pm .atom-node.ProseMirror-selectednode) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: var(--radius);
  }

  .editor-wrap :global(.notepad-pm .ProseMirror-gapcursor) {
    display: none;
    pointer-events: none;
    position: relative;
  }

  .editor-wrap :global(.notepad-pm .ProseMirror-gapcursor::after) {
    content: '';
    display: block;
    position: absolute;
    top: -2px;
    width: 20px;
    border-top: 2px solid var(--accent);
  }

  .editor-wrap :global(.notepad-pm.ProseMirror-focused .ProseMirror-gapcursor) {
    display: block;
  }
</style>
