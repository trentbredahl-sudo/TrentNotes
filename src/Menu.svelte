<script lang="ts">
  import { onMount } from 'svelte';

  interface Props {
    title: string;
    path: string;
    x: number;
    y: number;
    onOpen?: () => void;
    onEditText?: () => void;
    onFormat?: () => void;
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
    x,
    y,
    onOpen,
    onEditText,
    onFormat,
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
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const items = [...menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
      if (!items.length) return;
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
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
  <div class="menu-head">
    <div class="menu-title">{title}</div>
    <div class="menu-path">{path}</div>
  </div>
  {#if onOpen}
    <button type="button" role="menuitem" onclick={onOpen}>Open</button>
  {/if}
  {#if onEditText}
    <button type="button" role="menuitem" onclick={onEditText}>Edit text</button>
  {/if}
  {#if onRename}
    <button type="button" role="menuitem" onclick={onRename}>Rename</button>
  {/if}
  {#if onFormat}
    <button type="button" role="menuitem" onclick={onFormat}>Format</button>
  {/if}
  {#if onFitToText}
    <button type="button" role="menuitem" onclick={onFitToText}>Fit to text</button>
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
    min-width: 200px;
    max-width: 280px;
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

  .menu-head {
    padding: 6px 10px 8px;
    border-bottom: 1px solid var(--bar-border);
    margin-bottom: 4px;
  }

  .menu-title {
    font-weight: 600;
    color: var(--text);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .menu-path {
    font-size: 13px;
    color: var(--text-dim);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  button[role='menuitem'] {
    min-height: 44px;
    padding: 0 10px;
    background: none;
    border: 0;
    border-radius: 6px;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  button[role='menuitem']:hover {
    background: var(--note);
  }

  button[role='menuitem']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    background: var(--note);
  }

  button[role='menuitem'].danger {
    color: #ff9b9b;
  }

  @media (pointer: coarse) {
    button[role='menuitem'] {
      min-height: 44px;
    }
  }
</style>
