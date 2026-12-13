<script lang="ts">
  import { tick } from 'svelte';
  import type { Row } from './board/tree';
  import type { Line } from './board/types';
  import {
    applyPrefix,
    backspaceEmpty,
    ensureLines,
    insertLineAfter,
    toggleCheck,
    toggleDone,
  } from './board/lines';

  export interface TrashView {
    index: number;
    title: string;
    where: string;
  }

  export interface OpenNoteView {
    id: string;
    title: string;
    path: string;
    body?: Line[];
  }

  interface Props {
    open: boolean;
    rows: Row[];
    trash: TrashView[];
    openNote: OpenNoteView | null;
    selectedId: string | null;
    fontSize: number;
    filter: string;
    canUndo: boolean;
    canRedo: boolean;
    panel?: HTMLElement;
    onClose: () => void;
    onUndo: () => void;
    onRedo: () => void;
    onOpenNote: (id: string) => void;
    onCloseNote: () => void;
    onUpdateBody: (id: string, body: Line[], tag?: string) => void;
    onRestore: (index: number) => void;
    onEmptyTrash: () => void;
    onExportJson: () => void;
    onImportFile: (file: File) => void;
    onExportMarkdown: () => void;
    onToggle: (id: string) => void;
    onSelect: (id: string) => void;
    onZoom: (id: string) => void;
    onRename: (id: string, title: string, tag?: string) => void;
    onFont: (delta: number) => void;
    onMenu?: (id: string, x: number, y: number) => void;
  }

  let {
    open,
    rows,
    trash,
    openNote,
    selectedId,
    fontSize,
    filter = $bindable(''),
    canUndo,
    canRedo,
    panel = $bindable(),
    onClose,
    onUndo,
    onRedo,
    onOpenNote,
    onCloseNote,
    onUpdateBody,
    onRestore,
    onEmptyTrash,
    onExportJson,
    onImportFile,
    onExportMarkdown,
    onToggle,
    onSelect,
    onZoom,
    onRename,
    onFont,
    onMenu,
  }: Props = $props();

  const HOLD_MS = 500;
  const DOUBLE_MS = 350;
  let tab = $state<'tree' | 'bin'>('tree');
  let confirmEmpty = $state(false);
  let fileInput = $state<HTMLInputElement | undefined>();
  let renamingId = $state<string | null>(null);
  let focusedLine = $state(0);
  let linesEl = $state<HTMLDivElement | undefined>();

  const noteLines = $derived(openNote ? ensureLines(openNote.body) : []);

  async function focusLineInput(index: number, toEnd = false) {
    focusedLine = index;
    await tick();
    const input = linesEl?.querySelector<HTMLInputElement>(`[data-line="${index}"]`);
    if (!input) return;
    input.focus();
    if (toEnd) {
      const len = input.value.length;
      input.setSelectionRange(len, len);
    }
  }
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let holdStart = { x: 0, y: 0 };
  let heldFired = false;
  let lastTap = { id: '', time: 0 };

  function cancelHold() {
    clearTimeout(holdTimer);
    holdTimer = undefined;
  }

  function down(e: PointerEvent, row: Row) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    heldFired = false;
    holdStart = { x: e.clientX, y: e.clientY };
    cancelHold();
    holdTimer = setTimeout(() => {
      heldFired = true;
      onSelect(row.id);
      if (row.kind === 'note' && row.mode === 'pad') {
        onMenu?.(row.id, holdStart.x, holdStart.y);
      } else {
        renamingId = row.id;
      }
    }, HOLD_MS);
  }

  function move(e: PointerEvent) {
    if (holdTimer && Math.hypot(e.clientX - holdStart.x, e.clientY - holdStart.y) > 8) cancelHold();
  }

  function click(id: string) {
    if (heldFired) {
      heldFired = false;
      return;
    }
    onSelect(id);
    const now = performance.now();
    if (lastTap.id === id && now - lastTap.time < DOUBLE_MS) {
      lastTap = { id: '', time: 0 };
      onZoom(id);
    } else {
      lastTap = { id, time: now };
    }
  }

  function contextMenu(e: MouseEvent, id: string) {
    e.preventDefault();
    cancelHold();
    onSelect(id);
    onMenu?.(id, e.clientX, e.clientY);
  }

  function focusSelect(node: HTMLInputElement) {
    node.focus();
    node.select();
  }

  function finishRename(id: string, value: string, save: boolean) {
    if (renamingId !== id) return;
    renamingId = null;
    if (save && value.trim()) onRename(id, value);
  }
</script>

