<script lang="ts">
  import { onMount, tick as svelteTick } from 'svelte';
  import { seedBoard } from './board/seed';
  import { createView, type Insets, type View } from './board/view';
  import { attachInput } from './board/input';
  import { pathOf } from './board/model';
  import { ancestorIds, bucketOptions, buildRows } from './board/tree';
  import Details from './Details.svelte';

  let boardEl: HTMLDivElement;
  let canvasEl: HTMLCanvasElement;
  let panelEl = $state<HTMLElement | undefined>();
  let view: View | undefined;
  let draft = $state('');
  let target = $state('');
  let drawing = $state(false);
  let panelOpen = $state(false);
  let fontSize = $state(15);
  let filter = $state('');
  let expanded = $state(new Set<string>());
  let version = $state(0);
  let barHeight = $state(65);
  let sel = $state<{ id: string; title: string; path: string } | null>(null);
  let lastSelId: string | null = null;

  const rows = $derived.by(() => {
    version;
    return view ? buildRows(view.board, expanded, filter) : [];
  });
  const options = $derived.by(() => {
    version;
    return view ? bucketOptions(view.board) : [];
  });

  function refresh() {
    version++;
    const id = view?.getSelected();
    const item = id && view ? view.board.items[id] : null;
    if (!view || !item) {
      sel = null;
      lastSelId = null;
      return;
    }
    const path = pathOf(view.board, item.id);
    sel = { id: item.id, title: item.title, path: path.length ? path.join(' > ') : 'Top level' };
    if (item.id !== lastSelId) {
      lastSelId = item.id;
      // Follow the selection: the picker points at the bucket it sits in, and the tree reveals it.
      target = item.kind === 'bucket' ? item.id : (item.parent ?? '');
      const open = ancestorIds(view.board, item.id);
      if (open.some((a) => !expanded.has(a))) expanded = new Set([...expanded, ...open]);
      revealRow(item.id);
    }
  }

  async function revealRow(id: string) {
    await svelteTick();
    panelEl?.querySelector(`[data-row="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function insets(): Insets {
    if (!panelOpen || !panelEl) return { left: 0, bottom: 0 };
    const r = panelEl.getBoundingClientRect();
    return window.matchMedia('(max-width: 700px)').matches
      ? { left: 0, bottom: r.height }
      : { left: r.width, bottom: 0 };
  }

  onMount(() => {
    view = createView(boardEl, canvasEl, seedBoard(), { x: 0, y: 0, zoom: 1 });
    const { width, height } = view.size();
    view.camera.x = width / 2;
    view.camera.y = height / 2;
    view.cameraChanged();
    view.hooks.change = refresh;
    view.hooks.drawMode = (on) => (drawing = on);
    refresh();
    const detach = attachInput(view);
    return () => {
      detach();
      view?.destroy();
    };
  });

  function addNote(e: SubmitEvent) {
    e.preventDefault();
    const title = draft.trim();
    if (!title || !view) return;
    const parent = target && view.board.items[target] ? target : null;
    view.addNote(title, parent);
    draft = '';
  }

  function toggleRow(id: string) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded = next;
  }
</script>

<div class="shell" style:--bar-h="{barHeight}px" style:--strip-h="{sel ? 68 : 0}px">
  <div class="board" bind:this={boardEl}>
    <canvas class="dots" bind:this={canvasEl}></canvas>
  </div>
  <form class="topbar" onsubmit={addNote} bind:clientHeight={barHeight}>
    <div class="field grow">
      <label for="new-note">New note</label>
      <input id="new-note" type="text" placeholder="Type a note, press Enter" autocomplete="off" bind:value={draft} />
    </div>
    <div class="field">
      <label for="add-to">Add to</label>
      <select id="add-to" bind:value={target}>
        <option value="">Canvas (top level)</option>
        {#each options as o (o.id)}
          <option value={o.id}>{o.label}</option>
        {/each}
      </select>
    </div>
    <button type="button" class="toggle" aria-pressed={drawing} onclick={() => view?.setDrawMode(!drawing)}>Draw bucket</button>
    <button type="button" onclick={() => view?.fitAll(insets())}>Fit all</button>
    <button type="button" class="toggle" aria-pressed={panelOpen} onclick={() => (panelOpen = !panelOpen)}>Details</button>
  </form>
  {#if panelOpen}
    <Details
      {rows}
      selectedId={sel?.id ?? null}
      {fontSize}
      bind:filter
      bind:panel={panelEl}
      onToggle={toggleRow}
      onSelect={(id) => view?.setSelected(id)}
      onZoom={(id) => view?.zoomTo(id, insets())}
      onRename={(id, title) => view?.setTitle(id, title)}
      onFont={(d) => (fontSize = Math.min(28, Math.max(12, fontSize + d)))}
    />
  {/if}
  {#if sel}
    <div class="strip" class:with-panel={panelOpen} role="status">
      <div class="strip-text">
        <span class="strip-title">{sel.title}</span>
        <span class="strip-path">{sel.path}</span>
      </div>
      <button type="button" onclick={() => view?.startRename(sel!.id)}>Rename</button>
      <button type="button" onclick={() => view?.removeItem(sel!.id)}>Delete</button>
    </div>
  {/if}
</div>

<style>
  .topbar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 10px 12px;
    background: var(--bar);
    border-bottom: 1px solid var(--bar-border);
    z-index: 20;
  }

  .field {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .field.grow {
    flex: 1 1 220px;
  }

  .topbar label {
    color: var(--text-dim);
    white-space: nowrap;
  }

  .topbar input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 12px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
  }

  .topbar input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .topbar select {
    min-height: 44px;
    max-width: 220px;
    padding: 0 8px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
  }

  .topbar select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .topbar button,
  .strip button {
    min-height: 44px;
    padding: 0 16px;
    background: var(--note);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
  }

  .topbar button:hover,
  .strip button:hover {
    background: #454c55;
  }

  .topbar button:focus-visible,
  .strip button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .topbar .toggle[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }

  .strip {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    background: var(--bar);
    border-top: 1px solid var(--bar-border);
    z-index: 10;
  }

  .strip-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .strip-title {
    font-weight: 600;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .strip-path {
    color: var(--text-dim);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  @media (max-width: 480px) {
    .topbar label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
</style>
