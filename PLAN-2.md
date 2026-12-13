# TrentNotesApp: Plan 2 (layout fixes, then saving and note content)

For a coding agent starting with no earlier context. Read `AGENTS.md` and `STATE.md` first, then this file. `PLAN.md` is the finished Milestone 1 plan. Use it only as reference for the board rules.

Every design choice here is already made with the owner. Do not redesign. If something is unclear or blocked, stop and ask.

## Where things stand

- Milestone 1 (canvas, springy notes, buckets, nesting, settle) is done. The owner tested it on PC and phone and accepted it. **Do not change how any of it feels.**
- Milestone 2 (details tree, "Add to" picker, zoom to item) was written in one go by an agent that had no browser. It was never looked at before hand-off. The functions work, but the layout is broken.
- Nothing is saved. A reload loses the board.

### Owner's feedback on Milestone 2

1. In the Details panel, bucket rows show as floating cards on top of the panel.
2. The bottom areas take too much room and cannot be collapsed. The owner wants one collapsible sidebar on the side, on every screen size, like a file tree sidebar in a code editor.
3. Most of the functionality is good. Keep it.

### Confirmed causes (reproduced in a browser on 2026-12-13)

- **Floating bucket rows.** `Details.svelte` gives bucket rows the class `bucket`. The global rule `.bucket` in `styles.css` (meant for canvas buckets) also matches them, so the row gets `position: absolute; left: 0; top: 0`, a border and a 12px radius. `.bucket.selected` leaks the same way.
- **Lost space on the phone (375 x 812).** The top bar wraps to three rows and is 169px tall. The Details sheet takes 45% of the height. The selected-item strip adds 65px. About a quarter of the screen is left for the canvas.
- **Found by reading the code, not yet reproduced:** the keyboard handler in `input.ts` skips `INPUT`, `TEXTAREA` and `BUTTON` but not `SELECT`. With focus in the "Add to" dropdown, arrow keys move the selected item and Delete removes it.

## House rules

- The owner's global rules apply (`C:/Users/Trent/.claude/CLAUDE.md`). No raw deletes, one plain shell command per call, no `cd`, flag word at the start of every command description.
- Read `C:/Users/Trent/.agent-policy/ui-anti-slop.md` before touching the interface.
- Work only inside `C:/GeneralProjects/TrentNotesApp/`.
- No new runtime libraries. No icon library. No emoji. No em dashes in text the app shows.
- Keep the split: `src/board/` is plain TypeScript and never imports Svelte. Logic that can be pure goes in a pure module with unit tests.
- **You must look at the app in a real browser** at desktop width and at 375 x 812 before saying a part is done. The last agent skipped this, and that is how the layout bugs shipped. If you have no browser tool, say so at the start and stop.
- A dev server entry named `trent-notes-app` exists in `C:/GeneralProjects/.claude/launch.json`.
- Commit after each numbered step, on `main`, in the owner's commit format. Push with plain `git push`.
- Talk to the owner in short plain sentences.

## Stops

There are three stops. At each one: run `test`, `check` and `build`, look at it in the browser, update `STATE.md`, commit, push, then tell the owner what to try. Do not continue until the owner says so.

1. After Part A.
2. After Part B steps 1 to 4.
3. After Part B steps 5 to 7.

---

## Part A: layout fixes

**Design read:** a canvas tool for one visual thinker, quiet and minimal. Energy 1, Rhythm 1, Motion 2. The canvas is the focal point. Everything else gets out of its way.

### A1. Stop the style leak

- In the tree, rename the row class `bucket` to `is-bucket`.
- In `styles.css`, prefix every canvas item rule with `.board` (for example `.board .bucket`, `.board .note`, `.board .handle`, `.board .rename`, `.board .rubber`). Canvas styles must not be able to match anything outside the board.
- Move the sidebar, tree and menu styles into scoped `<style>` blocks in their Svelte components. `styles.css` keeps only the variables, the base page rules and the canvas rules.
- Add `isolation: isolate` to `.board` so canvas z-index values never compete with the shell.

### A2. One sidebar on every screen size

Replace the Details panel and the phone bottom sheet with a single left sidebar. Rename `Details.svelte` to `Sidebar.svelte`.

