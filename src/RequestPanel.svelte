<script lang="ts">
  import type { AgentRequest } from './board/types';
  import { addOwnerTurn, lastAgentTurn, needsRun, shortTokens, totalUsage, usageLine } from './board/requests';

  interface Props {
    noteId: string;
    title: string;
    request: AgentRequest | null;
    phone: boolean;
    onChange: (request: AgentRequest | null, tag?: string) => void;
    onClose: () => void;
  }

  let { noteId, title, request, phone, onChange, onClose }: Props = $props();

  let reply = $state('');
  let confirmRemove = $state(false);
  let panel: HTMLDivElement;

  const waiting = $derived(needsRun(request ?? undefined));
  const last = $derived(request ? lastAgentTurn(request) : null);
  const total = $derived(request ? totalUsage(request) : null);
  const outcomeText = { done: 'finished', stopped: 'stopped at its time limit', failed: 'failed' } as const;

  function when(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }

  function setText(text: string) {
    const base = request ?? { text: '', at: new Date().toISOString(), turns: [] };
    onChange({ ...base, text }, `request-${noteId}`);
  }

  function sendReply() {
    if (!request || !reply.trim()) return;
    onChange(addOwnerTurn(request, reply));
    reply = '';
  }

  function remove() {
    if (!confirmRemove) {
      confirmRemove = true;
      return;
    }
    onChange(null);
    onClose();
  }

  // A card with no request opens ready to type it.
  $effect(() => {
    void noteId;
    requestAnimationFrame(() => {
      if (!request?.text) panel?.querySelector<HTMLTextAreaElement>('#req-text')?.focus();
    });
  });

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onClose();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="req menu-like" class:phone role="dialog" aria-label={`Agent request on ${title}`} bind:this={panel}>
  <header>
    <div class="head">
      <strong>Agent request</strong>
      <span>{title}</span>
    </div>
    <button type="button" onclick={onClose}>Close</button>
  </header>
  <div class="body">
    <section>
      <label for="req-text">What should the agent do?</label>
      <textarea
        id="req-text"
        rows="3"
        placeholder="Describe the change. It runs on a branch at the next daily run."
        value={request?.text ?? ''}
        oninput={(e) => setText(e.currentTarget.value)}
      ></textarea>
      {#if request?.text.trim()}
        <p class="status" class:waiting>
          {#if waiting}
            Waiting for the next run (10:05 AM or 8:05 PM).
          {:else if last}
            Agent {outcomeText[last.outcome ?? 'done']} {when(last.at)}.
          {/if}
        </p>
      {/if}
      {#if request?.branch}
        <p class="meta">Branch: <code>{request.branch}</code></p>
      {/if}
    </section>

    {#if request && request.turns.length}
      <section class="turns" aria-label="Replies">
        {#each request.turns as turn, i (i)}
          <article class:agent={turn.from === 'agent'}>
            <div class="who">
              <span>{turn.from === 'agent' ? 'Agent' : 'You'}</span>
              <span>{when(turn.at)}</span>
            </div>
            <p class="text">{turn.text}</p>
            {#if turn.usage}
              <p class="usage">Used: {usageLine(turn.usage)}</p>
            {/if}
          </article>
        {/each}
      </section>
    {/if}

    {#if total && total.runs > 1}
      <p class="meta">
        All {total.runs} runs: {total.weekPct !== null ? `week +${total.weekPct}%, ` : ''}{shortTokens(total.tokens)} tokens.
      </p>
    {/if}

    {#if request && last && !waiting}
      <section>
        <label for="req-reply">Your reply (the agent picks it up next run)</label>
        <textarea id="req-reply" rows="2" bind:value={reply}></textarea>
        <button type="button" class="primary" disabled={!reply.trim()} onclick={sendReply}>Send reply</button>
      </section>
    {/if}

    {#if request}
      <div class="actions">
        <button type="button" class="danger" onclick={remove}>
          {confirmRemove ? 'Remove for good? Tap again' : 'Remove request'}
        </button>
      </div>
      <p class="meta">Removing makes this a normal card again. Any branch stays in git.</p>
    {/if}
  </div>
</div>

<style>
  .req {
    position: fixed;
    top: calc(var(--bar-h, 64px) + 12px);
    right: calc(12px + var(--right-inset, 0px));
    width: min(400px, calc(100vw - 24px));
    max-height: calc(100dvh - var(--bar-h, 64px) - 90px);
    display: flex;
    flex-direction: column;
    background: var(--bar);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    z-index: 36;
  }

  .req.phone {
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
    gap: 16px;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  label {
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

  .status {
    margin: 0;
    font-size: 14px;
  }

  /* Waiting on an agent uses the agent hue, like a waiting question. */
  .status.waiting {
    color: var(--ask);
    font-weight: 600;
  }

  .meta {
    margin: 0;
    font-size: 13px;
    color: var(--text-dim);
  }

  .turns {
    gap: 12px;
  }

  article {
    padding-left: 10px;
    border-left: 2px solid var(--bar-border);
  }

  /* The agent's reports get the agent hue on their edge so the back-and-forth reads at a glance. */
  article.agent {
    border-left-color: var(--ask);
  }

  .who {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
    color: var(--text-dim);
  }

  .who span:first-child {
    font-weight: 600;
    color: var(--text);
  }

  .text {
    margin: 4px 0 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.4;
  }

  .usage {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--text-dim);
  }

  code {
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    justify-content: flex-start;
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

  section > button {
    align-self: flex-start;
  }

  .primary {
    background: var(--btn-primary);
    color: var(--btn-primary-text);
    font-weight: 600;
  }

  .primary:hover:not(:disabled) {
    background: var(--btn-primary-hover);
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
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
