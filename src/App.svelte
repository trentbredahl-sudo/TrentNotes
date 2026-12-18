<script lang="ts">
  import { onMount, tick as svelteTick } from 'svelte';
  import { createView, type Insets, type View } from './board/view';
  import { attachInput } from './board/input';
  import { labelOf, pathOf } from './board/model';
  import { ancestorIds, bucketOptions, buildRows } from './board/tree';
  import {
    emptyBoard,
    loadBoard,
    loadCamera,
    loadIndex,
    loadOpenId,
    readStoredBoard,
    saveBoard,
    saveCamera,
    saveIndex,
    saveOpenId,
    UI_KEY,
    validateBoard,
  } from './board/storage';
  import { liveBoards, MAIN_ID, newBoardId, sortIndex, type BoardMeta } from './board/boards';
  import { addProjectLayout, stateText } from './board/project';
  import { stressBoard } from './board/stress';
  import { createHistory } from './board/history';
  import { boardToMarkdown, noteText } from './board/markdown';
  import { faceOf } from './board/face';
  import { allChecked } from './board/checks';
  import { DEFAULT_GRID, GRID_SIZES, isGridSize, type GridSize } from './board/grid';
  import type { Layout } from './board/arrange';
  import ArrangePicker from './ArrangePicker.svelte';
  import { createSyncController, localStore, type SyncController, type SyncState } from './sync/controller';
  import { githubClient } from './sync/github';
  import type { AgentRequest, Board } from './board/types';
  import Sidebar from './Sidebar.svelte';
  import Menu from './Menu.svelte';
  import Format from './Format.svelte';
  import Notepad from './Notepad.svelte';
  import AskPanel from './AskPanel.svelte';
  import RequestPanel from './RequestPanel.svelte';
  import CropPanel from './CropPanel.svelte';
  import { addPicture, hasPicture, readPicture, storePicture } from './pictures';
  import { screenToWorld } from './board/camera';

  const isPhone = () => window.matchMedia('(max-width: 700px)').matches;
  const stressMode = new URLSearchParams(window.location.search).get('stress') === '1';

  function loadUi(): {
    open: boolean;
    fontSize: number;
    snap: boolean;
    lockAll: boolean;
    grid: GridSize;
    kind: 'portal' | 'pad';
  } {
    const fallback = { open: !isPhone(), fontSize: 15, snap: true, lockAll: false, grid: DEFAULT_GRID, kind: 'portal' as const };
    try {
      const raw = localStorage.getItem(UI_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        open: typeof parsed?.open === 'boolean' ? parsed.open : fallback.open,
        fontSize:
          typeof parsed?.fontSize === 'number' && Number.isFinite(parsed.fontSize)
            ? Math.min(28, Math.max(12, parsed.fontSize))
            : fallback.fontSize,
        snap: typeof parsed?.snap === 'boolean' ? parsed.snap : fallback.snap,
        lockAll: parsed?.lockAll === true,
        // Grid choices saved before medium became the default are dropped once (no gridV yet).
        grid: parsed?.gridV === 2 && isGridSize(parsed?.grid) ? parsed.grid : DEFAULT_GRID,
        kind: parsed?.kind === 'pad' ? 'pad' : 'portal',
      };
    } catch {
      return fallback;
    }
  }

  const initialUi = loadUi();
  let boardEl: HTMLDivElement;
  let canvasEl: HTMLCanvasElement;
  let panelEl = $state<HTMLElement | undefined>();
  let notepadEl = $state<HTMLElement | undefined>();
  let phone = $state(isPhone());
  let view: View | undefined;
  let draft = $state('');
  let noteInput = $state<HTMLInputElement | undefined>();
  let selIds = $state<string[]>([]);
  let target = $state('');
  let drawing = $state(false);
  let snapOn = $state(initialUi.snap);
  let lockAllOn = $state(initialUi.lockAll);
  let grid = $state<GridSize>(initialUi.grid);
  const GRID_NAMES: Record<GridSize, string> = { 7: 'Small', 14: 'Medium', 28: 'Large', 56: 'Extra large', 112: 'Huge' };

  function nextGrid() {
    grid = GRID_SIZES[(GRID_SIZES.indexOf(grid) + 1) % GRID_SIZES.length];
    view?.setGrid(grid);
  }
  let addKind = $state<'portal' | 'pad'>(initialUi.kind);
  let desktopPanelOpen = $state(initialUi.open);
  let panelOpen = $state(isPhone() ? false : initialUi.open);
  let fontSize = $state(initialUi.fontSize);
  let winWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1280);
  let toolsOpen = $state(false);
  let toolsEl = $state<HTMLDivElement | undefined>();
  let filter = $state('');
  let collapsed = $state(new Set<string>());
  let version = $state(0);
  let barHeight = $state(64);
  let sel = $state<{ id: string; title: string; path: string } | null>(null);
  let openNoteId = $state<string | null>(null);
  let formatOpen = $state(false);
  let askNoteId = $state<string | null>(null);
  let requestNoteId = $state<string | null>(null);
  let cropId = $state<string | null>(null);
  let pictureInput = $state<HTMLInputElement | undefined>();
  let selectedLink = $state<{ id: string; x: number; y: number } | null>(null);
  let menu = $state<{
    id: string;
    kind: 'note' | 'bucket';
    mode: 'portal' | 'pad';
    pic: boolean;
    sized: boolean;
    title: string;
    path: string;
    x: number;
    y: number;
  } | null>(null);
  let notice = $state<string | null>(null);
  let deleteToast = $state<string | null>(null);
  let deleteTimer: ReturnType<typeof setTimeout> | undefined;
  let canUndo = $state(false);
  let canRedo = $state(false);
  let lastSelId: string | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let dirtyBoard = false;
  let dirtyCamera = false;
  const history = createHistory();
  let sync: SyncController | null = null;
  let syncState = $state<SyncState>({ phase: 'off', repo: null, lastSyncAt: null, message: null });
  let resolving = $state(false);
  const startIndex = loadIndex();
  let boardIndex = $state.raw<BoardMeta[]>(startIndex);
  let openBoardId = $state(pickOpen(loadOpenId(), startIndex));

  /** The board to show: the wanted one if it is live, else the first live board. */
  function pickOpen(want: string, list: BoardMeta[]): string {
    const live = liveBoards(list);
    if (live.some((m) => m.id === want)) return want;
    return live[0]?.id ?? MAIN_ID;
  }

  function setIndex(list: BoardMeta[], fromSync = false) {
    let next = sortIndex(list);
    // Never leave zero boards: bring the first board back.
    if (liveBoards(next).length === 0) {
      next = next.map((m) => (m.id === MAIN_ID ? { id: m.id, name: m.name, updated: Date.now() } : m));
    }
    boardIndex = next;
    saveIndex(next);
    if (!fromSync) sync?.changed();
    const open = pickOpen(openBoardId, next);
    if (open !== openBoardId) switchBoard(open);
  }

  function switchBoard(id: string) {
    if (!view || id === openBoardId) return;
    flushSave();
    openNoteId = null;
    if (askNoteId) closeAsks();
    if (requestNoteId) closeRequest();
    menu = null;
    formatOpen = false;
    selectedLink = null;
    filter = '';
    view.setSelected(null);
    openBoardId = id;
    saveOpenId(id);
    const loaded = loadBoard(id);
    view.load(loaded.board);
    // Undo steps belong to the board that was left.
    history.clear();
    syncHistory();
    const cam = loadCamera(id);
    if (cam) {
      view.camera.x = cam.x;
      view.camera.y = cam.y;
      view.camera.zoom = cam.zoom;
      view.cameraChanged();
    } else {
      view.fitAll(insets());
    }
    refresh();
  }

  function createBoard(name: string, project = false) {
    const id = newBoardId(name, boardIndex);
    if (project) {
      // A project board starts with its State pad, stage buckets and flow arrows.
      const board = emptyBoard();
      let n = 0;
      const stamp = Date.now().toString(36);
      const today = new Date().toISOString().slice(0, 10);
      const text = stateText({ goal: 'Write the goal here', date: today, leftOff: ['Board created'], next: [], waiting: [] });
      addProjectLayout(board, () => `p${stamp}${n++}`, text);
      saveBoard(board, id);
    }
    setIndex([...boardIndex, { id, name, updated: Date.now() }]);
    switchBoard(id);
  }

  function renameBoard(id: string, name: string) {
    setIndex(boardIndex.map((m) => (m.id === id ? { ...m, name, updated: Date.now() } : m)));
  }

  function deleteBoard(id: string) {
    const t = Date.now();
    setIndex(boardIndex.map((m) => (m.id === id ? { ...m, updated: t, deletedAt: t } : m)));
  }

  function restoreBoard(id: string) {
    setIndex(boardIndex.map((m) => (m.id === id ? { ...m, deletedAt: undefined, updated: Date.now() } : m)));
    switchBoard(id);
  }

  async function resolveConflict(keep: 'theirs' | 'mine') {
    if (!sync || resolving) return;
    resolving = true;
    await sync.resolve(keep);
    resolving = false;
  }

  function syncHistory() {
    canUndo = history.canUndo();
    canRedo = history.canRedo();
  }

  function doUndo() {
    if (!view) return;
    const prev = history.undo(view.board);
    if (!prev) return;
    view.load(prev);
    syncHistory();
  }

  function doRedo() {
    if (!view) return;
    const next = history.redo(view.board);
    if (!next) return;
    view.load(next);
    syncHistory();
  }

  $effect(() => {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({ open: desktopPanelOpen, fontSize, snap: snapOn, lockAll: lockAllOn, grid, gridV: 2, kind: addKind }));
    } catch {
      // Ignore storage errors for UI prefs.
    }
  });

  function setPanelOpen(next: boolean) {
    panelOpen = next;
    if (!phone) desktopPanelOpen = next;
  }

  $effect(() => {
    if (!toolsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (toolsEl && !toolsEl.contains(e.target as Node)) toolsOpen = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        toolsOpen = false;
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  });

  const rows = $derived.by(() => {
    version;
    return view ? buildRows(view.board, collapsed, filter) : [];
  });
  const options = $derived.by(() => {
    version;
    return view ? bucketOptions(view.board) : [];
  });
  const openNoteData = $derived.by(() => {
    version;
    if (!view || !openNoteId) return null;
    const item = view.board.items[openNoteId];
    if (!item || item.kind !== 'note' || item.mode === 'pad') return null;
    const path = pathOf(view.board, item.id);
    return {
      id: item.id,
      title: item.title,
      label: labelOf(item),
      path: path.length ? path.join(' > ') : 'Top level',
      doc: item.doc ? JSON.parse(JSON.stringify(item.doc)) : undefined,
    };
  });

  $effect(() => {
    if (openNoteId && !openNoteData) {
      openNoteId = null;
    }
  });

  const askNote = $derived.by(() => {
    version;
    const item = askNoteId && view ? view.board.items[askNoteId] : null;
    if (!item || item.kind !== 'note') return null;
    return { id: item.id, title: labelOf(item), asks: (item.asks ?? []).map((a) => ({ ...a })) };
  });

  $effect(() => {
    if (askNoteId && !askNote) askNoteId = null;
  });

  const requestNote = $derived.by(() => {
    version;
    const item = requestNoteId && view ? view.board.items[requestNoteId] : null;
    if (!item || item.kind !== 'note') return null;
    return {
      id: item.id,
      title: labelOf(item),
      request: item.request ? (JSON.parse(JSON.stringify(item.request)) as AgentRequest) : null,
    };
  });

  $effect(() => {
    if (requestNoteId && !requestNote) requestNoteId = null;
  });

  const cropItem = $derived.by(() => {
    version;
    const item = cropId && view ? view.board.items[cropId] : null;
    return item?.pic ? { id: item.id, title: labelOf(item), pic: item.pic } : null;
  });

  $effect(() => {
    if (cropId && !cropItem) cropId = null;
  });

  /** Adds picture files from the picker, a paste or a drop. Several land side by side. */
  async function addPictures(files: File[], clientX?: number, clientY?: number) {
    if (!view) return;
    const r = boardEl.getBoundingClientRect();
    let at =
      clientX !== undefined && clientY !== undefined
        ? screenToWorld(view.camera, clientX - r.left, clientY - r.top)
        : undefined;
    const boardId = openBoardId;
    for (const file of files) {
      try {
        const pic = await addPicture(file);
        if (openBoardId !== boardId) return; // the owner moved on while it loaded
        // Phones and pastes give every picture the same plain name, so those get the time instead.
        const name = file.name.replace(/\.[a-z0-9]+$/i, '').trim();
        const plain = !name || /^(image|screenshot|blob)$/i.test(name);
        const title = plain ? `Screenshot ${new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : name;
        const item = view.addPicture(pic, title, at);
        if (at) at = { x: at.x + item.w + 14, y: at.y };
      } catch (err) {
        notice = err instanceof Error ? err.message : 'Could not add that picture.';
      }
    }
  }

  function openAsks(id: string) {
    formatOpen = false;
    arrangeOpen = false;
    if (requestNoteId) closeRequest();
    askNoteId = id;
  }

  function openRequest(id: string) {
    formatOpen = false;
    arrangeOpen = false;
    askNoteId = null;
    requestNoteId = id;
  }

  /** Closing drops a request that was never typed and has no replies. */
  function closeRequest() {
    const id = requestNoteId;
    requestNoteId = null;
    if (!id || !view) return;
    const r = view.board.items[id]?.request;
    if (r && !r.text.trim() && r.turns.length === 0) view.setRequest(id, null, `request-close-${id}`);
    view.focusItem(id);
  }

  /** Closing drops questions left without any text. */
  function closeAsks() {
    const id = askNoteId;
    askNoteId = null;
    if (!id || !view) return;
    const asks = view.board.items[id]?.asks ?? [];
    const kept = asks.filter((a) => a.q.trim() || a.a.trim());
    if (kept.length !== asks.length) view.setAsks(id, kept, `ask-close-${id}`);
    view.focusItem(id);
  }

  /** Every selected note, primary first. */
  const selectedNoteIds = $derived.by(() => {
    version;
    if (!view) return [] as string[];
    const b = view.board;
    const notes = selIds.filter((id) => b.items[id]?.kind === 'note');
    const p = sel?.id;
    return p && notes.includes(p) ? [p, ...notes.filter((id) => id !== p)] : notes;
  });

  /** Lock or Unlock for the selection: Unlock only when everything selected is already locked. */
  const selLocked = $derived.by(() => {
    version;
    if (!view || !selIds.length) return null;
    const b = view.board;
    return selIds.every((id) => b.items[id]?.locked);
  });

  function toggleLockSelection() {
    if (!view || selLocked === null) return;
    view.setLocked(selIds, !selLocked);
  }

  function toggleLockAll() {
    lockAllOn = !lockAllOn;
    view?.setLockAll(lockAllOn);
  }

  /** Selected buckets that Sort can arrange: 2 or more cards directly inside. */
  const sortable = $derived.by(() => {
    version;
    if (!view) return [] as string[];
    const b = view.board;
    const cards = new Map<string, number>();
    for (const i of Object.values(b.items)) {
      if (i.kind === 'note' && i.parent) cards.set(i.parent, (cards.get(i.parent) ?? 0) + 1);
    }
    return selIds.filter((id) => b.items[id]?.kind === 'bucket' && (cards.get(id) ?? 0) >= 2);
  });
  let reorderId = $state<string | null>(null);

  let arrangeOpen = $state(false);

  /** The first selected sortable bucket's card count and size, for the picker's previews. */
  const arrangeInfo = $derived.by(() => {
    version;
    const id = sortable[0];
    const b = id && view ? view.board.items[id] : null;
    if (!b || !view) return null;
    const count = Object.values(view.board.items).filter((i) => i.parent === id && i.kind === 'note').length;
    return { count, w: b.w, h: b.h };
  });

  /** One bucket: arrange it and stay in Reorder so cards can be swapped. Several: arrange them all. */
  function pickLayout(layout: Layout) {
    arrangeOpen = false;
    if (!view || !sortable.length) return;
    if (sortable.length === 1) view.startReorder(sortable[0], layout);
    else view.sortBuckets(sortable, layout);
  }

  $effect(() => {
    if (!sortable.length || reorderId) arrangeOpen = false;
  });

  function toggleReorder() {
    if (!view) return;
    if (reorderId) view.endReorder();
    else if (sortable.length === 1) view.startReorder(sortable[0]);
  }

  /** The note the Format panel shows: the primary if it is a note, else the first selected note. */
  const selectedNote = $derived.by(() => {
    version;
    if (!view || !selectedNoteIds.length) return null;
    // Text settings mean nothing on a picture: its menu has priority, questions and crop.
    const item = view.board.items[selectedNoteIds[0]];
    if (!item || item.pic) return null;
    return {
      id: item.id,
      face: faceOf(item),
      sized: Boolean(item.sized),
      flow: Boolean(item.flow),
      priority: item.priority ?? null,
    };
  });

  /** The ids a menu action covers: the whole selection when the held item is part of it. */
  function menuGroup(id: string): string[] {
    return selIds.length > 1 && selIds.includes(id) ? [...selIds] : [id];
  }

  $effect(() => {
    if (formatOpen && !selectedNote) {
      formatOpen = false;
    }
  });

  const menuTint = $derived.by(() => {
    version;
    if (!view || !menu) return { color: null, clear: false, priority: null, allChecked: false };
    const item = view.board.items[menu.id];
    return {
      color: item?.color ?? null,
      clear: Boolean(item?.clear),
      priority: item?.priority ?? null,
      allChecked: allChecked(item?.title ?? ''),
    };
  });

  const optionLists = $derived.by(() => {
    version;
    return view ? view.board.lists.map((l) => ({ id: l.id, name: l.name, options: [...l.options] })) : [];
  });

  const trashList = $derived.by(() => {
    version;
    if (!view) return [];
    return view.board.trash.map((entry, index) => {
      const pId = entry.item.parent;
      let where = 'Top level';
      if (pId) {
        const parent = view!.board.items[pId];
        if (parent) {
          where = [...pathOf(view!.board, parent.id), parent.title].join(' > ');
        } else {
          where = 'Former bucket';
        }
      }
      return { index, title: labelOf(entry.item), where };
    });
  });

  function refresh() {
    version++;
    selIds = view ? view.getSelectedIds() : [];
    const id = view?.getSelected();
    const item = id && view ? view.board.items[id] : null;
    if (!view || !item) {
      sel = null;
      lastSelId = null;
      menu = null;
      return;
    }
    if (menu && !selIds.includes(menu.id)) menu = null;
    const path = pathOf(view.board, item.id);
    sel = { id: item.id, title: labelOf(item), path: path.length ? path.join(' > ') : 'Top level' };
    if (item.id !== lastSelId) {
      lastSelId = item.id;
      // Follow the selection: the picker points at the bucket it sits in, and the tree reveals it.
      target = item.kind === 'bucket' ? item.id : (item.parent ?? '');
      const open = ancestorIds(view.board, item.id);
      if (open.some((a) => collapsed.has(a))) {
        const next = new Set(collapsed);
        for (const a of open) next.delete(a);
        collapsed = next;
      }
      revealRow(item.id);
    }
  }

  async function revealRow(id: string) {
    await svelteTick();
    panelEl?.querySelector(`[data-row="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function insets(): Insets {
    const left = panelOpen && panelEl && !phone ? panelEl.getBoundingClientRect().width : 0;
    const right = openNoteData && notepadEl && !phone ? notepadEl.getBoundingClientRect().width : 0;
    return { top: barHeight, left, right, bottom: 0 };
  }

  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    if (!view || stressMode) return;
    if (dirtyBoard) {
      dirtyBoard = false;
      if (!saveBoard(view.board, openBoardId)) {
        notice = 'Could not save. Browser storage is full or blocked.';
      }
    }
    if (dirtyCamera) {
      dirtyCamera = false;
      saveCamera(view.camera, openBoardId);
    }
  }

  function scheduleSave(boardChanged: boolean, cameraChanged = false) {
    if (stressMode) return;
    if (boardChanged) dirtyBoard = true;
    if (cameraChanged) dirtyCamera = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 400);
  }

  onMount(() => {
    const loaded = stressMode ? { board: stressBoard(), status: 'loaded' as const } : loadBoard(openBoardId);
    if (loaded.status === 'corrupt') {
      notice = 'The saved board could not be read. A copy was kept. Starting with an empty board.';
    }
    const savedCam = stressMode ? null : loadCamera(openBoardId);
    view = createView(boardEl, canvasEl, loaded.board, savedCam ?? { x: 0, y: 0, zoom: 1 });
    view.setSnap(snapOn);
    view.setLockAll(lockAllOn);
    view.setGrid(grid);
    if (!savedCam) {
      const { width, height } = view.size();
      view.camera.x = width / 2;
      view.camera.y = height / 2;
    }
    view.cameraChanged();
    view.hooks.newNoteKind = () => addKind;
    view.hooks.beforeChange = (tag) => {
      if (!view) return;
      history.push(view.board, tag);
      syncHistory();
    };
    view.hooks.deleted = (title, count) => {
      deleteToast = count > 1 ? `Deleted ${count} items.` : `Deleted "${title}".`;
      clearTimeout(deleteTimer);
      deleteTimer = setTimeout(() => {
        deleteToast = null;
      }, 6000);
    };
    view.hooks.change = () => {
      refresh();
      scheduleSave(true, false);
      sync?.changed();
    };
    view.hooks.openNote = (id) => openNote(id);
    view.hooks.openAsks = (id) => openAsks(id);
    view.hooks.openRequest = (id) => openRequest(id);
    view.hooks.drawMode = (on) => (drawing = on);
    view.hooks.reorder = (id) => (reorderId = id);
    view.hooks.menu = openMenu;
    view.hooks.linkSelected = (id, x, y) => {
      selectedLink = id ? { id, x, y } : null;
    };
    view.hooks.cameraMove = () => {
      closeMenu(false);
      scheduleSave(false, true);
    };
    refresh();
    const onWindowKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && formatOpen) {
        formatOpen = false;
        return;
      }
      if (e.key === 'Escape' && panelOpen && isPhone()) {
        panelOpen = false;
        return;
      }
      const el = e.target as HTMLElement | null;
      const inText =
        el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || Boolean(el?.isContentEditable);
      if (inText) return;
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) doRedo();
          else doUndo();
        } else if (k === 'y') {
          e.preventDefault();
          doRedo();
        }
      }
    };
    if (!stressMode) {
      const v = view;
      sync = createSyncController({
        host: {
          getIndex: () => boardIndex,
          setIndex: (list) => setIndex(list, true),
          openId: () => openBoardId,
          getBoard: (id) => (id === openBoardId ? v.board : readStoredBoard(id)),
          pictures: { has: hasPicture, read: readPicture, store: storePicture },
          applyRemote: (id: string, board: Board) => {
            if (id !== openBoardId) {
              saveBoard(board, id);
              return;
            }
            v.load(board);
            // Undo steps belong to the board that was replaced.
            history.clear();
            syncHistory();
            dirtyBoard = true;
            flushSave();
          },
          isBusy: () => v.isBusy() || Boolean((document.activeElement as HTMLElement | null)?.isContentEditable),
          isVisible: () => document.visibilityState === 'visible',
          device: () => (window.matchMedia('(pointer: coarse)').matches ? 'phone' : 'PC'),
          onState: (s) => (syncState = s),
        },
        store: localStore(),
        makeClient: (owner, name, token) => githubClient(owner, name, token),
      });
      sync.start();
    }
    const onPageHide = () => {
      flushSave();
      sync?.flush();
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        flushSave();
        sync?.flush();
      } else {
        void sync?.syncNow();
      }
    };
    const onOnline = () => void sync?.syncNow();
    window.addEventListener('online', onOnline);
    const mq = window.matchMedia('(max-width: 700px)');
    const onMq = () => {
      phone = mq.matches;
      if (phone) toolsOpen = false;
    };
    const onResize = () => {
      winWidth = window.innerWidth;
    };
    mq.addEventListener('change', onMq);
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onWindowKey);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisChange);
    // Pictures arrive by paste (Ctrl+V), by dropping files on the canvas, or from the Picture button.
    const picturesIn = (d: DataTransfer | null) => [...(d?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, [contenteditable="true"]')) return;
      const files = picturesIn(e.clipboardData);
      if (!files.length) return;
      e.preventDefault();
      void addPictures(files);
    };
    const onFileOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const onFileDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      const files = picturesIn(e.dataTransfer);
      if (files.length) void addPictures(files, e.clientX, e.clientY);
      else notice = 'Only pictures can be dropped here: PNG, JPG, WebP or GIF.';
    };
    window.addEventListener('paste', onPaste);
    boardEl.addEventListener('dragover', onFileOver);
    boardEl.addEventListener('drop', onFileDrop);
    const detach = attachInput(view);
    return () => {
      flushSave();
      sync?.dispose();
      window.removeEventListener('online', onOnline);
      mq.removeEventListener('change', onMq);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onWindowKey);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('paste', onPaste);
      boardEl?.removeEventListener('dragover', onFileOver);
      boardEl?.removeEventListener('drop', onFileDrop);
      detach();
      view?.destroy();
    };
  });

  function submitNote(mode: 'portal' | 'pad') {
    // Read the field itself: on Android the bound value can lag behind the keyboard.
    const title = (noteInput?.value ?? draft).trim();
    if (!title || !view) return;
    addKind = mode;
    const parent = target && view.board.items[target] ? target : null;
    const created = view.addNote(title, parent, mode);
    view.reveal(created.id, insets());
    draft = '';
    if (noteInput) noteInput.value = '';
  }

  function addNote(e: SubmitEvent) {
    e.preventDefault();
    submitNote(addKind);
  }

  function toggleRow(id: string) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    collapsed = next;
  }

  function zoomFromTree(id: string) {
    if (isPhone()) panelOpen = false;
    view?.zoomTo(id, insets());
  }

  function downloadFile(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    if (!view) return;
    downloadFile('trent-notes-board.json', JSON.stringify(view.board, null, 2), 'application/json');
  }

  function exportMarkdown() {
    if (!view) return;
    downloadFile('state.md', boardToMarkdown(view.board), 'text/markdown;charset=utf-8');
  }

  async function importFile(file: File) {
    if (!view) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      notice = 'That file is not a Trent Notes board.';
      return;
    }
    const valid = validateBoard(parsed);
    if (!valid) {
      notice = 'That file is not a Trent Notes board.';
      return;
    }
    if (!window.confirm('Replace the current board? You can undo this.')) return;
    history.push(view.board);
    syncHistory();
    view.load(valid);
  }

  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  /** Puts text on the clipboard. Falls back to a hidden textarea where the Clipboard API is missing. */
  async function copyText(text: string) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(area);
      area.select();
      ok = document.execCommand('copy');
      area.remove();
    }
    notice = ok ? 'Copied the text.' : 'Could not copy. Open the note and select the text instead.';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      if (notice?.startsWith('Copied') || notice?.startsWith('Could not copy')) notice = null;
    }, 3000);
  }

  function openNote(id: string) {
    if (!view) return;
    const item = view.board.items[id];
    if (!item || item.kind !== 'note' || item.mode === 'pad') return;
    openNoteId = id;
    if (isPhone()) {
      panelOpen = false;
    } else {
      const right = Math.min(560, Math.round(winWidth * 0.5));
      view.reveal(id, { ...insets(), right });
    }
    view.setSelected(id);
  }

  function closeNotepad() {
    const id = openNoteId;
    openNoteId = null;
    if (id) view?.focusItem(id);
  }

  function openMenu(id: string, x: number, y: number) {
    if (!view) return;
    const item = view.board.items[id];
    if (!item) return;
    const path = pathOf(view.board, item.id);
    menu = {
      id: item.id,
      kind: item.kind,
      mode: item.mode === 'pad' ? 'pad' : 'portal',
      pic: Boolean(item.pic),
      sized: Boolean(item.sized),
      title: labelOf(item),
      path: path.length ? path.join(' > ') : 'Top level',
      x,
      y,
    };
  }

  function closeMenu(restoreFocus = true) {
    const id = menu?.id;
    menu = null;
    if (restoreFocus && id) view?.focusItem(id);
  }
