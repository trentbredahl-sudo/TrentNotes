# Plan 3, chunk B: portals, pads and strings

Read `PLAN-3.md` first. It holds the rules and the data model. Chunk A must be done and committed. This chunk ends at Stop 2.

**What the owner gets:** a choice between adding a portal and adding a pad, pads that are typed into on the canvas, and strings that join two bubbles and sway when a bubble moves.

**Not in this chunk:** the notepad panel. Opening a portal still shows the old editor in the sidebar.

## Where things are after chunk A
- Notes have `mode?`, `face?`, `sized?`. The board has `links: Link[]`, always empty so far.
- `src/board/face.ts` has `PORTAL_FACE`, `PAD_FACE`, `faceOf`.
- `src/board/overlay.ts` draws on a second canvas above the items. `view.ts` redraws it only on frames where something moved.
- Notes can be resized and are selected with the class `selected`.

---

## B1. Two kinds of note
### Data and labels
- A note with `mode: 'pad'` is a pad. Any other note is a portal.
- A pad's `title` is its whole text and may hold newlines.
- Add to `src/board/model.ts`: `labelOf(item): string`. It returns the first line of `title` that is not blank, trimmed. If there is none it returns `'Untitled'`.
- Use `labelOf` everywhere a note's name is shown outside its own bubble: tree rows, the tree filter, the trash list, the delete toast, the menu title, and Markdown.

### Adding
In the top bar in `src/App.svelte`:
- Replace the single **Add** button with two submit buttons, **Portal** and **Pad**.
- The submit handler reads which button was used from `event.submitter`.
- Pressing Enter in the field adds the kind that was used last. Save that in `tna.ui` as `kind`. Default is `'portal'`. The last-used button gets the primary style.
- The bar must stay one row and at most 64px tall at 375px wide. If it does not fit, hide the visible text of the "New note" and "Add to" labels at phone width, keeping them for screen readers. Do not add a second row.

`view.addNote(title, parentId, mode)`:
- Portal: as today.
- Pad: `mode: 'pad'`, `w: 196`, `h: 112`, `sized: true`.

### How they look
- A pad looks like a plain bubble.
- A portal has a second thin ring just inside its edge, to show there is something behind it. Use one `box-shadow` with three inset layers: the hair ring, then a band of the bubble's own colour four hairs wide, then another hair ring. It follows the radius, so it works for round bubbles.
- The selected state keeps the inner ring and makes the outer ring the accent colour.
- `makeEl`, `load` and the mode switch below set the class `portal` or `pad` on the note element.

### Opening and editing
- Double tap or double click a portal: `hooks.openNote(id)`, as today.
- Double tap or double click a pad: `view.startEdit(id)`.
- Enter or F2 on a selected portal renames it. On a selected pad it calls `startEdit`.
- A pad is never given the single-line rename field, from any path. That field would flatten its lines.

`view.startEdit(id)` in `view.ts`, modelled on `startRename`:
- A `<textarea>` placed over the bubble, with `aria-label="Edit pad text"`.
- Width is the bubble's screen width, at least 220px. Height is the bubble's screen height, at least 110px. Keep it inside the board.
- Font size 16px, so the phone does not zoom the page.
- Enter makes a new line. Ctrl+Enter or leaving the field saves. Escape cancels.
- Saving trims the end of the text. If the result is empty, the old text is kept.
- Saving calls `beforeChange`, sets `title`, updates the face text, then `commit(id)`.
- Keys typed in the field must not reach the canvas shortcuts.

### Menu
In `Menu.svelte`, for a note:
- Portal: **Open**, **Rename**, **Format**, **Make pad**, **Zoom to**, **Delete**.
- Pad: **Edit text**, **Format**, **Make portal**, **Zoom to**, **Delete**.
- **Fit to text** is shown as in chunk A.
- Make pad and Make portal only flip `mode` (with `beforeChange`). They keep `title`, `face`, size and any `body`. A pad that had a `body` keeps it in the data, hidden, so flipping back loses nothing.

**Tests:** `labelOf` for one line, several lines, leading blank lines and an empty title. Tree rows and the filter use the label.

**Done when:** both kinds can be added from the top bar at both sizes. A pad shows several lines of text, edited in place on the PC and on the phone-size view. A portal shows the double ring. Make pad and Make portal work and undo.

---

## B2. Strings: data and drawing
### Pure module `src/board/links.ts`
```ts
export function addLink(board: Board, a: Id, b: Id, id: Id): Link | null
   // null if a === b, if either is not a note in items, or if the pair is already linked in either order
export function removeLink(board: Board, id: Id): void
export function linksFor(board: Board, noteId: Id): Link[]
export function liveLinks(board: Board): Link[]      // both ends are in items
export function pruneLinks(board: Board): void       // drop links with an end that is in neither items nor trash
```
- Deleting a note to the recycle bin leaves its links in the data. They are just not drawn. Restoring the note brings its strings back.
- `emptyTrash` calls `pruneLinks`.

### Pure module `src/board/strings.ts`
```ts
export interface Pt { x: number; y: number }
/** Where a string leaves a bubble: the point on the box edge (or oval edge) on the way to `toward`. */
export function edgePoint(box: Box, round: boolean, toward: Pt): Pt
/** Where the middle of the string wants to rest: the midpoint, pulled down by the sag. */
export function restPoint(a: Pt, b: Pt): Pt      // sag = min(40, 0.15 * distance), straight down
/** Distance from p to the curve a -> control c -> b, sampled as 16 straight pieces. */
export function distToString(p: Pt, a: Pt, c: Pt, b: Pt): number
/** The nearest note to a point, by distance to its box (0 when inside), within maxDist. */
export function nearestNote(board: Board, p: Pt, excludeId: Id, maxDist: number): { id: Id; dist: number } | null
```

