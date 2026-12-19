<script lang="ts">
  import {
    GROUP_MAX,
    listEntries,
    liveBoards,
    MAIN_ID,
    moveInList,
    renameGroup,
    setGroup,
    setGroupLocked,
    setLocked,
    groupLocked,
    stepInList,
    type BoardMeta,
    type DropSpot,
    type ListRef,
  } from './board/boards';

  interface Props {
    list: BoardMeta[]; // every board, deleted ones too
    openId: string;
    onSwitch: (id: string) => void;
    onCreate: (name: string, project: boolean) => void;
    onRename: (id: string, name: string) => void;
    onDelete: (id: string) => void;
    onReorder: (list: BoardMeta[]) => void;
  }

  let { list, openId, onSwitch, onCreate, onRename, onDelete, onReorder }: Props = $props();

  const CLOSED_KEY = 'tna.groups.closed';

  let step = $state<'idle' | 'new' | 'project' | 'rename' | 'delete' | 'group' | 'rename-group'>('idle');
  const naming = $derived(step === 'new' || step === 'project');
  let draft = $state('');
  let groupEdited = $state('');
  let open = $state(false);
  /** Set by the first drag: the list stays open and names stop switching boards until Done. */
  let locked = $state(false);
  let closed = $state(new Set<string>(loadClosed()));
  let pickerEl = $state<HTMLDivElement | undefined>();
  let listEl = $state<HTMLDivElement | undefined>();
  let drag = $state<{ key: string; what: ListRef; startY: number; y: number; spot: DropSpot | null } | null>(null);

  const boards = $derived(liveBoards(list));
  const entries = $derived(listEntries(list));
  const groups = $derived(entries.flatMap((e) => (e.kind === 'group' ? [e.name] : [])));
  const current = $derived(boards.find((b) => b.id === openId));
  const label = $derived(
    step === 'project'
      ? 'Project name'
      : step === 'new'
        ? 'New board name'
        : step === 'group' || step === 'rename-group'
          ? 'Group name'
          : 'Board name',
  );

  interface Row {
    key: string;
    ref: ListRef;
    name: string;
    group: string | null; // the group this board is in
    count: number; // boards in a group row
    shelved: boolean; // locked: agents and git sweeps skip it
  }

  const rows = $derived.by(() => {
    const out: Row[] = [];
    for (const e of entries) {
      if (e.kind === 'board') {
        out.push({ key: `b:${e.board.id}`, ref: { board: e.board.id }, name: e.board.name, group: null, count: 0, shelved: !!e.board.locked });
        continue;
      }
      out.push({ key: `g:${e.name}`, ref: { group: e.name }, name: e.name, group: null, count: e.boards.length, shelved: groupLocked(e.boards) });
      if (closed.has(e.name)) continue;
      for (const b of e.boards) {
        out.push({ key: `b:${b.id}`, ref: { board: b.id }, name: b.name, group: e.name, count: 0, shelved: !!b.locked });
      }
    }
    return out;
  });

  function loadClosed(): string[] {
    try {
      const raw = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]');
      return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }

  function toggleGroup(name: string) {
    const next = new Set(closed);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    closed = next;
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
    } catch {
      // Ignore: only which groups are folded.
    }
  }

  function closeList() {
    open = false;
    locked = false;
    drag = null;
  }

  // A tap elsewhere or Escape closes the list, unless a reorder locked it open.
  $effect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!locked && pickerEl && !pickerEl.contains(e.target as Node)) closeList();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (drag) drag = null;
      else closeList();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  });

  function pick(row: Row) {
    if ('group' in row.ref) {
      toggleGroup(row.name);
      return;
    }
    if (locked) return;
    const id = row.ref.board;
    closeList();
    onSwitch(id);
  }

  /** Where a drop at this height lands: the upper half of a row is above it, the lower half below. */
  function spotAt(y: number, what: ListRef): DropSpot | null {
    if (!listEl) return null;
    for (const row of rows) {
      const r = listEl.querySelector(`[data-key="${CSS.escape(row.key)}"]`)?.getBoundingClientRect();
      if (!r || y > r.bottom) continue;
      const side = y < r.top + r.height / 2 ? 'before' : 'after';
      if ('group' in what) return { at: row.group ? { group: row.group } : row.ref, side };
      if ('group' in row.ref && side === 'after') return { into: row.name };
      return { at: row.ref, side };
    }
    return { end: true };
  }

  /** The line shown while dragging: on a row's top or bottom edge, or under the whole list. */
  function mark(row: Row): 'before' | 'after' | null {
    const s = drag?.spot;
    if (!s || 'end' in s) return null;
    if ('into' in s) return 'group' in row.ref && row.name === s.into ? 'after' : null;
    if (JSON.stringify(s.at) === JSON.stringify(row.ref)) return s.side;
    return null;
  }

  function startDrag(e: PointerEvent, row: Row) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { key: row.key, what: row.ref, startY: e.clientY, y: e.clientY, spot: null };
  }

  function moveDrag(e: PointerEvent) {
    if (!drag || !listEl) return;
    drag.y = e.clientY;
    if (!drag.spot && Math.abs(e.clientY - drag.startY) < 4) return;
    locked = true;
    // Near an edge the list scrolls, so a long list can be crossed in one drag.
    const r = listEl.getBoundingClientRect();
    if (e.clientY < r.top + 28) listEl.scrollTop -= 10;
    else if (e.clientY > r.bottom - 28) listEl.scrollTop += 10;
    drag.spot = spotAt(e.clientY, drag.what);
  }

  function endDrag(e: PointerEvent) {
    const d = drag;
    drag = null;
    if (!d?.spot || e.type !== 'pointerup') return;
    const next = moveInList(list, d.what, d.spot);
    if (next !== list) onReorder(next);
  }

  function handleKey(e: KeyboardEvent, row: Row) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    locked = true;
    const next = stepInList(list, row.ref, e.key === 'ArrowUp' ? -1 : 1);
    if (next === list) return;
    const key = row.key;
    onReorder(next);
    // The row was redrawn in its new place: keep the keyboard on its handle.
    requestAnimationFrame(() =>
      listEl?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] .grip`)?.focus(),
    );
  }

  function focusSelect(node: HTMLInputElement) {
    node.focus();
    node.select();
  }

  function begin(next: 'new' | 'project' | 'rename' | 'delete' | 'group') {
    closeList();
    step = next;
    draft = next === 'rename' ? (current?.name ?? '') : next === 'group' ? (current?.group ?? '') : '';
  }

  function beginGroupRename(name: string) {
    closeList();
    step = 'rename-group';
    groupEdited = name;
    draft = name;
  }

  function toggleBoardLock() {
    if (!current) return;
    onReorder(setLocked(list, current.id, !current.locked));
  }

  function toggleGroupLock(name: string, on: boolean) {
    onReorder(setGroupLocked(list, name, on));
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name && step !== 'group') return;
    if (naming) onCreate(name, step === 'project');
    else if (step === 'rename' && current && name !== current.name) onRename(current.id, name);
    else if (step === 'group' && current) {
      const next = setGroup(list, current.id, name);
      if (next !== list) onReorder(next);
    } else if (step === 'rename-group') {
      const next = renameGroup(list, groupEdited, name);
      if (next !== list) onReorder(next);
    }
    step = 'idle';
  }
</script>

<div class="picker" bind:this={pickerEl}>
  <button
    type="button"
    class="current"
    aria-expanded={open}
    aria-controls="board-list"
    onclick={() => {
      step = 'idle';
      if (open) closeList();
      else open = true;
    }}
  >
    <span class="sr-only">Board:</span>
    <span class="name">{current?.name ?? 'Board'}</span>
    <span class="caret" class:up={open} aria-hidden="true"></span>
  </button>

  {#if open}
    {#if locked}
      <div class="lockbar" role="status">
        <span>Drag the dots to reorder.</span>
        <button type="button" onclick={closeList}>Done</button>
      </div>
    {/if}
    <div class="list" id="board-list" role="group" aria-label="Boards" bind:this={listEl}>
      {#each rows as row (row.key)}
        {@const isGroup = 'group' in row.ref}
        {@const held = drag?.key === row.key && drag.spot !== null}
        <div
          class="line"
          class:nested={row.group !== null}
          class:held
          class:mark-before={mark(row) === 'before'}
          class:mark-after={mark(row) === 'after'}
          data-key={row.key}
          style:transform={held && drag ? `translateY(${drag.y - drag.startY}px)` : undefined}
        >
          <button
            type="button"
            class="pick"
            class:group={isGroup}
            aria-current={!isGroup && 'board' in row.ref && row.ref.board === openId ? 'true' : undefined}
            aria-expanded={isGroup ? !closed.has(row.name) : undefined}
            onclick={() => pick(row)}
          >
            {#if isGroup}<span class="caret small" class:shut={closed.has(row.name)} aria-hidden="true"></span>{/if}
            <span class="name">{row.name}</span>
            {#if row.shelved}<span class="lockmark">Locked</span>{/if}
            {#if isGroup}<span class="count">{row.count}</span>{/if}
          </button>
          {#if isGroup}
            <button type="button" class="side" aria-label={`Rename group ${row.name}`} onclick={() => beginGroupRename(row.name)}>Rename</button>
            <button
              type="button"
              class="side"
              aria-label={`${row.shelved ? 'Unlock' : 'Lock'} group ${row.name}`}
              aria-pressed={row.shelved}
              title={row.shelved ? 'Agents skip this group. Click to unlock.' : 'Lock: agents and git checks skip this group'}
              onclick={() => toggleGroupLock(row.name, !row.shelved)}
            >{row.shelved ? 'Unlock' : 'Lock'}</button>
          {/if}
          {#if !('board' in row.ref && row.ref.board === MAIN_ID)}
            <button
              type="button"
              class="grip"
              aria-label={`Move ${row.name}. Drag, or use the up and down arrow keys.`}
              title="Drag to reorder"
              onpointerdown={(e) => startDrag(e, row)}
              onpointermove={moveDrag}
              onpointerup={endDrag}
              onpointercancel={endDrag}
              onkeydown={(e) => handleKey(e, row)}
            ><span class="dots" aria-hidden="true"></span></button>
          {/if}
        </div>
      {/each}
      <div class="tail" class:on={drag?.spot && 'end' in drag.spot}></div>
    </div>
  {/if}

  {#if step === 'idle'}
    <div class="row">
      <button type="button" aria-label="New board" onclick={() => begin('new')}>New</button>
      <button type="button" aria-label="New project board" onclick={() => begin('project')}>Project</button>
      <button type="button" onclick={() => begin('rename')}>Rename</button>
      <button
        type="button"
        aria-label="Put this board in a group"
        disabled={openId === MAIN_ID}
        onclick={() => begin('group')}
      >Group</button>
      <button
        type="button"
        aria-label={current?.locked ? 'Unlock this board' : 'Lock this board'}
        aria-pressed={!!current?.locked}
        title={current?.locked ? 'Agents skip this board. Click to unlock.' : 'Lock: agents and git checks skip this board'}
        disabled={!current}
        onclick={toggleBoardLock}
      >{current?.locked ? 'Unlock' : 'Lock'}</button>
      <button type="button" onclick={() => begin('delete')} disabled={boards.length < 2}>Delete</button>
    </div>
  {:else if step === 'delete'}
    <div class="confirm">
      <p>Move "{current?.name}" to the bin? You can restore it from the Recycle bin.</p>
      <div class="row">
        <button
          type="button"
          class="danger"
          onclick={() => {
            step = 'idle';
            onDelete(openId);
          }}>Delete board</button>
        <button type="button" onclick={() => (step = 'idle')}>Cancel</button>
      </div>
    </div>
  {:else}
    {#if step === 'group'}
      <p class="hint">Type a new or existing group for "{current?.name}". Leave it empty to take the board out.</p>
    {/if}
    <form class="row" onsubmit={submit}>
      <label class="sr-only" for="board-name">{label}</label>
      <input
        id="board-name"
        type="text"
        placeholder={label}
        autocomplete="off"
        enterkeyhint="done"
        maxlength={step === 'group' || step === 'rename-group' ? GROUP_MAX : undefined}
        list={step === 'group' ? 'board-groups' : undefined}
        bind:value={draft}
        use:focusSelect
        onkeydown={(e) => {
          if (e.key === 'Escape') step = 'idle';
        }}
      />
      {#if step === 'group'}
        <datalist id="board-groups">
          {#each groups as g (g)}<option value={g}></option>{/each}
        </datalist>
      {/if}
      <button type="submit" disabled={!draft.trim() && step !== 'group'}>{naming ? 'Create' : 'Save'}</button>
      <button type="button" onclick={() => (step = 'idle')}>Cancel</button>
    </form>
  {/if}
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 8px 0;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  input {
    flex: 1;
    min-height: 44px;
    min-width: 0;
    padding: 0 10px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  button {
    min-height: 44px;
    padding: 0 8px;
    background: var(--btn-face);
    color: var(--btn-text);
    border: 1px solid;
    border-color: var(--bevel);
    border-radius: var(--btn-radius);
    font: inherit;
    cursor: pointer;
    transition: var(--btn-ease);
  }

  button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  .row > button {
    flex: 1 1 auto;
  }

  form.row {
    flex-wrap: nowrap;
  }

  form.row button {
    flex: none;
  }

  button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .current {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    font-weight: 600;
    text-align: left;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .caret {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: -4px;
    border: solid var(--text-dim);
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
  }

  .caret.up {
    margin-top: 4px;
    transform: rotate(225deg);
  }

  .caret.small {
    width: 6px;
    height: 6px;
  }

  .caret.shut {
    margin-top: 0;
    transform: rotate(-45deg);
  }

  .lockbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--text-dim);
    font-size: 14px;
  }

  .lockbar button {
    padding: 0 16px;
    background: var(--btn-primary);
    color: var(--btn-primary-text);
    font-weight: 600;
  }

  .lockbar button:hover:not(:disabled) {
    background: var(--btn-primary-hover);
  }

  .list {
    max-height: min(52vh, 520px);
    overflow-y: auto;
    overflow-x: hidden;
    background: var(--bg);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
  }

  .line {
    position: relative;
    display: flex;
    align-items: center;
    background: var(--bg);
  }

  .line.nested {
    padding-left: 18px;
  }

  .line.held {
    z-index: 2;
    background: var(--note);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);
  }

  .line.mark-before::before,
  .line.mark-after::after,
  .tail.on::before {
    content: '';
    position: absolute;
    left: 6px;
    right: 6px;
    height: 2px;
    background: var(--accent);
    z-index: 1;
  }

  .line.nested.mark-before::before,
  .line.nested.mark-after::after {
    left: 24px;
  }

  .line.mark-before::before {
    top: -1px;
  }

  .line.mark-after::after {
    bottom: -1px;
  }

  /* Room under the last row: dropping here takes a board out of the last group. */
  .tail {
    position: relative;
    height: 18px;
  }

  .tail.on::before {
    top: 4px;
  }

  .pick {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
    background: none;
    border: 0;
    text-align: left;
  }

  .pick:hover,
  .side:hover,
  .grip:hover {
    background: var(--bar-border);
  }

  .pick.group {
    color: var(--text-dim);
    font-weight: 600;
  }

  .pick[aria-current='true'] {
    color: var(--accent);
    font-weight: 600;
  }

  .count {
    font-weight: 400;
  }

  /* Plain word, dim, so a back-burner project reads as set aside without a new colour. */
  .lockmark {
    flex: none;
    font-size: 12px;
    font-weight: 400;
    color: var(--text-dim);
    border: 1px solid currentColor;
    border-radius: 3px;
    padding: 0 4px;
  }

  .side {
    flex: none;
    background: none;
    border: 0;
    color: var(--text-dim);
    font-size: 13px;
  }

  .grip {
    flex: none;
    width: 44px;
    padding: 0;
    display: grid;
    place-items: center;
    background: none;
    border: 0;
    cursor: grab;
    touch-action: none;
  }

  .line.held .grip {
    cursor: grabbing;
  }

  .dots {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--text-dim);
    box-shadow:
      0 -7px 0 var(--text-dim),
      0 7px 0 var(--text-dim);
  }

  .danger {
    color: var(--btn-danger);
    border-color: var(--btn-danger);
  }

  .danger:hover:not(:disabled) {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
  }

  .confirm p,
  .hint {
    margin: 0 0 6px;
    color: var(--text-dim);
    font-size: 14px;
  }

  .hint {
    margin: 0;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .line button:focus-visible {
    outline-offset: -2px;
  }
</style>