</script>

<div
  class="shell"
  style:--bar-h="{barHeight}px"
  style:--right-inset="{!phone && openNoteData ? Math.min(560, Math.round(winWidth * 0.5)) : 0}px"
>
  <div class="board" bind:this={boardEl}>
    <canvas class="dots" bind:this={canvasEl}></canvas>
  </div>
  <form class="topbar" onsubmit={addNote} bind:clientHeight={barHeight}>
    <button
      type="button"
      class="sidebar-toggle"
      aria-expanded={panelOpen}
      aria-label={panelOpen ? 'Hide details' : 'Show details'}
      onclick={() => setPanelOpen(!panelOpen)}
    >
      <span class="glyph" aria-hidden="true"></span>
    </button>
    <div class="field grow">
      <label for="new-note">New note</label>
      <input
        id="new-note"
        type="text"
        enterkeyhint="done"
        placeholder="Type a note, press Enter"
        autocomplete="off"
        bind:this={noteInput}
        bind:value={draft}
        onkeydown={(e) => {
          // While an Android keyboard is composing, Enter arrives as keyCode 229.
          // Leave that case to the form's own submit, which reads the field directly.
          if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            submitNote(addKind);
          }
        }}
      />
      <!-- type="button" so implicit form submission (Enter) never picks the first button's kind. -->
      <button
        type="button"
        class="add-btn"
        class:primary={addKind === 'portal'}
        aria-disabled={!draft.trim()}
        onclick={() => submitNote('portal')}
      >Portal</button>
      <button
        type="button"
        class="add-btn"
        class:primary={addKind === 'pad'}
        aria-disabled={!draft.trim()}
        onclick={() => submitNote('pad')}
      >Pad</button>
    </div>
    <div class="field add-to-field">
      <label for="add-to">Add to</label>
      <select id="add-to" bind:value={target}>
        <option value="">Canvas (top level)</option>
        {#each options as o (o.id)}
          <option value={o.id}>{o.label}</option>
        {/each}
      </select>
    </div>
  </form>
  <input
    class="picture-input"
    type="file"
    accept="image/png,image/jpeg,image/webp,image/gif"
    multiple
    tabindex="-1"
    aria-hidden="true"
    bind:this={pictureInput}
    onchange={(e) => {
      const files = [...(e.currentTarget.files ?? [])];
      e.currentTarget.value = '';
      void addPictures(files);
    }}
  />
  <div class="tools" class:phone-tools={phone} bind:this={toolsEl}>
    {#if phone}
      {#if toolsOpen}
        <div class="tools-popover" role="region" aria-label="Canvas tools">
          <button
            type="button"
            disabled={!canRedo}
            onclick={() => {
              doRedo();
              toolsOpen = false;
            }}
          >Redo</button>
          <button
            type="button"
            class="toggle"
            aria-pressed={formatOpen}
            disabled={!selectedNote}
            onclick={() => {
              formatOpen = !formatOpen;
              toolsOpen = false;
            }}
          >Format</button>
          <button
            type="button"
            disabled={selLocked === null}
            onclick={() => {
              toggleLockSelection();
              toolsOpen = false;
            }}
          >{selLocked ? 'Unlock' : 'Lock'}</button>
          <button type="button" class="toggle" aria-pressed={lockAllOn} onclick={toggleLockAll}>Lock all</button>
          {#if sortable.length && !reorderId}
            <button
              type="button"
              aria-haspopup="dialog"
              onclick={() => {
                arrangeOpen = true;
                formatOpen = false;
                toolsOpen = false;
              }}
            >Arrange</button>
          {/if}
          <button
            type="button"
            class="toggle"
            aria-pressed={snapOn}
            onclick={() => {
              snapOn = !snapOn;
              view?.setSnap(snapOn);
            }}
          >Snap</button>
          <button type="button" aria-label="Grid size {GRID_NAMES[grid]}, tap to change" onclick={nextGrid}>Grid: {GRID_NAMES[grid]}</button>
          <button
            type="button"
            class="toggle"
            aria-pressed={drawing}
            onclick={() => {
              view?.setDrawMode(!drawing);
              toolsOpen = false;
            }}
          >Draw bucket</button>
          <button
            type="button"
            onclick={() => {
              pictureInput?.click();
              toolsOpen = false;
            }}
          >Add picture</button>
          <button
            type="button"
            onclick={() => {
              view?.fitAll(insets());
              toolsOpen = false;
            }}
          >Fit all</button>
        </div>
      {/if}
      <div class="tools-row">
        {#if reorderId}
          <button type="button" class="toggle" aria-pressed="true" onclick={toggleReorder}>Done</button>
        {/if}
        {#if selectedNoteIds.length > 1}
          <button type="button" onclick={() => view?.matchSelectedSize()}>Same size</button>
        {/if}
        <button type="button" disabled={!canUndo} onclick={doUndo}>Undo</button>
        <button
          type="button"
          class="toggle"
          aria-expanded={toolsOpen}
          onclick={() => (toolsOpen = !toolsOpen)}
        >Tools</button>
      </div>
    {:else}
      <button type="button" disabled={!canUndo} onclick={doUndo}>Undo</button>
      <button type="button" disabled={!canRedo} onclick={doRedo}>Redo</button>
      <button
        type="button"
        class="toggle"
        aria-pressed={formatOpen}
        disabled={!selectedNote}
        onclick={() => (formatOpen = !formatOpen)}
      >Format</button>
      {#if selectedNoteIds.length > 1}
        <button type="button" onclick={() => view?.matchSelectedSize()}>Same size</button>
      {/if}
      {#if reorderId}
        <button type="button" class="toggle" aria-pressed="true" onclick={toggleReorder}>Done</button>
      {:else if sortable.length}
        <button
          type="button"
          class="toggle"
          aria-haspopup="dialog"
          aria-pressed={arrangeOpen}
          onclick={() => {
            arrangeOpen = !arrangeOpen;
            if (arrangeOpen) formatOpen = false;
          }}
        >Arrange</button>
      {/if}
      {#if selLocked !== null}
        <button type="button" onclick={toggleLockSelection}>{selLocked ? 'Unlock' : 'Lock'}</button>
      {/if}
      <button type="button" class="toggle" aria-pressed={lockAllOn} onclick={toggleLockAll}>Lock all</button>
      <button
        type="button"
        class="toggle"
        aria-pressed={snapOn}
        onclick={() => {
          snapOn = !snapOn;
          view?.setSnap(snapOn);
        }}
      >Snap</button>
      <button type="button" aria-label="Grid size {GRID_NAMES[grid]}, click to change" onclick={nextGrid}>Grid: {GRID_NAMES[grid]}</button>
      <button type="button" class="toggle" aria-pressed={drawing} onclick={() => view?.setDrawMode(!drawing)}>Draw bucket</button>
      <button type="button" title="You can also paste a screenshot, or drop a file on the canvas" onclick={() => pictureInput?.click()}>Add picture</button>
      <button type="button" onclick={() => view?.fitAll(insets())}>Fit all</button>
    {/if}
  </div>
  <Sidebar
    open={panelOpen}
    {rows}
    trash={trashList}
    lists={optionLists}
    selectedId={sel?.id ?? null}
    {fontSize}
    {canUndo}
    {canRedo}
    bind:filter
    bind:panel={panelEl}
    onClose={() => (panelOpen = false)}
    onUndo={doUndo}
    onRedo={doRedo}
    onOpenNote={openNote}
    onRestore={(idx) => view?.restoreTrash(idx)}
    onEmptyTrash={() => view?.emptyTrash()}
    onAddList={(name) => view?.addList(name)}
    onRenameList={(id, name) => view?.renameList(id, name)}
    onRemoveList={(id) => view?.removeList(id)}
    onAddOption={(listId, opt) => view?.addOption(listId, opt)}
    onRemoveOption={(listId, opt) => view?.removeOption(listId, opt)}
    onRenameOption={(listId, from, to) => view?.renameOption(listId, from, to)}
    onExportJson={exportJson}
    onImportFile={importFile}
    onExportMarkdown={exportMarkdown}
    onToggle={toggleRow}
    onSelect={(id) => view?.setSelected(id)}
    onZoom={zoomFromTree}
    onRename={(id, title, tag) => view?.setTitle(id, title, tag)}
    onFont={(d) => (fontSize = Math.min(28, Math.max(12, fontSize + d)))}
    onMenu={openMenu}
    sync={{
      state: syncState,
      onConnect: (repo, token) => sync?.connect(repo, token) ?? Promise.resolve('Sync is off in stress mode.'),
      onSyncNow: () => void sync?.syncNow(),
      onForget: () => sync?.forget(),
    }}
    boards={{
      list: boardIndex,
      openId: openBoardId,
      onSwitch: switchBoard,
      onCreate: createBoard,
      onRename: renameBoard,
      onDelete: deleteBoard,
      onRestore: restoreBoard,
      onReorder: (list) => setIndex(list),
    }}
  />
  {#if openNoteData}
    <Notepad
      note={openNoteData}
      lists={optionLists}
      {phone}
      bind:panel={notepadEl}
      onClose={closeNotepad}
      onRename={(id, title, tag) => view?.setTitle(id, title, tag)}
      onUpdateDoc={(id, doc, tag) => view?.setDoc(id, doc, tag)}
      onAddList={(name) => view?.addList(name)}
      onRenameList={(id, name) => view?.renameList(id, name)}
      onRemoveList={(id) => view?.removeList(id)}
      onAddOption={(listId, opt) => view?.addOption(listId, opt)}
      onRemoveOption={(listId, opt) => view?.removeOption(listId, opt)}
      onRenameOption={(listId, from, to) => view?.renameOption(listId, from, to)}
    />
  {/if}
  {#if menu}
    {@const m = menu}
    <Menu
      title={m.title}
      path={m.path}
      kind={m.kind}
      color={menuTint.color}
      clear={menuTint.clear}
      x={m.x}
      y={m.y}
      onSetTint={(color, clear) => view?.setTintMany(menuGroup(m.id), color, clear, `tint-${m.id}`)}
      onClose={() => closeMenu(true)}
      priority={menuTint.priority}
      onPriority={m.kind === 'note' ? (p) => view?.setPriority(menuGroup(m.id), p) : undefined}
      onAsks={m.kind === 'note'
        ? () => {
            const id = m.id;
            closeMenu(false);
            openAsks(id);
          }
        : undefined}
      onRequest={m.kind === 'note'
        ? () => {
            const id = m.id;
            closeMenu(false);
            openRequest(id);
          }
        : undefined}
      onCrop={m.pic
        ? () => {
            const id = m.id;
            closeMenu(false);
            cropId = id;
          }
        : undefined}
      onOpen={m.kind === 'note' && m.mode === 'portal'
        ? () => {
            const id = m.id;
            closeMenu(false);
            openNote(id);
          }
        : undefined}
      onEditText={m.kind === 'note' && m.mode === 'pad' && !m.pic
        ? () => {
            const id = m.id;
            closeMenu(false);
            view?.startEdit(id);
          }
        : undefined}
      onCopy={m.kind === 'note' && !m.pic
        ? () => {
            const item = view?.board.items[m.id];
            closeMenu(false);
            if (item) void copyText(noteText(item));
          }
        : undefined}
      onChecks={m.kind === 'note' && m.mode === 'pad' && !m.pic
        ? {
            label: menuTint.allChecked ? 'Remove checkboxes' : 'Add checkboxes',
            action: () => {
              const ids = menuGroup(m.id);
              const on = !menuTint.allChecked;
              closeMenu(true);
              view?.setPadChecks(ids, on);
            },
          }
        : undefined}
      onFormat={m.kind === 'note' && !m.pic
        ? () => {
            const id = m.id;
            closeMenu(false);
            if (menuGroup(id).length < 2) view?.setSelected(id);
            formatOpen = true;
          }
        : undefined}
      onDuplicate={() => {
        const id = m.id;
        closeMenu(false);
        const copy = view?.duplicateItem(id);
        if (copy) view?.focusItem(copy.id);
      }}
      onFitToText={m.kind === 'note' && m.sized
        ? () => {
            const id = m.id;
            closeMenu(true);
            view?.fitToText(id);
          }
        : undefined}
      onSwitchMode={m.kind === 'note' && !m.pic
        ? {
            label: m.mode === 'pad' ? 'Make portal' : 'Make pad',
            action: () => {
              const id = m.id;
              const nextMode = m.mode === 'pad' ? 'portal' : 'pad';
              closeMenu(true);
              view?.setMode(id, nextMode);
            },
          }
        : undefined}
      onRename={m.kind === 'bucket' || m.mode === 'portal' || m.pic
        ? () => {
            const id = m.id;
            closeMenu(false);
            view?.startRename(id);
          }
        : undefined}
      onZoom={() => {
        const id = m.id;
        closeMenu(true);
        if (isPhone()) panelOpen = false;
        view?.zoomTo(id, insets());
      }}
      onDelete={() => {
        const ids = menuGroup(m.id);
        closeMenu(false);
        view?.removeItems(ids);
      }}
    />
  {/if}
  {#if selectedLink}
    {@const sl = selectedLink}
    <button
      type="button"
      class="link-remove"
      style:left="{Math.max(80, Math.min(sl.x, window.innerWidth - 80))}px"
      style:top="{Math.max(barHeight + 28, Math.min(sl.y, window.innerHeight - 36))}px"
      onclick={() => {
        const id = sl.id;
        selectedLink = null;
        view?.removeLink(id);
      }}
    >Remove string</button>
  {/if}
  {#if arrangeOpen && arrangeInfo}
    <ArrangePicker
      count={arrangeInfo.count}
      w={arrangeInfo.w}
      h={arrangeInfo.h}
      buckets={sortable.length}
      onPick={pickLayout}
      onClose={() => (arrangeOpen = false)}
    />
  {/if}
  {#if formatOpen && selectedNote}
    {@const fn = selectedNote}
    <Format
      face={fn.face}
      sized={fn.sized}
      count={selectedNoteIds.length}
      onChange={(patch) =>
        selectedNoteIds.length > 1
          ? view?.setFaceMany(selectedNoteIds, patch, `face-many-${fn.id}`)
          : view?.setFace(fn.id, patch, `face-${fn.id}`)}
      onFitToText={() => view?.fitToText(fn.id)}
      flow={fn.flow}
      onFlow={(on) => view?.setFlow(selectedNoteIds, on)}
      priority={fn.priority}
      onPriority={(p) => view?.setPriority(selectedNoteIds, p)}
      onAsks={() => openAsks(fn.id)}
      onRequest={() => openRequest(fn.id)}
      onClose={() => {
        formatOpen = false;
        view?.focusItem(fn.id);
      }}
    />
  {/if}
  {#if cropItem}
    {@const ci = cropItem}
    {#key ci.id}
      <CropPanel
        pic={ci.pic}
        title={ci.title}
        onApply={(crop) => {
          const id = ci.id; // gone once cropId is cleared
          view?.setCrop(id, crop);
          cropId = null;
          view?.focusItem(id);
        }}
        onClose={() => {
          const id = ci.id;
          cropId = null;
          view?.focusItem(id);
        }}
      />
    {/key}
  {/if}
  {#if askNote}
    {@const an = askNote}
    {#key an.id}
      <AskPanel
        noteId={an.id}
        title={an.title}
        asks={an.asks}
        {phone}
        onChange={(asks, tag) => view?.setAsks(an.id, asks, tag)}
        onClose={closeAsks}
      />
    {/key}
  {/if}
  {#if requestNote}
    {@const rn = requestNote}
    {#key rn.id}
      <RequestPanel
        noteId={rn.id}
        title={rn.title}
        request={rn.request}
        {phone}
        onChange={(request, tag) => view?.setRequest(rn.id, request, tag)}
        onClose={closeRequest}
      />
    {/key}
  {/if}
  {#if syncState.phase === 'conflict'}
    <div class="notice conflict" role="alert">
      <span>{syncState.message} Which board should both devices use? The other copy is saved as a backup in the data repo.</span>
      <div class="conflict-actions">
        <button type="button" disabled={resolving} onclick={() => resolveConflict('theirs')}>Use other copy</button>
        <button type="button" disabled={resolving} onclick={() => resolveConflict('mine')}>Keep mine</button>
      </div>
    </div>
  {:else if notice}
    <div class="notice" role="status">
      <span>{notice}</span>
      <button type="button" onclick={() => (notice = null)}>Dismiss</button>
    </div>
  {:else if deleteToast}
    <div class="notice" role="status">
      <span>{deleteToast}</span>
      <button
        type="button"
        onclick={() => {
          deleteToast = null;
          clearTimeout(deleteTimer);
          doUndo();
        }}
      >Undo</button>
    </div>
  {/if}
</div>

<style>
  .picture-input {
    display: none;
  }

  .topbar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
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
    flex: 1 1 0;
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
  .tools button {
    min-height: 44px;
    padding: 0 16px;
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

  .topbar button:hover:not(:disabled),
  .tools button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  .topbar button:active:not(:disabled),
  .tools button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  .tools button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .topbar button:focus-visible,
  .tools button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .sidebar-toggle {
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    display: grid;
    place-items: center;
  }

  .add-btn {
    flex: none;
    padding: 0 12px;
  }

  .add-btn.primary {
    background: var(--btn-primary);
    color: var(--btn-primary-text);
    font-weight: 600;
  }

  .add-btn.primary:hover:not(:disabled) {
    background: var(--btn-primary-hover);
  }

  .add-btn[aria-disabled='true'] {
    opacity: 0.45;
    cursor: default;
  }

  .sidebar-toggle[aria-expanded='true'],
  .tools .toggle[aria-pressed='true'],
  .tools .toggle[aria-expanded='true'] {
    background: var(--btn-primary);
    color: var(--btn-primary-text);
    font-weight: 600;
  }

  .sidebar-toggle[aria-expanded='true']:hover,
  .tools .toggle[aria-pressed='true']:hover:not(:disabled),
  .tools .toggle[aria-expanded='true']:hover:not(:disabled) {
    background: var(--btn-primary-hover);
  }

  .glyph {
    display: block;
    width: 18px;
    height: 14px;
    border: 2px solid currentColor;
    border-radius: 3px;
    position: relative;
  }

  .glyph::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 4px;
    width: 2px;
    background: currentColor;
  }

  .tools {
    position: absolute;
    right: calc(12px + env(safe-area-inset-right, 0px) + var(--right-inset, 0px));
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    z-index: 15;
    transition: right 180ms ease-out;
  }

  /* PC: one column of buttons, all as wide as the widest label. The minimum fits
     "Grid: Extra large", so the column does not jump as the grid label changes. */
  .tools:not(.phone-tools) {
    align-items: stretch;
    min-width: 11em;
  }

  .tools-row {
    display: flex;
    gap: 8px;
  }

  .tools-popover {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: var(--bar);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  }

  .tools-popover button {
    width: 100%;
    text-align: left;
  }

  .notice {
    position: fixed;
    left: calc(50% - var(--right-inset, 0px) / 2);
    bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    max-width: min(520px, calc(100vw - var(--right-inset, 0px) - 24px));
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    background: var(--bar);
    color: var(--text);
    border: 1px solid var(--note-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    z-index: 45;
    transition: left 180ms ease-out;
  }

  .notice button {
    min-height: 36px;
    padding: 0 12px;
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

  .notice button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  .notice button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  .notice button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .notice.conflict {
    flex-direction: column;
    align-items: stretch;
  }

  .conflict-actions {
    display: flex;
    gap: 8px;
  }

  .conflict-actions button {
    flex: 1;
    min-height: 44px;
  }

  .conflict-actions button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .link-remove {
    position: fixed;
    transform: translate(-50%, -50%);
    min-height: 44px;
    padding: 0 14px;
    background: var(--btn-face);
    color: var(--btn-danger);
    border: 1px solid var(--btn-danger);
    border-radius: var(--btn-radius);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
    z-index: 40;
    transition: var(--btn-ease);
  }

  .link-remove:hover {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
  }

  .link-remove:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  @media (max-width: 700px) {
    .topbar {
      gap: 4px;
      padding: 8px 6px;
    }

    .topbar .field {
      gap: 4px;
    }

    .topbar input {
      /* 130px pushed Pad under the Add to picker on a 375px phone. */
      min-width: 72px;
      padding: 0 8px;
    }

    .topbar .add-btn {
      min-width: 44px;
      padding: 0 7px;
      font-size: 14px;
    }

    .topbar label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    .topbar .add-to-field {
      flex: 0 1 96px;
      min-width: 56px;
      max-width: 96px;
    }

    .topbar select {
      width: 100%;
      max-width: 96px;
      min-width: 0;
      padding: 0 4px;
      text-overflow: ellipsis;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tools,
    .notice {
      transition: none;
    }
  }
</style>
