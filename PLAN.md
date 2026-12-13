# TrentNotesApp: Milestone 1 build plan

For a coding agent. Follow the steps in order. Every design choice is already made here, so do not redesign. If something is unclear or blocked, stop and ask the owner.

## What this app is

A personal notes and task board. Notes are small bubbles on a huge zoomable canvas. The owner draws boxes called buckets and drops notes into them. Buckets nest inside buckets ("layers"). Where a note sits decides its path, for example `To-Do > Wednesday > In-Progress`.

It is a web app, so one codebase serves a Windows PC and an Android phone. The phone does everything the PC does.

## Milestone 1 goal

Prove the feel, with buckets and layers working. One screen. Nothing is saved yet.

**Done means all of this works on desktop Chrome and on an Android phone over home Wi-Fi:**

1. Pan the canvas by dragging empty space. Zoom with the mouse wheel or a two-finger pinch. Zoom stays centred on the cursor or the fingers.
2. A muted dot grid sits behind everything and moves with the canvas.
3. Typing in the top field and pressing Enter adds a note bubble at the centre of the view.
4. Notes drag smoothly. They lag slightly behind the pointer, stretch in the direction of travel, and settle with a small overshoot.
5. "Draw bucket" lets the owner drag out a rectangle that becomes a bucket. Buckets can be moved by their title strip, resized by a corner handle, and renamed.
6. Dropping a note or a bucket inside a bucket makes it a child. The centre point of the dropped item decides. The deepest bucket under that point wins.
7. Moving a bucket carries everything inside it.
8. Buckets grow by themselves to fit what is inside. Items that overlap push each other apart with the same springy motion.
9. Selecting an item shows its path, for example `To-Do > Wednesday > In-Progress`.
10. Dots near a moving item shift very slightly, at most 3 pixels.
11. Unit tests pass.

**Not in this milestone. Do not build any of these:**
saving or loading, Google Drive, Markdown export, the details tree panel, checkboxes, right-click or long-press menus, recycle bin, undo, arrows and flows, notifications, PWA install, anything for LLMs.

## House rules

- The owner's global rules apply (`C:/Users/Trent/.claude/CLAUDE.md`). Key ones: no raw deletes, one plain shell command per call, no `cd`, flag word at the start of every command description.
- Read `C:/Users/Trent/.agent-policy/POLICY.md` before any install or git command.
- Read `C:/Users/Trent/.agent-policy/ui-anti-slop.md` before writing any interface code, and follow it.
- Work only inside `C:/GeneralProjects/TrentNotesApp/`. The one exception is step 0.6.
- No em dashes in any text the app shows.
- Talk to the owner in short plain sentences. They often listen by text-to-speech.

## Stack (fixed)

- Vite, TypeScript and Svelte 5.
- Vitest for unit tests.
- No other runtime libraries. No PixiJS, no physics engine, no animation library, no state library.
- Svelte is only the shell: the top bar and the selected-item strip. The board itself is plain TypeScript modules that never import Svelte. This keeps the 60 fps loop away from framework reactivity.

## How it is built (the core idea)

Two layers of truth, kept apart:

- **The board data** holds where each item *should* be. It is plain JSON. It changes instantly.
- **The view** holds where each item is *drawn*. Every frame, the drawn position springs toward the data position.

All the physical feel comes from that gap. Drag lag, overshoot, squash and the push animation are the same spring. Never animate by editing the data gradually.

### Data model (`src/board/types.ts`)

```ts
export type Id = string;
export interface Item {
  id: Id;
  kind: 'note' | 'bucket';
  title: string;
  parent: Id | null;   // the bucket it belongs to, or null for the top level
  x: number; y: number; // top-left corner, in world units, absolute (not relative to parent)
  w: number; h: number; // size in world units
}
export interface Board { items: Record<Id, Item>; }
export interface Camera { x: number; y: number; zoom: number; } // screen = world * zoom + (x, y)
```

Rules that must always hold:

- `parent` is the truth for structure. Positions are only where things are drawn.
- `parent` changes only when the owner drops an item, creates a bucket, or deletes a bucket. The settle step never changes a parent.
- The board must survive `JSON.parse(JSON.stringify(board))` unchanged. Later milestones save this object as a file, and LLM tools will edit it. Keep it plain: no classes, no functions, no DOM references.

