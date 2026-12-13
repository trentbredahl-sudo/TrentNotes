<script lang="ts">
  import { onMount } from 'svelte';
  import { seedBoard } from './board/seed';
  import { createView, type View } from './board/view';
  import { attachInput } from './board/input';
  import { pathOf } from './board/model';

  let boardEl: HTMLDivElement;
  let canvasEl: HTMLCanvasElement;
  let view: View | undefined;
  let draft = $state('');
  let drawing = $state(false);
  let sel = $state<{ id: string; title: string; path: string; kind: string } | null>(null);

  function refresh() {
    const id = view?.getSelected();
    const item = id && view ? view.board.items[id] : null;
    if (!view || !item) {
      sel = null;
      return;
    }
    const path = pathOf(view.board, item.id);
    sel = {
      id: item.id,
      title: item.title,
      kind: item.kind,
      path: path.length ? path.join(' > ') : 'Top level',
    };
  }

  onMount(() => {
    view = createView(boardEl, canvasEl, seedBoard(), { x: 0, y: 0, zoom: 1 });
    const { width, height } = view.size();
    view.camera.x = width / 2;
    view.camera.y = height / 2;
    view.cameraChanged();
    view.hooks.change = refresh;
    view.hooks.drawMode = (on) => (drawing = on);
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
    view.addNote(title);
    draft = '';
  }

  function toggleDraw() {
    view?.setDrawMode(!drawing);
  }
</script>

<div class="shell">
  <div class="board" bind:this={boardEl}>
    <canvas class="dots" bind:this={canvasEl}></canvas>
  </div>
  <form class="topbar" onsubmit={addNote}>
    <label for="new-note">New note</label>
    <input id="new-note" type="text" placeholder="Type a note, press Enter" autocomplete="off" bind:value={draft} />
    <button type="button" class="toggle" aria-pressed={drawing} onclick={toggleDraw}>Draw bucket</button>
    <button type="button" onclick={() => view?.fitAll()}>Fit all</button>
  </form>
  {#if sel}
    <div class="strip" role="status">
      <div class="strip-text">
        <span class="strip-title">{sel.title}</span>
        <span class="strip-path">{sel.path}</span>
      </div>
      <button type="button" onclick={() => view?.startRename(sel!.id)}>Rename</button>
      <button type="button" onclick={() => view?.removeItem(sel!.id)}>Delete</button>
    </div>
  {/if}
</div>
