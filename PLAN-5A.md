# Plan 5, chunk A: multi-select, pad text drag-out, and small fixes

Read `PLAN-5.md` first. It holds the rules. This chunk ends at Stop 1.

**What the owner gets:** double-tap and drag on empty canvas to box-select multiple bubbles, drag or resize them together, match all selected notes to the same size, bulk-format and bulk-colour selected notes, drag selected text out of a pad to spawn a new pad, a cleaner hold menu without the title/path header, and reliable Enter submission on mobile keyboards.

**Not in this chunk:** Google Drive sync server and LLM CLI helper. Those are chunk B.

## Where things are today
- `src/board/view.ts` tracks a single `selectedId: Id | null` via `setSelected` / `getSelected`.
- `src/board/input.ts` detects double-tap on empty canvas (currently calls `view.promptNewNote` on tap-up).
- `src/Menu.svelte` renders `.menu-head` (title + path) above the colour swatches and menu items.
- `src/Format.svelte` edits one `selectedNote` at a time via `view.setFace`.
- `src/App.svelte` has the top bar `#new-note` input with `enterkeyhint="done"`.

## Choices settled before building (2026-12-13)
These fill gaps the steps below left open. Where they differ from a step, they win.
1. **Primary item.** The last item tapped or Shift+clicked. After a marquee, the selected item nearest the top left (smallest y, then x). Same size copies the primary's width and height.
2. **Tapping.** A plain tap on an item selects only that item. Shift+click adds or removes it. Pressing on an item that is already part of a multi-selection and dragging moves the whole group.
3. **Marquee picks items fully inside the box**, not items it only touches. Otherwise a marquee drawn inside a bucket always grabs the bucket too. A bucket fully inside brings its contents with it.
4. **Handles and knots** only show when exactly one item is selected, except the primary's resize handle, which stays so the group can be resized.
5. **Group move and resize** act on the selected items that have no selected ancestor, so nothing moves twice. A group drag snaps using the primary's box, and the same shift is applied to all.
6. **Delete** with several selected trashes every selected item, deepest first, as one undo step. The toast says how many.
7. **Hold menu on a multi-selection.** Colour, See-through and Delete apply to every selected item. Open, Rename, Format, Duplicate and Zoom act as today. Format opens the Format panel, which applies to every selected note.
8. **Pad text to a new pad.** Dragging text out works on the PC. Android Chrome does not drag text out of a text field, so the pad editor also gets a **New pad from selection** button, shown while text is selected, on every screen size.
9. **Phone Enter.** The likely cause: the Portal and Pad buttons are `disabled` while the field looks empty, and a form whose default button is disabled ignores Enter. On Android the keyboard can still be composing the word, so the field looks empty to the app. Fix: never disable the submit buttons (guard in code instead), and also submit on an Enter keydown that is not composing.

---

