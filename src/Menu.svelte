<script lang="ts">
  import { onMount } from 'svelte';
  import type { Tint } from './board/types';
  import { TINTS } from './board/tints';
  import { PRIORITIES, PRIORITY_NAMES, type Priority } from './board/priority';

  interface Props {
    title: string;
    path: string;
    kind: 'note' | 'bucket';
    color: Tint | null;
    clear: boolean;
    x: number;
    y: number;
    onSetTint: (color: Tint | null, clear: boolean) => void;
    /** Notes only: the priority picker shows when onPriority is given. */
    priority?: Priority | null;
    onPriority?: (p: Priority | null) => void;
    onAsks?: () => void;
    onRequest?: () => void;
    onCrop?: () => void;
    onOpen?: () => void;
    onEditText?: () => void;
    /** Notes only: copy the whole text to the clipboard. */
    onCopy?: () => void;
    /** Pads only: add a checkbox to every line, or take them off. */
    onChecks?: { label: string; action: () => void };
    onFormat?: () => void;
    onDuplicate?: () => void;
    onFitToText?: () => void;
    onSwitchMode?: { label: string; action: () => void };
    onRename?: () => void;
    onZoom: () => void;
    onDelete: () => void;
    onClose: () => void;
  }

  let {
    title,
    path,
    kind,
    color,
    clear,
    x,
    y,
    onSetTint,
    priority = null,
    onPriority,
    onAsks,
    onRequest,
    onCrop,
    onOpen,
    onEditText,
    onCopy,
    onChecks,
    onFormat,
    onDuplicate,
    onFitToText,
    onSwitchMode,
    onRename,
    onZoom,
    onDelete,
    onClose,
  }: Props = $props();

  let menuEl: HTMLDivElement;
  let left = $state(0);
  let top = $state(0);

  function clamp() {
    if (!menuEl) return;
    const pad = 8;
    const r = menuEl.getBoundingClientRect();
    left = Math.max(pad, Math.min(x, window.innerWidth - r.width - pad));
    top = Math.max(pad, Math.min(y, window.innerHeight - r.height - pad));
  }

  $effect(() => {
    x;
    y;
    clamp();
  });

  onMount(() => {
    clamp();
    const first = menuEl.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus();

    const onPointerDown = (e: PointerEvent) => {
      if (!menuEl.contains(e.target as Node)) onClose();
    };
    const onResize = () => clamp();

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
    };
  });

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    if (active?.closest('.tint-field')) {
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const items = [...menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
      if (!items.length) return;
      const idx = items.indexOf(active as HTMLButtonElement);
      const next =
        e.key === 'ArrowDown'
          ? (idx + 1) % items.length
          : (idx - 1 + items.length) % items.length;
      items[next].focus();
    }
  }
</script>

<div
  class="menu"
  role="menu"
  tabindex="-1"
  aria-label={title}
  bind:this={menuEl}
  style:left="{left}px"
  style:top="{top}px"
  onkeydown={onKeyDown}
