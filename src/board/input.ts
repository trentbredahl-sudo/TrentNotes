import type { Camera, Id } from './types';
import { cameraKeeping, clampZoom, screenToWorld, worldToScreen, zoomAt } from './camera';
import { descendantsOf, moveItem, reparent } from './model';
import { aspectOf } from './pics';
import { MIN_BUCKET_H, MIN_BUCKET_W, MIN_NOTE_H, MIN_NOTE_W } from './settle';
import { applyBulkMove, applyBulkResize, itemsInBox, primaryOf, topLevelOf } from './select';
import { snapMove, snapResize, snapStep, snapValue, type Box } from './snap';
import { nearestNote } from './strings';
import { dropTargetFor, type View } from './view';

const TAP_SLOP = 5;
const HOLD_SLOP = 8;
const HOLD_MS = 500;
const DOUBLE_TAP_MS = 350;
const KEY_STEP = 7;

interface Ptr {
  x: number;
  y: number;
}

type Part = 'title' | 'handle' | 'knot' | 'check' | null;

type Mode =
  | { kind: 'none' }
  | { kind: 'press'; id: Id | null; part: Part; startX: number; startY: number; second: boolean; mouse: boolean; line: number }
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'marquee'; startX: number; startY: number }
  | { kind: 'drag'; id: Id; startX: number; startY: number; itemX: number; itemY: number; group: Id[] }
  | {
      kind: 'resize';
      id: Id;
      startX: number;
      startY: number;
      w: number;
      h: number;
      starts: Record<Id, { w: number; h: number }> | null;
    }
  | { kind: 'string'; from: Id; target: Id | null }
  | { kind: 'draw'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'pinch'; startCam: Camera; midX: number; midY: number; dist: number };

const isUiTarget = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return true;
  return Boolean(el.closest?.('.topbar, .sidebar, .menu, .format, .notepad, .tools, .link-remove, .menu-like, [role="menu"]'));
};

