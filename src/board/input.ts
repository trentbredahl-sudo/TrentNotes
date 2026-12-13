import type { Camera, Id } from './types';
import { cameraKeeping, clampZoom, screenToWorld, worldToScreen, zoomAt } from './camera';
import { descendantsOf, moveItem, reparent } from './model';
import { MIN_BUCKET_H, MIN_BUCKET_W, MIN_NOTE_H, MIN_NOTE_W } from './settle';
import { dropTargetFor, type View } from './view';

const TAP_SLOP = 5;
const HOLD_SLOP = 8;
const HOLD_MS = 500;
const DOUBLE_TAP_MS = 350;
const KEY_STEP = 14;

interface Ptr {
  x: number;
  y: number;
}

type Part = 'title' | 'handle' | null;

type Mode =
  | { kind: 'none' }
  | { kind: 'press'; id: Id | null; part: Part; startX: number; startY: number }
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'drag'; id: Id; lastX: number; lastY: number }
  | { kind: 'resize'; id: Id; startX: number; startY: number; w: number; h: number }
  | { kind: 'draw'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'pinch'; startCam: Camera; midX: number; midY: number; dist: number };

const isUiTarget = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return true;
  return Boolean(el.closest?.('.topbar, .sidebar, .menu, [role="menu"]'));
};