### Files

```
TrentNotesApp/
  AGENTS.md  STATE.md  PLAN.md  .gitignore
  index.html  package.json  vite.config.ts  tsconfig.json
  src/
    main.ts
    App.svelte          top bar, selected-item strip, mounts the board
    styles.css          all colours as CSS variables at the top
    board/
      types.ts
      model.ts          pure functions on Board
      settle.ts         pure: grow buckets, push overlaps apart
      spring.ts         pure: one spring step
      camera.ts         pure: screen and world conversion, zoom at a point
      seed.ts           the demo board shown on load
      view.ts           DOM elements for items, the frame loop, squash
      dots.ts           the canvas dot grid
      input.ts          pointer and keyboard handling
  tests/
    model.test.ts  settle.test.ts  camera.test.ts  spring.test.ts
```

`model.ts`, `settle.ts`, `spring.ts` and `camera.ts` must not touch the DOM. That is what makes them testable.

### Pure functions (`model.ts`)

- `centreOf(item)`: the middle point.
- `childrenOf(board, parentId | null)`: direct children.
- `descendantsOf(board, id)`: everything inside, all levels.
- `depthOf(board, id)`: 0 for top level, 1 for one bucket deep, and so on.
- `bucketAt(board, point, excludeIds)`: the bucket whose rectangle contains the point. If several do, the one with the greatest depth. If still tied, the smallest area. Returns null if none.
- `pathOf(board, id)`: titles of the ancestor buckets, outermost first.
- `moveItem(board, id, dx, dy)`: moves the item and all its descendants.
- `reparent(board, id)`: sets `parent` to `bucketAt(centreOf(item), [id, ...descendants])`.
- `adoptInto(board, bucketId)`: used right after a bucket is drawn. Every item that shares the new bucket's parent, and whose centre is inside the new bucket, becomes its child.
- `removeItem(board, id)`: the item's children move up to the item's parent, then the item is deleted.

### Settle (`settle.ts`)

`settle(board, anchorId?)` runs after every drop, add, resize, rename and delete. The anchor is the item the owner just touched.

Constants: `GAP = 12`, `PAD = 16`, `HEADER = 32`, bucket minimum size `120 x 80`.

Pinned items are the anchor and all of its ancestors. Pinned items are never pushed.

Repeat up to 10 passes. Stop early when a pass changes nothing.

1. **Push.** For each group of siblings (the top level, and the children of each bucket): for every pair whose rectangles overlap or sit closer than `GAP`, work out the overlap on x and on y, each including `GAP`. Push along the axis with the smaller overlap. If one of the pair is pinned, the other moves the full distance. Otherwise each moves half. Use `moveItem` so contents travel with a bucket.
2. **Grow.** For each bucket, deepest first: take the rectangle that encloses all its children. Expand it by `PAD` on the left, right and bottom, and by `PAD + HEADER` on the top. If the bucket does not fully contain that rectangle, enlarge the bucket to the union of the two. Set `x, y, w, h` directly. Do not use `moveItem` here, because the children must stay where they are.

Buckets only grow automatically. They never shrink by themselves. A manual resize that would cut off children is undone by the next settle.

### Springs and squash (`spring.ts`, `view.ts`)

- Spring step, semi-implicit Euler: `v += (stiffness * (target - pos) - damping * v) * dt; pos += v * dt`. Clamp `dt` to 1/30 s.
- Resting items: stiffness 220, damping 22. This gives a small overshoot.
- The item under the pointer: stiffness 600, damping 40.
- Bucket width and height spring the same way, so growth is animated.
- Squash, notes only: `speed = hypot(vx, vy)`, `k = min(speed / 4000, 0.22)`, `angle = atan2(vy, vx)`. Transform: `translate(x, y) rotate(angle) scale(1 + k, 1 - 0.6 * k) rotate(-angle)`. Tune these numbers by eye. The effect should be noticeable but small.
- If `prefers-reduced-motion` is set: drawn positions snap to the data, no squash, no dot ripple.
- When nothing is moving and the camera is still, a frame must do no DOM writes and no canvas drawing.

