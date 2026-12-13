<script lang="ts">
  import { onMount } from 'svelte';
  import { seedBoard } from './board/seed';
  import { createView, type View } from './board/view';
  import { attachInput } from './board/input';

  let boardEl: HTMLDivElement;
  let canvasEl: HTMLCanvasElement;
  let view: View | undefined;
  let draft = $state('');

  onMount(() => {
    view = createView(boardEl, canvasEl, seedBoard(), { x: 0, y: 0, zoom: 1 });
    const { width, height } = view.size();
    view.camera.x = width / 2;
    view.camera.y = height / 2;
    view.cameraChanged();
    const detach = attachInput(view, () => {});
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
</script>

<div class="shell">
  <div class="board" bind:this={boardEl}>
    <canvas class="dots" bind:this={canvasEl}></canvas>
  </div>
  <form class="topbar" onsubmit={addNote}>
    <label for="new-note">New note</label>
    <input id="new-note" type="text" placeholder="Type a note, press Enter" autocomplete="off" bind:value={draft} />
  </form>
</div>
