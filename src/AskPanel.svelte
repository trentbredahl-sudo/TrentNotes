<script lang="ts">
  import type { Ask } from './board/types';
  import { isWaiting } from './board/asks';

  interface Props {
    noteId: string;
    title: string;
    asks: Ask[];
    phone: boolean;
    onChange: (asks: Ask[], tag?: string) => void;
    onClose: () => void;
  }

  let { noteId, title, asks, phone, onChange, onClose }: Props = $props();

  let panel: HTMLDivElement;
  let counter = 0;

  const newAsk = (): Ask => ({ id: `q${Date.now().toString(36)}${counter++}`, from: 'owner', q: '', a: '' });

  function patch(id: string, change: Partial<Ask>, tag?: string) {
    onChange(
      asks.map((a) => {
        if (a.id !== id) return a;
        const next = { ...a, ...change };
        if (!next.urgent) delete next.urgent;
        return next;
      }),
      tag,
    );
  }

  async function add() {
    const ask = newAsk();
    onChange([...asks, ask]);
    requestAnimationFrame(() => panel?.querySelector<HTMLTextAreaElement>(`#ask-q-${ask.id}`)?.focus());
  }

  // A note with no questions opens ready to type the first one.
  $effect(() => {
    void noteId;
    if (asks.length === 0) void add();
  });

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onClose();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="asks menu-like" class:phone role="dialog" aria-label={`Questions on ${title}`} bind:this={panel}>
  <header>
    <div class="head">
      <strong>Agent questions</strong>
      <span>{title}</span>
    </div>
    <button type="button" onclick={onClose}>Close</button>
  </header>
  <div class="body">
    {#each asks as ask (ask.id)}
      <section class:waiting={isWaiting(ask)}>
        <div class="meta">
          <span>{ask.from === 'owner' ? 'You ask an agent' : 'An agent asks you'}</span>
          <span class="state">{isWaiting(ask) ? 'Waiting for an answer' : 'Answered'}</span>
        </div>
        <label for={`ask-q-${ask.id}`}>Question</label>
        <textarea
          id={`ask-q-${ask.id}`}
          rows="2"
          value={ask.q}
          oninput={(e) => patch(ask.id, { q: e.currentTarget.value }, `ask-${ask.id}`)}
        ></textarea>
        <label for={`ask-a-${ask.id}`}>{ask.from === 'owner' ? 'Agent answer' : 'Your answer'}</label>
        <textarea
          id={`ask-a-${ask.id}`}
          rows="2"
          placeholder={ask.from === 'owner' ? 'An agent fills this in' : 'Type your answer'}
          value={ask.a}
          oninput={(e) => patch(ask.id, { a: e.currentTarget.value }, `ask-${ask.id}`)}
        ></textarea>
        <div class="actions">
          <label class="check">
            <input
              type="checkbox"
              checked={Boolean(ask.urgent)}
              onchange={(e) => patch(ask.id, { urgent: e.currentTarget.checked || undefined })}
            />
            <span>Urgent</span>
          </label>
          <button type="button" class="danger" onclick={() => onChange(asks.filter((a) => a.id !== ask.id))}>Remove</button>
        </div>
      </section>
    {/each}
    <button type="button" class="add" onclick={add}>Add question</button>
  </div>
</div>

<style>
  .asks {
    position: fixed;
    top: calc(var(--bar-h, 64px) + 12px);
    right: calc(12px + var(--right-inset, 0px));
    width: min(380px, calc(100vw - 24px));
    max-height: calc(100dvh - var(--bar-h, 64px) - 90px);
    display: flex;
    flex-direction: column;
    background: var(--bar);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    z-index: 36;
  }

  .asks.phone {
    inset: auto 0 0 0;
    width: 100%;
    max-height: 80dvh;
    border-radius: var(--radius) var(--radius) 0 0;
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--bar-border);
  }

  .head {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .head span {
    color: var(--text-dim);
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .body {
    overflow-y: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .meta {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
    color: var(--text-dim);
  }

  section.waiting .state {
    color: var(--ask);
    font-weight: 600;
  }

  section > label {
    margin-top: 4px;
    font-size: 13px;
    color: var(--text-dim);
  }

  textarea {
    width: 100%;
    min-height: 60px;
    padding: 8px 10px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
    font-size: 16px;
    line-height: 1.35;
    resize: vertical;
    field-sizing: content;
  }

  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    cursor: pointer;
  }

  .check input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
  }

  button {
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

  button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .danger {
    color: var(--btn-danger);
    border-color: var(--btn-danger);
  }

  .danger:hover:not(:disabled) {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
  }

  textarea:focus-visible,
  button:focus-visible,
  .check:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