### View structure

- One `div.world` holds every item. Its transform is `translate(cam.x, cam.y) scale(cam.zoom)` with `transform-origin: 0 0`.
- Each item is one absolutely positioned element with `data-id`, moved only by `transform`. The DOM is flat. Buckets do not contain their children in the DOM.
- Stacking: buckets by depth (deeper on top), then all notes above all buckets, then the dragged item on top.
- A bucket has a title strip (`HEADER` tall) and a resize handle in the bottom-right corner. Deeper buckets get a slightly different background shade so the layers read at a glance.
- A note shows its title on one line, cut off with an ellipsis. Height 36. Width fits the text, between 72 and 260.
- The dot grid is one `<canvas>` behind `div.world`, sized to the window and sharp on high-density screens.

### Dot grid (`dots.ts`)

- Dots every 28 world units, drawn about 1.2 screen pixels in radius, low contrast.
- While `28 * zoom` is under 14 screen pixels, double the spacing, and keep doubling until it is not. This stops the screen filling with dots when zoomed out.
- Draw only the dots inside the window.
- Ripple: for each item moving faster than 20 units per second, dots within 160 world units of its centre are pushed away from it by `3px * (1 - d / 160)^2 * min(speed / 1500, 1)`. No per-dot memory. Work it out fresh each frame.

### Input (`input.ts`)

Use Pointer Events only. One code path for mouse, touch and pen. The board element has `touch-action: none`. Do not disable page zoom in the viewport meta tag.

Keep a map of the pointers currently down.

- **Two pointers down:** pinch. Cancel any drag in progress. Zoom by the change in finger distance. Keep the world point that was under the starting midpoint under the current midpoint, so the same gesture also pans.
- **One pointer, moved less than 5 screen pixels, then released:** a tap. It selects the item under it, or clears the selection on empty space.
- **One pointer dragging a note:** moves the note.
- **One pointer dragging a bucket's title strip:** moves the bucket and its contents.
- **One pointer dragging a resize handle:** resizes the bucket.
- **One pointer dragging empty space or a bucket's body:** pans the camera. Bucket bodies must pan, or a large bucket would trap the view on a phone.
- **Draw mode** (the top bar toggle): a one-pointer drag anywhere draws a rubber-band rectangle. On release it becomes a bucket titled "Bucket", at least the minimum size. Then call `adoptInto`, `reparent` and `settle`, switch draw mode off, and start renaming the new bucket. Escape cancels.
- **Mouse wheel:** zoom at the cursor by `exp(-deltaY * 0.0015)`. The listener must be non-passive and call `preventDefault`.
- **Double click or double tap** on a note or a bucket title: rename in place with a text input. Enter or leaving the field saves. Escape cancels.
- **Keyboard:** items are focusable. Arrow keys move the selected item 16 units. Enter or F2 renames. Delete removes.
- Zoom limits: 0.1 to 4.

While dragging, highlight the bucket that would become the parent if the item were dropped now. On drop: `reparent`, then `settle` with the dropped item as anchor.

### Shell (`App.svelte`)

- Top: one text field for a new note with a visible label, a "Draw bucket" toggle button, and a "Fit all" button. "Fit all" moves the camera so every item is in view, using a camera spring (stiffness 120, damping 16) so it arrives with a slight bounce.
- Bottom strip, shown only when something is selected: the path text, a Rename button and a Delete button.
- All controls are real `<button>` and `<input>` elements, at least 44 pixels tall on touch screens, with visible focus rings.

### Look

Design read: a canvas tool for one visual thinker, quiet and minimal. Energy 1, Rhythm 1, Motion 2.

- The dot grid and the springy motion are the identity. Nothing else decorates.
- One dark neutral theme. This palette is a **draft**: the owner has not chosen colours. Put every colour in CSS variables at the top of `styles.css` so it is easy to change.
- One accent colour, used only for the selected item and the drop-target highlight.
- No gradients, no glow, no drop shadows except on the item being dragged. No icon library. No emoji.
- Motion only answers the owner's input. No looping or ambient animation.

## Steps

Commit after each step, on `main`, using the owner's commit format.

