# Plan 3, chunk A: bubbles that resize, snap and format

Read `PLAN-3.md` first. It holds the rules and the data model. This chunk ends at Stop 1.

**What the owner gets:** note bubbles can be resized, made round, and have their text aligned and sized. Moving and resizing snaps to a grid and shows guide lines to items that line up.

**Not in this chunk:** portal and pad kinds, strings, the notepad. The sidebar note editor keeps working exactly as it does today.

## Where things are today
- `src/board/view.ts` builds one DOM element per item (`makeEl`), springs it toward its data each frame (`frame`), and writes `transform` (`writeItem`).
- `src/board/input.ts` is the pointer state machine: `press`, `pan`, `drag`, `resize`, `draw`, `pinch`.
- Only buckets have a resize handle. Notes are always 36 high, and their width comes from `noteWidth(title)`.
- `src/board/settle.ts` pushes overlapping siblings apart and grows buckets.
- `src/board/dots.ts` draws the dot grid. Dots are 28 world units apart.

---

## A0. Cleanup: the notice is rendered five times
`src/App.svelte` has the same `{#if notice} ... {:else if deleteToast} ... {/if}` block pasted in five places: inside `.board`, inside both `.field` wrappers in the top bar, inside `.tools`, and at the end of `.shell`.

- Keep only the last one, the direct child of `.shell`. Remove the other four.
- Make sure every `<div>` still closes where it should.

**Done when:** deleting a note shows one toast. In the console, `document.querySelectorAll('.notice').length` is `1` while it shows. The top bar and tool cluster look the same as before at both sizes.

---

## A1. Board version 2
Edit `src/board/types.ts` and `src/board/storage.ts`.

- Add `Face` and `Link` as written in `PLAN-3.md`.
- Add to `Item`: `mode?`, `face?`, `sized?`. Keep `body?: Line[]` as it is. Chunk C replaces it.
- `Board.version` becomes `2`. Add `links: Link[]`.
- `emptyBoard()` and `seedBoard()` return version 2 with `links: []`.

`validateBoard` changes:
- Accept `version` 1, 2 or missing. Always return version 2.
- `mode`: keep if `'portal'` or `'pad'`, on notes only. Otherwise drop it.
- `face`: keep only fields with valid values. `size` must be a finite number and is clamped to 10..48. Drop `face` if it ends up empty. Notes only.
- `sized`: keep only `true`, on notes only.
- `links`: missing means `[]`. Each needs string `id`, `a`, `b`. Drop a link if `a === b`, or if either end is not a note in `items` or in `trash`. Drop duplicates (the same pair in either order).
- A bad `mode`, `face` or `sized` never rejects the whole board. Bad values are dropped.

`view.load` must also copy `links`.

**Tests** (`tests/storage.test.ts`): a version 1 board loads as version 2 with `links: []`; bad face fields are dropped; size is clamped; links with a missing end, a self link and a duplicate are dropped; a round trip through `JSON.stringify` keeps everything.

---

## A2. Grid constants
The snap step is 14 world units, half the dot spacing. Sizes and gaps change so that snapped items stay on the grid when they are packed together.

In `src/board/settle.ts`:
- `GAP` 12 becomes 14. `PAD` 16 becomes 14. `HEADER` 32 becomes 28.
- `MIN_BUCKET_W` 120 becomes 126. `MIN_BUCKET_H` 80 becomes 84.

In `src/board/view.ts`:
- `NOTE_H` 36 becomes 42.
- `noteWidth` rounds its result up to a multiple of 14. Minimum 70, maximum 280.
- In `input.ts`, `KEY_STEP` 16 becomes 14.

Update any test that hard-codes the old numbers. Do not change saved boards. Old notes keep their old size until the owner resizes them.

**Done when:** tests pass, a bucket's title strip is 28 high, and an existing board still loads and looks the same apart from gaps of a pixel or two.

---

## A3. Bubble face: new DOM, shapes and text formatting
New pure module `src/board/face.ts`:

```ts
export const PORTAL_FACE: Face = { shape: 'rect', halign: 'left', valign: 'middle', size: 15, wrap: 'clip' };
export const PAD_FACE: Face    = { shape: 'rect', halign: 'left', valign: 'top',    size: 15, wrap: 'wrap' };
export function faceOf(item: Item): Face   // defaults for the item's mode, overlaid with item.face
export function setFace(item: Item, patch: Partial<Face>): void   // stores only what differs from the default
```

Note element, built in `makeEl` (buckets do not change):

```
div.note[data-id]
  div.face
    span.face-text        (the title)
  div.handle[data-part="handle"]
```

- Remove the count badge everywhere: `badge`, `syncBadge`, `.note-count`, the `checkCount` import in `view.ts`, and the badge term in `noteWidth`.
- New `applyFace(item, d)` in `view.ts`. It sets on the note element: class `round` on or off, `data-h`, `data-v`, `data-wrap`, and the CSS variable `--fs` (for example `15px`). Call it in `makeEl`, in `load`, and whenever a face changes.
- `noteWidth(title, fontPx)` measures with the face's font size, not the computed style.

