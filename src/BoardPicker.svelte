<script lang="ts">
  import type { BoardMeta } from './board/boards';

  interface Props {
    boards: BoardMeta[]; // live boards only
    openId: string;
    onSwitch: (id: string) => void;
    onCreate: (name: string, project: boolean) => void;
    onRename: (id: string, name: string) => void;
    onDelete: (id: string) => void;
  }

  let { boards, openId, onSwitch, onCreate, onRename, onDelete }: Props = $props();

  let step = $state<'idle' | 'new' | 'project' | 'rename' | 'delete'>('idle');
  const naming = $derived(step === 'new' || step === 'project');
  let draft = $state('');
  const current = $derived(boards.find((b) => b.id === openId));
  const placeholder = $derived(
    step === 'project' ? 'Project name' : step === 'new' ? 'New board name' : 'Board name',
  );

  function focusSelect(node: HTMLInputElement) {
    node.focus();
    node.select();
  }

  function begin(next: 'new' | 'project' | 'rename' | 'delete') {
    step = next;
    draft = next === 'rename' ? (current?.name ?? '') : '';
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    if (naming) onCreate(name, step === 'project');
    else if (step === 'rename' && current && name !== current.name) onRename(current.id, name);
    step = 'idle';
  }
</script>

<div class="picker">
  <label class="sr-only" for="board-pick">Board</label>
  <select
    id="board-pick"
    value={openId}
    onchange={(e) => {
      step = 'idle';
      onSwitch(e.currentTarget.value);
    }}
  >
    {#each boards as b (b.id)}
      <option value={b.id}>{b.name}</option>
    {/each}
  </select>

  {#if step === 'idle'}
    <div class="row">
      <button type="button" aria-label="New board" onclick={() => begin('new')}>New</button>
      <button type="button" aria-label="New project board" onclick={() => begin('project')}>Project</button>
      <button type="button" onclick={() => begin('rename')}>Rename</button>
      <button type="button" onclick={() => begin('delete')} disabled={boards.length < 2}>Delete</button>
    </div>
  {:else if step === 'delete'}
    <div class="confirm">
      <p>Move "{current?.name}" to the bin? You can restore it from the Recycle bin.</p>
      <div class="row">
        <button
          type="button"
          class="danger"
          onclick={() => {
            step = 'idle';
            onDelete(openId);
          }}>Delete board</button>
        <button type="button" onclick={() => (step = 'idle')}>Cancel</button>
      </div>
    </div>
  {:else}
    <form class="row" onsubmit={submit}>
      <label class="sr-only" for="board-name">{placeholder}</label>
      <input
        id="board-name"
        type="text"
        {placeholder}
        autocomplete="off"
        enterkeyhint="done"
        bind:value={draft}
        use:focusSelect
        onkeydown={(e) => {
          if (e.key === 'Escape') step = 'idle';
        }}
      />
      <button type="submit" disabled={!draft.trim()}>{naming ? 'Create' : 'Save'}</button>
      <button type="button" onclick={() => (step = 'idle')}>Cancel</button>
    </form>
  {/if}
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 8px 0;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  select,
  input {
    min-height: 44px;
    min-width: 0;
    padding: 0 10px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
    font-weight: 600;
  }

  input {
    flex: 1;
    font-weight: 400;
  }

  .row {
    display: flex;
    gap: 6px;
  }

  button {
    flex: 1;
    min-height: 44px;
    padding: 0 8px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
  }

  form button {
    flex: none;
  }

  button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .danger {
    color: #ff9b9b;
  }

  .confirm p {
    margin: 0 0 6px;
    color: var(--text-dim);
    font-size: 14px;
  }

  select:focus-visible,
  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
