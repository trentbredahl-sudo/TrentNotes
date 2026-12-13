<script lang="ts">
  import { tick } from 'svelte';
  import type { Block, OptionList } from './board/types';
  import {
    addCol,
    addRow,
    backspaceAtStart,
    ensureDoc,
    insertAfter,
    isTextLike,
    newBlock,
    pasteText,
    removeBlock,
    removeCol,
    removeRow,
    setCell,
    setCol,
    setType,
    shortcut,
    splitBlock,
    toggleDone,
    type TableBlock,
  } from './board/doc';
  import { optionsFor } from './board/lists';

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
  }

  let { note, lists, phone, panel = $bindable(), onClose, onRename, onUpdateDoc }: Props = $props();

  let bodyEl = $state<HTMLDivElement | undefined>();
  let focusedIndex = $state(0);
  let tableFocus = $state<Record<string, { row: number; col: number }>>({});
  let blockCounter = 0;
  const makeId = () => `b${Date.now().toString(36)}${blockCounter++}`;

  const blocks = $derived(ensureDoc(note.doc, makeId));
  const focusedBlock = $derived(blocks[Math.min(focusedIndex, blocks.length - 1)]);

  const typeButtons: { type: 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'check'; label: string }[] = [
    { type: 'text', label: 'Text' },
    { type: 'h1', label: 'Heading 1' },
    { type: 'h2', label: 'Heading 2' },
    { type: 'h3', label: 'Heading 3' },
    { type: 'bullet', label: 'Bullet' },
    { type: 'check', label: 'Checkbox' },
  ];

  const typeLabel: Record<Block['type'], string> = {
    text: 'Text',
    h1: 'Heading 1',
    h2: 'Heading 2',
    h3: 'Heading 3',
    bullet: 'Bullet',
    check: 'Checkbox',
    select: 'Dropdown',
    table: 'Table',
  };

  function listOptions(listId: string | undefined, current: string): string[] {
    return optionsFor({ version: 3, items: {}, trash: [], links: [], lists }, listId, current);
  }

  function syncSelect(node: HTMLSelectElement, value: string) {
    const apply = (v: string) => {
      node.value = v;
    };
    apply(value);
    void tick().then(() => apply(value));
    return {
      update(next: string) {
        apply(next);
        void tick().then(() => apply(next));
      },
    };
  }

  function autosize(node: HTMLTextAreaElement, value: string) {
    const fit = () => {
      node.style.height = 'auto';
      node.style.height = node.scrollHeight + 'px';
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(node);
    return {
      update(nextVal: string) {
        if (nextVal !== value) value = nextVal;
        fit();
      },
      destroy() {
        ro.disconnect();
      },
    };
  }

  async function focusBlock(index: number, caret: number | 'end' = 0) {
    const clamped = Math.max(0, Math.min(index, blocks.length - 1));
    focusedIndex = clamped;
    await tick();
    const el = bodyEl?.querySelector<HTMLElement>(`[data-block-input="${clamped}"]`);
    if (!el) return;
    el.focus();
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      const pos = caret === 'end' ? el.value.length : Math.max(0, Math.min(caret, el.value.length));
      el.setSelectionRange(pos, pos);
    }
  }

  async function focusCell(blockId: string, row: number, col: number) {
    tableFocus = { ...tableFocus, [blockId]: { row, col } };
    await tick();
    const el = bodyEl?.querySelector<HTMLElement>(`[data-cell="${blockId}-${row}-${col}"]`);
    el?.focus();
  }

  let lastNoteId = '';
  $effect(() => {
    const id = note.id;
    if (id !== lastNoteId) {
      lastNoteId = id;
      focusedIndex = 0;
      void focusBlock(0, 0);
    }
  });

  function save(next: Block[]) {
    onUpdateDoc(note.id, next, `doc-${note.id}`);
  }

  function replaceBlock(i: number, block: Block) {
    save(blocks.map((b, idx) => (idx === i ? block : b)));
  }

  function patchSelect(i: number, patch: Partial<Extract<Block, { type: 'select' }>>) {
    const cur = blocks[i];
    if (!cur || cur.type !== 'select') return;
    replaceBlock(i, { ...cur, ...patch });
  }

  function applyToolbarType(type: 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'check') {
    const idx = Math.max(0, Math.min(focusedIndex, blocks.length - 1));
    const cur = blocks[idx];
    if (!cur || !isTextLike(cur)) return;
    const next = setType(blocks, idx, type);
    if (next !== blocks) {
      save(next);
    }
    void focusBlock(idx, 'end');
  }

  function insertDropdown() {
    if (lists.length === 0) return;
    const idx = Math.max(0, Math.min(focusedIndex, blocks.length - 1));
    const block: Block = {
      id: makeId(),
      type: 'select',
      text: '',
      list: lists[0].id,
      value: '',
    };
    const next = insertAfter(blocks, idx, block);
    save(next);
    void focusBlock(idx + 1, 0);
  }

  function insertTable() {
    const idx = Math.max(0, Math.min(focusedIndex, blocks.length - 1));
    const id = makeId();
    const block = newBlock('table', id);
    const next = insertAfter(blocks, idx, block);
    save(next);
    focusedIndex = idx + 1;
    void focusCell(id, 0, 0);
  }

  function onBlockInput(i: number, e: Event) {
    const el = e.currentTarget as HTMLTextAreaElement;
    const raw = el.value.replace(/\r?\n/g, '');
    const cur = blocks[i];
    if (!cur || !isTextLike(cur)) return;

    if (cur.type === 'text') {
      const m = shortcut(raw);
      if (m) {
        const converted = newBlock(m.type, cur.id, m.text);
        const next = blocks.map((b, idx) => (idx === i ? converted : b));
        save(next);
        void focusBlock(i, m.text.length);
        return;
      }
    }

    const next = blocks.map((b, idx) => (idx === i && isTextLike(b) ? { ...b, text: raw } : b));
    save(next);
  }

  function onBlockKeyDown(i: number, e: KeyboardEvent) {
    if (e.key === 'Escape') return;
    e.stopPropagation();

    const el = e.currentTarget as HTMLTextAreaElement;
    const selStart = el.selectionStart ?? 0;
    const selEnd = el.selectionEnd ?? 0;

    if (e.key === 'Enter') {
      e.preventDefault();
      let working = blocks;
      if (selStart !== selEnd) {
        const cur = blocks[i];
        if (cur && isTextLike(cur)) {
          const trimmed = cur.text.slice(0, selStart) + cur.text.slice(selEnd);
          working = blocks.map((b, idx) => (idx === i ? { ...cur, text: trimmed } : b));
        }
      }
      const res = splitBlock(working, i, selStart, makeId);
      save(res.doc);
      void focusBlock(res.focus, res.caret);
      return;
    }

    if (e.key === 'Backspace' && selStart === 0 && selEnd === 0) {
      const res = backspaceAtStart(blocks, i);
      if (res) {
        e.preventDefault();
        save(res.doc);
        void focusBlock(res.focus, res.caret);
      }
      return;
    }

    if (e.key === 'ArrowUp' && selStart === 0 && selEnd === 0 && i > 0) {
      e.preventDefault();
      void focusBlock(i - 1, 'end');
      return;
    }

    if (e.key === 'ArrowDown' && selStart === el.value.length && selEnd === el.value.length && i < blocks.length - 1) {
      e.preventDefault();
      void focusBlock(i + 1, 0);
    }
  }

  function onSelectLabelKeyDown(i: number, e: KeyboardEvent) {
    if (e.key === 'Escape') return;
    e.stopPropagation();
    const el = e.currentTarget as HTMLInputElement;
    const selStart = el.selectionStart ?? 0;
    const selEnd = el.selectionEnd ?? 0;

    if (e.key === 'Enter') {
      e.preventDefault();
      const res = splitBlock(blocks, i, 0, makeId);
      save(res.doc);
      void focusBlock(res.focus, res.caret);
      return;
    }

    if (e.key === 'Backspace' && selStart === 0 && selEnd === 0 && el.value === '') {
      const res = backspaceAtStart(blocks, i);
      if (res) {
        e.preventDefault();
        save(res.doc);
        void focusBlock(res.focus, res.caret);
      }
      return;
    }

    if (e.key === 'ArrowUp' && selStart === 0 && selEnd === 0 && i > 0) {
      e.preventDefault();
      void focusBlock(i - 1, 'end');
      return;
    }

    if (e.key === 'ArrowDown' && selStart === el.value.length && selEnd === el.value.length && i < blocks.length - 1) {
      e.preventDefault();
      void focusBlock(i + 1, 0);
    }
  }

  function onCellKeyDown(i: number, table: TableBlock, row: number, col: number, e: KeyboardEvent) {
    if (e.key === 'Escape') return;
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      if (row < table.rows.length - 1) {
        void focusCell(table.id, row + 1, col);
      } else {
        const updated = addRow(table, table.rows.length);
        replaceBlock(i, updated);
        void focusCell(table.id, row + 1, col);
      }
    }
  }

  function activeCell(t: TableBlock): { row: number; col: number } {
    const f = tableFocus[t.id] ?? { row: 0, col: 0 };
    return {
      row: Math.max(0, Math.min(f.row, t.rows.length - 1)),
      col: Math.max(0, Math.min(f.col, t.cols.length - 1)),
    };
  }

  function onBlockPaste(i: number, e: ClipboardEvent) {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!text.includes('\n') && !text.includes('\r')) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLTextAreaElement;
    const selStart = el.selectionStart ?? 0;
    const selEnd = el.selectionEnd ?? 0;
    let working = blocks;
    if (selStart !== selEnd) {
      const cur = blocks[i];
      if (cur && isTextLike(cur)) {
        const trimmed = cur.text.slice(0, selStart) + cur.text.slice(selEnd);
        working = blocks.map((b, idx) => (idx === i ? { ...cur, text: trimmed } : b));
      }
    }
    const res = pasteText(working, i, selStart, text, makeId);
    save(res.doc);
    void focusBlock(res.focus, res.caret);
  }

  function onWindowKey(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    const active = document.activeElement as HTMLElement | null;
    if (active?.tagName === 'SELECT') return;
    e.preventDefault();
    e.stopPropagation();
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

  <div class="notepad-toolbar" role="toolbar" aria-label="Block formatting">
    {#each typeButtons as btn}
      <button
        type="button"
        aria-pressed={focusedBlock?.type === btn.type}
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => applyToolbarType(btn.type)}
      >{btn.label}</button>
    {/each}
    <button
      type="button"
      disabled={lists.length === 0}
      title={lists.length === 0 ? 'Add a list in Settings first' : undefined}
      onpointerdown={(e) => e.preventDefault()}
      onclick={insertDropdown}
    >Dropdown</button>
    <button
      type="button"
      onpointerdown={(e) => e.preventDefault()}
      onclick={insertTable}
    >Table</button>
  </div>

  <div class="notepad-body" bind:this={bodyEl}>
    {#each blocks as block, i (block.id)}
      {#if isTextLike(block)}
        <div
          class="block-row"
          class:is-h1={block.type === 'h1'}
          class:is-h2={block.type === 'h2'}
          class:is-h3={block.type === 'h3'}
          class:is-bullet={block.type === 'bullet'}
          class:is-check={block.type === 'check'}
          class:is-done={block.type === 'check' && block.done}
        >
          {#if block.type === 'bullet'}
            <span class="bullet-dot" aria-hidden="true"></span>
          {:else if block.type === 'check'}
            <input
              type="checkbox"
              class="block-check"
              checked={block.done}
              aria-label={`Mark line ${i + 1} done`}
              onchange={() => save(toggleDone(blocks, i))}
            />
          {/if}
          <textarea
            rows="1"
            data-block-input={i}
            aria-label={`${typeLabel[block.type]}, line ${i + 1}`}
            placeholder={i === 0 && blocks.length === 1 && block.type === 'text' ? 'Write something...' : ''}
            value={block.text}
            use:autosize={block.text}
            onfocus={() => (focusedIndex = i)}
            oninput={(e) => onBlockInput(i, e)}
            onkeydown={(e) => onBlockKeyDown(i, e)}
            onpaste={(e) => onBlockPaste(i, e)}
          ></textarea>
        </div>
      {:else if block.type === 'select'}
        <div class="select-block">
          <input
            type="text"
            class="select-label"
            data-block-input={i}
            placeholder="Label"
            aria-label={`Dropdown label, line ${i + 1}`}
            value={block.text}
            onfocus={() => (focusedIndex = i)}
            oninput={(e) => patchSelect(i, { text: e.currentTarget.value })}
            onkeydown={(e) => onSelectLabelKeyDown(i, e)}
          />
          <select
            class="select-value"
            aria-label={`${block.text.trim() || 'Dropdown'} value`}
            value={block.value}
            use:syncSelect={block.value}
            onfocus={() => (focusedIndex = i)}
            onchange={(e) => patchSelect(i, { value: e.currentTarget.value })}
          >
            <option value="" selected={block.value === ''}>None</option>
            {#each listOptions(block.list, block.value) as opt (opt)}
              <option value={opt} selected={opt === block.value}>{opt}</option>
            {/each}
          </select>
          <select
            class="select-list"
            aria-label="List"
            value={block.list}
            onfocus={() => (focusedIndex = i)}
            onchange={(e) => patchSelect(i, { list: e.currentTarget.value })}
          >
            {#if !lists.some((l) => l.id === block.list)}
              <option value={block.list}>Deleted list</option>
            {/if}
            {#each lists as l (l.id)}
              <option value={l.id}>{l.name}</option>
            {/each}
          </select>
        </div>
      {:else if block.type === 'table'}
        {@const cell = activeCell(block)}
        {@const activeCol = block.cols[cell.col]}
        <div class="table-block">
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  {#each block.cols as col, ci (ci)}
                    <th class:active-col={ci === cell.col}>
                      <input
                        type="text"
                        aria-label={`Column ${ci + 1} name`}
                        value={col.name}
                        onfocus={() => {
                          focusedIndex = i;
                          tableFocus = { ...tableFocus, [block.id]: { row: cell.row, col: ci } };
                        }}
                        oninput={(e) => replaceBlock(i, setCol(block, ci, { name: e.currentTarget.value }))}
                        onkeydown={(e) => {
                          if (e.key !== 'Escape') e.stopPropagation();
                        }}
                      />
                    </th>
                  {/each}
                </tr>
              </thead>
              <tbody>
                {#each block.rows as row, ri (ri)}
                  <tr>
                    {#each block.cols as col, ci (ci)}
                      <td>
                        {#if col.list}
                          <select
                            data-cell={`${block.id}-${ri}-${ci}`}
                            aria-label={`${col.name || `Column ${ci + 1}`}, row ${ri + 1}`}
                            value={row[ci] ?? ''}
                            use:syncSelect={row[ci] ?? ''}
                            onfocus={() => {
                              focusedIndex = i;
                              tableFocus = { ...tableFocus, [block.id]: { row: ri, col: ci } };
                            }}
                            onchange={(e) => replaceBlock(i, setCell(block, ri, ci, e.currentTarget.value))}
                            onkeydown={(e) => onCellKeyDown(i, block, ri, ci, e)}
                          >
                            <option value="" selected={(row[ci] ?? '') === ''}>None</option>
                            {#each listOptions(col.list, row[ci] ?? '') as opt (opt)}
                              <option value={opt} selected={opt === (row[ci] ?? '')}>{opt}</option>
                            {/each}
                          </select>
                        {:else}
                          <input
                            type="text"
                            data-cell={`${block.id}-${ri}-${ci}`}
                            aria-label={`${col.name || `Column ${ci + 1}`}, row ${ri + 1}`}
                            value={row[ci] ?? ''}
                            onfocus={() => {
                              focusedIndex = i;
                              tableFocus = { ...tableFocus, [block.id]: { row: ri, col: ci } };
                            }}
                            oninput={(e) => replaceBlock(i, setCell(block, ri, ci, e.currentTarget.value))}
                            onkeydown={(e) => onCellKeyDown(i, block, ri, ci, e)}
                          />
                        {/if}
                      </td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <div class="table-controls">
            <button
              type="button"
              onclick={() => {
                const updated = addRow(block, cell.row + 1);
                replaceBlock(i, updated);
                void focusCell(block.id, cell.row + 1, cell.col);
              }}
            >Add row</button>
            <button
              type="button"
              onclick={() => {
                const updated = addCol(block, cell.col + 1);
                replaceBlock(i, updated);
                void focusCell(block.id, cell.row, cell.col + 1);
              }}
            >Add column</button>
            <button
              type="button"
              disabled={block.rows.length <= 1}
              onclick={() => {
                const updated = removeRow(block, cell.row);
                replaceBlock(i, updated);
                void focusCell(block.id, Math.min(cell.row, updated.rows.length - 1), cell.col);
              }}
            >Remove row</button>
            <button
              type="button"
              disabled={block.cols.length <= 1}
              onclick={() => {
                const updated = removeCol(block, cell.col);
                replaceBlock(i, updated);
                void focusCell(block.id, cell.row, Math.min(cell.col, updated.cols.length - 1));
              }}
            >Remove column</button>
            <label class="col-type-ctl">
              <span>Column type</span>
              <select
                aria-label="Column type"
                value={activeCol?.list ?? ''}
                onchange={(e) => {
                  const val = e.currentTarget.value;
                  replaceBlock(i, setCol(block, cell.col, { list: val || undefined }));
                }}
              >
                <option value="">Text</option>
                {#if activeCol?.list && !lists.some((l) => l.id === activeCol.list)}
                  <option value={activeCol.list}>Deleted list</option>
                {/if}
                {#each lists as l (l.id)}
                  <option value={l.id}>{l.name}</option>
                {/each}
              </select>
            </label>
            <button
              type="button"
              class="danger-btn"
              onclick={() => {
                const next = removeBlock(blocks, i, makeId);
                save(next);
                void focusBlock(Math.max(0, i - 1), 0);
              }}
            >Remove table</button>
          </div>
        </div>
      {/if}
    {/each}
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
    justify-content: flex-start;
  }

  .close-btn {
    min-height: 44px;
    padding: 0 14px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
  }

  .close-btn:hover {
    background: #454c55;
  }

  .close-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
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
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
  }

  .notepad-toolbar button:hover:not(:disabled) {
    background: #454c55;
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
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }

  .notepad-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 12px 14px 48px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 16px;
  }

  .block-row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  .bullet-dot {
    flex: none;
    width: 6px;
    height: 6px;
    margin-top: 15px;
    margin-left: 6px;
    border-radius: 50%;
    background: var(--text-dim);
  }

  .block-check {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 8px 0 0 2px;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .block-check:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .block-row textarea {
    flex: 1;
    min-width: 0;
    min-height: 36px;
    padding: 6px 8px;
    background: transparent;
    color: var(--text);
    border: 1px solid transparent;
    border-radius: 6px;
    font: inherit;
    line-height: 1.45;
    resize: none;
    overflow: hidden;
  }

  .block-row textarea:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 0;
    background: var(--bg);
  }

  .block-row.is-h1 textarea {
    font-size: 1.5em;
    font-weight: 700;
    line-height: 1.25;
  }

  .block-row.is-h2 textarea {
    font-size: 1.25em;
    font-weight: 700;
    line-height: 1.3;
  }

  .block-row.is-h3 textarea {
    font-size: 1.1em;
    font-weight: 600;
    line-height: 1.35;
  }

  .block-row.is-done textarea {
    text-decoration: line-through;
    color: var(--text-dim);
  }

  .select-block {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    background: var(--bg);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
  }

  .select-label {
    flex: 1 1 110px;
    min-width: 90px;
    min-height: 44px;
    padding: 0 10px;
    background: var(--bar);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: 6px;
    font: inherit;
  }

  .select-value,
  .select-list {
    min-height: 44px;
    padding: 0 8px;
    background: var(--bar);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: 6px;
    font: inherit;
    cursor: pointer;
  }

  .select-value {
    flex: 1 1 110px;
    min-width: 100px;
  }

  .select-list {
    flex: 0 1 auto;
    font-size: 13px;
    color: var(--text-dim);
    max-width: 130px;
  }

  .select-label:focus-visible,
  .select-value:focus-visible,
  .select-list:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .table-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px;
    background: var(--bg);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    max-width: 100%;
  }

  .table-scroll {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .table-scroll table {
    border-collapse: collapse;
    width: max-content;
    min-width: 100%;
  }

  .table-scroll th,
  .table-scroll td {
    border: 1px solid var(--bar-border);
    padding: 0;
    min-width: 120px;
  }

  .table-scroll th {
    background: var(--bar);
  }

  .table-scroll th.active-col {
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  .table-scroll th input,
  .table-scroll td input,
  .table-scroll td select {
    display: block;
    width: 100%;
    min-height: 44px;
    padding: 0 8px;
    background: transparent;
    color: var(--text);
    border: 0;
    font: inherit;
    font-size: 15px;
  }

  .table-scroll th input {
    font-weight: 600;
  }

  .table-scroll td select {
    background: var(--bg);
    cursor: pointer;
  }

  .table-scroll th input:focus-visible,
  .table-scroll td input:focus-visible,
  .table-scroll td select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .table-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .table-controls button,
  .col-type-ctl select {
    min-height: 44px;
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

  .table-controls button:hover:not(:disabled) {
    background: #454c55;
  }

  .table-controls button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .table-controls button.danger-btn {
    color: #ff9b9b;
  }

  .table-controls button:focus-visible,
  .col-type-ctl select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .col-type-ctl {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: var(--text-dim);
  }
</style>