CSS in `src/styles.css`, all under `.board`:
- `.note` is no longer a flex row and has no padding. It keeps its background, hair ring and radius.
- `.note.round { border-radius: 50%; }`
- `.note .face`: `position: absolute; inset: 0; display: flex; overflow: hidden; padding: 4px 14px; border-radius: inherit;`
- `.note.round .face`: `inset: 14.6%; padding: 0;` This is the box that fits inside an oval, so text never crosses the edge.
- `data-h` sets `justify-content` (`flex-start`, `center`, `flex-end`) and the text's `text-align`.
- `data-v` sets `align-items` (`flex-start`, `center`, `flex-end`).
- `.face-text`: `font-size: var(--fs); line-height: 1.3; min-width: 0; max-width: 100%;`
- `data-wrap="clip"`: `white-space: pre; overflow: hidden; text-overflow: ellipsis;`
- `data-wrap="wrap"`: `white-space: pre-wrap; overflow-wrap: anywhere;`
- The selected ring, held shadow and focus ring keep working. `box-shadow: inset` follows the radius, so round bubbles get a round ring.

New view methods:
- `setFace(id, patch, tag?)`: calls `beforeChange(tag)`, `setFace`, `applyFace`. If the note is not `sized` and the font size changed, recompute its width. Then `commit(id)`.
- `fitToText(id)`: clears `sized`, sets `w = noteWidth(...)` and `h = 42`, then `commit(id)`.

**Done when:** a note with `face: { shape: 'round', halign: 'center', valign: 'middle' }` typed into an imported board draws as an oval with centred text. Dragging still squashes and stretches. Nothing shows a count badge.

---

## A4. Resize notes, and handles that stay grabbable
- Notes get the same `.handle` as buckets. On notes it shows only when the note has the class `selected`.
- Handle size, for notes and buckets: `width` and `height` are `min(calc(var(--hair) * 36), 50%)`. That is 36 screen pixels at any zoom, and never more than half the item.
- A selected note gets `z-index: 600` so its handle is not covered by a neighbour. Do this in `restack` and in `setSelected`.
- In `input.ts`, the `resize` mode works for any item with a handle. Minimum size is 126 x 84 for buckets and 56 x 28 for notes.
- When a note is resized, set `item.sized = true`. A sized note keeps its width when its title changes.
- Releasing a resize calls `view.commit(id)` as today, so neighbours are pushed and the parent bucket grows.

Add a menu item **Fit to text** in `Menu.svelte`, shown only for a sized note. It calls `view.fitToText(id)`.

**Done when:** on the PC and at phone size, select a note, drag its corner, and it resizes with the same springy motion as a bucket. Neighbours move out of the way. At zoom 0.2 the handle of a selected bucket is still about 36 screen pixels and can be grabbed.

---

## A5. Snapping and alignment guides
### Pure module `src/board/snap.ts`
```ts
export const GRID = 14;
export interface Box { x: number; y: number; w: number; h: number }
export interface GuideLine { x1: number; y1: number; x2: number; y2: number }   // world units

export function snapStep(zoom: number): number          // dotSpacing(zoom) / 2: 14, 28, 56 ...
export function snapValue(v: number, step: number): number   // Math.round(v / step) * step

/** Moving a box. Returns the corrected top-left and the guide lines to draw. */
export function snapMove(box: Box, others: Box[], step: number, tol: number): { x: number; y: number; lines: GuideLine[] }

/** Resizing by the bottom-right corner. Returns the corrected right and bottom edges. */
export function snapResize(box: Box, others: Box[], step: number, tol: number): { right: number; bottom: number; lines: GuideLine[] }
```

Rules:
- `tol` is `6 / zoom` world units.
- Each axis is decided on its own.
- **Move, x axis:** compare the moving box's left, centre and right against each other box's left, centre and right. Take the pair with the smallest distance that is within `tol`. Shift the box so the pair lines up exactly. If no pair is within `tol`, snap the box's left edge with `snapValue`.
- **Move, y axis:** the same with top, middle and bottom.
- **Resize:** only the right edge is tested on x and only the bottom edge on y, against the same three lines of each other box. Otherwise snap that edge with `snapValue`.
- **Guide line:** when a pair lines up on x, return one vertical line at that x, running from the top of the higher box to the bottom of the lower box. On y, one horizontal line the same way. At most one line per axis.
- A guide always wins over the grid.

**Tests** (`tests/snap.test.ts`): step doubles as zoom drops; grid snap with no neighbours; left to left, centre to centre and right to left alignment; a guide beats the grid; out of tolerance falls back to the grid; resize snaps the right edge to a neighbour's right edge; line ends cover both boxes.

### Wiring in `input.ts`
The drag code today adds the pointer's movement to the item on every event. Snapping needs the unsnapped position, so change it:

