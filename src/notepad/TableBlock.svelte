<script lang="ts">
  import { tick } from 'svelte';
  import type { OptionList } from '../board/types';
  import { addCol, addRow, removeCol, removeRow, setCell, setCol, type TableBlock } from '../board/doc';
  import { optionsFor } from '../board/lists';

  interface Props {
    block: TableBlock;
    lists: OptionList[];
    onChange: (block: TableBlock) => void;
    onRemove: () => void;
  }

  let { block, lists, onChange, onRemove }: Props = $props();

  let rootEl = $state<HTMLDivElement | undefined>();
  let focusPos = $state({ row: 0, col: 0 });

  const cell = $derived({
    row: Math.max(0, Math.min(focusPos.row, block.rows.length - 1)),
    col: Math.max(0, Math.min(focusPos.col, block.cols.length - 1)),
  });
  const activeCol = $derived(block.cols[cell.col]);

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

  async function focusCell(row: number, col: number) {
    focusPos = { row, col };
    await tick();
    const el = rootEl?.querySelector<HTMLElement>(`[data-cell="${row}-${col}"]`);
    el?.focus();
  }

  function onCellKeyDown(row: number, col: number, e: KeyboardEvent) {
    if (e.key === 'Escape') return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (row < block.rows.length - 1) {
        void focusCell(row + 1, col);
      } else {
        const updated = addRow(block, block.rows.length);
        onChange(updated);
        void focusCell(row + 1, col);
      }
    }
  }
</script>

<div class="table-block" bind:this={rootEl}>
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
                  focusPos = { row: cell.row, col: ci };
                }}
                oninput={(e) => onChange(setCol(block, ci, { name: e.currentTarget.value }))}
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
                    data-cell={`${ri}-${ci}`}
                    aria-label={`${col.name || `Column ${ci + 1}`}, row ${ri + 1}`}
                    value={row[ci] ?? ''}
                    use:syncSelect={row[ci] ?? ''}
                    onfocus={() => {
                      focusPos = { row: ri, col: ci };
                    }}
                    onchange={(e) => onChange(setCell(block, ri, ci, e.currentTarget.value))}
                    onkeydown={(e) => onCellKeyDown(ri, ci, e)}
                  >
                    <option value="" selected={(row[ci] ?? '') === ''}>None</option>
                    {#each listOptions(col.list, row[ci] ?? '') as opt (opt)}
                      <option value={opt} selected={opt === (row[ci] ?? '')}>{opt}</option>
                    {/each}
                  </select>
                {:else}
                  <input
                    type="text"
                    data-cell={`${ri}-${ci}`}
                    aria-label={`${col.name || `Column ${ci + 1}`}, row ${ri + 1}`}
                    value={row[ci] ?? ''}
                    onfocus={() => {
                      focusPos = { row: ri, col: ci };
                    }}
                    oninput={(e) => onChange(setCell(block, ri, ci, e.currentTarget.value))}
                    onkeydown={(e) => onCellKeyDown(ri, ci, e)}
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
        onChange(updated);
        void focusCell(cell.row + 1, cell.col);
      }}
    >Add row</button>
    <button
      type="button"
      onclick={() => {
        const updated = addCol(block, cell.col + 1);
        onChange(updated);
        void focusCell(cell.row, cell.col + 1);
      }}
    >Add column</button>
    <button
      type="button"
      disabled={block.rows.length <= 1}
      onclick={() => {
        const updated = removeRow(block, cell.row);
        onChange(updated);
        void focusCell(Math.min(cell.row, updated.rows.length - 1), cell.col);
      }}
    >Remove row</button>
    <button
      type="button"
      disabled={block.cols.length <= 1}
      onclick={() => {
        const updated = removeCol(block, cell.col);
        onChange(updated);
        void focusCell(cell.row, Math.min(cell.col, updated.cols.length - 1));
      }}
    >Remove column</button>
    <label class="col-type-ctl">
      <span>Column type</span>
      <select
        aria-label="Column type"
        value={activeCol?.list ?? ''}
        onchange={(e) => {
          const val = e.currentTarget.value;
          onChange(setCol(block, cell.col, { list: val || undefined }));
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
    <button type="button" class="danger-btn" onclick={onRemove}>Remove table</button>
  </div>
</div>

<style>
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

  .table-controls button {
    background: var(--btn-face);
    color: var(--btn-text);
    border-color: var(--bevel);
    border-radius: var(--btn-radius);
    transition: var(--btn-ease);
  }

  .table-controls button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  .table-controls button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  .table-controls button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .table-controls button.danger-btn {
    color: var(--btn-danger);
    border-color: var(--btn-danger);
  }

  .table-controls button.danger-btn:hover:not(:disabled) {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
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
