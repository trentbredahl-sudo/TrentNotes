<script lang="ts">
  import type { Face } from './board/types';
  import { MAX_SIZE, MIN_SIZE } from './board/face';
  import { PRIORITIES, PRIORITY_NAMES, type Priority } from './board/priority';

  interface Props {
    face: Face;
    sized: boolean;
    /** How many notes the changes apply to. Above 1 the panel says so and hides Fit to text. */
    count?: number;
    onChange: (patch: Partial<Face>) => void;
    onFitToText: () => void;
    /** Flow card: shows a Next button that moves it along its bucket's flow arrow. */
    flow?: boolean;
    onFlow?: (on: boolean) => void;
    priority?: Priority | null;
    onPriority?: (p: Priority | null) => void;
    /** Opens the note's agent questions. One note at a time. */
    onAsks?: () => void;
    /** Opens the note's agent request. One note at a time. */
    onRequest?: () => void;
    onClose: () => void;
  }

  let { face, sized, count = 1, onChange, onFitToText, flow = false, onFlow, priority = null, onPriority, onAsks, onRequest, onClose }: Props = $props();

  const shapes: { value: Face['shape']; label: string }[] = [
    { value: 'round', label: 'Round' },
    { value: 'rect', label: 'Square' },
  ];

  const haligns: { value: Face['halign']; label: string }[] = [
    { value: 'left', label: 'Left' },
    { value: 'center', label: 'Center' },
    { value: 'right', label: 'Right' },
  ];

  const valigns: { value: Face['valign']; label: string }[] = [
    { value: 'top', label: 'Top' },
    { value: 'middle', label: 'Middle' },
    { value: 'bottom', label: 'Bottom' },
  ];

  function stepSize(delta: number) {
    const next = Math.min(MAX_SIZE, Math.max(MIN_SIZE, face.size + delta));
    if (next !== face.size) onChange({ size: next });
  }

  function onSizeInput(e: Event) {
    const raw = Number((e.currentTarget as HTMLInputElement).value);
    if (!Number.isFinite(raw) || raw <= 0) return;
    const clamped = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(raw)));
    if (clamped !== face.size) onChange({ size: clamped });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }
</script>

<svelte:window onkeydown={onKeyDown} />

