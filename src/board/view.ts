import type { AgentRequest, Ask, Block, Board, Camera, Face, Id, Item, Link, OptionList, Pic, Tint } from './types';
import { atRest, HELD, REST, springStep } from './spring';
import { drawDots, type Mover } from './dots';
import { drawOverlay, type DrawnString, type OverlayColors, type OverlayState, type ReceptionDot } from './overlay';
import { snapStep, snapValue, type Box, type GuideLine } from './snap';
import { addLink as addLinkToBoard, liveLinks, nextInFlow, removeLink as removeLinkFromBoard } from './links';
import {
  addList as addListToBoard,
  addOption as addOptionToBoard,
  removeList as removeListFromBoard,
  removeOption as removeOptionFromBoard,
  renameList as renameListInBoard,
  renameOption as renameOptionInBoard,
} from './lists';
import { closestBoxPoint, curveMidpoint, distToString, edgePoint, restPoint, type Pt } from './strings';
import { fitCamera, screenToWorld, worldToScreen } from './camera';
import { adoptInto, bucketAt, centreOf, depthOf, descendantsOf, duplicateTree, labelOf, reparent } from './model';
import { emptyTrash, restoreItem, trashItem } from './trash';
import { deepestFirst, matchSize } from './select';
import { addChecks, parsePadLines, removeChecks, toggleCheckLine } from './checks';
import { askState } from './asks';
import { requestState } from './requests';
import { aspectOf, newPicSize, placePic, type Rect } from './pics';
import { pictureUrl, whenPictureArrives } from '../pictures';
import { PRIORITY_NAMES, type Priority } from './priority';
import { DEFAULT_SIZE, faceOf, fitSize, setFace as applyFacePatch } from './face';
import { FIT_GRID_MAX, gridSize, setGridSize } from './grid';
import { dropInSlot, moveIntoBucket, nearestSlot, nextCardSpot, placeInSlot, roomInBucket, sortBucket, type Layout, type Slot } from './arrange';
import { GAP, HEADER, MIN_BUCKET_H, MIN_BUCKET_W, settle } from './settle';

interface Drawn {
  el: HTMLElement;
  label: HTMLElement;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  wroteW: number;
  wroteH: number;
  moving: boolean;
  pic?: { frame: HTMLElement; img: HTMLImageElement; id: string };
  sx: number; // smoothed velocity for the stretch, so a snap's jump does not jolt the shape
  sy: number;
}

/** Items inside a dragged bucket follow it closely: a little slosh, much less than a loose note. */
const FOLLOW = { stiffness: 380, damping: 39 };

export interface Insets {
  top?: number;
  left?: number;
  right?: number;
  bottom?: number;
}

export interface Hooks {
  change?: () => void;
  beforeChange?: (tag?: string) => void;
  deleted?: (title: string, count: number) => void;
  openNote?: (id: Id) => void;
  /** The question marker on a note was pressed. */
  openAsks?: (id: Id) => void;
  /** The agent request marker on a note was pressed. */
  openRequest?: (id: Id) => void;
  drawMode?: (on: boolean) => void;
  /** Reorder started on a bucket (its id) or ended (null). */
  reorder?: (bucketId: Id | null) => void;
  menu?: (id: Id, screenX: number, screenY: number) => void;
  linkSelected?: (id: Id | null, screenX: number, screenY: number) => void;
  cameraMove?: () => void;
  newNoteKind?: () => 'portal' | 'pad';
}

export interface View {
  board: Board;
  camera: Camera;
  root: HTMLElement;
  hooks: Hooks;
  drawMode: boolean;
  snap: boolean;
  addNote(title: string, parentId?: Id | null, mode?: 'portal' | 'pad'): Item;
  /** Adds a picture centred on a world point, or in the middle of the view. */
  addPicture(pic: Pic, title: string, at?: Pt): Item;
  /** Shows part of a picture (null for all of it). The width stays and the height follows. */
  setCrop(id: Id, crop: Rect | null): void;
  createBucket(x: number, y: number, w: number, h: number): Item;
  removeItem(id: Id): void;
  duplicateItem(id: Id): Item | null;
  restoreTrash(index: number): Item | null;
  emptyTrash(): void;
  startRename(id: Id): void;
  startEdit(id: Id): void;
  promptNewNote(worldX: number, worldY: number): void;
  setMode(id: Id, mode: 'portal' | 'pad'): void;
  commit(anchorId?: Id): void;
  itemIdAt(target: EventTarget | null): Id | null;
  partAt(target: EventTarget | null): string | null;
  /** Ticks or unticks a checkbox line in a pad. One undo step. */
  toggleCheck(id: Id, line: number): void;
  /** Adds a checkbox to every line of these pads, or takes them all off. One undo step. */
  setPadChecks(ids: Id[], on: boolean): void;
  setHeld(id: Id | null): void;
  setSelected(id: Id | null): void;
  /** The primary selected item: the one Same size copies and the group snaps by. */
  getSelected(): Id | null;
  getSelectedIds(): Id[];
  /** True while an item is held or a rename or pad edit is open. Sync waits before replacing the board. */
  isBusy(): boolean;
  setSelection(ids: Id[], primary?: Id | null): void;
  toggleSelected(id: Id): void;
  showMarquee(r: { x: number; y: number; w: number; h: number } | null): void;
  removeItems(ids: Id[]): void;
  matchSelectedSize(): void;
  /** True when the item is locked, or Lock all is on. Locked items cannot be moved or resized. */
  isLocked(id: Id): boolean;
  setLocked(ids: Id[], on: boolean): void;
  setLockAll(on: boolean): void;
  lockAll: boolean;
  setFaceMany(ids: Id[], patch: Partial<Face>, tag?: string): void;
  setTintMany(ids: Id[], color: Tint | null, clear: boolean, tag?: string): void;
  /** Ends a pad edit by replacing its text and adding a new pad with the moved text, as one undo step. */
  splitPad(sourceId: Id, sourceText: string, newText: string, worldX: number, worldY: number): Item | null;
  setDropTarget(id: Id | null): void;
  setDrawMode(on: boolean): void;
  setSnap(on: boolean): void;
  /** Grid square size in world units: 7, 14, 28, 56 or 112. Redraws the dots. */
  setGrid(size: number): void;
  /** Sorts each given bucket that has 2 or more cards. One undo step. Returns how many were sorted. */
  sortBuckets(ids: Id[], layout?: Layout): number;
  /** Arranges the bucket in a layout and shows its slots, so cards can be swapped or moved into empty slots. */
  startReorder(bucketId: Id, layout?: Layout): boolean;
  endReorder(): void;
  /** The bucket being reordered, or null. */
  reorderingId(): Id | null;
  /** After a drag in reorder: lands the card in the nearest slot. False when not a reorder drag. */
  reorderDrop(id: Id): boolean;
  setFlow(ids: Id[], on: boolean): void;
  setPriority(ids: Id[], priority: Priority | null): void;
  setAsks(id: Id, asks: Ask[], tag?: string): void;
  /** Sets or (with null) removes a note's agent request. */
  setRequest(id: Id, request: AgentRequest | null, tag?: string): void;
  /** Moves a flow card along its bucket's first flow arrow. */
  flowNext(id: Id): void;
  setSnapAid(aid: { id: Id; lines: GuideLine[] } | null): void;
  setLiveString(live: { from: Id; to: Pt; target: Id | null } | null): void;
  linkAt(screenX: number, screenY: number): Id | null;
  setSelectedLink(id: Id | null): void;
  getSelectedLink(): Id | null;
  addLink(a: Id, b: Id): Link | null;
  removeLink(id: Id): void;
  showRubber(r: { x: number; y: number; w: number; h: number } | null): void;
  /** Wake one item (or all) so the loop springs it toward its data position. */
  wake(id?: Id): void;
  /** Springs the camera so every item is in view. */
  fitAll(insets?: Insets): void;
  /** Springs the camera so one item fills the view. */
  zoomTo(id: Id, insets?: Insets): void;
  /** Slides the camera so one item is visible inside insets, keeping zoom if it fits. */
  reveal(id: Id, insets?: Insets): void;
  setTitle(id: Id, title: string, tag?: string): void;
  setDoc(id: Id, doc: Block[], tag?: string): void;
  setFace(id: Id, patch: Partial<Face>, tag?: string): void;
  setTint(id: Id, color: Tint | null, clear: boolean, tag?: string): void;
  fitToText(id: Id): void;
  addList(name: string): OptionList;
  renameList(id: Id, name: string): void;
  removeList(id: Id): void;
  addOption(listId: Id, option: string): void;
  removeOption(listId: Id, option: string): void;
  renameOption(listId: Id, from: string, to: string): void;
  focusItem(id: Id): void;
  load(next: Board): void;
  cameraChanged(): void;
  size(): { width: number; height: number };
  destroy(): void;
}

const NOTE_H = 21;
const PAD_W = 98;
const PAD_H = 35;
const OVERLAY_MS = 180;
// Near critical damping (2 * sqrt(stiffness)): things arrive without bouncing past.
const CAMERA_SPRING = { stiffness: 120, damping: 22 };
const STRING_SPRING = { stiffness: 90, damping: 16 };
// One media query, read live: it was rebuilt for every moving note on every frame before.
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduceMotion = () => motionQuery.matches;