- **Desktop (wider than 700px):** docked on the left, 300px wide, lying over the left edge of the canvas. Open by default.
- **Phone (700px or narrower):** a drawer that slides in from the left over the canvas. Width `min(86vw, 340px)`, full height. A dim backdrop covers the rest. Tapping the backdrop or pressing Escape closes it. Closed by default.
- **Collapsed** means fully hidden on both. Only the toggle button remains.
- Slide with `transform`, about 180ms. No slide when `prefers-reduced-motion` is set.
- Remember open or closed, and the tree text size, in `localStorage` under the key `tna.ui`.
- Contents stay as they are: filter field, A- and A+, the tree, the hint line. Tap selects, double tap zooms, hold renames.
- On the phone, a double tap in the tree closes the drawer first, then zooms, so the owner sees the result.
- `insets()` in `App.svelte` returns the sidebar width as the left inset only when it is docked and open. There is no bottom inset any more.

Tree improvements:

- Buckets start expanded. Track a `collapsed` set in place of the `expanded` set, so a new bucket shows its contents straight away.
- Right-clicking a tree row opens the same menu as on the canvas (A4).

### A3. One-row top bar and a tool cluster

- The top bar holds, left to right: the sidebar toggle, the "New note" field, the "Add to" picker. Nothing else.
- The toggle is a 44px button with a small sidebar glyph drawn in CSS and an accessible name ("Show details" or "Hide details"). It carries `aria-expanded`.
- At 700px or narrower, the picker is at most 120px wide and the field takes the rest.
- "Draw bucket" and "Fit all" move to a small floating cluster in the bottom-right corner of the canvas. Two text buttons stacked, 44px tall, 12px from the edges, with `env(safe-area-inset-*)` respected.
- **The top bar must be one row and at most 64px tall at 375px wide.** Measure it.

### A4. Remove the bottom strip, add the item menu

Delete the selected-item strip and its CSS. A menu replaces it.

- **Opens on:** right-click on a note or bucket (mouse), a 500ms hold without moving more than 8px (touch and pen), and the Menu key or Shift+F10 on the selected item.
- For the hold, start a timer when `input.ts` enters `press` mode with a touch or pen pointer on an item. Cancel it on movement past 8px, on a second pointer, and on pointer up. When it fires, set the mode to `none` so the finger cannot start a drag, select the item and open the menu.
- Always call `preventDefault` on the board's `contextmenu` event. Open the menu from that event only for a mouse.
- **Contents:** a header with the item's title and its path (for example `To-Do > Wednesday`, or "Top level"), then Rename, Zoom to, Delete.
- **Closes on:** choosing an action, Escape, a pointer down outside it, any camera movement, or a selection change. Focus returns to the item.
- Build it as `Menu.svelte` with `role="menu"` and `role="menuitem"` buttons. Up and Down arrows move between the items. Keep it inside the window: clamp its position to the viewport.
- The view exposes it through a hook, like the existing `hooks.change`: `hooks.menu?.(id, screenX, screenY)`.
- Delete is still permanent in Part A. Part B turns it into the recycle bin.

### A5. Small fixes

- Canvas keyboard shortcuts must ignore key presses whose target is any form control (`input`, `textarea`, `select`, `button`) or sits inside the top bar, sidebar or menu.
- `noteWidth` in `view.ts` measures with a hard-coded font string. Read the font from the board's computed style so the measurement always matches the CSS.
- `flyTo` in `view.ts` has fixed paddings sized for the old strip (top 90, bottom 100). Use the real top bar height plus 24 on top, 24 on the right and bottom, and the left inset plus 24 on the left.

### Part A is done when

Checked in a browser, at desktop width and at 375 x 812:

1. With a nested bucket on the board, every tree row is an ordinary indented row. Nothing floats or overlaps the filter field.
2. No bottom bar exists anywhere.
3. At 375 x 812 with the sidebar closed, the top bar is one row and the canvas gets at least 740px of height.
4. The sidebar opens and closes on both sizes. On the phone it slides over the canvas and the backdrop closes it. The choice survives a reload.
5. Right-click and hold both open the menu. Rename, Zoom to and Delete all work from it.
6. Arrow keys inside the "Add to" dropdown do not move anything on the canvas.
7. Everything from Milestone 1 still behaves the same: pan, zoom, pinch, drag, squash, draw bucket, resize, nesting, settle, ripple, Fit all.
8. No console errors. `test`, `check` and `build` pass.

