<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { OptionList } from './board/types';

  interface Props {
    /** Extra settings shown first (the sidebar puts Sync here). */
    top?: Snippet;
    lists: OptionList[];
    onAddList: (name: string) => void;
    onRenameList: (id: string, name: string) => void;
    onRemoveList: (id: string) => void;
    onAddOption: (listId: string, opt: string) => void;
    onRemoveOption: (listId: string, opt: string) => void;
    onRenameOption: (listId: string, from: string, to: string) => void;
  }

  let {
    top,
    lists,
    onAddList,
    onRenameList,
    onRemoveList,
    onAddOption,
    onRemoveOption,
    onRenameOption,
  }: Props = $props();

  let confirmDeleteListId = $state<string | null>(null);
  let optionDrafts = $state<Record<string, string>>({});
</script>

<div class="settings-body">
  {#if top}
    {@render top()}
    <h3 class="lists-title">Dropdown lists</h3>
  {/if}
  {#each lists as list (list.id)}
    <section class="list-card" aria-label={list.name}>
      <div class="list-head">
        <input
          type="text"
          class="list-name"
          aria-label="List name"
          value={list.name}
          oninput={(e) => onRenameList(list.id, e.currentTarget.value)}
        />
        <button
          type="button"
          class="danger-btn"
          onclick={() => (confirmDeleteListId = list.id)}
        >Delete list</button>
      </div>
      {#if confirmDeleteListId === list.id}
        <div class="confirm-box">
          <p>Delete "{list.name}"? Notes keep their current values.</p>
          <div class="confirm-actions">
            <button
              type="button"
              class="danger-btn"
              onclick={() => {
                confirmDeleteListId = null;
                onRemoveList(list.id);
              }}
            >Delete</button>
            <button type="button" onclick={() => (confirmDeleteListId = null)}>Cancel</button>
          </div>
        </div>
      {/if}
      <div class="opt-rows">
        {#each list.options as opt, oi (`${list.id}-${oi}-${opt}`)}
          <div class="opt-row">
            <input
              type="text"
              aria-label={`Option ${oi + 1} in ${list.name}`}
              value={opt}
              onblur={(e) => onRenameOption(list.id, opt, e.currentTarget.value)}
              onkeydown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
            />
            <button type="button" onclick={() => onRemoveOption(list.id, opt)}>Remove</button>
          </div>
        {/each}
      </div>
      <form
        class="opt-add"
        onsubmit={(e) => {
          e.preventDefault();
          const val = (optionDrafts[list.id] ?? '').trim();
          if (!val) return;
          onAddOption(list.id, val);
          optionDrafts = { ...optionDrafts, [list.id]: '' };
        }}
      >
        <input
          type="text"
          placeholder="New option"
          aria-label={`Add option to ${list.name}`}
          value={optionDrafts[list.id] ?? ''}
          oninput={(e) => (optionDrafts = { ...optionDrafts, [list.id]: e.currentTarget.value })}
        />
        <button type="submit" disabled={!(optionDrafts[list.id] ?? '').trim()}>Add option</button>
      </form>
    </section>
  {:else}
    <p class="empty">No lists yet. Add one to use dropdowns.</p>
  {/each}
  <button type="button" class="add-list-btn" onclick={() => onAddList('New list')}>Add list</button>

  <section class="shortcuts" aria-label="Keyboard shortcuts">
    <h3>Keyboard shortcuts</h3>
    <ul>
      <li><kbd>Ctrl+Z</kbd> undo</li>
      <li><kbd>Ctrl+Shift+Z</kbd> or <kbd>Ctrl+Y</kbd> redo</li>
      <li><kbd>Delete</kbd> removes the selection</li>
      <li><kbd>Enter</kbd> or <kbd>F2</kbd> renames or edits</li>
      <li><kbd>Arrow keys</kbd> move the selection</li>
      <li><kbd>Alt</kbd> while dragging skips snapping</li>
      <li><kbd>Escape</kbd> closes or clears</li>
      <li><kbd>Shift+F10</kbd> or <kbd>Menu</kbd> opens the menu</li>
      <li><kbd>Double click</kbd> empty canvas makes a note</li>
    </ul>
  </section>
</div>

<style>
  .settings-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .empty {
    margin: 0;
    padding: 12px 6px;
    color: var(--text-dim);
  }

  .list-card {
    flex: none;
    padding: 8px;
    background: var(--bg);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .list-head,
  .opt-row,
  .opt-add {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .list-head input,
  .opt-row input,
  .opt-add input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 8px;
    background: var(--bar);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
  }

  .list-head input {
    font-weight: 600;
  }

  .list-head input:focus-visible,
  .opt-row input:focus-visible,
  .opt-add input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .opt-rows {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .confirm-box {
    padding: 8px;
    background: var(--bar);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .confirm-box p {
    margin: 0;
    font-size: 13px;
    color: var(--text);
  }

  .confirm-actions {
    display: flex;
    gap: 6px;
  }

  .list-card button,
  .add-list-btn {
    flex: none;
    min-height: 44px;
    padding: 0 10px;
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

  .list-card button:hover:not(:disabled),
  .add-list-btn:hover {
    background: var(--btn-face-hover);
  }

  .list-card button:active:not(:disabled),
  .add-list-btn:active {
    border-color: var(--bevel-pressed);
  }

  .list-card button.danger-btn {
    color: var(--btn-danger);
    border-color: var(--btn-danger);
  }

  .list-card button.danger-btn:hover:not(:disabled) {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
  }

  .list-card button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .list-card button:focus-visible,
  .add-list-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .lists-title {
    margin: 8px 0 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
  }

  .shortcuts {
    flex: none;
    margin-top: 8px;
    padding: 10px 8px 4px;
    border-top: 1px solid var(--bar-border);
  }

  .shortcuts h3 {
    margin: 0 0 8px;
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
  }

  .shortcuts ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13px;
    color: var(--text-dim);
  }

  .shortcuts kbd {
    display: inline-block;
    padding: 1px 5px;
    background: var(--bg);
    border: 1px solid var(--bar-border);
    border-radius: 4px;
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }
</style>
