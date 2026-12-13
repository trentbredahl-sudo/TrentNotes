<script lang="ts">
  import { tick } from 'svelte';
  import type { Block } from './board/types';
  import {
    backspaceAtStart,
    ensureDoc,
    isTextLike,
    newBlock,
    pasteText,
    setType,
    shortcut,
    splitBlock,
    toggleDone,
  } from './board/doc';

  export interface NotepadNote {
    id: string;
    title: string;
    label: string;
    path: string;
    doc?: Block[];
  }

  interface Props {
    note: NotepadNote;
    phone: boolean;
    panel?: HTMLElement;
    onClose: () => void;
    onRename: (id: string, title: string, tag?: string) => void;
    onUpdateDoc: (id: string, doc: Block[], tag?: string) => void;
  }

  let { note, phone, panel = $bindable(), onClose, onRename, onUpdateDoc }: Props = $props();

  let bodyEl = $state<HTMLDivElement | undefined>();
  let focusedIndex = $state(0);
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
    if (e.key === 'Escape') return; // let window handler close notepad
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
    overflow: auto;
    padding: 12px 14px 48px;
    display: flex;
    flex-direction: column;
    gap: 4px;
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
</style>