<div class="format" role="region" aria-label={count > 1 ? `Format ${count} notes` : 'Format bubble'}>
  {#if count > 1}
    <p class="format-count">Changes apply to {count} selected notes.</p>
  {/if}
  <div class="format-row">
    <fieldset class="group">
      <legend>Shape</legend>
      <div class="seg">
        {#each shapes as opt}
          <label class:active={face.shape === opt.value}>
            <input
              type="radio"
              name="fmt-shape"
              value={opt.value}
              checked={face.shape === opt.value}
              onchange={() => onChange({ shape: opt.value })}
            />
            <span>{opt.label}</span>
          </label>
        {/each}
      </div>
    </fieldset>

    <fieldset class="group">
      <legend>Align</legend>
      <div class="seg">
        {#each haligns as opt}
          <label class:active={face.halign === opt.value}>
            <input
              type="radio"
              name="fmt-halign"
              value={opt.value}
              checked={face.halign === opt.value}
              onchange={() => onChange({ halign: opt.value })}
            />
            <span>{opt.label}</span>
          </label>
        {/each}
      </div>
    </fieldset>

    <fieldset class="group">
      <legend>Vertical</legend>
      <div class="seg">
        {#each valigns as opt}
          <label class:active={face.valign === opt.value}>
            <input
              type="radio"
              name="fmt-valign"
              value={opt.value}
              checked={face.valign === opt.value}
              onchange={() => onChange({ valign: opt.value })}
            />
            <span>{opt.label}</span>
          </label>
        {/each}
      </div>
    </fieldset>
  </div>

  <div class="format-row">
    <div class="size-group">
      <label class="group-label" for="fmt-size">Size</label>
      <div class="size-ctl">
        <button
          type="button"
          class="step-btn"
          aria-label="Decrease font size"
          disabled={face.size <= MIN_SIZE}
          onclick={() => stepSize(-1)}
        >-</button>
        <input
          id="fmt-size"
          type="number"
          min={MIN_SIZE}
          max={MAX_SIZE}
          step="1"
          value={face.size}
          oninput={onSizeInput}
        />
        <button
          type="button"
          class="step-btn"
          aria-label="Increase font size"
          disabled={face.size >= MAX_SIZE}
          onclick={() => stepSize(1)}
        >+</button>
      </div>
    </div>

    <label class="check-ctl">
      <input
        type="checkbox"
        checked={face.wrap === 'wrap'}
        onchange={(e) => onChange({ wrap: e.currentTarget.checked ? 'wrap' : 'clip' })}
      />
      <span>Wrap text</span>
    </label>

    {#if onFlow}
      <label class="check-ctl">
        <input type="checkbox" checked={flow} onchange={(e) => onFlow(e.currentTarget.checked)} />
        <span>Flow card</span>
      </label>
    {/if}

    {#if onPriority}
      <div class="size-group">
        <label class="group-label" for="fmt-priority">Priority</label>
        <select
          id="fmt-priority"
          value={priority ?? ''}
          onchange={(e) => onPriority((e.currentTarget.value || null) as Priority | null)}
        >
          <option value="">None</option>
          {#each PRIORITIES as p (p)}<option value={p}>{PRIORITY_NAMES[p]}</option>{/each}
        </select>
      </div>
    {/if}

    {#if count <= 1 && onAsks}
      <button type="button" class="action-btn" onclick={onAsks}>Agent questions</button>
    {/if}
    {#if count <= 1 && onRequest}
      <button type="button" class="action-btn" onclick={onRequest}>Agent request</button>
    {/if}

    {#if count <= 1}
      <button type="button" class="action-btn" disabled={!sized} onclick={onFitToText}>
        Fit to text
      </button>
    {/if}

    <button type="button" class="action-btn close-btn" onclick={onClose}>
      Close
    </button>
  </div>
</div>

<style>
  .format {
    position: fixed;
    left: calc(50% - var(--right-inset, 0px) / 2);
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    max-width: calc(100vw - var(--right-inset, 0px) - 16px);
    padding: 10px 12px;
    transition: left 180ms ease-out;
    background: var(--bar);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    z-index: 25;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .format-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px 10px;
  }

  .group {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }

  .group legend,
  .group-label {
    display: block;
    font-size: 12px;
    color: var(--text-dim);
    margin-bottom: 4px;
    padding: 0;
  }

  .seg {
    display: inline-flex;
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--bg);
  }

  .seg label {
    position: relative;
    min-height: 44px;
    padding: 0 11px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text);
    cursor: pointer;
    white-space: nowrap;
    border-right: 1px solid var(--bar-border);
  }

  .seg label:last-child {
    border-right: 0;
  }

  .seg label:hover {
    background: #272b31;
  }

  .seg label.active {
    background: var(--note);
    color: var(--accent);
    font-weight: 600;
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  .seg input[type='radio'] {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
    margin: 0;
    pointer-events: none;
  }

  .seg label:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    z-index: 1;
  }

  .size-group {
    display: flex;
    flex-direction: column;
  }

  .size-ctl {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .size-ctl input[type='number'] {
    width: 56px;
    min-height: 44px;
    padding: 0 6px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
    text-align: center;
  }

  select {
    min-height: 44px;
    padding: 0 8px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    font: inherit;
  }

  select:focus-visible,
  .size-ctl input[type='number']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .step-btn,
  .action-btn {
    min-height: 44px;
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

  .step-btn {
    min-width: 44px;
    padding: 0;
    font-weight: 600;
  }

  .action-btn {
    padding: 0 12px;
  }

  .step-btn:hover:not(:disabled),
  .action-btn:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  .step-btn:active:not(:disabled),
  .action-btn:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  .step-btn:disabled,
  .action-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .step-btn:focus-visible,
  .action-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .step-btn:disabled,
  .action-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .check-ctl {
    min-height: 44px;
    padding: 0 10px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: var(--bg);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    color: var(--text);
    cursor: pointer;
    white-space: nowrap;
  }

  .check-ctl input[type='checkbox'] {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .check-ctl:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .close-btn {
    margin-left: auto;
  }

  .format-count {
    margin: 0;
    font-size: 13px;
    color: var(--text-dim);
  }

  @media (max-width: 700px) {
    .format {
      width: calc(100vw - 16px);
      padding: 8px 10px;
      gap: 6px;
    }

    .seg label {
      padding: 0 10px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .format {
      transition: none;
    }
  }
</style>