export function attachInput(view: View): () => void {
  const root = view.root;
  const pointers = new Map<number, Ptr>();
  let mode: Mode = { kind: 'none' };
  let lastTap = { id: null as Id | null, time: 0 };
  let lastBlankTap = { x: 0, y: 0, time: 0 };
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

  /** The selected items a group gesture acts on, or null when one item or none is selected. */
  function groupFor(id: Id): Id[] | null {
    const ids = view.getSelectedIds();
    if (ids.length < 2 || !ids.includes(id)) return null;
    // Locked items stay put while the rest of the group moves.
    return topLevelOf(view.board, ids).filter((g) => !view.isLocked(g));
  }

  function visibleOthers(exclude: Id | Id[]): Box[] {
    const { width, height } = view.size();
    const { x: cx, y: cy, zoom } = view.camera;
    const vLeft = -cx / zoom;
    const vTop = -cy / zoom;
    const vRight = (width - cx) / zoom;
    const vBottom = (height - cy) / zoom;
    const skip = new Set<Id>();
    for (const ex of Array.isArray(exclude) ? exclude : [exclude]) {
      skip.add(ex);
      for (const d of descendantsOf(view.board, ex)) skip.add(d.id);
    }
    const out: Box[] = [];
    for (const it of Object.values(view.board.items)) {
      if (skip.has(it.id)) continue;
      if (it.x + it.w < vLeft || it.x > vRight || it.y + it.h < vTop || it.y > vBottom) continue;
      out.push(it);
    }
    return out;
  }

  function drawWorldRect(startX: number, startY: number, curX: number, curY: number, snapOn: boolean): Box {
    const a = screenToWorld(view.camera, startX, startY);
    const b = screenToWorld(view.camera, curX, curY);
    if (snapOn) {
      const step = snapStep(view.camera.zoom);
      a.x = snapValue(a.x, step);
      a.y = snapValue(a.y, step);
      b.x = snapValue(b.x, step);
      b.y = snapValue(b.y, step);
    }
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x),
      h: Math.abs(b.y - a.y),
    };
  }

  /** Cancel whatever one-finger gesture is running, without applying it. */
  function abandon(): void {
    cancelHold();
    if (mode.kind === 'drag' || mode.kind === 'resize') {
      view.setHeld(null);
      view.setDropTarget(null);
      view.setSnapAid(null);
    }
    if (mode.kind === 'string') view.setLiveString(null);
    if (mode.kind === 'draw') view.showRubber(null);
    if (mode.kind === 'marquee') view.showMarquee(null);
  }

  function marqueeWorld(startX: number, startY: number, curX: number, curY: number) {
    const a = screenToWorld(view.camera, Math.min(startX, curX), Math.min(startY, curY));
    const b = screenToWorld(view.camera, Math.max(startX, curX), Math.max(startY, curY));
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }

  function onDown(e: PointerEvent): void {
    lastPointerType = e.pointerType || 'mouse';
    if (isUiTarget(e.target)) return;
    const mouse = e.pointerType === 'mouse';
    if (mouse && e.button !== 0 && e.button !== 1) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    root.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      abandon();
      mode = pinchState();
      return;
    }
    if (pointers.size > 2) return;
    if (mouse && e.button === 1) {
      // Middle mouse button: move the view from anywhere, even over a note.
      e.preventDefault();
      mode = { kind: 'pan', lastX: p.x, lastY: p.y };
      root.classList.add('panning');
      return;
    }
    if (view.drawMode) {
      mode = { kind: 'draw', startX: p.x, startY: p.y, curX: p.x, curY: p.y };
      return;
    }
    const id = view.itemIdAt(e.target);
    const raw = view.partAt(e.target);
    const part: Part = raw === 'title' || raw === 'handle' || raw === 'knot' || raw === 'check' ? raw : null;
    const checkEl = part === 'check' ? ((e.target as HTMLElement).closest('[data-line]') as HTMLElement | null) : null;
    const line = checkEl ? Number(checkEl.dataset.line) : -1;
    const pressed = id ? view.board.items[id] : null;
    const blank = !pressed || (pressed.kind === 'bucket' && part === null);
    // The second press of a double tap on empty canvas: dragging it draws a selection box.
    const second =
      blank &&
      performance.now() - lastBlankTap.time < DOUBLE_TAP_MS &&
      Math.hypot(p.x - lastBlankTap.x, p.y - lastBlankTap.y) <= 24;
    mode = { kind: 'press', id, part, startX: p.x, startY: p.y, second, mouse, line };
    if (id && part !== 'knot' && part !== 'handle' && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
      cancelHold();
      const cx = e.clientX;
      const cy = e.clientY;
      holdTimer = setTimeout(() => {
        holdTimer = undefined;
        mode = { kind: 'none' };
        if (!view.getSelectedIds().includes(id)) view.setSelected(id);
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
      const box = drawWorldRect(mode.startX, mode.startY, p.x, p.y, view.snap && !e.altKey);
      const s1 = worldToScreen(view.camera, box.x, box.y);
      const s2 = worldToScreen(view.camera, box.x + box.w, box.y + box.h);
      view.showRubber({ x: s1.x, y: s1.y, w: s2.x - s1.x, h: s2.y - s1.y });
      return;
    }

    if (mode.kind === 'press') {
      const dist = Math.hypot(p.x - mode.startX, p.y - mode.startY);
      if (dist > HOLD_SLOP) cancelHold();
      if (dist < TAP_SLOP) return;
      cancelHold();
      const item = mode.id ? view.board.items[mode.id] : null;
      // A locked item cannot be dragged or resized: pressing on it and moving pans instead.
      const locked = Boolean(item && view.isLocked(item.id));
      if (mode.second) {
        lastBlankTap = { x: 0, y: 0, time: 0 };
        mode = { kind: 'marquee', startX: mode.startX, startY: mode.startY };
      } else if (item && mode.part === 'knot') {
        // A note's knot draws a string to a note; a bucket's knot draws a flow arrow to a bucket.
        mode = { kind: 'string', from: item.id, target: null };
        view.setSelected(item.id);
      } else if (item && mode.part === 'handle' && !locked) {
        view.hooks.beforeChange?.();
        const group = groupFor(item.id);
        let starts: Record<Id, { w: number; h: number }> | null = null;
        if (group) {
          starts = {};
          for (const gid of group) {
            const g = view.board.items[gid];
            if (g) starts[gid] = { w: g.w, h: g.h };
          }
          if (!starts[item.id]) starts[item.id] = { w: item.w, h: item.h };
        } else {
          view.setSelected(item.id);
        }
        mode = { kind: 'resize', id: item.id, startX: mode.startX, startY: mode.startY, w: item.w, h: item.h, starts };
        view.setHeld(item.id);
      } else if (item && !locked && (item.kind === 'note' || mode.part === 'title')) {
        view.hooks.beforeChange?.();
        const group = groupFor(item.id);
        if (!group) view.setSelected(item.id);
        mode = {
          kind: 'drag',
          id: item.id,
          startX: mode.startX,
          startY: mode.startY,
          itemX: item.x,
          itemY: item.y,
          group: group ?? [item.id],
        };
        view.setHeld(item.id);
      } else if (mode.mouse) {
        // Mouse: dragging the empty canvas (or a locked item) draws a selection box. Fingers pan.
        mode = { kind: 'marquee', startX: mode.startX, startY: mode.startY };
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
    } else if (mode.kind === 'marquee') {
      view.showMarquee({
        x: Math.min(mode.startX, p.x),
        y: Math.min(mode.startY, p.y),
        w: Math.abs(p.x - mode.startX),
        h: Math.abs(p.y - mode.startY),
      });
      const ids = itemsInBox(view.board, marqueeWorld(mode.startX, mode.startY, p.x, p.y));
      view.setSelection(ids, primaryOf(view.board, ids));
    } else if (mode.kind === 'drag') {
      const item = view.board.items[mode.id];
      if (!item) return;
      const rawX = mode.itemX + (p.x - mode.startX) / view.camera.zoom;
      const rawY = mode.itemY + (p.y - mode.startY) / view.camera.zoom;
      let targetX = rawX;
      let targetY = rawY;
      if (view.snap && !e.altKey) {
        const step = snapStep(view.camera.zoom);
        const tol = 6 / view.camera.zoom;
        const res = snapMove({ x: rawX, y: rawY, w: item.w, h: item.h }, visibleOthers([item.id, ...mode.group]), step, tol);
        targetX = res.x;
        targetY = res.y;
        view.setSnapAid({ id: item.id, lines: res.lines });
      } else {
        view.setSnapAid(null);
      }
      const dx = targetX - item.x;
      const dy = targetY - item.y;
      if (mode.group.length > 1) applyBulkMove(view.board, mode.group, dx, dy);
      else moveItem(view.board, item.id, dx, dy);
      // The items and everything inside them spring toward their new data positions.
      for (const gid of mode.group) {
        view.wake(gid);
        for (const d of descendantsOf(view.board, gid)) view.wake(d.id);
      }
      view.setDropTarget(mode.group.length > 1 ? null : dropTargetFor(view.board, item.id));
    } else if (mode.kind === 'resize' && mode.starts) {
      const dw = (p.x - mode.startX) / view.camera.zoom;
      const dh = (p.y - mode.startY) / view.camera.zoom;
      let sdw = dw;
      let sdh = dh;
      const item = view.board.items[mode.id];
      if (item && view.snap && !e.altKey) {
        // Snap the held item's edges, then give every item the same change.
        const step = snapStep(view.camera.zoom);
        sdw = snapValue(item.x + mode.w + dw, step) - item.x - mode.w;
        sdh = snapValue(item.y + mode.h + dh, step) - item.y - mode.h;
      }
      applyBulkResize(view.board, mode.starts, sdw, sdh);
      for (const gid of Object.keys(mode.starts)) view.wake(gid);
    } else if (mode.kind === 'resize') {
      const item = view.board.items[mode.id];
      if (!item) return;
      const minW = item.kind === 'bucket' ? MIN_BUCKET_W : MIN_NOTE_W;
      const minH = item.kind === 'bucket' ? MIN_BUCKET_H : MIN_NOTE_H;
      const rawW = mode.w + (p.x - mode.startX) / view.camera.zoom;
      const rawH = mode.h + (p.y - mode.startY) / view.camera.zoom;
      if (view.snap && !e.altKey) {
        const step = snapStep(view.camera.zoom);
        const tol = 6 / view.camera.zoom;
        const res = snapResize({ x: item.x, y: item.y, w: rawW, h: rawH }, visibleOthers(item.id), step, tol);
        item.w = Math.max(minW, res.right - item.x);
        item.h = Math.max(minH, res.bottom - item.y);
        const finalR = item.x + item.w;
        const finalB = item.y + item.h;
        const lines = res.lines.filter((l) =>
          l.x1 === l.x2 ? Math.abs(l.x1 - finalR) < 0.01 : Math.abs(l.y1 - finalB) < 0.01,
        );
        view.setSnapAid({ id: item.id, lines });
      } else {
        item.w = Math.max(minW, rawW);
        item.h = Math.max(minH, rawH);
        view.setSnapAid(null);
      }
      if (item.pic) item.h = Math.max(minH, item.w / aspectOf(item.pic));
      if (item.kind === 'note') item.sized = true;
      view.wake(item.id);
    } else if (mode.kind === 'string') {
      const worldPt = screenToWorld(view.camera, p.x, p.y);
      const fromKind = view.board.items[mode.from]?.kind ?? 'note';
      const hit = nearestNote(view.board, worldPt, mode.from, 28 / view.camera.zoom, fromKind);
      mode.target = hit ? hit.id : null;
      view.setLiveString({ from: mode.from, to: worldPt, target: mode.target });
    }
  }

  function onUp(e: PointerEvent): void {
    cancelHold();
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    const finished = e.type === 'pointerup';
    root.classList.remove('panning');

    const shiftTarget =
      mode.kind === 'press' && finished && e.shiftKey && mode.id
        ? view.board.items[mode.id]
        : null;
    if (
      mode.kind === 'press' &&
      shiftTarget &&
      (shiftTarget.kind === 'note' || mode.part === 'title')
    ) {
      // Shift+click adds or removes one item from the selection.
      view.setSelectedLink(null);
      view.toggleSelected(shiftTarget.id);
      lastTap = { id: null, time: 0 };
      lastBlankTap = { x: 0, y: 0, time: 0 };
    } else if (mode.kind === 'marquee') {
      view.showMarquee(null);
      lastTap = { id: null, time: 0 };
    } else if (mode.kind === 'press' && finished) {
      const id = mode.id;
      const p = local(e);
      const item = id ? view.board.items[id] : null;
      if (!item || item.kind !== 'note') {
        const hitLink = view.linkAt(p.x, p.y);
        if (hitLink) {
          view.setSelected(null);
          view.setSelectedLink(hitLink);
          lastTap = { id: null, time: 0 };
          lastBlankTap = { x: 0, y: 0, time: 0 };
        } else {
          view.setSelectedLink(null);
          view.setSelected(id);
          // A tap on the empty canvas ends reorder.
          if (!item) view.endReorder();
          const now = performance.now();
          const isTitle = Boolean(item && mode.part === 'title');
          const isBlank = !item || (item.kind === 'bucket' && mode.part !== 'title' && mode.part !== 'handle');
          if (isTitle && item && lastTap.id === id && now - lastTap.time < DOUBLE_TAP_MS) {
            lastTap = { id: null, time: 0 };
            lastBlankTap = { x: 0, y: 0, time: 0 };
            view.startRename(item.id);
          } else if (
            isBlank &&
            !view.drawMode &&
            now - lastBlankTap.time < DOUBLE_TAP_MS &&
            Math.hypot(p.x - lastBlankTap.x, p.y - lastBlankTap.y) <= 24
          ) {
            lastTap = { id: null, time: 0 };
            lastBlankTap = { x: 0, y: 0, time: 0 };
            const wPt = screenToWorld(view.camera, p.x, p.y);
            view.promptNewNote(wPt.x, wPt.y);
          } else {
            lastTap = { id, time: now };
            lastBlankTap = isBlank && !view.drawMode ? { x: p.x, y: p.y, time: now } : { x: 0, y: 0, time: 0 };
          }
        }
      } else if (mode.part === 'check' && mode.line >= 0) {
        // A tap on a pad checkbox ticks it and does nothing else.
        view.setSelectedLink(null);
        view.toggleCheck(item.id, mode.line);
        lastTap = { id: null, time: 0 };
        lastBlankTap = { x: 0, y: 0, time: 0 };
      } else {
        view.setSelectedLink(null);
        view.setSelected(id);
        const now = performance.now();
        lastBlankTap = { x: 0, y: 0, time: 0 };
        const isTarget = mode.part !== 'handle' && mode.part !== 'knot';
        if (isTarget && lastTap.id === id && now - lastTap.time < DOUBLE_TAP_MS) {
          lastTap = { id: null, time: 0 };
          if (item.mode === 'pad') view.startEdit(item.id);
          else view.hooks.openNote?.(item.id);
        } else {
          lastTap = { id, time: now };
        }
      }
    } else if (mode.kind === 'string') {
      const { from, target } = mode;
      view.setLiveString(null);
      if (finished && target) {
        view.addLink(from, target);
      }
    } else if (mode.kind === 'drag') {
      const id = mode.id;
      const group = mode.group;
      view.setHeld(null);
      view.setDropTarget(null);
      view.setSnapAid(null);
      if (finished) {
        // In reorder, a single card lands in the nearest slot of its bucket instead of moving freely.
        if (!(group.length === 1 && view.reorderDrop(id))) {
          for (const gid of group) reparent(view.board, gid);
          view.commit(id);
        }
      }
    } else if (mode.kind === 'resize') {
      const id = mode.id;
      view.setHeld(null);
      view.setSnapAid(null);
      view.commit(id);
    } else if (mode.kind === 'draw') {
      view.showRubber(null);
      if (finished) {
        const box = drawWorldRect(mode.startX, mode.startY, mode.curX, mode.curY, view.snap && !e.altKey);
        const bucket = view.createBucket(box.x, box.y, box.w, box.h);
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
      let cleared = false;
      if (view.reorderingId()) {
        view.endReorder();
        cleared = true;
      }
      if (view.drawMode) {
        view.setDrawMode(false);
        cleared = true;
      }
      if (mode.kind === 'draw') {
        view.showRubber(null);
        mode = { kind: 'none' };
        cleared = true;
      }
      if (mode.kind === 'string') {
        view.setLiveString(null);
        mode = { kind: 'none' };
        cleared = true;
      }
      if (view.getSelectedLink()) {
        view.setSelectedLink(null);
        cleared = true;
      }
      if (!cleared && view.getSelected()) {
        view.setSelected(null);
      }
      return;
    }
    if (e.key === 'Delete') {
      const selLink = view.getSelectedLink();
      if (selLink) {
        e.preventDefault();
        view.removeLink(selLink);
        return;
      }
    }
    const id = view.getSelected();
    const item = id ? view.board.items[id] : null;
    if (!id || !item) return;
    const group = groupFor(id);
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (arrows[e.key]) {
      e.preventDefault();
      if (view.isLocked(id) || (group && group.length === 0)) return;
      view.hooks.beforeChange?.(`arrow-${id}`);
      const [dirX, dirY] = arrows[e.key];
      let dx: number;
      let dy: number;
      if (view.snap && !e.altKey) {
        const step = snapStep(view.camera.zoom);
        dx = dirX !== 0 ? snapValue(item.x + dirX * step, step) - item.x : 0;
        dy = dirY !== 0 ? snapValue(item.y + dirY * step, step) - item.y : 0;
      } else {
        dx = dirX * KEY_STEP;
        dy = dirY * KEY_STEP;
      }
      if (group) {
        applyBulkMove(view.board, group, dx, dy);
        for (const gid of group) reparent(view.board, gid);
      } else {
        moveItem(view.board, id, dx, dy);
        reparent(view.board, id);
      }
      view.commit(id);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      if (item.kind === 'note' && item.mode === 'pad') view.startEdit(id);
      else view.startRename(id);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      view.removeItems(view.getSelectedIds());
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
    if (!view.getSelectedIds().includes(id)) view.setSelected(id);
    view.hooks.menu?.(id, e.clientX, e.clientY);
  }

  function onFocusIn(e: FocusEvent): void {
    // A press handles selection itself on release (Shift+click, group drag), so only keyboard focus selects here.
    if (pointers.size > 0) return;
    const id = view.itemIdAt(e.target);
    if (id && !view.getSelectedIds().includes(id) && !isUiTarget(e.target)) view.setSelected(id);
  }

  /** The middle button starts the browser's autoscroll (and pastes on Linux) unless stopped here. */
  function onMouseDown(e: MouseEvent): void {
    if (e.button === 1 && !isUiTarget(e.target)) e.preventDefault();
  }

  root.addEventListener('mousedown', onMouseDown);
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
    root.removeEventListener('mousedown', onMouseDown);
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