- When a drag starts, store the item's `x`, `y` and the pointer's start position in the mode.
- On each move: `raw = start position + (pointer - pointer start) / zoom`. Run `snapMove` on the raw box. Call `moveItem` by the difference between the result and where the item is now.
- Resize the same way: compute the raw right and bottom edges from the stored start size, run `snapResize`, then clamp to the minimum size.
- `others` is every item except the dragged one and its descendants, limited to items that touch the visible part of the world.
- Snapping is skipped when `view.snap` is false, or while Alt is held.
- Arrow keys move by `snapStep(zoom)` and land on the grid when snap is on.
- A new note placed at the view centre has its `x` and `y` snapped when snap is on.
- Drawing a bucket snaps both corners of the rubber rectangle when snap is on.

The springs already chase the data, so snapped jumps look smooth. Do not add extra easing.

### The overlay canvas
New file `src/board/overlay.ts`, in the same style as `dots.ts`. `view.ts` creates a second canvas with class `overlay` after `.world`. It covers the board, has `pointer-events: none`, sits above the items, and is sized in `resize()` like the dot canvas.

`view.setSnapAid(aid: { id: Id; lines: GuideLine[] } | null)` is called by `input.ts` on every drag or resize move, and with `null` on release.

While an aid is set, `overlay.ts` draws, in screen pixels:
1. **Local grid.** Lines every `snapStep(zoom)` world units, 1 screen pixel wide, colour `--guide`. Only inside the held item's drawn box grown by two steps on each side. On top of that, clip to a circle centred on the box centre. The circle's radius grows from 0 to cover the whole area over 180 ms when the aid first appears. This makes the grid spread from the centre to the edges. On release it fades out over 180 ms.
2. **Guide lines.** Each `GuideLine`, 1 screen pixel wide, colour `--guide-line`.

Add to `:root`: `--guide: rgba(160, 166, 175, 0.14);` and `--guide-line: rgba(124, 196, 255, 0.55);`. Read them once, the way `dotColor` is read.

Frame loop:
- Clear and redraw the overlay only on frames where the camera moved, an item moved, or the reveal or fade is running.
- The early return at the top of `frame` must also wait for the reveal and fade to finish.
- With reduced motion the grid appears and disappears at once.

### The Snap button
- `view.snap` (boolean) and `view.setSnap(on)`.
- In the tool cluster in `App.svelte`, add a button **Snap** with `aria-pressed`, styled like the Draw bucket toggle.
- Save it in `tna.ui` as `snap`. Default is on.

**Done when:**
- Dragging a note near another shows a thin line when their edges or centres line up, and the note clicks into line.
- With nothing nearby the note lands on the grid. Its corners sit on dots or halfway between dots.
- The faint grid spreads out from the centre of the item when a drag starts, and goes away on release.
- Resizing does the same for the right and bottom edges.
- Snap off, or Alt held, gives the old free movement.
- After releasing, the page is still: no canvas drawing, checked with a `console.count` in the overlay draw that is removed before commit.
- At `?stress=1` on the phone-size view, dragging stays smooth. Report the frame time you measured.

---

## A6. Format panel
New `src/Format.svelte`. It changes the face of the selected note.

- Open it from a new **Format** item in `Menu.svelte` (notes only), and from a **Format** button in the tool cluster that is disabled unless a note is selected.
- It floats at the bottom centre of the board, above the tool cluster, and wraps onto more rows on the phone.
- It stays open while the selection moves from one note to another, and applies to whichever is selected. It closes on its **Close** button, on Escape, or when the selection is not a note.
- Controls, all native elements with visible labels:
  - **Shape**: radio group, Square or Round.
  - **Align**: radio group, Left, Center, Right.
  - **Vertical**: radio group, Top, Middle, Bottom.
  - **Size**: a number input from 10 to 48 with minus and plus buttons beside it.
  - **Wrap text**: a checkbox. On is wrap, off is clip.
  - **Fit to text**: a button, enabled only when the note is sized.
- Radio groups are `<fieldset>` with a `<legend>`. They may be styled as joined buttons, but the inputs stay real radios and keyboard arrows must work.
- Each change calls `view.setFace(id, patch, 'face-' + id)` so a run of quick changes is one undo step.
- Add `.format` to the selector list in `isUiTarget` in `input.ts` so the canvas ignores presses and keys inside it.

**Done when:** every control changes the selected bubble at once, undo reverts it, and at 375x812 the panel is fully on screen, nothing is clipped, and every control is at least 44px tall.

---

## Stop 1
- Add a few round and resized notes to `src/board/stress.ts` so the stress board covers them.
- Update `STATE.md`: what was built, what was checked and at which sizes, what was not checked.
- Change the stale line in `AGENTS.md` that says `App.svelte` has a "selected strip". It has a top bar and a tool cluster.
- Commit, push, and stop. Tell the owner what to try:
  1. Resize a note and a bucket on the phone.
  2. Make a note round and centre its text.
  3. Drag a note next to another and watch for the guide line.
  4. Turn Snap off and on.
