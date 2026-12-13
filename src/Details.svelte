<script lang="ts">
  import type { Row } from './board/tree';

  interface Props {
    rows: Row[];
    selectedId: string | null;
    fontSize: number;
    filter: string;
    panel?: HTMLElement;
    onToggle: (id: string) => void;
    onSelect: (id: string) => void;
    onZoom: (id: string) => void;
    onRename: (id: string, title: string) => void;
    onFont: (delta: number) => void;
  }

  let {
    rows,
    selectedId,
    fontSize,
    filter = $bindable(''),
    panel = $bindable(),
    onToggle,
    onSelect,
    onZoom,
    onRename,
    onFont,
  }: Props = $props();

  const HOLD_MS = 500;
  const DOUBLE_MS = 350;
  let renamingId = $state<string | null>(null);
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let holdStart = { x: 0, y: 0 };
  let heldFired = false;
  let lastTap = { id: '', time: 0 };

  function cancelHold() {
    clearTimeout(holdTimer);
    holdTimer = undefined;
  }

  function down(e: PointerEvent, id: string) {
    heldFired = false;
    holdStart = { x: e.clientX, y: e.clientY };
    cancelHold();
    holdTimer = setTimeout(() => {
      heldFired = true;
      onSelect(id);
      renamingId = id;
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

<aside class="panel" bind:this={panel} style:--tree-font="{fontSize}px" aria-label="Details">
  <div class="panel-head">
    <label class="panel-label" for="tree-filter">Filter</label>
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
        class:bucket={row.kind === 'bucket'}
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
            onpointerdown={(e) => down(e, row.id)}
            onpointermove={move}
            onpointerup={cancelHold}
            onpointercancel={cancelHold}
            onpointerleave={cancelHold}
            oncontextmenu={(e) => e.preventDefault()}
            onclick={() => click(row.id)}
          >{row.title}</button>
        {/if}
      </div>
    {:else}
      <p class="empty">
        {filter.trim() ? `Nothing matches "${filter.trim()}". Clear the filter to see everything.` : 'The canvas is empty. Add a note from the top bar.'}
      </p>
    {/each}
  </div>
  <p class="hint">Double click to zoom to an item. Hold to rename.</p>
</aside>