### The look
This is a fake rope. There is no rope length and no physics engine.

- Each string is one quadratic curve from bubble A's edge point, through a control point, to bubble B's edge point.
- The control point is not placed directly. It chases `restPoint(a, b)` with a soft spring: stiffness 90, damping 9. Use `springStep` from `spring.ts` on x and on y.
- When a bubble moves, the ends follow the bubble at once and the middle lags and swings, then settles. That is the whole effect.
- Edge points use the bubble's drawn box (the springing one in `drawn`), not the data box, so the string stays attached while a bubble is in motion.
- Stroke: 1.5 screen pixels, colour `--string` (add `--string: rgba(160, 166, 175, 0.7);` to `:root`). A selected string uses `--accent`.
- Draw strings on the overlay canvas, before the snap grid and guide lines.

### In `view.ts`
- Keep a map from link id to `{ cx, cy, vx, vy }`. A new entry starts at the rest point.
- Each frame, step every string whose bubbles moved this frame or whose control point is not at rest. Redraw the overlay on those frames.
- When nothing is moving the frame loop still returns early. A resting string costs nothing.
- With reduced motion the control point jumps straight to the rest point.
- `load`, undo and redo rebuild the map from `board.links`.
- New methods: `addLink(a, b)` and `removeLink(id)`. Both call `beforeChange` and `emit`.

**Tests** (`tests/links.test.ts`, `tests/strings.test.ts`): no self link, no duplicate in either order, links survive trash and restore, prune after empty; edge point on each side of a box and on an oval; rest point sag is capped at 40; distance to a straight and to a sagging string; nearest note inside, near and out of range.

**Done when:** a board imported with one link between two notes draws a sagging string. Dragging one note makes the string swing and settle. A still board draws nothing.

---

## B3. Strings: making, selecting, removing
### The knot
- Each note element gets `div.knot[data-part="knot"]`, shown only when the note is selected.
- It sits on the middle of the top edge, half outside the bubble. The visible dot is 12 screen pixels across, the pressable area is 36, both sized with `var(--hair)` so they stay the same on screen at any zoom.

### Dragging a string
Add a pointer mode `string` to `input.ts`: `{ kind: 'string'; from: Id }`.

- It starts when a press on a knot moves past the tap slop.
- While dragging, `view.setLiveString({ from, to: worldPoint, target })` is called on each move, and with `null` at the end.
- The overlay draws the live string from the source bubble's edge point to the pointer, with the same sagging, lagging middle.
- **Reception dots.** For every other note within `160 / zoom` world units of the pointer, draw a dot at the point of its box closest to the pointer. The dot's radius grows from 3 to 9 screen pixels as the pointer gets closer.
- **Target.** `nearestNote(board, pointer, from, 28 / zoom)`. The target's dot is drawn in the accent colour and the free end of the string sticks to that dot.
- The root element holds pointer capture, so the event target is not the bubble under the finger. Use the pure `nearestNote`, not the event target.
- Release on a target: `view.addLink(from, target)`.
- Release anywhere else: nothing is added and the live string goes away.
- A second finger, Escape or a cancelled pointer abandons the drag.

### Selecting and removing
- `view.linkAt(screenX, screenY): Id | null` uses `distToString` with a tolerance of 10 screen pixels.
- In `input.ts`, when a press ends as a tap and the target is not a note, test `linkAt` first. If it hits, select that string and clear the item selection. Otherwise do what happens today.
- Selecting an item clears the string selection.
- `hooks.linkSelected(id | null, screenX, screenY)` tells the shell. The point is the middle of the curve.
- `App.svelte` shows one button, **Remove string**, at that point while a string is selected. Give it the class `link-remove` and add that class to `isUiTarget`.
- Moving the camera clears the string selection, the same way it closes the menu.
- The Delete key removes the selected string.
- Removing calls `view.removeLink(id)` and can be undone.

**Done when:**
- On the PC and on the phone-size view: select a note, drag from its knot to another note, see the dots grow as you get close, release, and the string stays.
- Dropping on empty canvas adds nothing.
- Tapping a string selects it and shows Remove string. Removing works and undo brings it back.
- Deleting a linked note hides its string. The Undo toast brings both back.
- The string and knot do not get in the way of dragging or resizing the note.

---

## B4. Markdown and the stress board
In `src/board/markdown.ts`:
- A note's list line uses `labelOf`.
- A pad with more than one line writes the other lines under it, indented two spaces, as plain text. Blank lines are skipped.
- After all buckets, if there are live links, add a section:

```
## Links
- To-Do > Wednesday > Buy paint <-> Ideas > Colours
```
  Each end is the note's bucket path and its label, joined with ` > `. A top-level note is just its label. Sort the lines by name.

In `src/board/stress.ts`: make a third of the notes pads and add 60 links between notes that are near each other.

**Tests:** Markdown for a multi-line pad, and for links at the top level and inside nested buckets.

---

## Stop 2
- Update `STATE.md`: what was built, what was checked and at which sizes, what was not checked. Include the frame time you measured on the stress board while dragging a linked note.
- Commit, push, and stop. Tell the owner what to try:
  1. Add a portal and a pad from the top bar on the phone.
  2. Type several lines into a pad.
  3. Drag a string between two bubbles, then drag one of the bubbles.
  4. Remove a string, then undo.
  5. Export Markdown and look for the Links section.
