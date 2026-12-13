<script lang="ts">
  import { tick } from 'svelte';
  import type { Block } from './board/types';
  import { ensureDoc } from './board/doc';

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
  let blockCounter = 0;
  const makeId = () => `b${Date.now().toString(36)}${blockCounter++}`;

  const blocks = $derived(ensureDoc(note.doc, makeId));

  $effect(() => {
    const id = note.id;
    id;
    void tick().then(() => {
      const first = bodyEl?.querySelector<HTMLElement>('[data-block-input]');
      first?.focus();
    });
  });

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

  <div class="notepad-body" bind:this={bodyEl}>
    {#each blocks as block, i (block.id)}
      {#if 'text' in block}
        <div class="block-row">
          <textarea
            rows="1"
            data-block-input={i}
            aria-label={`Text, line ${i + 1}`}
            value={block.text}
            oninput={(e) => {
              const val = e.currentTarget.value.replace(/\r?\n/g, '');
              const next = blocks.map((b, idx) =>
                idx === i && 'text' in b ? { ...b, text: val } : b,
              );
              onUpdateDoc(note.id, next, `doc-${note.id}`);
            }}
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

  .notepad-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 12px 14px 48px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .block-row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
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
    font-size: 16px;
    line-height: 1.45;
    resize: none;
    overflow: hidden;
  }

  .block-row textarea:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 0;
    background: var(--bg);
  }
</style>