---

## Part B: saving and note content

### Data changes (`src/board/types.ts`)

```ts
export interface Line {
  text: string;
  check: boolean; // the line has a checkbox
  done: boolean;  // the checkbox is ticked; the text shows struck through
}
export interface Item {
  // ...existing fields...
  body?: Line[];  // notes only
}
export interface TrashEntry { item: Item; deletedAt: number; }
export interface Board {
  version: 1;
  items: Record<Id, Item>;
  trash: TrashEntry[]; // newest first
}
```

Deleted items live in `trash`, not in `items`. That way no existing function needs to learn to skip them. The board must still survive a JSON round trip.

### B1. Save in the browser (`src/board/storage.ts`)

- Use `localStorage`. The board is small, and one module hides the storage so Drive can replace it later.
- Keys: `tna.board.v1` for the board, `tna.camera` for the camera, `tna.ui` for sidebar state.
- Save 400ms after the last change, and at once on `pagehide` and when the page becomes hidden.
- `validateBoard(raw): Board | null` is a pure function. It checks the shape, that every number is finite, and that each id matches its key. A `parent` that is missing, is not a bucket, or forms a loop is set to `null`.
- Show the seed board only when no board key exists. A board the owner emptied stays empty.
- **If the saved board cannot be read:** do not overwrite it. Copy the raw text to `tna.board.corrupt.<timestamp>`, start empty, and show a visible message: "The saved board could not be read. A copy was kept. Starting with an empty board."
- **If saving fails:** show a visible message: "Could not save. Browser storage is full or blocked."
- Add `view.load(board)`. It swaps the board contents in place (keep the same `board` object), removes elements for items that are gone, creates elements for new ones, refreshes labels, restacks and wakes everything. Items then spring to their places.

### B2. Undo and redo (`src/board/history.ts`)

- A stack of board snapshots as JSON strings, 100 at most. The camera is not part of it.
- Take a snapshot before every change: drop, add, delete, rename, resize, body edit, restore, import.
- `push(board, tag?)`: when `tag` matches the previous push and that push was under 1500ms ago, skip it. Typing in one field then becomes one undo step.
- Ctrl+Z undoes. Ctrl+Shift+Z and Ctrl+Y redo. Leave these keys alone while the focus is in a text field, so normal text undo still works.
- Undo and Redo buttons sit in the sidebar header. They are disabled when there is nothing to undo or redo.
- Undo and redo apply through `view.load`.

### B3. Recycle bin

- Delete moves the item into `trash` with the time. Deleting a bucket keeps the current rule: its children move up to its parent, and only the bucket frame goes to the bin.
- After a delete, show a small message for 6 seconds: `Deleted "<title>".` with an Undo button.
- The sidebar gets a "Recycle bin (n)" row under the tree. It opens a bin view: each entry shows the title, where it used to live, and a Restore button.
- Restore puts the item back at its old position, in its old parent if that bucket still exists, otherwise at the top level. A restored bucket then runs `adoptInto`. Then `settle` with the restored item as the anchor.
- "Empty bin" deletes for good. It asks first, inline in the sidebar: "Empty the bin? This cannot be undone." with Empty and Cancel.
- Empty state: "The bin is empty. Deleted notes and buckets show up here."

### B4. Export and import

A "Board" row at the foot of the sidebar with three buttons:

- **Export board:** downloads `trent-notes-board.json`.
- **Import board:** picks a JSON file, runs `validateBoard`, and asks first: "Replace the current board? You can undo this." A file that fails validation shows "That file is not a Trent Notes board." and changes nothing.
- **Export Markdown:** downloads `state.md` (B7).

Tell the owner at the stop: until Drive sync exists, the phone and the PC each keep their own board. Export and import is the way to move one across. The phone's copy is also tied to the PC's network address, so if that address changes, the phone will show an empty board.