**Step 0. Set up.**
1. Read the three rule files named under House rules.
2. `PLAN.md` already exists in the folder, so do not run a scaffolding tool. Write `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.ts` and `.gitignore` by hand. In `vite.config.ts` set `server: { host: true }` so the phone can reach it.
3. Install as dev dependencies, letting npm pick current versions: `vite`, `svelte`, `@sveltejs/vite-plugin-svelte`, `typescript`, `vitest`, `svelte-check`.
4. Scripts: `dev`, `build`, `test` (`vitest run`), `check` (`svelte-check`).
5. `git init`. Write a short `AGENTS.md` (what the app is, layout, how to run and test, the data rules above) and a `STATE.md`.
6. Add one row for `TrentNotesApp/` to the table in `C:/GeneralProjects/AGENTS.md`.
7. Private GitHub repo: run `gh auth status`. On the day this plan was written it was **not signed in**. If it still is not, do not try to sign in. Ask the owner to run `gh auth login`, or to create an empty private repo named `TrentNotesApp`, then add it as `origin` and push. Keep building while you wait.

Check: the dev server shows a blank page with no console errors.

**Step 1. Camera and dots.** `camera.ts`, `dots.ts`, pan, wheel zoom and pinch in `input.ts`. Tests for `camera.ts`.
Check: the grid pans and zooms smoothly, and zoom stays on the cursor.

**Step 2. Notes, springs and squash.** `types.ts`, `spring.ts`, `seed.ts`, `view.ts`, note dragging, the new-note field. Tests for `spring.ts`.
Check: notes lag, stretch and settle. A still screen does no work.

**Step 3. Buckets.** Draw mode, move by title strip, resize, rename, delete, select, keyboard.
Check: all five actions work with a mouse and in the browser's phone emulation.

**Step 4. Nesting.** `model.ts` in full, drop-target highlight, moving a bucket carries its contents, depth shading, the path strip. Tests for `model.ts`.
Check: a note dropped three buckets deep shows a three-part path.

**Step 5. Settle.** `settle.ts`, called after every change. Tests for `settle.ts`.
Check: dropping a note on a crowded bucket grows the bucket and nudges the neighbours aside.

**Step 6. Ripple and polish.** Dot ripple, "Fit all" bounce, reduced-motion handling, tuning the spring and squash numbers.

**Step 7. Verify and hand back.**
1. Run `test`, `check` and `build`. All must pass.
2. Click through every item in the "Done means" list in the browser, at desktop width and at phone width. Read the console.
3. Update `STATE.md`: what works, what you verified and how, what you could not verify, and a one-line reason for each visual choice.
4. Give the owner the phone address (`http://<PC address>:5173`) and this short list to try on the Android phone: pinch zoom, drag a note, draw a bucket, drop a note into a nested bucket, resize a bucket. Tell them Windows may ask to let Node through the firewall, and that they should allow it for private networks.

The phone test is the owner's. Do not report the milestone as finished until they have tried it.

## Required tests

- `model`: `bucketAt` picks the deepest bucket. `pathOf` returns three titles for an item three deep. `reparent` never picks the item itself or one of its descendants. `moveItem` moves descendants by the same amount. `removeItem` lifts children to the grandparent. `adoptInto` takes only items whose centre is inside.
- `settle`: a child sticking out makes its bucket grow, and the child does not move. Growth carries up to a grandparent. Two overlapping sibling notes end up at least `GAP` apart. The anchor does not move. No `parent` value changes. Running settle a second time changes nothing.
- `camera`: screen to world and back returns the same point. Zooming at a point keeps that point fixed on screen.
- `spring`: reaches its target and stops.
- `board`: the seed board is unchanged after a JSON round trip.

## Later milestones (context only, do not build)

2. Capture bar with a bucket picker, the details tree, double-click to zoom to an item.
3. Saving, a one-way Markdown `state.md` export, checkboxes, the context menu, recycle bin, undo.
4. Google Drive sync and PWA install.
5. Arrows, flows and notifications.

Later, LLM tools will read `state.md` from the Drive folder on the PC, and will move, add and tick items by editing the saved board file. That is why `parent` is the truth and the board stays plain JSON. An item added by a tool with a parent but no position will be dropped into a free slot by the app. None of that is built now.