>
  <fieldset class="tint-field">
    <legend>Colour</legend>
    <div class="tint-grid">
      <input
        type="radio"
        name="item-tint"
        class="swatch"
        aria-label="Default"
        title="Default"
        checked={color === null}
        style:--sw-fill={kind === 'bucket' ? 'hsl(215 9% 14%)' : 'var(--note)'}
        style:--sw-ring="var(--note-border)"
        onchange={() => onSetTint(null, clear)}
      />
      {#each TINTS as t (t.key)}
        <input
          type="radio"
          name="item-tint"
          class="swatch"
          aria-label={t.name}
          title={t.name}
          checked={color === t.key}
          style:--sw-fill={`var(--tint-${t.key})`}
          style:--sw-ring={`var(--tint-${t.key}-ring)`}
          onchange={() => onSetTint(t.key, clear)}
        />
      {/each}
    </div>
    <label class="clear-toggle">
      <input
        type="checkbox"
        checked={clear}
        onchange={(e) => onSetTint(color, e.currentTarget.checked)}
      />
      <span>See-through</span>
    </label>
  </fieldset>

  {#if onPriority}
    <div class="tint-field pri-field">
      <label for="menu-priority">Priority</label>
      <select
        id="menu-priority"
        value={priority ?? ''}
        onchange={(e) => onPriority((e.currentTarget.value || null) as Priority | null)}
      >
        <option value="">None</option>
        {#each PRIORITIES as p (p)}<option value={p}>{PRIORITY_NAMES[p]}</option>{/each}
      </select>
    </div>
  {/if}

  {#if onCrop}
    <button type="button" role="menuitem" onclick={onCrop}>Crop picture</button>
  {/if}
  {#if onOpen}
    <button type="button" role="menuitem" onclick={onOpen}>Open</button>
  {/if}
  {#if onEditText}
    <button type="button" role="menuitem" onclick={onEditText}>Edit text</button>
  {/if}
  {#if onCopy}
    <button type="button" role="menuitem" onclick={onCopy}>Copy text</button>
  {/if}
  {#if onChecks}
    <button type="button" role="menuitem" onclick={onChecks.action}>{onChecks.label}</button>
  {/if}
  {#if onRename}
    <button type="button" role="menuitem" onclick={onRename}>Rename</button>
  {/if}
  {#if onFormat}
    <button type="button" role="menuitem" onclick={onFormat}>Format</button>
  {/if}
  {#if onAsks}
    <button type="button" role="menuitem" onclick={onAsks}>Agent questions</button>
  {/if}
  {#if onRequest}
    <button type="button" role="menuitem" onclick={onRequest}>Agent request</button>
  {/if}
  {#if onDuplicate}
    <button type="button" role="menuitem" onclick={onDuplicate}>Duplicate</button>
  {/if}
  {#if onFitToText}
    <button type="button" role="menuitem" onclick={onFitToText}>{onCrop ? 'Fit box to picture' : 'Fit to text'}</button>
  {/if}
  {#if onSwitchMode}
    <button type="button" role="menuitem" onclick={onSwitchMode.action}>{onSwitchMode.label}</button>
  {/if}
  <button type="button" role="menuitem" onclick={onZoom}>Zoom to</button>
  <button type="button" role="menuitem" class="danger" onclick={onDelete}>Delete</button>
</div>

<style>
  .menu {
    position: fixed;
    min-width: 210px;
    max-width: 280px;
    max-height: calc(100dvh - 16px);
    overflow-y: auto;
    padding: 6px;
    background: var(--bar);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .tint-field {
    border: 0;
    border-bottom: 1px solid var(--bar-border);
    margin: 0 0 4px;
    padding: 4px 8px 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .pri-field {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .pri-field label {
    font-size: 13px;
    color: var(--text-dim);
  }

  .pri-field select {
    min-height: 44px;
    padding: 0 8px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
  }

  .pri-field select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .tint-field legend {
    font-size: 13px;
    color: var(--text-dim);
    padding: 0 2px;
  }

  .tint-grid {
    display: grid;
    grid-template-columns: repeat(3, 44px);
    gap: 6px;
  }

  .swatch {
    appearance: none;
    -webkit-appearance: none;
    width: 44px;
    height: 44px;
    margin: 0;
    border-radius: 6px;
    background: var(--sw-fill);
    border: 2px solid var(--sw-ring);
    cursor: pointer;
  }

  .swatch:checked {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 2px var(--bg);
  }

  .swatch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .clear-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    color: var(--text);
    font-size: 14px;
    cursor: pointer;
    user-select: none;
  }

  .clear-toggle input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .clear-toggle input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  button[role='menuitem'] {
    flex: none;
    min-height: 44px;
    padding: 0 10px;
    background: none;
    border: 1px solid transparent;
    border-radius: var(--btn-radius);
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: var(--btn-ease);
  }

  button[role='menuitem']:hover {
    background: var(--btn-face-hover);
    border-color: var(--bevel);
  }

  button[role='menuitem']:active {
    border-color: var(--bevel-pressed);
  }

  button[role='menuitem']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    background: var(--btn-face-hover);
  }

  button[role='menuitem'].danger {
    color: var(--btn-danger);
  }

  button[role='menuitem'].danger:hover {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
    border-color: var(--btn-danger);
  }
</style>