**Stop 2 is here.**

### B5. Note editor in the sidebar

The sidebar has three views: tree, note, bin. Opening a note switches to the note view.

- **Ways to open a note:** double click or double tap the note on the canvas (this replaces rename-in-place for notes; bucket titles still rename in place), "Open" in the menu, and a small open button at the right end of each note row in the tree.
- On the phone, opening a note opens the drawer.
- **Layout, top to bottom:** a "Back to list" button, the title field with a visible label, a read-only path line (for example `To-Do > Wednesday > In-Progress`), a "Checkbox" toggle button, the lines, and an "Add line" button.
- Each line is a text field. A checkbox line has a real checkbox in front of it.
- Editing the title updates the bubble and the tree as you type.
- If the open note is deleted or undone away, return to the tree view.

### B6. Lines and checkboxes (`src/board/lines.ts`, pure)

- **Enter** inserts a new line below and moves the focus there. The new line is a checkbox line if the current one is. This is how one checkbox follows another.
- **Backspace** in an empty line removes it and moves the focus to the end of the line above. The last remaining line is cleared, not removed.
- The **Checkbox** button turns the focused line's checkbox on or off.
- Typing `[] ` or `- [ ] ` at the start of a line turns it into a checkbox line and removes those characters.
- Ticking a checkbox sets `done`. A done line shows struck through and dimmed. Unticking reverses it.
- A note with checkbox lines shows a dim count such as `2/5` at the right of its bubble. `noteWidth` must allow for it.

### B7. Markdown state file (`src/board/markdown.ts`, pure)

One-way. The app writes it and never reads it. Buckets become flat sections with their full path in the heading, so depth has no limit and nothing is ambiguous. Order matches the tree: buckets first, then by name.

```md
# Trent Notes

## Top level
- Loose note

## To-Do

## To-Do > Wednesday

## To-Do > Wednesday > In-Progress
- Fix the capture rig
  - [x] ~~Order the cable~~
  - [ ] Test the deck
  - A plain line of text
```

Rules: every bucket gets a heading, even when empty. A note is a top-level bullet with its title. Its lines are indented bullets. A ticked line is `- [x] ~~text~~`. An unticked checkbox line is `- [ ] text`. Empty lines are left out. The bin is not exported.

**Stop 3 is here.**

### Tests to add

- `storage`: a valid board passes. Bad shapes return null. A dangling parent and a parent loop are repaired to `null`. A JSON round trip is unchanged.
- `history`: undo and redo restore exact snapshots. Matching tags inside 1500ms collapse to one step. The stack stops at 100. A new change clears redo.
- `trash`: delete moves an item to the bin. Deleting a bucket lifts its children. Restore returns an item to its parent, or to the top level when the parent is gone.
- `lines`: Enter carries the checkbox setting to the new line. Backspace removes an empty line but never the last one. Both typed prefixes convert a line. Toggling `done` works.
- `markdown`: the example above is produced from a matching board. Empty buckets appear. The bin does not.

### Part B is done when

Checked in a browser at both sizes:

1. Reload keeps the board, the camera and the sidebar state.
2. Undo and redo work for move, add, delete, rename, resize and text edits, by keyboard and by button.
3. Delete shows the Undo message. The bin lists the item. Restore and Empty bin both work.
4. Export board then Import board gives back the same board. A wrong file is refused with a message.
5. A note opens in the sidebar. Enter makes the next checkbox. Ticking strikes the line through. The bubble shows the count.
6. Export Markdown matches the format above.
7. Milestone 1 feel is unchanged. No console errors. `test`, `check` and `build` pass.

---

## Not in this plan. Do not build.

Google Drive sync, PWA install, arrows and flows, notifications and alarms, anything for LLM tools, multi-select, colour themes, a redesign of the "Add to" picker.

## After this plan (context only)

- **Milestone 4:** Google Drive sync, PWA install, and `state.md` written to the Drive folder automatically.
- **Milestone 5:** arrows between buckets, automatic flows for finished notes, notifications.
- **Later:** LLM tools read `state.md` and edit the saved board file to move, add and tick items. `parent` stays the truth and the board stays plain JSON for that reason.
