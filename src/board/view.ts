import type { Board, Camera, Id, Item } from './types';
import { atRest, HELD, REST, springStep } from './spring';
import { drawDots } from './dots';

interface Drawn {
  el: HTMLElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  moving: boolean;
}

export interface View {
  board: Board;
  camera: Camera;
  root: HTMLElement;
  addNote(title: string): Item;
  itemIdAt(target: EventTarget | null): Id | null;
  setHeld(id: Id | null): void;
  setSelected(id: Id | null): void;
  /** Call after the data positions or the camera changed outside the loop. */
  wake(id?: Id): void;
  cameraChanged(): void;
  size(): { width: number; height: number };
  destroy(): void;
}

const NOTE_H = 36;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let measureCtx: CanvasRenderingContext2D | null = null;
function noteWidth(title: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = '15px system-ui, sans-serif';
  const w = measureCtx.measureText(title).width + 28;
  return Math.min(260, Math.max(72, Math.ceil(w)));
}

export function createView(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  board: Board,
  camera: Camera,
): View {
  const world = document.createElement('div');
  world.className = 'world';
  root.appendChild(world);

  const drawn = new Map<Id, Drawn>();
  let heldId: Id | null = null;
  let selectedId: Id | null = null;
  let camDirty = true;
  let awake = true;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let counter = 0;
  const ctx = canvas.getContext('2d')!;

  function makeEl(item: Item): Drawn {
    const el = document.createElement('div');
    el.className = 'note';
    el.dataset.id = item.id;
    el.tabIndex = 0;
    el.style.width = item.w + 'px';
    el.style.height = item.h + 'px';
    const span = document.createElement('span');
    span.textContent = item.title;
    el.appendChild(span);
    world.appendChild(el);
    return { el, x: item.x, y: item.y, vx: 0, vy: 0, moving: true };
  }

  for (const item of Object.values(board.items)) drawn.set(item.id, makeEl(item));

  function writeTransform(item: Item, d: Drawn): void {
    const cx = item.w / 2;
    const cy = item.h / 2;
    let squash = '';
    if (item.kind === 'note' && d.moving && !reduceMotion()) {
      const speed = Math.hypot(d.vx, d.vy);
      const k = Math.min(speed / 4000, 0.22);
      if (k > 0.002) {
        const a = Math.atan2(d.vy, d.vx);
        squash = ` rotate(${a}rad) scale(${1 + k}, ${1 - 0.6 * k}) rotate(${-a}rad)`;
      }
    }
    d.el.style.transform =
      `translate(${d.x}px, ${d.y}px) translate(${cx}px, ${cy}px)${squash} translate(${-cx}px, ${-cy}px)`;
  }

  function resize(): void {
    width = root.clientWidth;
    height = root.clientHeight;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    camDirty = true;
    wake();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(root);
  resize();

  let last = performance.now();
  let raf = 0;
  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    if (!awake && !camDirty) {
      last = now;
      return;
    }
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    let anyMoving = false;
    const snap = reduceMotion();

    for (const [id, d] of drawn) {
      const item = board.items[id];
      if (!item) continue;
      if (!d.moving) continue;
      const p = id === heldId ? HELD : REST;
      if (snap) {
        d.x = item.x;
        d.y = item.y;
        d.vx = d.vy = 0;
      } else {
        const [x, vx] = springStep(d.x, d.vx, item.x, p, dt);
        const [y, vy] = springStep(d.y, d.vy, item.y, p, dt);
        d.x = x;
        d.y = y;
        d.vx = vx;
        d.vy = vy;
      }
      if (atRest(d.x, d.vx, item.x) && atRest(d.y, d.vy, item.y)) {
        d.x = item.x;
        d.y = item.y;
        d.vx = d.vy = 0;
        d.moving = false;
      } else {
        anyMoving = true;
      }
      writeTransform(item, d);
    }

    if (camDirty) {
      world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
      const color = getComputedStyle(root).getPropertyValue('--dot').trim() || '#3a3f47';
      drawDots(ctx, camera, width, height, dpr, color);
      camDirty = false;
    }
    awake = anyMoving;
  }
  raf = requestAnimationFrame(frame);

  function wake(id?: Id): void {
    awake = true;
    if (id) {
      const d = drawn.get(id);
      if (d) d.moving = true;
    } else {
      for (const d of drawn.values()) d.moving = true;
    }
  }

  return {
    board,
    camera,
    root,
    addNote(title) {
      const w = noteWidth(title);
      const cx = (width / 2 - camera.x) / camera.zoom;
      const cy = (height / 2 - camera.y) / camera.zoom;
      const item: Item = {
        id: `n${Date.now().toString(36)}${counter++}`,
        kind: 'note',
        title,
        parent: null,
        x: Math.round(cx - w / 2),
        y: Math.round(cy - NOTE_H / 2),
        w,
        h: NOTE_H,
      };
      board.items[item.id] = item;
      drawn.set(item.id, makeEl(item));
      awake = true;
      return item;
    },
    itemIdAt(target) {
      const el = (target as HTMLElement | null)?.closest?.('[data-id]') as HTMLElement | null;
      return el?.dataset.id ?? null;
    },
    setHeld(id) {
      if (heldId) {
        const d = drawn.get(heldId);
        if (d) d.el.style.zIndex = '';
      }
      heldId = id;
      if (id) {
        const d = drawn.get(id);
        if (d) {
          d.el.style.zIndex = '1000';
          d.el.classList.add('held');
        }
      }
      for (const [k, d] of drawn) if (k !== id) d.el.classList.remove('held');
      if (id) wake(id);
    },
    setSelected(id) {
      if (selectedId) drawn.get(selectedId)?.el.classList.remove('selected');
      selectedId = id;
      if (id) drawn.get(id)?.el.classList.add('selected');
    },
    wake,
    cameraChanged() {
      camDirty = true;
    },
    size: () => ({ width, height }),
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      world.remove();
    },
  };
}
