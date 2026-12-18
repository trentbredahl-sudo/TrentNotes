<script lang="ts">
  import { onMount } from 'svelte';
  import type { Pic } from './board/types';
  import { cleanCrop, dragCrop, shownPart, type CropHandle, type Rect } from './board/pics';
  import { pictureUrl } from './pictures';

  interface Props {
    pic: Pic;
    title: string;
    onApply: (crop: Rect | null) => void;
    onClose: () => void;
  }

  let { pic, title, onApply, onClose }: Props = $props();

  const CORNERS: { id: CropHandle; name: string }[] = [
    { id: 'nw', name: 'Top left corner' },
    { id: 'ne', name: 'Top right corner' },
    { id: 'sw', name: 'Bottom left corner' },
    { id: 'se', name: 'Bottom right corner' },
  ];

  let url = $state<string | null>(null);
  let missing = $state(false);
  let areaW = $state(0);
  let areaH = $state(0);
  // svelte-ignore state_referenced_locally
  let crop = $state<Rect>({ ...shownPart(pic) });
  let drag: { handle: CropHandle; x: number; y: number; from: Rect } | null = null;
  let dialog: HTMLDivElement;

  /** Screen px per picture px. Small pictures are enlarged, up to 4 times. */
  const scale = $derived(Math.min(areaW / pic.w, areaH / pic.h, 4) || 0);
  const whole = $derived(cleanCrop(crop, pic.w, pic.h) === null);

  onMount(() => {
    pictureUrl(pic.id).then(
      (u) => {
        url = u;
        missing = u === null;
      },
      () => (missing = true),
    );
    dialog.focus();
  });

  function start(e: PointerEvent, handle: CropHandle) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { handle, x: e.clientX, y: e.clientY, from: { ...crop } };
  }

  function move(e: PointerEvent) {
    if (!drag || !scale) return;
    e.stopPropagation();
    crop = dragCrop(drag.from, drag.handle, (e.clientX - drag.x) / scale, (e.clientY - drag.y) / scale, pic.w, pic.h);
  }

  function nudge(e: KeyboardEvent, handle: CropHandle) {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 1 : Math.max(1, Math.round(Math.max(pic.w, pic.h) / 100));
    crop = dragCrop(crop, handle, dir[0] * step, dir[1] * step, pic.w, pic.h);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Tab') {
      // Keep the keyboard inside the dialog.
      const stops = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === dialog)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="crop menu-like" role="dialog" aria-modal="true" aria-label={`Crop ${title}`} tabindex="-1" bind:this={dialog}>
  <div class="area" bind:clientWidth={areaW} bind:clientHeight={areaH}>
    {#if missing}
      <p>This picture is not on this device yet. Open the app with sync on, wait for it to appear, then crop it.</p>
    {:else if url && scale}
      <div class="stage" style:width="{pic.w * scale}px" style:height="{pic.h * scale}px">
        <img src={url} alt={title} width={pic.w} height={pic.h} draggable="false" />
        <div class="shade">
          <div
            style:left="{crop.x * scale}px"
            style:top="{crop.y * scale}px"
            style:width="{crop.w * scale}px"
            style:height="{crop.h * scale}px"
          ></div>
        </div>
        <div
          class="box"
          style:left="{crop.x * scale}px"
          style:top="{crop.y * scale}px"
          style:width="{crop.w * scale}px"
          style:height="{crop.h * scale}px"
        >
          <button
            type="button"
            class="mover"
            aria-label="Move the crop. Drag, or use the arrow keys."
            onpointerdown={(e) => start(e, 'move')}
            onpointermove={move}
            onpointerup={() => (drag = null)}
            onpointercancel={() => (drag = null)}
            onkeydown={(e) => nudge(e, 'move')}
          ></button>
          {#each CORNERS as c (c.id)}
            <button
              type="button"
              class="corner {c.id}"
              aria-label={`${c.name}. Drag, or use the arrow keys.`}
              onpointerdown={(e) => start(e, c.id)}
              onpointermove={move}
              onpointerup={() => (drag = null)}
              onpointercancel={() => (drag = null)}
              onkeydown={(e) => nudge(e, c.id)}
            ></button>
          {/each}
        </div>
      </div>
    {:else}
      <p>Loading the picture.</p>
    {/if}
  </div>
  <div class="bar">
    <span>{Math.round(crop.w)} by {Math.round(crop.h)} px. The original picture is kept.</span>
    <div class="buttons">
      <button type="button" disabled={whole} onclick={() => (crop = { x: 0, y: 0, w: pic.w, h: pic.h })}>Whole picture</button>
      <button type="button" onclick={onClose}>Cancel</button>
      <button type="button" class="main" disabled={missing} onclick={() => onApply(cleanCrop(crop, pic.w, pic.h))}>Crop</button>
    </div>
  </div>
</div>

<style>
  .crop {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    outline: none;
  }

  .area {
    flex: 1;
    min-height: 0;
    /* Room for the corner handles, which stick out past the picture. */
    margin: 28px;
    display: grid;
    place-items: center;
    touch-action: none;
  }

  .area p {
    max-width: 320px;
    color: var(--text-dim);
    text-align: center;
  }

  .stage {
    position: relative;
    user-select: none;
    -webkit-user-select: none;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
  }

  .shade {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  /* The huge shadow dims everything that will be cut away. */
  .shade div {
    position: absolute;
    box-shadow: 0 0 0 9999px rgba(10, 11, 13, 0.66);
  }

  .box {
    position: absolute;
    box-shadow: 0 0 0 2px var(--accent);
  }

  .box button {
    position: absolute;
    min-height: 0;
    padding: 0;
    background: none;
    border: 0;
    touch-action: none;
  }

  .mover {
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: move;
  }

  .corner {
    width: 44px;
    height: 44px;
  }

  .corner::after {
    content: '';
    position: absolute;
    inset: 15px;
    background: var(--accent);
    border: 2px solid var(--bg);
    border-radius: 50%;
  }

  .nw {
    left: -22px;
    top: -22px;
    cursor: nwse-resize;
  }

  .ne {
    right: -22px;
    top: -22px;
    cursor: nesw-resize;
  }

  .sw {
    left: -22px;
    bottom: -22px;
    cursor: nesw-resize;
  }

  .se {
    right: -22px;
    bottom: -22px;
    cursor: nwse-resize;
  }

  .bar {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    padding: 10px 14px calc(10px + env(safe-area-inset-bottom, 0px));
    background: var(--bar);
    border-top: 1px solid var(--bar-border);
  }

  .bar span {
    color: var(--text-dim);
    font-size: 14px;
  }

  .buttons {
    display: flex;
    gap: 8px;
  }

  .buttons button {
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

  .buttons button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  .buttons button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  .buttons button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .buttons .main {
    background: var(--btn-primary);
    color: var(--btn-primary-text);
    font-weight: 600;
  }

  .buttons .main:hover:not(:disabled) {
    background: var(--btn-primary-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .mover:focus-visible {
    outline-offset: -6px;
  }
</style>