export function attachInput(view: View): () => void {
  const root = view.root;
  const pointers = new Map<number, Ptr>();
  let mode: Mode = { kind: 'none' };
  let lastTap = { id: null as Id | null, time: 0 };
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let lastPointerType = 'mouse';

  function cancelHold(): void {
    clearTimeout(holdTimer);
    holdTimer = undefined;
  }

  const local = (e: PointerEvent): Ptr => {
    const r = root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function setCamera(c: Camera): void {
    view.camera.x = c.x;
    view.camera.y = c.y;
    view.camera.zoom = c.zoom;
    view.cameraChanged();
  }

  function pinchState(): Mode {
    const [a, b] = [...pointers.values()];
    return {
      kind: 'pinch',
      startCam: { ...view.camera },
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }

  /** Cancel whatever one-finger gesture is running, without applying it. */
  function abandon(): void {
    cancelHold();
    if (mode.kind === 'drag' || mode.kind === 'resize') {
      view.setHeld(null);
      view.setDropTarget(null);
    }
    if (mode.kind === 'draw') view.showRubber(null);
  }

  function onDown(e: PointerEvent): void {
    lastPointerType = e.pointerType || 'mouse';
    if (isUiTarget(e.target)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    root.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      abandon();
      mode = pinchState();
      return;
    }
    if (pointers.size > 2) return;
    if (view.drawMode) {
      mode = { kind: 'draw', startX: p.x, startY: p.y, curX: p.x, curY: p.y };
      return;
    }
    const id = view.itemIdAt(e.target);
    const raw = view.partAt(e.target);
    const part: Part = raw === 'title' || raw === 'handle' ? raw : null;
    mode = { kind: 'press', id, part, startX: p.x, startY: p.y };
    if (id && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
      cancelHold();
      const cx = e.clientX;
      const cy = e.clientY;
      holdTimer = setTimeout(() => {
        holdTimer = undefined;
        mode = { kind: 'none' };
        view.setSelected(id);
        view.hooks.menu?.(id, cx, cy);
      }, HOLD_MS);
    }
  }

  function onMove(e: PointerEvent): void {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.set(e.pointerId, p);

    if (mode.kind === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const zoom = clampZoom(mode.startCam.zoom * (dist / mode.dist));
      const anchor = screenToWorld(mode.startCam, mode.midX, mode.midY);
      setCamera(cameraKeeping(anchor, { x: midX, y: midY }, zoom));
      return;
    }

    if (mode.kind === 'draw') {
      mode.curX = p.x;
      mode.curY = p.y;
      view.showRubber({
        x: Math.min(mode.startX, p.x),
        y: Math.min(mode.startY, p.y),
        w: Math.abs(p.x - mode.startX),
        h: Math.abs(p.y - mode.startY),
      });
      return;
    }

    if (mode.kind === 'press') {
      const dist = Math.hypot(p.x - mode.startX, p.y - mode.startY);
      if (dist > HOLD_SLOP) cancelHold();
      if (dist < TAP_SLOP) return;
      cancelHold();
      const item = mode.id ? view.board.items[mode.id] : null;
      if (item && mode.part === 'handle') {
        view.hooks.beforeChange?.();
        mode = { kind: 'resize', id: item.id, startX: mode.startX, startY: mode.startY, w: item.w, h: item.h };
        view.setSelected(item.id);
        view.setHeld(item.id);
      } else if (item && (item.kind === 'note' || mode.part === 'title')) {
        view.hooks.beforeChange?.();
        mode = { kind: 'drag', id: item.id, lastX: mode.startX, lastY: mode.startY };
        view.setSelected(item.id);
        view.setHeld(item.id);
      } else {
        mode = { kind: 'pan', lastX: mode.startX, lastY: mode.startY };
      }
    }

    if (mode.kind === 'pan') {
      view.camera.x += p.x - mode.lastX;
      view.camera.y += p.y - mode.lastY;
      mode.lastX = p.x;
      mode.lastY = p.y;
      view.cameraChanged();
    } else if (mode.kind === 'drag') {
      const item = view.board.items[mode.id];
      if (!item) return;
      moveItem(
        view.board,
        item.id,
        (p.x - mode.lastX) / view.camera.zoom,
        (p.y - mode.lastY) / view.camera.zoom,
      );
      mode.lastX = p.x;
      mode.lastY = p.y;
      // The item and everything inside it spring toward their new data positions.
      view.wake(item.id);
      for (const d of descendantsOf(view.board, item.id)) view.wake(d.id);
      view.setDropTarget(dropTargetFor(view.board, item.id));
    } else if (mode.kind === 'resize') {
      const item = view.board.items[mode.id];
      if (!item) return;
      const minW = item.kind === 'bucket' ? MIN_BUCKET_W : MIN_NOTE_W;
      const minH = item.kind === 'bucket' ? MIN_BUCKET_H : MIN_NOTE_H;
      item.w = Math.max(minW, mode.w + (p.x - mode.startX) / view.camera.zoom);
      item.h = Math.max(minH, mode.h + (p.y - mode.startY) / view.camera.zoom);
      if (item.kind === 'note') item.sized = true;
      view.wake(item.id);
    }
  }

  function onUp(e: PointerEvent): void {
    cancelHold();
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    const finished = e.type === 'pointerup';

    if (mode.kind === 'press' && finished) {
      const id = mode.id;
      view.setSelected(id);
      const now = performance.now();
      const item = id ? view.board.items[id] : null;
      const isTarget = Boolean(item && mode.part !== 'handle' && (item.kind === 'note' || mode.part === 'title'));
      if (isTarget && item && lastTap.id === id && now - lastTap.time < DOUBLE_TAP_MS) {
        lastTap = { id: null, time: 0 };
        if (item.kind === 'note') view.hooks.openNote?.(item.id);
        else view.startRename(item.id);
      } else {
        lastTap = { id, time: now };
      }
    } else if (mode.kind === 'drag') {
      const id = mode.id;
      view.setHeld(null);
      view.setDropTarget(null);
      if (finished) {
        reparent(view.board, id);
        view.commit(id);
      }
    } else if (mode.kind === 'resize') {
      const id = mode.id;
      view.setHeld(null);
      view.commit(id);
    } else if (mode.kind === 'draw') {
      view.showRubber(null);
      if (finished) {
        const a = screenToWorld(view.camera, Math.min(mode.startX, mode.curX), Math.min(mode.startY, mode.curY));
        const w = Math.abs(mode.curX - mode.startX) / view.camera.zoom;
        const h = Math.abs(mode.curY - mode.startY) / view.camera.zoom;
        const bucket = view.createBucket(a.x, a.y, w, h);
        view.setDrawMode(false);
        view.startRename(bucket.id);
      }
    }

    if (mode.kind === 'pinch' && pointers.size === 1) {
      // Carry on as a pan with the finger that is left. Never a tap.
      const [rest] = [...pointers.values()];
      mode = { kind: 'pan', lastX: rest.x, lastY: rest.y };
    } else if (pointers.size === 0 || mode.kind !== 'pinch') {
      mode = { kind: 'none' };
    }
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    const r = root.getBoundingClientRect();
    const z = view.camera.zoom * Math.exp(-e.deltaY * 0.0015);
    setCamera(zoomAt(view.camera, e.clientX - r.left, e.clientY - r.top, z));
  }

  function onKey(e: KeyboardEvent): void {
    if (isUiTarget(e.target)) return;
    if (e.key === 'Escape') {
      if (view.drawMode) view.setDrawMode(false);
      if (mode.kind === 'draw') {
        view.showRubber(null);
        mode = { kind: 'none' };
      }
      return;
    }
    const id = view.getSelected();
    const item = id ? view.board.items[id] : null;
    if (!id || !item) return;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    };
    if (arrows[e.key]) {
      e.preventDefault();
      view.hooks.beforeChange?.(`arrow-${id}`);
      moveItem(view.board, id, arrows[e.key][0], arrows[e.key][1]);
      reparent(view.board, id);
      view.commit(id);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      view.startRename(id);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      view.removeItem(id);
    } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault();
      const s = worldToScreen(view.camera, item.x + item.w / 2, item.y + item.h / 2);
      const r = root.getBoundingClientRect();
      view.hooks.menu?.(id, r.left + s.x, r.top + s.y);
    }
  }

  function onContextMenu(e: MouseEvent): void {
    e.preventDefault();
    const pt = (e as PointerEvent).pointerType;
    if (pt ? pt !== 'mouse' : lastPointerType !== 'mouse') return;
    const id = view.itemIdAt(e.target);
    if (!id) return;
    view.setSelected(id);
    view.hooks.menu?.(id, e.clientX, e.clientY);
  }

  function onFocusIn(e: FocusEvent): void {
    const id = view.itemIdAt(e.target);
    if (id && id !== view.getSelected() && !isUiTarget(e.target)) view.setSelected(id);
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('contextmenu', onContextMenu);
  root.addEventListener('focusin', onFocusIn);
  window.addEventListener('keydown', onKey);

  return () => {
    cancelHold();
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.removeEventListener('wheel', onWheel);
    root.removeEventListener('contextmenu', onContextMenu);
    root.removeEventListener('focusin', onFocusIn);
    window.removeEventListener('keydown', onKey);
  };
}