let measureCtx: CanvasRenderingContext2D | null = null;
function measureText(text: string, fontPx: number): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  measureCtx.font = `${fontPx}px ${family}`;
  return measureCtx.measureText(text).width;
}

export function noteWidth(title: string, fontPx = DEFAULT_SIZE): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  measureCtx.font = `${fontPx}px ${family}`;
  // Side padding is 0.9em each, matching .face.
  const w = measureCtx.measureText(title).width + fontPx * 1.8 + 2;
  return Math.min(280, Math.max(14, Math.ceil(w / 7) * 7));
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
  const overlay = document.createElement('canvas');
  overlay.className = 'overlay';
  root.appendChild(overlay);
  const rubber = document.createElement('div');
  rubber.className = 'rubber';
  rubber.hidden = true;
  root.appendChild(rubber);
  const marquee = document.createElement('div');
  marquee.className = 'marquee';
  marquee.hidden = true;
  root.appendChild(marquee);

  const drawn = new Map<Id, Drawn>();
  const hooks: Hooks = {};
  let heldId: Id | null = null;
  const heldInside = new Set<Id>(); // everything inside the held bucket
  let selectedId: Id | null = null; // the primary
  const selectedIds = new Set<Id>();
  let dropId: Id | null = null;
  let renaming = false;
  let camDirty = true;
  let awake = true;
  let rippling = false;
  let fit: { x: number; y: number; zoom: number; vx: number; vy: number; vz: number } | null = null;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let counter = 0;
  let wroteZoom = -1;
  let snapAid: { id: Id; lines: GuideLine[] } | null = null;
  let lastAidBox: Box | null = null;
  let lastAidLines: GuideLine[] = [];
  let aidMode: 'idle' | 'reveal' | 'shown' | 'fade' = 'idle';
  let aidStart = 0;
  let aidDirty = false;
  let stringsAwake = false;
  let selectedLinkId: Id | null = null;
  let liveString: { from: Id; to: Pt; target: Id | null } | null = null;
  let liveSim: { cx: number; cy: number; vx: number; vy: number } | null = null;
  const stringSim = new Map<Id, { cx: number; cy: number; vx: number; vy: number; moving: boolean }>();
  const ctx = canvas.getContext('2d')!;
  const overlayCtx = overlay.getContext('2d')!;
  const rootStyle = getComputedStyle(root);
  const dotColor = rootStyle.getPropertyValue('--dot').trim() || '#3a3f47';
  const overlayColors: OverlayColors = {
    guide: rootStyle.getPropertyValue('--guide').trim() || 'rgba(160, 166, 175, 0.14)',
    guideLine: rootStyle.getPropertyValue('--guide-line').trim() || 'rgba(124, 196, 255, 0.55)',
    string: rootStyle.getPropertyValue('--string').trim() || 'rgba(160, 166, 175, 0.7)',
    accent: rootStyle.getPropertyValue('--accent').trim() || '#7cc4ff',
  };

  function applyTint(item: Item, d: Drawn): void {
    if (item.color) d.el.dataset.tint = item.color;
    else delete d.el.dataset.tint;
    d.el.classList.toggle('clear', Boolean(item.clear));
    d.el.classList.toggle('locked', Boolean(item.locked));
    applyMarks(item, d);
  }

  /** The agent request marker: filled while it waits for an agent, outlined once the agent replied. */
  function applyRequestMark(item: Item, d: Drawn): void {
    const state = requestState(item);
    let node = d.el.querySelector<HTMLButtonElement>(':scope > .req-node');
    if (!state) {
      node?.remove();
      return;
    }
    if (!node) {
      node = document.createElement('button');
      node.type = 'button';
      node.className = 'req-node';
      node.textContent = 'R';
      node.addEventListener('click', (e) => {
        e.stopPropagation();
        setSelected(item.id);
        hooks.openRequest?.(item.id);
      });
      d.el.append(node);
    }
    node.classList.toggle('replied', state === 'replied');
    node.setAttribute('aria-label', state === 'waiting' ? 'Agent request waiting for a run, open' : 'Agent replied to the request, open');
  }

  /** The priority tag and the question marker. Their elements exist only on notes that have them. */
  function applyMarks(item: Item, d: Drawn): void {
    if (item.kind !== 'note') return;
    let tag = d.el.querySelector<HTMLElement>(':scope > .pri-tag');
    if (item.priority) {
      d.el.dataset.priority = item.priority;
      if (!tag) {
        tag = document.createElement('div');
        tag.className = 'pri-tag';
        d.el.append(tag);
      }
      tag.textContent = PRIORITY_NAMES[item.priority];
    } else {
      delete d.el.dataset.priority;
      tag?.remove();
    }

    applyRequestMark(item, d);
    const state = askState(item);
    let node = d.el.querySelector<HTMLButtonElement>(':scope > .ask-node');
    if (!state) {
      node?.remove();
      return;
    }
    if (!node) {
      node = document.createElement('button');
      node.type = 'button';
      node.className = 'ask-node';
      node.addEventListener('click', (e) => {
        e.stopPropagation();
        setSelected(item.id);
        hooks.openAsks?.(item.id);
      });
      d.el.append(node);
    }
    node.classList.toggle('answered', state.waiting === 0);
    node.textContent = state.waiting > 1 ? `?${state.waiting}` : state.waiting ? '?' : 'A';
    node.setAttribute(
      'aria-label',
      state.waiting ? `${state.waiting} waiting ${state.waiting > 1 ? 'questions' : 'question'}, open` : 'Answered questions, open',
    );
  }

  function applyFace(item: Item, d: Drawn): void {
    if (item.kind !== 'note') return;
    const f = faceOf(item);
    const isPad = item.mode === 'pad';
    d.el.classList.toggle('pad', isPad);
    d.el.classList.toggle('portal', !isPad);
    d.el.classList.toggle('square', f.shape === 'rect');
    d.el.dataset.h = f.halign;
    d.el.dataset.v = f.valign;
    d.el.dataset.wrap = f.wrap;
    d.el.style.setProperty('--fs', `${f.size}px`);
    d.el.style.setProperty('--fs-n', String(f.size)); // the same size as a plain number, for scale()
    applyPic(item, d);
  }

  /** The picture on a note: made once, then pointed at the right file. */
  function applyPic(item: Item, d: Drawn): void {
    d.el.classList.toggle('has-pic', Boolean(item.pic));
    if (!item.pic) {
      d.pic?.frame.remove();
      d.pic = undefined;
      return;
    }
    if (!d.pic) {
      const frame = document.createElement('div');
      frame.className = 'pic-frame';
      const img = document.createElement('img');
      img.draggable = false;
      frame.append(img);
      d.el.querySelector('.face')!.after(frame);
      d.pic = { frame, img, id: '' };
    }
    const p = d.pic;
    p.img.alt = item.title;
    if (p.id !== item.pic.id) {
      p.id = item.pic.id;
      loadPic(p);
    }
    layoutPic(item, d);
  }

  function loadPic(p: NonNullable<Drawn['pic']>): void {
    const id = p.id;
    p.frame.classList.add('missing');
    pictureUrl(id).then(
      (url) => {
        if (p.id !== id) return;
        if (!url) {
          whenPictureArrives(id, () => {
            if (p.id === id) loadPic(p);
          });
          return;
        }
        p.img.src = url;
        p.frame.classList.remove('missing');
      },
      () => {
        // Storage is blocked: the note keeps its placeholder text.
      },
    );
  }

  function layoutPic(item: Item, d: Drawn): void {
    if (!item.pic || !d.pic) return;
    const { frame, img } = placePic(item.pic, d.w, d.h);
    const put = (el: HTMLElement, r: Rect) => {
      el.style.left = r.x + 'px';
      el.style.top = r.y + 'px';
      el.style.width = r.w + 'px';
      el.style.height = r.h + 'px';
    };
    put(d.pic.frame, frame);
    put(d.pic.img, img);
  }

  /** Draws an item's text. Pad lines that start with [ ] or [x] get a tappable checkbox. */
  function paintLabel(item: Item, label: HTMLElement): void {
    if (item.pic) {
      // Only seen while the file is missing; otherwise the picture covers it.
      label.textContent = `${item.title}\nWaiting for this picture to sync`;
      return;
    }
    const lines = item.kind === 'note' && item.mode === 'pad' ? parsePadLines(item.title) : null;
    if (!lines || !lines.some((l) => l.check !== null)) {
      label.textContent = item.title;
      return;
    }
    label.textContent = '';
    lines.forEach((line, i) => {
      if (i > 0) label.append('\n');
      if (line.check === null) {
        label.append(line.text);
        return;
      }
      const box = document.createElement('span');
      box.className = 'pad-check';
      box.dataset.part = 'check';
      box.dataset.line = String(i);
      box.setAttribute('role', 'checkbox');
      box.setAttribute('aria-checked', String(line.check));
      // The drawn box lives in a child, so it can be drawn big and scaled down (see .pad-box).
      const drawnBox = document.createElement('span');
      drawnBox.className = 'pad-box';
      box.append(drawnBox);
      const text = document.createElement('span');
      text.className = line.check ? 'pad-line done' : 'pad-line';
      text.textContent = line.text;
      label.append(box, text);
    });
  }

  function makeEl(item: Item): Drawn {
    const el = document.createElement('div');
    el.dataset.id = item.id;
    el.tabIndex = 0;
    const label = document.createElement('span');
    paintLabel(item, label);
    if (item.kind === 'note') {
      el.className = 'note';
      const face = document.createElement('div');
      face.className = 'face';
      label.className = 'face-text';
      face.appendChild(label);
      const handle = document.createElement('div');
      handle.className = 'handle';
      handle.dataset.part = 'handle';
      const knot = document.createElement('div');
      knot.className = 'knot';
      knot.dataset.part = 'knot';
      // Flow cards: moves the card along its bucket's flow arrow. The canvas input ignores
      // presses on buttons, so a tap or Enter both arrive here as a click.
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'flow-next';
      next.textContent = 'Next';
      next.setAttribute('aria-label', 'Move to the next bucket in the flow');
      next.addEventListener('click', (e) => {
        e.stopPropagation();
        view.flowNext(item.id);
      });
      el.append(face, handle, knot, next);
    } else {
      el.className = 'bucket';
      const title = document.createElement('div');
      title.className = 'bucket-title';
      title.dataset.part = 'title';
      title.style.height = HEADER + 'px';
      label.className = 'title-text';
      title.appendChild(label);
      const handle = document.createElement('div');
      handle.className = 'handle';
      handle.dataset.part = 'handle';
      const knot = document.createElement('div');
      knot.className = 'knot';
      knot.dataset.part = 'knot';
      el.append(title, handle, knot);
    }
    world.appendChild(el);
    const d: Drawn = {
      el,
      label,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      vx: 0,
      vy: 0,
      vw: 0,
      vh: 0,
      wroteW: -1,
      wroteH: -1,
      moving: true,
      sx: 0,
      sy: 0,
    };
    applyFace(item, d);
    applyTint(item, d);
    return d;
  }

  for (const item of Object.values(board.items)) drawn.set(item.id, makeEl(item));

  function linkEndpoints(aId: Id, bId: Id): { pa: { x: number; y: number }; pb: { x: number; y: number } } | null {
    const da = drawn.get(aId);
    const db = drawn.get(bId);
    if (!da || !db) return null;
    const pa = edgePoint(da, false, { x: db.x + db.w / 2, y: db.y + db.h / 2 });
    const pb = edgePoint(db, false, { x: da.x + da.w / 2, y: da.y + da.h / 2 });
    return { pa, pb };
  }

  /** Where a link's middle rests. Flow arrows also bow to their left, so a loop A to B to A shows two curves. */
  function linkRest(l: Link, pa: Pt, pb: Pt): Pt {
    const r = restPoint(pa, pb);
    if (!l.flow) return r;
    const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
    const bow = Math.min(28, len * 0.12);
    return { x: r.x + ((pb.y - pa.y) / len) * bow, y: r.y - ((pb.x - pa.x) / len) * bow };
  }

  function syncStrings(resetAll = false): void {
    const live = liveLinks(board);
    const liveIds = new Set(live.map((l) => l.id));
    let changed = resetAll;
    if (resetAll) stringSim.clear();
    for (const id of [...stringSim.keys()]) {
      if (!liveIds.has(id)) {
        stringSim.delete(id);
        changed = true;
      }
    }
    for (const l of live) {
      if (!stringSim.has(l.id)) {
        const ends = linkEndpoints(l.a, l.b);
        if (!ends) continue;
        const r = linkRest(l, ends.pa, ends.pb);
        stringSim.set(l.id, { cx: r.x, cy: r.y, vx: 0, vy: 0, moving: false });
        changed = true;
      }
    }
    if (changed) aidDirty = true;
  }
  syncStrings(true);

  function writeItem(item: Item, d: Drawn): void {
    if (d.pic && (d.w !== d.wroteW || d.h !== d.wroteH)) layoutPic(item, d);
    if (d.w !== d.wroteW) {
      d.el.style.width = d.w + 'px';
      d.wroteW = d.w;
    }
    if (d.h !== d.wroteH) {
      d.el.style.height = d.h + 'px';
      d.wroteH = d.h;
    }
    let transform = `translate(${d.x}px, ${d.y}px)`;
    if (item.kind === 'note' && d.moving && !reduceMotion()) {
      // A drop pulled through water: the leading edge stays firm, the back trails out and the
      // sides draw in. Smoothed velocity, so a snap's jump does not jolt the shape.
      d.sx += (d.vx - d.sx) * 0.18;
      d.sy += (d.vy - d.sy) * 0.18;
      const speed = Math.hypot(d.sx, d.sy);
      // Kept subtle: a hint of give, not a wobble.
      const k = Math.min(speed / 16000, 0.04);
      if (k > 0.002) {
        const ux = d.sx / speed;
        const uy = d.sy / speed;
        const cx = d.w / 2;
        const cy = d.h / 2;
        // Distance from the centre to the edge, along the direction of travel.
        const reach = Math.min(ux ? cx / Math.abs(ux) : Infinity, uy ? cy / Math.abs(uy) : Infinity);
        const px = cx + ux * reach;
        const py = cy + uy * reach;
        const a = Math.atan2(uy, ux);
        transform +=
          ` translate(${px}px, ${py}px) rotate(${a}rad) scale(${1 + k}, ${1 / (1 + k)})` +
          ` rotate(${-a}rad) translate(${-px}px, ${-py}px)`;
      }
    } else {
      d.sx = d.sy = 0;
    }
    d.el.style.transform = transform;
  }

  function restack(): void {
    for (const [id, d] of drawn) {
      const item = board.items[id];
      if (!item) continue;
      if (item.kind === 'bucket') {
        const depth = depthOf(board, id);
        d.el.style.setProperty('--depth', String(Math.min(depth, 5)));
        d.el.style.zIndex = String(10 + depth * 10 + (id === heldId ? 5 : 0));
      } else {
        d.el.style.zIndex = id === heldId ? '1000' : selectedIds.has(id) ? '600' : '500';
      }
    }
  }
  restack();
  refreshFlow();

  function resize(): void {
    width = root.clientWidth;
    height = root.clientHeight;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    overlay.width = Math.round(width * dpr);
    overlay.height = Math.round(height * dpr);
    camDirty = true;
    if (aidMode !== 'idle' || stringSim.size > 0) aidDirty = true;
    wake();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(root);
  resize();

  let last = performance.now();
  let raf = 0;
  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const overlayAnimating = aidMode === 'reveal' || aidMode === 'fade';
    if (!awake && !camDirty && !fit && !overlayAnimating && !aidDirty && !stringsAwake && !liveString) {
      last = now;
      return;
    }
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    let anyMoving = false;
    let anyItemUpdated = false;
    const movedIds = new Set<Id>();
    const snap = reduceMotion();
    const movers: Mover[] = [];

    if (fit) {
      if (snap) {
        camera.x = fit.x;
        camera.y = fit.y;
        camera.zoom = fit.zoom;
        fit = null;
      } else {
        [camera.x, fit.vx] = springStep(camera.x, fit.vx, fit.x, CAMERA_SPRING, dt);
        [camera.y, fit.vy] = springStep(camera.y, fit.vy, fit.y, CAMERA_SPRING, dt);
        [camera.zoom, fit.vz] = springStep(camera.zoom, fit.vz, fit.zoom, CAMERA_SPRING, dt);
        if (atRest(camera.x, fit.vx, fit.x) && atRest(camera.y, fit.vy, fit.y) && atRest(camera.zoom * 100, fit.vz * 100, fit.zoom * 100)) {
          camera.x = fit.x;
          camera.y = fit.y;
          camera.zoom = fit.zoom;
          fit = null;
        }
      }
      camDirty = true;
    }

    for (const [id, d] of drawn) {
      const item = board.items[id];
      if (!item || !d.moving) continue;
      anyItemUpdated = true;
      movedIds.add(id);
      const p = id === heldId ? HELD : heldInside.has(id) ? FOLLOW : REST;
      if (snap) {
        d.x = item.x;
        d.y = item.y;
        d.w = item.w;
        d.h = item.h;
        d.vx = d.vy = d.vw = d.vh = 0;
      } else {
        [d.x, d.vx] = springStep(d.x, d.vx, item.x, p, dt);
        [d.y, d.vy] = springStep(d.y, d.vy, item.y, p, dt);
        [d.w, d.vw] = springStep(d.w, d.vw, item.w, p, dt);
        [d.h, d.vh] = springStep(d.h, d.vh, item.h, p, dt);
      }
      if (
        atRest(d.x, d.vx, item.x) &&
        atRest(d.y, d.vy, item.y) &&
        atRest(d.w, d.vw, item.w) &&
        atRest(d.h, d.vh, item.h)
      ) {
        d.x = item.x;
        d.y = item.y;
        d.w = item.w;
        d.h = item.h;
        d.vx = d.vy = d.vw = d.vh = 0;
        d.moving = false;
      } else {
        anyMoving = true;
      }
      writeItem(item, d);
      if (!snap) {
        const speed = Math.hypot(d.vx, d.vy);
        // Only things on the bare canvas push the dots; inside a bucket there are none to push.
        if (speed > 20 && item.parent === null) movers.push({ x: d.x + d.w / 2, y: d.y + d.h / 2, speed });
      }
    }

    if (movers.length > 0 || rippling) {
      camDirty = true;
      rippling = movers.length > 0;
    }

    const cameraMoved = camDirty;
    if (camDirty) {
      world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
      if (camera.zoom !== wroteZoom) {
        wroteZoom = camera.zoom;
        world.style.setProperty('--hair', `${1 / camera.zoom}px`);
      }
      drawDots(ctx, camera, width, height, dpr, dotColor, movers);
      camDirty = false;
    }

    // Step string control points whose endpoints moved or that are still swinging.
    let anyStringMoving = false;
    let anyStringUpdated = false;
    if (stringSim.size > 0 && (movedIds.size > 0 || stringsAwake)) {
      for (const l of board.links) {
        const sim = stringSim.get(l.id);
        if (!sim) continue;
        if (!sim.moving && !movedIds.has(l.a) && !movedIds.has(l.b)) continue;
        const ends = linkEndpoints(l.a, l.b);
        if (!ends) continue;
        const target = linkRest(l, ends.pa, ends.pb);
        if (snap) {
          sim.cx = target.x;
          sim.cy = target.y;
          sim.vx = 0;
          sim.vy = 0;
          sim.moving = false;
        } else {
          [sim.cx, sim.vx] = springStep(sim.cx, sim.vx, target.x, STRING_SPRING, dt);
          [sim.cy, sim.vy] = springStep(sim.cy, sim.vy, target.y, STRING_SPRING, dt);
          if (atRest(sim.cx, sim.vx, target.x) && atRest(sim.cy, sim.vy, target.y)) {
            sim.cx = target.x;
            sim.cy = target.y;
            sim.vx = 0;
            sim.vy = 0;
            sim.moving = false;
          } else {
            sim.moving = true;
            anyStringMoving = true;
          }
        }
        anyStringUpdated = true;
      }
    }
    // Step live string control point if dragging a string.
    let liveDrawn: DrawnString | null = null;
    const receptionDots: ReceptionDot[] = [];
    if (liveString) {
      const fromD = drawn.get(liveString.from);
      if (fromD) {
        const targetD = liveString.target ? drawn.get(liveString.target) : undefined;
        const endPt = targetD ? closestBoxPoint(targetD, liveString.to) : liveString.to;
        const pa = edgePoint(fromD, false, endPt);
        const targetMid = restPoint(pa, endPt);
        if (!liveSim) {
          liveSim = { cx: targetMid.x, cy: targetMid.y, vx: 0, vy: 0 };
        } else if (snap) {
          liveSim.cx = targetMid.x;
          liveSim.cy = targetMid.y;
          liveSim.vx = 0;
          liveSim.vy = 0;
        } else {
          [liveSim.cx, liveSim.vx] = springStep(liveSim.cx, liveSim.vx, targetMid.x, STRING_SPRING, dt);
          [liveSim.cy, liveSim.vy] = springStep(liveSim.cy, liveSim.vy, targetMid.y, STRING_SPRING, dt);
          if (!atRest(liveSim.cx, liveSim.vx, targetMid.x) || !atRest(liveSim.cy, liveSim.vy, targetMid.y)) {
            anyStringMoving = true;
          }
        }
        const fromKind = board.items[liveString.from]?.kind ?? 'note';
        liveDrawn = {
          a: pa,
          c: { x: liveSim.cx, y: liveSim.cy },
          b: endPt,
          selected: Boolean(targetD),
          arrow: fromKind === 'bucket',
        };
        const maxRange = 160 / camera.zoom;
        for (const it of Object.values(board.items)) {
          // Notes take strings from notes; buckets take flow arrows from buckets.
          if (it.kind !== fromKind || it.id === liveString.from) continue;
          const d = drawn.get(it.id);
          const box: Box = d ? { x: d.x, y: d.y, w: d.w, h: d.h } : it;
          const cp = closestBoxPoint(box, liveString.to);
          const dist = Math.hypot(liveString.to.x - cp.x, liveString.to.y - cp.y);
          if (dist <= maxRange) {
            const frac = 1 - dist / maxRange;
            receptionDots.push({
              x: cp.x,
              y: cp.y,
              radius: 3 + 6 * frac,
              active: it.id === liveString.target,
            });
          }
        }
        anyStringUpdated = true;
      }
    }
    stringsAwake = anyStringMoving;

    const shouldDrawOverlay =
      aidDirty ||
      overlayAnimating ||
      anyStringUpdated ||
      (cameraMoved && (aidMode !== 'idle' || stringSim.size > 0 || Boolean(liveString))) ||
      (anyItemUpdated && aidMode !== 'idle');

    if (shouldDrawOverlay) {
      let overlayState: OverlayState | null = null;
      if (aidMode === 'reveal' || aidMode === 'shown') {
        const d = snapAid ? drawn.get(snapAid.id) : undefined;
        if (!d || !snapAid) {
          aidMode = 'idle';
          lastAidBox = null;
          lastAidLines = [];
        } else {
          const box: Box = { x: d.x, y: d.y, w: d.w, h: d.h };
          lastAidBox = box;
          lastAidLines = snapAid.lines;
          let reveal = 1;
          if (aidMode === 'reveal') {
            reveal = snap ? 1 : Math.min(1, Math.max(0, (now - aidStart) / OVERLAY_MS));
            if (reveal >= 1) aidMode = 'shown';
          }
          overlayState = { box, lines: snapAid.lines, reveal, alpha: 1 };
        }
      } else if (aidMode === 'fade') {
        const t = snap ? 1 : Math.min(1, Math.max(0, (now - aidStart) / OVERLAY_MS));
        if (t >= 1 || !lastAidBox) {
          aidMode = 'idle';
          lastAidBox = null;
          lastAidLines = [];
        } else {
          overlayState = { box: lastAidBox, lines: lastAidLines, reveal: 1, alpha: 1 - t };
        }
      }

      const drawnStrings: DrawnString[] = [];
      if (stringSim.size > 0) {
        for (const l of board.links) {
          const sim = stringSim.get(l.id);
          if (!sim) continue;
          const ends = linkEndpoints(l.a, l.b);
          if (!ends) continue;
          drawnStrings.push({
            a: ends.pa,
            c: { x: sim.cx, y: sim.cy },
            b: ends.pb,
            selected: l.id === selectedLinkId,
            arrow: Boolean(l.flow),
          });
        }
      }
      if (liveDrawn) drawnStrings.push(liveDrawn);

      drawOverlay(overlayCtx, camera, width, height, dpr, overlayColors, overlayState, drawnStrings, receptionDots);
      aidDirty = false;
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

  function emit(): void {
    refreshFlow();
    hooks.change?.();
  }

  /** Flow cards show their Next button only while their bucket has a flow arrow out. */
  function refreshFlow(): void {
    for (const [id, d] of drawn) {
      const item = board.items[id];
      if (!item || item.kind !== 'note') continue;
      const flow = Boolean(item.flow);
      d.el.classList.toggle('flow', flow);
      d.el.classList.toggle('has-next', flow && nextInFlow(board, item.parent) !== null);
    }
  }

  // Reorder: one bucket's sort slots are shown, and a dragged card lands in the nearest slot.
  let reorder: { bucket: Id; slots: Slot[]; order: (Id | null)[]; els: HTMLElement[] } | null = null;

  function showSlots(): void {
    if (!reorder) return;
    for (const el of reorder.els) el.remove();
    const host = drawn.get(reorder.bucket)?.el;
    reorder.els = reorder.slots.map((s) => {
      const el = document.createElement('div');
      el.className = 'slot';
      el.style.transform = `translate(${s.x}px, ${s.y}px)`;
      el.style.width = s.w + 'px';
      el.style.height = s.h + 'px';
      host?.appendChild(el);
      return el;
    });
  }

  function endReorder(): void {
    if (!reorder) return;
    for (const el of reorder.els) el.remove();
    reorder = null;
    hooks.reorder?.(null);
  }

  /** After undo or a remote change: keep the slots, and read which card sits in each from positions. */
  function rebuildReorder(): void {
    if (!reorder) return;
    const bucket = board.items[reorder.bucket];
    if (!bucket) {
      endReorder();
      return;
    }
    const cards = Object.values(board.items).filter((i) => i.parent === bucket.id && i.kind === 'note');
    reorder.order = reorder.slots.map(
      (s) => cards.find((c) => Math.abs(c.x - bucket.x - s.x) < 1 && Math.abs(c.y - bucket.y - s.y) < 1)?.id ?? null,
    );
    showSlots();
  }

  function setSelectedLink(id: Id | null): void {
    if (id && !stringSim.has(id)) id = null;
    if (selectedLinkId === id && !id) return;
    selectedLinkId = id;
    aidDirty = true;
    if (id) {
      const link = board.links.find((l) => l.id === id);
      const sim = stringSim.get(id);
      const ends = link ? linkEndpoints(link.a, link.b) : null;
      if (sim && ends) {
        const mid = curveMidpoint(ends.pa, { x: sim.cx, y: sim.cy }, ends.pb);
        const s = worldToScreen(camera, mid.x, mid.y);
        const r = root.getBoundingClientRect();
        hooks.linkSelected?.(id, r.left + s.x, r.top + s.y);
      } else {
        selectedLinkId = null;
        hooks.linkSelected?.(null, 0, 0);
      }
    } else {
      hooks.linkSelected?.(null, 0, 0);
    }
  }

  function markSelected(id: Id, on: boolean): void {
    const d = drawn.get(id);
    if (!d) return;
    d.el.classList.toggle('selected', on);
    if (!on) d.el.classList.remove('primary');
    if (board.items[id]?.kind === 'note') {
      d.el.style.zIndex = id === heldId ? '1000' : on ? '600' : '500';
    }
  }

  function setSelection(ids: Id[], primary?: Id | null): void {
    const next = new Set(ids.filter((id) => board.items[id]));
    if (next.size && selectedLinkId) setSelectedLink(null);
    for (const id of selectedIds) if (!next.has(id)) markSelected(id, false);
    for (const id of next) if (!selectedIds.has(id)) markSelected(id, true);
    selectedIds.clear();
    for (const id of next) selectedIds.add(id);
    const p = primary && next.has(primary) ? primary : next.size ? [...next][0] : null;
    if (selectedId && selectedId !== p) drawn.get(selectedId)?.el.classList.remove('primary');
    selectedId = p;
    if (p) drawn.get(p)?.el.classList.add('primary');
    root.classList.toggle('multi', selectedIds.size > 1);
    emit();
  }

  function setSelected(id: Id | null): void {
    setSelection(id ? [id] : [], id);
  }

  /** Trashes items deepest first, as one undo step. */
  function removeMany(ids: Id[]): void {
    const live = deepestFirst(board, ids.filter((id) => board.items[id]));
    if (!live.length) return;
    hooks.beforeChange?.();
    let lastTitle = '';
    for (const id of live) {
      const removed = trashItem(board, id);
      const d = drawn.get(id);
      d?.el.remove();
      drawn.delete(id);
      if (removed) lastTitle = labelOf(removed);
    }
    setSelection([...selectedIds].filter((id) => board.items[id]), selectedId);
    syncStrings();
    commit();
    hooks.deleted?.(lastTitle, live.length);
  }

  function commit(anchorId?: Id): void {
    settle(board, anchorId);
    restack();
    wake();
    emit();
  }

  function startRename(id: Id): void {
    const item = board.items[id];
    const d = drawn.get(id);
    if (!item || !d || renaming) return;
    if (item.kind === 'note' && item.mode === 'pad' && !item.pic) {
      startEdit(id);
      return;
    }
    renaming = true;
    const input = document.createElement('input');
    input.className = 'rename';
    input.value = item.title;
    input.setAttribute('aria-label', `Rename ${item.kind}`);
    const s = worldToScreen(camera, item.x, item.y);
    const hh = (item.kind === 'bucket' ? HEADER : item.h) * camera.zoom;
    input.style.left = s.x + 'px';
    input.style.top = s.y + 'px';
    input.style.width = Math.max(140, item.w * camera.zoom) + 'px';
    input.style.height = Math.max(32, hh) + 'px';
    let done = false;
    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (save && v && v !== item.title) {
        hooks.beforeChange?.();
        item.title = v;
        paintLabel(item, d.label);
        if (d.pic) d.pic.img.alt = v;
        if (item.kind === 'note' && !item.sized) item.w = noteWidth(v, faceOf(item).size);
      }
      input.remove();
      renaming = false;
      commit(id);
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    root.appendChild(input);
    input.focus();
    input.select();
  }

  function startEdit(id: Id): void {
    const item = board.items[id];
    const d = drawn.get(id);
    if (!item || !d || item.kind !== 'note' || renaming) return;
    if (item.pic) {
      startRename(id);
      return;
    }
    renaming = true;
    const ta = document.createElement('textarea');
    ta.className = 'pad-edit';
    ta.value = item.title;
    ta.setAttribute('aria-label', 'Edit pad text');
    const s = worldToScreen(camera, item.x, item.y);
    const w = Math.min(Math.max(160, width - 16), Math.max(220, item.w * camera.zoom));
    const h = Math.min(Math.max(110, height - 16), Math.max(110, item.h * camera.zoom));
    const left = Math.max(8, Math.min(s.x, width - w - 8));
    const top = Math.max(8, Math.min(s.y, height - h - 8));
    ta.style.left = left + 'px';
    ta.style.top = top + 'px';
    ta.style.width = w + 'px';
    ta.style.height = h + 'px';

    // Selected text can leave as a new pad: by dragging it onto the canvas (PC),
    // or with this button, which also works on phones where text can't be dragged out.
    const split = document.createElement('button');
    split.type = 'button';
    split.className = 'pad-split';
    split.textContent = 'New pad from selection';
    split.hidden = true;
    const below = top + h + 6 + 44 <= height - 8;
    split.style.left = left + 'px';
    split.style.top = (below ? top + h + 6 : Math.max(8, top - 50)) + 'px';

    let done = false;
    let dragRange: { start: number; end: number } | null = null;
    const syncSplit = (): void => {
      split.hidden = done || ta.selectionStart === ta.selectionEnd || document.activeElement !== ta;
    };
    const onSelectionChange = (): void => syncSplit();
    const cleanup = (): void => {
      document.removeEventListener('selectionchange', onSelectionChange);
      root.removeEventListener('dragover', onDragOver);
      root.removeEventListener('drop', onDrop);
      split.remove();
    };
    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      cleanup();
      const v = ta.value.trimEnd();
      if (save && v.trim() && v !== item.title) {
        hooks.beforeChange?.();
        item.title = v;
        paintLabel(item, d.label);
        if (!item.sized) item.w = noteWidth(v, faceOf(item).size);
      }
      ta.remove();
      renaming = false;
      commit(id);
    };
    /** Closes the editor and moves text [start, end) into a new pad at a world point, as one undo step. */
    const splitOut = (start: number, end: number, worldX: number, worldY: number): void => {
      if (done) return;
      const text = ta.value.slice(start, end);
      if (!text.trim()) return;
      // Join what is left with at most one space where the text came out.
      const before = ta.value.slice(0, start).replace(/[ \t]+$/, '');
      const after = ta.value.slice(end).replace(/^[ \t]+/, '');
      const sep = before && after && !before.endsWith('\n') && !after.startsWith('\n') ? ' ' : '';
      const rest = before + sep + after;
      done = true;
      cleanup();
      ta.remove();
      renaming = false;
      splitPad(id, rest, text, worldX, worldY);
    };
    function onDragOver(e: DragEvent): void {
      if (!dragRange || e.target === ta || !e.dataTransfer) return;
      e.preventDefault();
      // Copy, not move: the browser must not also cut the text from the editor.
      e.dataTransfer.dropEffect = 'copy';
    }
    function onDrop(e: DragEvent): void {
      if (!dragRange || e.target === ta) return;
      e.preventDefault();
      const r = root.getBoundingClientRect();
      const p = screenToWorld(camera, e.clientX - r.left, e.clientY - r.top);
      const { start, end } = dragRange;
      dragRange = null;
      splitOut(start, end, p.x, p.y);
    }
    ta.addEventListener('dragstart', () => {
      dragRange = { start: ta.selectionStart, end: ta.selectionEnd };
    });
    ta.addEventListener('dragend', () => {
      dragRange = null;
    });
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('drop', onDrop);
    document.addEventListener('selectionchange', onSelectionChange);
    ta.addEventListener('select', syncSplit);
    ta.addEventListener('keyup', syncSplit);
    ta.addEventListener('pointerup', syncSplit);
    // Keep the editor focused, so pressing the button does not save and close it first.
    split.addEventListener('pointerdown', (e) => e.preventDefault());
    split.addEventListener('mousedown', (e) => e.preventDefault());
    split.addEventListener('click', () => {
      const src = board.items[id];
      if (!src) return;
      // The new pad goes just below the one being edited; settle makes room.
      splitOut(ta.selectionStart, ta.selectionEnd, src.x + src.w / 2, src.y + src.h + GAP + PAD_H / 2);
    });
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    ta.addEventListener('blur', () => finish(true));
    root.appendChild(ta);
    root.appendChild(split);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function promptNewNote(worldX: number, worldY: number): void {
    if (renaming) return;
    renaming = true;
    const mode = hooks.newNoteKind?.() ?? 'portal';
    const isPad = mode === 'pad';
    const s = worldToScreen(camera, worldX, worldY);
    const el = document.createElement(isPad ? 'textarea' : 'input');
    if (isPad) {
      el.className = 'pad-edit';
      el.setAttribute('aria-label', 'New pad text');
      el.setAttribute('placeholder', 'Type pad text, Ctrl+Enter to save');
    } else {
      (el as HTMLInputElement).type = 'text';
      el.className = 'rename';
      el.setAttribute('aria-label', 'New portal title');
      el.setAttribute('placeholder', 'Type a note, press Enter');
    }
    const w = isPad ? Math.min(Math.max(160, width - 16), 240) : Math.min(Math.max(160, width - 16), 220);
    const h = isPad ? 110 : 44;
    const left = Math.max(8, Math.min(Math.round(s.x - w / 2), width - w - 8));
    const top = Math.max(8, Math.min(Math.round(s.y - h / 2), height - h - 8));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';

    let done = false;
    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      const raw = el.value;
      const v = isPad ? raw.trimEnd() : raw.trim();
      el.remove();
      renaming = false;
      if (!save || !v.trim()) return;
      hooks.beforeChange?.();
      const item = noteAt(v, mode, worldX, worldY);
      add(item, true);
      view.setSelected(item.id);
    };

    el.addEventListener('keydown', (e) => {
      const ke = e as KeyboardEvent;
      ke.stopPropagation();
      if (isPad) {
        if ((ke.ctrlKey || ke.metaKey) && ke.key === 'Enter') {
          ke.preventDefault();
          finish(true);
        } else if (ke.key === 'Escape') {
          ke.preventDefault();
          finish(false);
        }
      } else {
        if (ke.key === 'Enter') {
          ke.preventDefault();
          finish(true);
        } else if (ke.key === 'Escape') {
          ke.preventDefault();
          finish(false);
        }
      }
    });
    el.addEventListener('blur', () => finish(true));
    root.appendChild(el);
    el.focus();
  }

  /** A note centred on a world point, snapped when Snap is on, inside the deepest bucket there. */
  function noteAt(title: string, mode: 'portal' | 'pad', worldX: number, worldY: number): Item {
    const isPad = mode === 'pad';
    const nw = isPad ? PAD_W : noteWidth(title);
    const nh = isPad ? PAD_H : NOTE_H;
    let nx = Math.round(worldX - nw / 2);
    let ny = Math.round(worldY - nh / 2);
    if (view.snap) {
      const step = snapStep(camera.zoom);
      nx = snapValue(nx, step);
      ny = snapValue(ny, step);
    }
    const parentBucket = bucketAt(board, { x: worldX, y: worldY });
    const item: Item = {
      id: newId('n'),
      kind: 'note',
      title,
      parent: parentBucket ? parentBucket.id : null,
      x: nx,
      y: ny,
      w: nw,
      h: nh,
      mode,
      ...(isPad ? { sized: true } : {}),
    };
    // A new pad in a bucket shrinks to the free room there instead of growing the bucket.
    const room = isPad && parentBucket ? roomInBucket(board, parentBucket, { x: worldX, y: worldY }, nw, nh, true) : null;
    if (room) Object.assign(item, room);
    return item;
  }

  function splitPad(sourceId: Id, sourceText: string, newText: string, worldX: number, worldY: number): Item | null {
    const text = newText.trim();
    if (!text) return null;
    hooks.beforeChange?.();
    const src = board.items[sourceId];
    const d = drawn.get(sourceId);
    const rest = sourceText.trimEnd();
    if (src && d && rest.trim() && rest !== src.title) {
      src.title = rest;
      paintLabel(src, d.label);
    }
    const item = noteAt(text, 'pad', worldX, worldY);
    board.items[item.id] = item;
    drawn.set(item.id, makeEl(item));
    commit(item.id);
    setSelected(item.id);
    return item;
  }

  function newId(prefix: string): Id {
    return `${prefix}${Date.now().toString(36)}${counter++}`;
  }

  function add(item: Item, keepParent = false): void {
    board.items[item.id] = item;
    drawn.set(item.id, makeEl(item));
    if (!keepParent) reparent(board, item.id);
    if (item.kind === 'bucket') adoptInto(board, item.id);
    commit(item.id);
  }

  function flyTo(box: { x: number; y: number; w: number; h: number }, insets?: Insets): void {
    const target = fitCamera(box, width, height, {
      top: (insets?.top ?? 0) + 24,
      right: (insets?.right ?? 0) + 24,
      bottom: (insets?.bottom ?? 0) + 24,
      left: (insets?.left ?? 0) + 24,
    });
    fit = { ...target, vx: 0, vy: 0, vz: 0 };
  }

  const view: View = {
    board,
    camera,
    root,
    hooks,
    drawMode: false,
    snap: true,
    lockAll: false,
    addNote(title, parentId = null, mode = 'portal') {
      hooks.beforeChange?.();
      const isPad = mode === 'pad';
      const w = isPad ? PAD_W : noteWidth(title);
      const h = isPad ? PAD_H : NOTE_H;
      const cx = (width / 2 - camera.x) / camera.zoom;
      const cy = (height / 2 - camera.y) / camera.zoom;
      let nx = Math.round(cx - w / 2);
      let ny = Math.round(cy - h / 2);
      if (view.snap) {
        const step = snapStep(camera.zoom);
        nx = snapValue(nx, step);
        ny = snapValue(ny, step);
      }
      const item: Item = {
        id: newId('n'),
        kind: 'note',
        title,
        parent: null,
        x: nx,
        y: ny,
        w,
        h,
      };
      if (isPad) {
        item.mode = 'pad';
        item.sized = true;
      }
      const bucket = parentId ? board.items[parentId] : null;
      if (bucket && bucket.kind === 'bucket') {
        // Place it under the bucket's existing children. A pad shrinks to the free room in the
        // bucket; anything else (or a pad with no room at all) lets settle grow the bucket.
        const spot = nextCardSpot(board, bucket);
        item.parent = bucket.id;
        item.x = spot.x;
        item.y = spot.y;
        const room = isPad ? roomInBucket(board, bucket, spot, w, h) : null;
        if (room) Object.assign(item, room);
        add(item, true);
      } else {
        add(item);
      }
      setSelected(item.id);
      return item;
    },
    addPicture(pic, title, at) {
      hooks.beforeChange?.();
      const { w, h } = newPicSize(pic);
      const c = at ?? screenToWorld(camera, width / 2, height / 2);
      let x = c.x - w / 2;
      let y = c.y - h / 2;
      if (view.snap) {
        const step = snapStep(camera.zoom);
        x = snapValue(x, step);
        y = snapValue(y, step);
      }
      // A pad underneath, so it moves, resizes, nests and links like one.
      const item: Item = { id: newId('n'), kind: 'note', title, parent: null, x, y, w, h, mode: 'pad', sized: true, pic };
      add(item);
      setSelected(item.id);
      return item;
    },
    setCrop(id, crop) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item?.pic || !d) return;
      hooks.beforeChange?.();
      if (crop) item.pic.crop = { ...crop };
      else delete item.pic.crop;
      item.h = Math.max(7, Math.round(item.w / aspectOf(item.pic)));
      applyPic(item, d);
      commit(id);
    },
    createBucket(x, y, w, h) {
      hooks.beforeChange?.();
      const item: Item = {
        id: newId('b'),
        kind: 'bucket',
        title: 'Bucket',
        parent: null,
        x,
        y,
        w: Math.max(MIN_BUCKET_W, w),
        h: Math.max(MIN_BUCKET_H, h),
      };
      add(item);
      setSelected(item.id);
      return item;
    },
    removeItem(id) {
      removeMany([id]);
    },
    removeItems(ids) {
      removeMany(ids);
    },
    duplicateItem(id) {
      if (!board.items[id]) return null;
      hooks.beforeChange?.();
      const copy = duplicateTree(board, id, () => newId('d'));
      if (!copy) return null;
      const created = [copy, ...descendantsOf(board, copy.id)];
      for (const item of created) {
        drawn.set(item.id, makeEl(item));
      }
      setSelected(copy.id);
      commit(copy.id);
      return copy;
    },
    restoreTrash(index) {
      hooks.beforeChange?.();
      const item = restoreItem(board, index);
      if (!item) return null;
      if (!drawn.has(item.id)) drawn.set(item.id, makeEl(item));
      setSelected(item.id);
      syncStrings();
      restack();
      wake();
      emit();
      return item;
    },
    emptyTrash() {
      emptyTrash(board);
      emit();
    },
    startRename,
    startEdit,
    promptNewNote,
    splitPad,
    setMode(id, mode) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item || !d || item.kind !== 'note' || item.pic) return;
      const current = item.mode === 'pad' ? 'pad' : 'portal';
      if (current === mode) return;
      hooks.beforeChange?.();
      if (mode === 'pad') item.mode = 'pad';
      else delete item.mode;
      applyFace(item, d);
      paintLabel(item, d.label);
      commit(id);
    },
    toggleCheck(id, line) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item || !d || item.kind !== 'note' || item.mode !== 'pad') return;
      const next = toggleCheckLine(item.title, line);
      if (next === item.title) return;
      hooks.beforeChange?.();
      item.title = next;
      paintLabel(item, d.label);
      commit(id);
    },
    setPadChecks(ids, on) {
      const changes = ids
        .map((id) => board.items[id])
        .filter((item) => item?.kind === 'note' && item.mode === 'pad' && !item.pic)
        .map((item) => ({ item, next: on ? addChecks(item.title) : removeChecks(item.title) }))
        .filter((c) => c.next !== c.item.title && c.next.trim());
      if (!changes.length) return;
      hooks.beforeChange?.();
      for (const { item, next } of changes) {
        item.title = next;
        const d = drawn.get(item.id);
        if (d) paintLabel(item, d.label);
      }
      commit(changes[0].item.id);
    },
    commit,
    itemIdAt(target) {
      const el = (target as HTMLElement | null)?.closest?.('[data-id]') as HTMLElement | null;
      return el?.dataset.id ?? null;
    },
    partAt(target) {
      const el = (target as HTMLElement | null)?.closest?.('[data-part]') as HTMLElement | null;
      return el?.dataset.part ?? null;
    },
    setHeld(id) {
      const prev = heldId;
      heldId = id;
      heldInside.clear();
      if (id && board.items[id]?.kind === 'bucket') {
        for (const c of descendantsOf(board, id)) heldInside.add(c.id);
      }
      if (prev) drawn.get(prev)?.el.classList.remove('held');
      if (id) {
        drawn.get(id)?.el.classList.add('held');
        wake(id);
      }
      restack();
      if (prev) wake(prev);
    },
    setSelected,
    getSelected: () => selectedId,
    getSelectedIds: () => [...selectedIds],
    isBusy: () => renaming || heldId !== null,
    setSelection,
    toggleSelected(id) {
      if (!board.items[id]) return;
      const ids = [...selectedIds];
      if (selectedIds.has(id)) {
        const rest = ids.filter((x) => x !== id);
        setSelection(rest, selectedId === id ? rest[rest.length - 1] ?? null : selectedId);
      } else {
        setSelection([...ids, id], id);
      }
    },
    showMarquee(r) {
      if (!r) {
        marquee.hidden = true;
        return;
      }
      marquee.hidden = false;
      marquee.style.left = r.x + 'px';
      marquee.style.top = r.y + 'px';
      marquee.style.width = r.w + 'px';
      marquee.style.height = r.h + 'px';
    },
    isLocked(id) {
      return view.lockAll || Boolean(board.items[id]?.locked);
    },
    setLocked(ids, on) {
      const live = ids.filter((id) => board.items[id] && drawn.has(id) && Boolean(board.items[id].locked) !== on);
      if (!live.length) return;
      hooks.beforeChange?.();
      for (const id of live) {
        const item = board.items[id];
        if (on) item.locked = true;
        else delete item.locked;
        applyTint(item, drawn.get(id)!);
      }
      emit();
    },
    setLockAll(on) {
      view.lockAll = on;
      root.classList.toggle('lock-all', on);
    },
    matchSelectedSize() {
      if (!selectedId) return;
      // Locked items keep their size; the primary still sets the size to copy.
      const ids = [...selectedIds].filter((id) => id === selectedId || !board.items[id]?.locked);
      const probe: Board = JSON.parse(JSON.stringify(board));
      if (!matchSize(probe, ids, selectedId).length) return;
      hooks.beforeChange?.();
      matchSize(board, ids, selectedId);
      commit(selectedId);
    },
    setFaceMany(ids, patch, tag) {
      const notes = ids.filter((id) => board.items[id]?.kind === 'note' && drawn.has(id));
      if (!notes.length) return;
      hooks.beforeChange?.(tag);
      for (const id of notes) {
        const item = board.items[id];
        const d = drawn.get(id)!;
        const prevSize = faceOf(item).size;
        applyFacePatch(item, patch);
        applyFace(item, d);
        const nextSize = faceOf(item).size;
        if (!item.sized && nextSize !== prevSize) item.w = noteWidth(item.title, nextSize);
      }
      commit(selectedId ?? notes[0]);
    },
    setTintMany(ids, color, clear, tag) {
      const live = ids.filter((id) => board.items[id] && drawn.has(id));
      if (!live.length) return;
      hooks.beforeChange?.(tag);
      for (const id of live) {
        const item = board.items[id];
        if (color) item.color = color;
        else delete item.color;
        if (clear) item.clear = true;
        else delete item.clear;
        applyTint(item, drawn.get(id)!);
      }
      emit();
    },
    setDropTarget(id) {
      if (id === dropId) return;
      if (dropId) drawn.get(dropId)?.el.classList.remove('drop-target');
      dropId = id;
      if (id) drawn.get(id)?.el.classList.add('drop-target');
    },
    setDrawMode(on) {
      if (view.drawMode === on) return;
      view.drawMode = on;
      root.classList.toggle('drawing', on);
      if (!on) rubber.hidden = true;
      hooks.drawMode?.(on);
    },
    setSnap(on) {
      view.snap = on;
      if (!on) view.setSnapAid(null);
    },
    setGrid(size) {
      setGridSize(size);
      camDirty = true;
    },
    sortBuckets(ids, layout = 'auto') {
      const targets = ids.filter(
        (id) =>
          board.items[id]?.kind === 'bucket' &&
          Object.values(board.items).filter((i) => i.parent === id && i.kind === 'note').length >= 2,
      );
      if (!targets.length) return 0;
      endReorder();
      hooks.beforeChange?.();
      for (const id of targets) sortBucket(board, id, gridSize(), layout);
      for (const id of targets) for (const c of descendantsOf(board, id)) wake(c.id);
      commit(targets[0]);
      return targets.length;
    },
    startReorder(bucketId, layout = 'auto') {
      const bucket = board.items[bucketId];
      if (!bucket || bucket.kind !== 'bucket') return false;
      if (Object.values(board.items).filter((i) => i.parent === bucketId && i.kind === 'note').length < 2) return false;
      endReorder();
      hooks.beforeChange?.();
      const res = sortBucket(board, bucketId, gridSize(), layout);
      if (!res) return false;
      for (const c of descendantsOf(board, bucketId)) wake(c.id);
      commit(bucketId);
      reorder = { bucket: bucketId, slots: res.grid.slots, order: res.order, els: [] };
      showSlots();
      hooks.reorder?.(bucketId);
      return true;
    },
    endReorder,
    reorderingId: () => reorder?.bucket ?? null,
    reorderDrop(id) {
      if (!reorder) return false;
      const bucket = board.items[reorder.bucket];
      const item = board.items[id];
      if (!bucket || !item || item.parent !== bucket.id || !reorder.order.includes(id)) return false;
      const to = nearestSlot(reorder.slots, item.x + item.w / 2 - bucket.x, item.y + item.h / 2 - bucket.y);
      reorder.order = dropInSlot(reorder.order, id, to);
      reorder.order.forEach((cid, i) => {
        if (cid && board.items[cid]) {
          placeInSlot(board, bucket.id, cid, reorder!.slots[i]);
          wake(cid);
        }
      });
      commit(bucket.id);
      return true;
    },
    setPriority(ids, priority) {
      const live = ids.filter((id) => board.items[id]?.kind === 'note' && (board.items[id].priority ?? null) !== priority);
      if (!live.length) return;
      hooks.beforeChange?.();
      for (const id of live) {
        if (priority) board.items[id].priority = priority;
        else delete board.items[id].priority;
        const d = drawn.get(id);
        if (d) applyMarks(board.items[id], d);
      }
      emit();
    },
    setAsks(id, asks, tag) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item || !d || item.kind !== 'note') return;
      hooks.beforeChange?.(tag);
      if (asks.length) item.asks = JSON.parse(JSON.stringify(asks));
      else delete item.asks;
      applyMarks(item, d);
      emit();
    },
    setRequest(id, request, tag) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item || !d || item.kind !== 'note') return;
      hooks.beforeChange?.(tag);
      if (request) item.request = JSON.parse(JSON.stringify(request));
      else delete item.request;
      applyMarks(item, d);
      emit();
    },
    setFlow(ids, on) {
      const live = ids.filter((id) => board.items[id]?.kind === 'note' && Boolean(board.items[id].flow) !== on);
      if (!live.length) return;
      hooks.beforeChange?.();
      for (const id of live) {
        if (on) board.items[id].flow = true;
        else delete board.items[id].flow;
      }
      emit();
    },
    flowNext(id) {
      const item = board.items[id];
      if (!item || item.kind !== 'note' || !item.flow) return;
      const target = nextInFlow(board, item.parent);
      if (!target) return;
      hooks.beforeChange?.();
      moveIntoBucket(board, id, target);
      wake(id);
      commit(id);
    },
    setSnapAid(aid) {
      if (aid) {
        if (aidMode === 'idle' || aidMode === 'fade') {
          if (reduceMotion()) {
            aidMode = 'shown';
          } else {
            aidMode = 'reveal';
            aidStart = performance.now();
          }
        }
        snapAid = aid;
        aidDirty = true;
      } else {
        if (aidMode === 'idle' && snapAid === null) return;
        const d = snapAid ? drawn.get(snapAid.id) : undefined;
        if (d) lastAidBox = { x: d.x, y: d.y, w: d.w, h: d.h };
        lastAidLines = snapAid?.lines ?? [];
        if (selectedLinkId) setSelectedLink(null);
      liveString = null;
      liveSim = null;
      snapAid = null;
        if (reduceMotion() || !lastAidBox) {
          aidMode = 'idle';
          lastAidBox = null;
          lastAidLines = [];
          aidDirty = true;
        } else {
          aidMode = 'fade';
          aidStart = performance.now();
          aidDirty = true;
        }
      }
    },
    setLiveString(live) {
      if (live) {
        liveString = live;
        aidDirty = true;
      } else if (liveString !== null) {
        liveString = null;
        liveSim = null;
        aidDirty = true;
      }
    },
    linkAt(screenX, screenY) {
      if (stringSim.size === 0) return null;
      const wp = screenToWorld(camera, screenX, screenY);
      const tol = 10 / camera.zoom;
      let bestId: Id | null = null;
      let bestDist = Infinity;
      for (const l of board.links) {
        const sim = stringSim.get(l.id);
        if (!sim) continue;
        const ends = linkEndpoints(l.a, l.b);
        if (!ends) continue;
        const d = distToString(wp, ends.pa, { x: sim.cx, y: sim.cy }, ends.pb);
        if (d <= tol && d < bestDist) {
          bestDist = d;
          bestId = l.id;
        }
      }
      return bestId;
    },
    setSelectedLink,
    getSelectedLink: () => selectedLinkId,
    addLink(a, b) {
      if (a === b) return null;
      // Dry run on a copy of the links first, so a refused link leaves no undo step.
      const probe = { ...board, links: [...board.links] };
      if (!addLinkToBoard(probe, a, b, 'probe')) return null;
      hooks.beforeChange?.();
      const link = addLinkToBoard(board, a, b, newId('l'));
      if (!link) return null;
      syncStrings();
      emit();
      return link;
    },
    removeLink(id) {
      if (!board.links.some((l) => l.id === id)) return;
      hooks.beforeChange?.();
      removeLinkFromBoard(board, id);
      if (selectedLinkId === id) setSelectedLink(null);
      syncStrings();
      emit();
    },
    showRubber(r) {
      if (!r) {
        rubber.hidden = true;
        return;
      }
      rubber.hidden = false;
      rubber.style.left = r.x + 'px';
      rubber.style.top = r.y + 'px';
      rubber.style.width = r.w + 'px';
      rubber.style.height = r.h + 'px';
    },
    wake,
    fitAll(insets) {
      const items = Object.values(board.items);
      if (!items.length) return;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const i of items) {
        minX = Math.min(minX, i.x);
        minY = Math.min(minY, i.y);
        maxX = Math.max(maxX, i.x + i.w);
        maxY = Math.max(maxY, i.y + i.h);
      }
      flyTo({ x: minX, y: minY, w: maxX - minX, h: maxY - minY }, insets);
    },
    zoomTo(id, insets) {
      const i = board.items[id];
      if (i) flyTo({ x: i.x, y: i.y, w: i.w, h: i.h }, insets);
    },
    reveal(id, insets) {
      const i = board.items[id];
      if (!i) return;
      const pad = 24;
      const left = (insets?.left ?? 0) + pad;
      const right = width - (insets?.right ?? 0) - pad;
      const top = (insets?.top ?? 0) + pad;
      const bottom = height - (insets?.bottom ?? 0) - pad;
      const availW = Math.max(40, right - left);
      const availH = Math.max(40, bottom - top);
      const sx1 = i.x * camera.zoom + camera.x;
      const sy1 = i.y * camera.zoom + camera.y;
      const sx2 = (i.x + i.w) * camera.zoom + camera.x;
      const sy2 = (i.y + i.h) * camera.zoom + camera.y;
      if (sx1 >= left && sx2 <= right && sy1 >= top && sy2 <= bottom) return;
      if (i.w * camera.zoom <= availW && i.h * camera.zoom <= availH) {
        const cx = (left + right) / 2;
        const cy = (top + bottom) / 2;
        const x = cx - (i.x + i.w / 2) * camera.zoom;
        const y = cy - (i.y + i.h / 2) * camera.zoom;
        fit = { x, y, zoom: camera.zoom, vx: 0, vy: 0, vz: 0 };
      } else {
        flyTo({ x: i.x, y: i.y, w: i.w, h: i.h }, insets);
      }
    },
    setTitle(id, title, tag) {
      const item = board.items[id];
      const d = drawn.get(id);
      const v = title.trim();
      if (!item || !d || !v || v === item.title) return;
      hooks.beforeChange?.(tag);
      item.title = v;
      paintLabel(item, d.label);
      if (item.kind === 'note' && !item.sized) item.w = noteWidth(v, faceOf(item).size);
      commit(id);
    },
    setDoc(id, doc, tag) {
      const item = board.items[id];
      if (!item || item.kind !== 'note') return;
      hooks.beforeChange?.(tag);
      item.doc = JSON.parse(JSON.stringify(doc));
      emit();
    },
    setFace(id, patch, tag) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item || !d || item.kind !== 'note') return;
      const prevSize = faceOf(item).size;
      hooks.beforeChange?.(tag);
      applyFacePatch(item, patch);
      applyFace(item, d);
      const nextSize = faceOf(item).size;
      if (!item.sized && nextSize !== prevSize) {
        item.w = noteWidth(item.title, nextSize);
      }
      commit(id);
    },
    setTint(id, color, clear, tag) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item || !d) return;
      hooks.beforeChange?.(tag);
      if (color) item.color = color;
      else delete item.color;
      if (clear) item.clear = true;
      else delete item.clear;
      applyTint(item, d);
      emit();
    },
    fitToText(id) {
      const item = board.items[id];
      const d = drawn.get(id);
      if (!item || !d || item.kind !== 'note') return;
      hooks.beforeChange?.();
      if (item.pic) {
        // A picture's box goes back to the picture's own shape.
        item.h = Math.max(7, Math.round(item.w / aspectOf(item.pic)));
        commit(id);
        return;
      }
      const face = faceOf(item);
      const lines =
        item.mode === 'pad'
          ? parsePadLines(item.title).map((l) => ({ text: l.text, check: l.check !== null }))
          : [{ text: item.title, check: false }];
      const size = fitSize(lines, face, (s) => measureText(s, face.size), Math.min(gridSize(), FIT_GRID_MAX));
      item.w = size.w;
      item.h = size.h;
      // A note that is not one standard line tall keeps its fitted size; a one-liner grows with its text again.
      if (item.h !== NOTE_H) item.sized = true;
      else delete item.sized;
      commit(id);
    },
    addList(name) {
      hooks.beforeChange?.();
      const list = addListToBoard(board, newId('list'), name);
      emit();
      return list;
    },
    renameList(id, name) {
      const existing = board.lists.find((l) => l.id === id);
      const trimmed = name.trim();
      if (!existing || !trimmed || existing.name === trimmed) return;
      hooks.beforeChange?.(`lists-name-${id}`);
      renameListInBoard(board, id, trimmed);
      emit();
    },
    removeList(id) {
      if (!board.lists.some((l) => l.id === id)) return;
      hooks.beforeChange?.();
      removeListFromBoard(board, id);
      emit();
    },
    addOption(listId, option) {
      const list = board.lists.find((l) => l.id === listId);
      const v = option.trim();
      if (!list || !v || list.options.includes(v)) return;
      hooks.beforeChange?.();
      addOptionToBoard(board, listId, v);
      emit();
    },
    removeOption(listId, option) {
      const list = board.lists.find((l) => l.id === listId);
      if (!list || !list.options.includes(option)) return;
      hooks.beforeChange?.();
      removeOptionFromBoard(board, listId, option);
      emit();
    },
    renameOption(listId, from, to) {
      const list = board.lists.find((l) => l.id === listId);
      const next = to.trim();
      if (!list || !next || next === from || !list.options.includes(from)) return;
      hooks.beforeChange?.();
      renameOptionInBoard(board, listId, from, next);
      emit();
    },
    focusItem(id) {
      drawn.get(id)?.el.focus({ preventScroll: true });
    },
    load(next) {
      const cloned: Board = JSON.parse(JSON.stringify(next));
      board.version = cloned.version;
      board.items = cloned.items;
      board.trash = cloned.trash;
      board.links = cloned.links;
      board.lists = cloned.lists;

      for (const [id, d] of [...drawn.entries()]) {
        if (!board.items[id]) {
          d.el.remove();
          drawn.delete(id);
        }
      }
      for (const item of Object.values(board.items)) {
        const existing = drawn.get(item.id);
        if (!existing) {
          drawn.set(item.id, makeEl(item));
        } else {
          paintLabel(item, existing.label);
          applyFace(item, existing);
          applyTint(item, existing);
        }
      }
      {
        // Items that vanished lost their elements above; drop them from the selection.
        for (const id of [...selectedIds]) if (!board.items[id]) selectedIds.delete(id);
        setSelection([...selectedIds], selectedId);
      }
      if (heldId && !board.items[heldId]) heldId = null;
      if (dropId && !board.items[dropId]) dropId = null;
      if (selectedLinkId) setSelectedLink(null);
      liveString = null;
      liveSim = null;
      snapAid = null;
      aidMode = 'idle';
      lastAidBox = null;
      lastAidLines = [];
      stringsAwake = false;
      syncStrings(true);
      rebuildReorder();
      aidDirty = true;
      restack();
      wake();
      emit();
    },
    cameraChanged() {
      // Called when the owner moves the camera by hand. That cancels a Fit all in flight.
      fit = null;
      camDirty = true;
      if (selectedLinkId) setSelectedLink(null);
      hooks.cameraMove?.();
    },
    size: () => ({ width, height }),
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      world.remove();
      overlay.remove();
      rubber.remove();
      marquee.remove();
    },
  };
  return view;
}

/** Bucket under the dragged item's centre, for the drop highlight. */
export function dropTargetFor(board: Board, id: Id): Id | null {
  const item = board.items[id];
  if (!item) return null;
  const exclude = [id, ...descendantsOf(board, id).map((d) => d.id)];
  return bucketAt(board, centreOf(item), exclude)?.id ?? null;
}
