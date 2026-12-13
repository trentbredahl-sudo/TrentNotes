import type { Camera, Id } from './types';
import { cameraKeeping, clampZoom, screenToWorld, zoomAt } from './camera';
import type { View } from './view';

const TAP_SLOP = 5;

interface Ptr {
  x: number;
  y: number;
}

type Mode =
  | { kind: 'none' }
  | { kind: 'press'; id: Id | null; startX: number; startY: number }
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'drag'; id: Id; startX: number; startY: number; itemX: number; itemY: number }
  | { kind: 'pinch'; startCam: Camera; midX: number; midY: number; dist: number };

export function attachInput(view: View, onSelect: (id: Id | null) => void): () => void {
  const root = view.root;
  const pointers = new Map<number, Ptr>();
  let mode: Mode = { kind: 'none' };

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

  function endDrag(): void {
    if (mode.kind === 'drag') view.setHeld(null);
  }

  function onDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    root.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      endDrag();
      mode = pinchState();
      return;
    }
    if (pointers.size > 2) return;
    const id = view.itemIdAt(e.target);
    mode = { kind: 'press', id, startX: p.x, startY: p.y };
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

    if (mode.kind === 'press') {
      if (Math.hypot(p.x - mode.startX, p.y - mode.startY) < TAP_SLOP) return;
      const item = mode.id ? view.board.items[mode.id] : null;
      if (item) {
        mode = {
          kind: 'drag',
          id: item.id,
          startX: mode.startX,
          startY: mode.startY,
          itemX: item.x,
          itemY: item.y,
        };
        view.setHeld(item.id);
        onSelect(item.id);
        view.setSelected(item.id);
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
      item.x = mode.itemX + (p.x - mode.startX) / view.camera.zoom;
      item.y = mode.itemY + (p.y - mode.startY) / view.camera.zoom;
      view.wake(item.id);
    }
  }

  function onUp(e: PointerEvent): void {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);

    if (mode.kind === 'press' && e.type === 'pointerup') {
      onSelect(mode.id);
      view.setSelected(mode.id);
    }
    endDrag();

    if (mode.kind === 'pinch' && pointers.size === 1) {
      // Carry on as a pan with the finger that is left. This is never a tap.
      const [rest] = [...pointers.values()];
      mode = { kind: 'pan', lastX: rest.x, lastY: rest.y };
    } else if (pointers.size === 0) {
      mode = { kind: 'none' };
    } else if (mode.kind !== 'pinch') {
      mode = { kind: 'none' };
    }
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    const r = root.getBoundingClientRect();
    const z = view.camera.zoom * Math.exp(-e.deltaY * 0.0015);
    setCamera(zoomAt(view.camera, e.clientX - r.left, e.clientY - r.top, z));
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('wheel', onWheel, { passive: false });

  return () => {
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.removeEventListener('wheel', onWheel);
  };
}
