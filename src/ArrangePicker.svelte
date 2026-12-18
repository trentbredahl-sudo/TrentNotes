<script lang="ts">
  import { LAYOUTS, LAYOUT_NAMES, layoutSlots, type Layout } from './board/arrange';

  interface Props {
    /** How many cards the (first) bucket has, so each preview shows the real number of slots. */
    count: number;
    /** The bucket's size, so the previews have its shape. */
    w: number;
    h: number;
    /** More than one bucket: picking arranges them all and skips the drag step. */
    buckets: number;
    onPick: (layout: Layout) => void;
    onClose: () => void;
  }

  let { count, w, h, buckets, onPick, onClose }: Props = $props();

  // Previews use grid 1 so small buckets still show their true proportions.
  const previews = $derived(
    LAYOUTS.map((l) => {
      const g = layoutSlots(l, w, h, Math.max(2, count), 1);
      const maxX = Math.max(w, ...g.slots.map((s) => s.x + s.w));
      const maxY = Math.max(h, ...g.slots.map((s) => s.y + s.h));
      return { layout: l, slots: g.slots, vw: maxX, vh: maxY };
    }),
  );

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }
</script>

<svelte:window onkeydown={onKeyDown} />

<div class="arrange" role="dialog" aria-label="Arrange cards">
  <div class="head">
    <span class="title">Arrange {buckets > 1 ? `${buckets} buckets` : `${count} cards`}</span>
    <button type="button" class="close" onclick={onClose}>Close</button>
  </div>
  <div class="tiles">
    {#each previews as p (p.layout)}
      <button type="button" class="tile" onclick={() => onPick(p.layout)}>
        <svg viewBox="0 0 {p.vw} {p.vh}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect class="frame" x="0" y="0" width={p.vw} height={p.vh} rx={Math.min(p.vw, p.vh) * 0.04} />
          {#each p.slots as s, i (i)}
            <rect class="slot" x={s.x} y={s.y} width={s.w} height={s.h} rx={Math.min(s.w, s.h) * 0.08} />
          {/each}
        </svg>
        <span>{LAYOUT_NAMES[p.layout]}</span>
      </button>
    {/each}
  </div>
  <p class="hint">
    {buckets > 1 ? 'Each bucket gets the layout, cards in reading order.' : 'Then drag a card onto another to swap them. Done when finished.'}
  </p>
</div>

<style>
  .arrange {
    position: fixed;
    left: calc(50% - var(--right-inset, 0px) / 2);
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    width: min(560px, calc(100vw - var(--right-inset, 0px) - 16px));
    padding: 10px 12px;
    background: var(--bar);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    z-index: 25;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
  }

  .title {
    font-weight: 600;
  }

  .close {
    min-height: 44px;
    padding: 0 14px;
    border: 1px solid;
    border-color: var(--bevel);
    border-radius: var(--btn-radius);
    background: var(--btn-face);
    color: var(--btn-text);
    font: inherit;
    cursor: pointer;
    transition: var(--btn-ease);
  }

  .close:hover {
    background: var(--btn-face-hover);
  }

  .close:active,
  .tile:active {
    border-color: var(--bevel-pressed);
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
    gap: 8px;
  }

  .tile {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    min-height: 44px;
    padding: 8px;
    border: 1px solid;
    border-color: var(--bevel);
    border-radius: var(--btn-radius);
    background: var(--btn-face);
    color: var(--btn-text);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: var(--btn-ease);
  }

  .tile:hover {
    background: var(--btn-face-hover);
  }

  .tile:focus-visible,
  .close:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .tile svg {
    width: 100%;
    height: 56px;
  }

  .frame {
    fill: hsl(215 9% 13%);
    stroke: var(--note-border);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }

  .slot {
    fill: var(--note);
    stroke: var(--note-border);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }

  /* Hover lights the slots in the accent, the way a snap zone lights before you drop. */
  .tile:hover .slot,
  .tile:focus-visible .slot {
    fill: color-mix(in srgb, var(--accent) 35%, var(--note));
  }

  .hint {
    margin: 8px 0 0;
    font-size: 12px;
    color: var(--text-dim);
  }
</style>
