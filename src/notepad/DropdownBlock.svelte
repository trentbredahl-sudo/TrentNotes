<script lang="ts">
  import { tick } from 'svelte';
  import type { Block, OptionList } from '../board/types';
  import { optionsFor } from '../board/lists';

  type SelectBlock = Extract<Block, { type: 'select' }>;

  interface Props {
    block: SelectBlock;
    lists: OptionList[];
    onChange: (block: SelectBlock) => void;
    onRemove: () => void;
  }

  let { block, lists, onChange, onRemove }: Props = $props();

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

  function patch(changes: Partial<SelectBlock>) {
    onChange({ ...block, ...changes });
  }
</script>

<div class="select-block">
  <input
    type="text"
    class="select-label"
    placeholder="Label"
    aria-label="Dropdown label"
    value={block.text}
    oninput={(e) => patch({ text: e.currentTarget.value })}
  />
  <select
    class="select-value"
    aria-label={`${block.text.trim() || 'Dropdown'} value`}
    value={block.value}
    use:syncSelect={block.value}
    onchange={(e) => patch({ value: e.currentTarget.value })}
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
    onchange={(e) => patch({ list: e.currentTarget.value })}
  >
    {#if !lists.some((l) => l.id === block.list)}
      <option value={block.list}>Deleted list</option>
    {/if}
    {#each lists as l (l.id)}
      <option value={l.id}>{l.name}</option>
    {/each}
  </select>
  <button type="button" class="remove-btn" onclick={onRemove}>Remove</button>
</div>

<style>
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

  .remove-btn {
    min-height: 44px;
    padding: 0 10px;
    background: var(--btn-face);
    color: var(--btn-danger);
    border: 1px solid var(--btn-danger);
    border-radius: var(--btn-radius);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    white-space: nowrap;
    transition: var(--btn-ease);
  }

  .remove-btn:hover {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
  }

  .select-label:focus-visible,
  .select-value:focus-visible,
  .select-list:focus-visible,
  .remove-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