## A1. Small polish first: hold menu header and mobile Enter submit
1. **Remove `.menu-head` from `src/Menu.svelte`.** Holding or right-clicking an item already highlights it on the canvas or tree; drop the title and path block at the top of the menu while keeping `aria-label={title}` on the `role="menu"` container for accessibility.
2. **Mobile Enter submit in `src/App.svelte`.** Ensure `#new-note` submits cleanly when the Android soft keyboard sends `Enter`, `Go`, `Done`, or form submit (including keyboards where `e.key === 'Unidentified'` or `e.keyCode === 13` without firing `keydown` Enter cleanly, relying on the form's `onsubmit` fallback with `addKind`).

**Done when:** right-click/hold menu has no title/path header at either size, and pressing Enter or submitting the form in `#new-note` creates the last-used kind (portal or pad).

---

## A2. Pure multi-select helpers: `src/board/select.ts`
Create a pure module `src/board/select.ts` with unit tests in `tests/select.test.ts`:
- `itemsInBox(board: Board, box: { x: number; y: number; w: number; h: number }): Id[]`: returns ids of items whose bounding box intersects `box`. If a bucket is completely enclosed or intersected along with its children, keep selection clean (notes and buckets whose rectangles intersect the marquee).
- `matchSizeBox(items: Item[]): { w: number; h: number } | null`: given selected notes (2 or more), computes the target width and height (for example the primary/first selected note's `w` and `h`, or the max width and max height — pick the primary/first selected note's `w` and `h` so the owner controls the target size predictably, and document it in `STATE.md`).
- `applyBulkMove(board: Board, ids: Id[], dx: number, dy: number)`: moves every selected top-level item in the set (skipping items whose ancestor is also in `ids` so children are not double-moved).
- `applyBulkResize(items: Item[], dw: number, dh: number)`: applies the same delta to each selected item's `w` and `h`, respecting `MIN_NOTE_W`/`MIN_NOTE_H` and `MIN_BUCKET_W`/`MIN_BUCKET_H`, setting `sized = true` on resized notes.

**Tests** (`tests/select.test.ts`): box intersection hits and misses, moving a bucket plus its child does not double-move the child, bulk resize clamps at minimums and sets `sized = true`, and `matchSizeBox` returns the expected dimensions.

---

## A3. Multi-select state and double-tap drag marquee
1. **View selection set (`src/board/view.ts`):**
   - Replace single `selectedId` internally with `selectedIds: Set<Id>` plus `primarySelectedId: Id | null`.
   - Keep `getSelected()` returning `primarySelectedId` for backward compatibility, and add `getSelectedIds(): Id[]`, `setSelection(ids: Id[], primary?: Id | null)`, and `toggleSelected(id: Id)`.
   - Every id in `selectedIds` gets the `.selected` class on its DOM element.
   - Add `showMarquee(box: { x: number; y: number; w: number; h: number } | null)` (reusing a dashed `--accent` overlay element like `.rubber`, or a `.marquee` div in `.world`).
2. **Input gestures (`src/board/input.ts`):**
   - **Double-tap and drag on empty canvas:** when the second tap of a double-tap on empty canvas moves more than `TAP_SLOP` before pointer-up, switch into `mode = { kind: 'marquee', startX, startY, curX, curY }` instead of panning or opening `promptNewNote`.
   - If the second tap lifts without moving past `TAP_SLOP`, keep Plan 4B's `view.promptNewNote(worldX, worldY)` behaviour unchanged!
   - As the marquee drags, update `showMarquee` and live-highlight matching items via `itemsInBox`. On release, finalize selection and hide the marquee.
   - **Shift+click on desktop:** toggles an item in/out of `selectedIds`.
   - **Escape:** clears the entire selection.
   - **Delete:** trashes all selected items in one undo step (`removeItems(ids)`).

**Done when:** at both 1280x800 and 375x812, double-tap without dragging still opens the new-note prompt, double-tap and drag draws a marquee box and selects multiple items, and Escape clears them.

---

## A4. Bulk drag, bulk resize, Same size, and bulk Format/Colour
1. **Bulk drag (`src/board/input.ts`, `src/board/view.ts`):**
   - Dragging any item that is part of a multi-selection drags all selected items together (skipping descendants of already-selected buckets). On drop, `reparent` each moved top-level selected item and `commit` in one undo step.
2. **Bulk resize (`src/board/input.ts`, `src/board/view.ts`):**
   - Dragging the resize handle of any selected item when multiple items are selected resizes all selected items by the same `(dw, dh)` delta, clamped to minimums, in one undo step.
3. **Same size button (`src/App.svelte`, `src/board/view.ts`):**
   - When 2 or more notes (pads or portals) are selected, show a **Same size** button in `.tools` (and inside the phone Tools popover, or beside Undo/Tools so it is one tap away).
   - Clicking it sets all selected notes to the same `w` and `h` (`sized = true`) via `view.matchSelectedSize()`, settles, and is one undo step.
4. **Bulk Format and Colour (`src/App.svelte`, `src/Format.svelte`, `src/board/view.ts`):**
   - When 2 or more notes are selected, show a **Format all** (or **Format**) button that opens `Format.svelte` in bulk mode, plus a colour/See-through section inside `Format.svelte` (or a dedicated bulk colour row) that applies face changes (`setFaceMany`) and tint/clear (`setTintMany`) to every selected pad/portal in one coalesced undo step.

**Done when:** at both sizes, box-selecting 3 notes lets you drag them together, resize them together, click **Same size** to make them identical dimensions, and apply a colour and font/shape change to all 3 in one step (and Ctrl+Z undoes each action in one step).

---

## A5. Drag selected text out of a pad to spawn a new pad
1. When editing a pad (`startEdit` `<textarea class="pad-edit">` in `src/board/view.ts`):
   - Listen for `dragstart` on the textarea (desktop) and support a clean touch/pointer drag-out or fallback **Split selection to pad** action if mobile browsers block native textarea drag-out (check Chrome mobile emulation and document touch limitation clearly if native HTML5 drag is desktop-only).
   - On desktop: if the user drags selected text out of `.pad-edit` and drops it onto `.board` (handled via `dragover` + `drop` on `.board` root), read the dropped text, remove that selected range from the source pad's text (or keep source unchanged if empty), and create a new pad centred at the drop world coordinates (snapped when Snap is on, parented to deepest bucket under drop point) in one undo step!
   - Also keep normal typing, blur-save, Ctrl+Enter, and Escape working identically.

**Done when:** selecting a phrase inside a pad and dragging it onto the canvas drops a new pad at that spot with the dragged text, removes it from the original pad, and Ctrl+Z undoes both in one step.

---

## Stop 1
- Run `npm test`, `npm run check`, `npm run build`.
- Verify all A1 through A5 behaviours in Chrome at 1280x800 and 375x812 with 0 console errors.
- Update `STATE.md` and `AGENTS.md`, commit, push, and stop for the owner to try on PC and phone:
  1. Double-tap and drag to select 3 notes, drag them together, resize them, and tap Same size.
  2. Apply a colour and format to all selected notes at once.
  3. Select text inside a pad and drag it out onto the canvas.
  4. Hold a bubble to confirm the hold menu no longer repeats the item's title/path header.