{#if open}
  <button
    type="button"
    class="backdrop"
    aria-label="Close details"
    tabindex="-1"
    onclick={onClose}
  ></button>
{/if}

<aside
  class="sidebar"
  class:open
  bind:this={panel}
  style:--tree-font="{fontSize}px"
  aria-label="Details"
  aria-hidden={!open}
  inert={!open}
>
  <div class="sidebar-actions">
    <button type="button" onclick={onUndo} disabled={!canUndo}>Undo</button>
    <button type="button" onclick={onRedo} disabled={!canRedo}>Redo</button>
  </div>
  {#if openNote}
    <div class="note-editor">
      <div class="note-editor-head">
        <button type="button" onclick={onCloseNote}>Back to list</button>
      </div>
      <div class="note-meta">
        <label for="note-title">Title</label>
        <input
          id="note-title"
          type="text"
          value={openNote.title}
          oninput={(e) => onRename(openNote.id, e.currentTarget.value, `title-${openNote.id}`)}
        />
        <div class="note-path">{openNote.path}</div>
      </div>
      <div class="note-toolbar">
        <button
          type="button"
          class="check-toggle"
          aria-pressed={noteLines[focusedLine]?.check ?? false}
          onclick={() => {
            const idx = Math.min(focusedLine, noteLines.length - 1);
            onUpdateBody(openNote.id, toggleCheck(noteLines, idx), `check-${openNote.id}-${idx}`);
            focusLineInput(idx, true);
          }}
        >Checkbox</button>
      </div>
      <div class="note-lines" bind:this={linesEl}>
        {#each noteLines as line, i (i)}
          <div class="note-line" class:done={line.check && line.done}>
            {#if line.check}
              <input
                type="checkbox"
                checked={line.done}
                aria-label={`Mark line ${i + 1} done`}
                onchange={() => onUpdateBody(openNote.id, toggleDone(noteLines, i))}
              />
            {/if}
            <input
              type="text"
              data-line={i}
              value={line.text}
              placeholder={i === 0 && noteLines.length === 1 ? 'Write a line...' : ''}
              aria-label={`Line ${i + 1}`}
              onfocus={() => (focusedLine = i)}
              oninput={(e) => {
                const updated = applyPrefix(line, e.currentTarget.value);
                const next = noteLines.map((l, idx) => (idx === i ? updated : l));
                onUpdateBody(openNote.id, next, `body-${openNote.id}`);
              }}
              onkeydown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const res = insertLineAfter(noteLines, i);
                  onUpdateBody(openNote.id, res.lines);
                  focusLineInput(res.focus);
                } else if (e.key === 'Backspace' && e.currentTarget.value === '') {
                  e.preventDefault();
                  const res = backspaceEmpty(noteLines, i);
                  onUpdateBody(openNote.id, res.lines);
                  focusLineInput(res.focus, true);
                }
              }}
            />
          </div>
        {/each}
      </div>
      <div class="note-editor-foot">
        <button
          type="button"
          onclick={() => {
            const res = insertLineAfter(noteLines, noteLines.length - 1);
            onUpdateBody(openNote.id, res.lines);
            focusLineInput(res.focus);
          }}
        >Add line</button>
      </div>
    </div>
  {:else if tab === 'tree'}
    <div class="sidebar-head">
      <label class="sr-only" for="tree-filter">Filter</label>
      <input
        id="tree-filter"
        type="search"
        placeholder="Filter notes and buckets"
        autocomplete="off"
        bind:value={filter}
      />
      <button type="button" aria-label="Smaller text" onclick={() => onFont(-2)} disabled={fontSize <= 12}>A-</button>
      <button type="button" aria-label="Larger text" onclick={() => onFont(2)} disabled={fontSize >= 28}>A+</button>
    </div>
    <div class="tree" role="tree" aria-label="Canvas contents">
      {#each rows as row (row.id)}
        <div
          class="row"
          class:selected={row.id === selectedId}
          class:is-bucket={row.kind === 'bucket'}
          style:padding-left="{row.depth * 1.1 + 0.4}em"
          data-row={row.id}
          role="treeitem"
          aria-selected={row.id === selectedId}
          aria-expanded={row.hasChildren ? row.open : undefined}
          aria-level={row.depth + 1}
        >
          {#if row.hasChildren}
            <button
              type="button"
              class="chev"
              class:open={row.open}
              aria-label={row.open ? `Collapse ${row.title}` : `Expand ${row.title}`}
              onclick={() => onToggle(row.id)}
            ><span></span></button>
          {:else}
            <span class="chev-space"></span>
          {/if}
          {#if renamingId === row.id}
            <input
              class="row-edit"
              type="text"
              value={row.title}
              aria-label="Rename"
              use:focusSelect
              onkeydown={(e) => {
                if (e.key === 'Enter') finishRename(row.id, e.currentTarget.value, true);
                else if (e.key === 'Escape') finishRename(row.id, '', false);
              }}
              onblur={(e) => finishRename(row.id, e.currentTarget.value, true)}
            />
          {:else}
            <button
              type="button"
              class="row-main"
              onpointerdown={(e) => down(e, row)}
              onpointermove={move}
              onpointerup={cancelHold}
              onpointercancel={cancelHold}
              onpointerleave={cancelHold}
              oncontextmenu={(e) => contextMenu(e, row.id)}
              onclick={() => click(row.id)}
            >{row.title}</button>
            {#if row.kind === 'note' && row.mode !== 'pad'}
              <button
                type="button"
                class="row-open"
                aria-label={`Open ${row.title}`}
                onclick={() => onOpenNote(row.id)}
              >Open</button>
            {/if}
          {/if}
        </div>
      {:else}
        <p class="empty">
          {filter.trim() ? `Nothing matches "${filter.trim()}". Clear the filter to see everything.` : 'The canvas is empty. Add a note from the top bar.'}
        </p>
      {/each}
    </div>
    <div class="sidebar-foot">
      <button type="button" class="bin-trigger" onclick={() => { tab = 'bin'; confirmEmpty = false; }}>
        Recycle bin ({trash.length})
      </button>
      <div class="board-io" aria-label="Board">
        <span class="board-io-label">Board</span>
        <div class="board-io-btns">
          <button type="button" onclick={onExportJson}>Export board</button>
          <button type="button" onclick={() => fileInput?.click()}>Import board</button>
          <button type="button" onclick={onExportMarkdown}>Export Markdown</button>
        </div>
        <input
          bind:this={fileInput}
          type="file"
          accept=".json,application/json"
          class="sr-only"
          onchange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (f) onImportFile(f);
          }}
        />
      </div>
      <p class="hint">Double click to zoom to an item. Hold to rename.</p>
    </div>
  {:else}
    <div class="bin-head">
      <button type="button" onclick={() => { tab = 'tree'; confirmEmpty = false; }}>Back to list</button>
      <button type="button" class="danger-btn" disabled={trash.length === 0} onclick={() => (confirmEmpty = true)}>
        Empty bin
      </button>
    </div>
    {#if confirmEmpty}
      <div class="confirm-box">
        <p>Empty the bin? This cannot be undone.</p>
        <div class="confirm-actions">
          <button type="button" class="danger-btn" onclick={() => { confirmEmpty = false; onEmptyTrash(); }}>Empty</button>
          <button type="button" onclick={() => (confirmEmpty = false)}>Cancel</button>
        </div>
      </div>
    {/if}
    <div class="bin-list">
      {#each trash as entry (entry.index)}
        <div class="bin-row">
          <div class="bin-info">
            <div class="bin-title">{entry.title}</div>
            <div class="bin-where">{entry.where}</div>
          </div>
          <button type="button" onclick={() => onRestore(entry.index)}>Restore</button>
        </div>
      {:else}
        <p class="empty">The bin is empty. Deleted notes and buckets show up here.</p>
      {/each}
    </div>
  {/if}
</aside>

<style>
  .backdrop {
    display: none;
    position: fixed;
    inset: 0;
    padding: 0;
    border: 0;
    background: rgba(0, 0, 0, 0.5);
    z-index: 25;
    cursor: default;
  }

  .sidebar {
    position: absolute;
    top: var(--bar-h, 64px);
    bottom: 0;
    left: 0;
    width: 300px;
    display: flex;
    flex-direction: column;
    background: var(--bar);
    border-right: 1px solid var(--bar-border);
    z-index: 30;
    --tree-font: 15px;
    transform: translateX(-100%);
    transition: transform 180ms ease;
    pointer-events: none;
  }

  .sidebar.open {
    transform: translateX(0);
    pointer-events: auto;
  }

  .sidebar-actions {
    display: flex;
    gap: 6px;
    padding: 8px 8px 0;
  }

  .sidebar-actions button {
    flex: 1;
    min-height: 44px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
  }

  .sidebar-actions button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .sidebar-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px;
    border-bottom: 1px solid var(--bar-border);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .sidebar-head input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 12px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
  }

  .sidebar-head button {
    min-height: 44px;
    min-width: 44px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
  }

  .sidebar-head button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .sidebar input:focus-visible,
  .sidebar button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .tree {
    flex: 1;
    overflow: auto;
    padding: 4px 0;
    font-size: var(--tree-font);
    -webkit-user-select: none;
    user-select: none;
  }

  .row {
    display: flex;
    align-items: center;
    min-height: 2.1em;
    padding-right: 8px;
  }

  .row.selected {
    background: #2a3a48;
    box-shadow: inset 3px 0 0 var(--accent);
  }

  .row:hover:not(.selected) {
    background: #262a30;
  }

  .row-main {
    flex: 1;
    min-width: 0;
    min-height: 2.1em;
    padding: 0 6px;
    background: none;
    border: 0;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    touch-action: manipulation;
    -webkit-touch-callout: none;
  }

  .row.is-bucket .row-main {
    font-weight: 600;
  }

  .row-open {
    flex: none;
    min-height: 28px;
    padding: 0 8px;
    background: none;
    border: 1px solid var(--bar-border);
    border-radius: 6px;
    color: var(--text-dim);
    font-size: 12px;
    cursor: pointer;
  }

  .row-open:hover {
    color: var(--text);
    border-color: var(--note-border);
    background: var(--note);
  }

  .note-editor {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .note-editor-head,
  .note-toolbar,
  .note-editor-foot {
    padding: 8px;
    border-bottom: 1px solid var(--bar-border);
    display: flex;
    gap: 8px;
  }

  .note-editor-foot {
    border-bottom: 0;
    border-top: 1px solid var(--bar-border);
  }

  .note-editor-head button,
  .note-toolbar button,
  .note-editor-foot button {
    min-height: 44px;
    padding: 0 12px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
  }

  .check-toggle[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }

  .note-meta {
    padding: 10px 10px 8px;
    border-bottom: 1px solid var(--bar-border);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .note-meta label {
    font-size: 13px;
    color: var(--text-dim);
  }

  .note-meta input {
    min-height: 44px;
    padding: 0 10px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
    font-weight: 600;
  }

  .note-path {
    font-size: 13px;
    color: var(--text-dim);
  }

  .note-lines {
    flex: 1;
    overflow: auto;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .note-line {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .note-line input[type='checkbox'] {
    flex: none;
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .note-line input[type='text'] {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 0 10px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: 6px;
    font: inherit;
  }

  .note-line.done input[type='text'] {
    text-decoration: line-through;
    color: var(--text-dim);
  }

  .row-edit {
    flex: 1;
    min-width: 0;
    height: 2em;
    padding: 0 6px;
    background: var(--bg);
    color: var(--text);
    border: 2px solid var(--accent);
    border-radius: 4px;
    font: inherit;
  }

  .chev,
  .chev-space {
    flex: none;
    width: 1.8em;
    height: 2.1em;
  }

  .chev {
    display: grid;
    place-items: center;
    background: none;
    border: 0;
    color: var(--text-dim);
    cursor: pointer;
  }

  .chev span {
    width: 0.4em;
    height: 0.4em;
    border-right: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
    transform: rotate(-45deg);
  }

  .chev.open span {
    transform: rotate(45deg);
  }

  .empty,
  .hint {
    margin: 0;
    padding: 12px;
    color: var(--text-dim);
  }

  .hint {
    border-top: 1px solid var(--bar-border);
    font-size: 13px;
  }

  .sidebar-foot {
    border-top: 1px solid var(--bar-border);
    display: flex;
    flex-direction: column;
  }

  .bin-trigger {
    width: 100%;
    min-height: 44px;
    padding: 0 12px;
    background: none;
    border: 0;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .bin-trigger:hover {
    background: #262a30;
  }

  .board-io {
    padding: 8px 10px;
    border-top: 1px solid var(--bar-border);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .board-io-label {
    font-size: 13px;
    color: var(--text-dim);
  }

  .board-io-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .board-io-btns button {
    flex: 1 1 auto;
    min-height: 40px;
    padding: 0 10px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    white-space: nowrap;
  }

  .bin-head {
    display: flex;
    gap: 6px;
    padding: 8px;
    border-bottom: 1px solid var(--bar-border);
  }

  .bin-head button,
  .confirm-actions button,
  .bin-row button {
    min-height: 44px;
    padding: 0 12px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
  }

  .bin-head button {
    flex: 1;
  }

  .bin-head button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .danger-btn {
    color: #ff9b9b;
  }

  .confirm-box {
    padding: 10px 12px;
    border-bottom: 1px solid var(--bar-border);
    background: var(--bg);
  }

  .confirm-box p {
    margin: 0 0 8px;
  }

  .confirm-actions {
    display: flex;
    gap: 8px;
  }

  .bin-list {
    flex: 1;
    overflow: auto;
    padding: 4px 0;
  }

  .bin-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--bar-border);
  }

  .bin-info {
    flex: 1;
    min-width: 0;
  }

  .bin-title {
    font-weight: 600;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .bin-where {
    font-size: 13px;
    color: var(--text-dim);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  @media (pointer: coarse) {
    .row,
    .row-main,
    .chev,
    .chev-space {
      min-height: max(44px, 2.1em);
    }

    .chev,
    .chev-space {
      min-width: 44px;
    }
  }

  @media (max-width: 700px) {
    .backdrop {
      display: block;
    }

    .sidebar {
      position: fixed;
      top: 0;
      bottom: 0;
      left: 0;
      width: min(86vw, 340px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sidebar {
      transition: none;
    }
  }
</style>
