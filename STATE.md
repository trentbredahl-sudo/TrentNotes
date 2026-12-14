# STATE

## Now
The app is live at `https://trentbredahl-sudo.github.io/TrentNotes/` and syncing on the owner's phone. Added on 2026-12-13: several boards and tappable pad checkboxes (below). A "Projects" board (one bucket per GeneralProjects repo, Features and Bugs inside) was written straight into the data repo; the owner checks it on the phone.

## Next
- Owner: open the app on the phone, check the Projects board arrives and switching boards works; later connect the PC.
- Not verified: real GitHub with several boards, and phone touch on the checkboxes.

## Sort, reorder, flow, grid size (done, checked in browser on 2026-12-14)
- `src/board/arrange.ts` (pure, tested): Sort gives a bucket's cards one size in an even grid that fills it, in reading order. Reorder sorts, then shows the slots (`.slot` inside the bucket); a dragged card lands in the nearest slot, swapping or filling an empty one. Done, Escape or a tap on the empty canvas ends it.
- Flow: buckets have a knot on their right edge; dragging it to another bucket makes a `Link` with `flow: true`, drawn as a bowed arrow. A card with `flow: true` (Format panel, Flow card) shows a Next tab while its bucket has an arrow out; Next moves it into the bucket the first arrow points to. Arrows can loop back.
- Text size goes down to 1 (`MIN_SIZE` in `face.ts`). Grid size (Small 7, Medium 14, Large 28) lives in `src/board/grid.ts`, set from Tools and saved in the UI settings; dots, snapping, pushes and Fit to text follow it.
- Portals have a soft purple inner edge (`--portal-hue`). The motion stretch is anchored on the leading edge, so only the back and sides give.
- Speed: one reduced-motion query instead of one per note per frame; `descendantsOf` and settle index children in one pass (a big bucket's walk went from 12.35 ms to 0.07 ms on the stress board); dots far from movers skip the ripple maths.
- Not verified: the motion on a phone (the browser pane drew no frames while hidden). The stress board never fully settles because its layout is deliberately tangled; real boards settle in about 0.1 ms.

## Bug board fixes (done, verified in browser on 2026-12-14)
- New pads are centred, middle and wrapped. Fit to text (`fitSize` in `face.ts`, tested) measures font size, wrap and checkbox lines.
- Calmer springs, a gentle bubble stretch (smoothed so snaps do not jolt it), less slosh inside a dragged bucket, and dots pushed only by top-level items.
- Lock: `Item.locked`. Tools has Lock/Unlock for the selection and a Lock all switch (saved in the UI settings, not the board). Locked items can't be dragged, resized, nudged with arrows or resized by Same size; they can still be selected, edited, ticked and opened. A dashed ring marks a locked item.
- Not verified: the motion feel on the phone.

## Boards and pad checkboxes (done, verified in browser on 2026-12-13)
- `src/board/boards.ts` (pure, tested): the board list (`BoardMeta`), merge by newest `updated` per board, file names (`board.json` for `main`, `boards/<id>.json` and `.md` for others). Storage keys per board in `storage.ts` (`main` keeps the old keys); `tna.boards` is the list, `tna.boards.open` the open board.
- `src/sync/controller.ts` syncs `boards.json` (merged, never a conflict) and then every board, the open one first; conflicts name the board; backups go to `conflicts/<id>-...`. Old saved sync state is read with `readSaved`.
- `BoardPicker.svelte` at the top of the sidebar: switch, New, Rename, Delete (to the Recycle bin, which lists deleted boards with Restore). Switching clears undo and keeps each board's camera.
- `src/board/checks.ts`: pad lines starting `[ ]` / `[x]` (optionally after `- `) draw a `.pad-check` box (`data-part="check"`); a tap calls `view.toggleCheck` (one undo step). Markdown writes them as `- [ ]`.
- The Projects board was made by a throwaway script from each project's STATE, BugList and FeatureList on 2026-12-13; it is data, not code, and is not kept in this repo.
- Verified: 111 tests, check 0/0, build; in Chrome at 1280x800 and 375x812: create, tick (saved, undo enabled), switch and reload, delete to bin and restore, and against a pretend GitHub: both boards upload with `boards.json`, a board added "from the phone" arrives with its name.

## Plan 5, Chunk B (done, verified in browser on 2026-12-13)
- B1: Rewrote all 59 commits on `main` so author and committer use `255630351+trentbredahl-sudo@users.noreply.github.com` (no file content changed; the old history is kept locally at `refs/original/refs/heads/main` and in the `old-private` remote). Set it as this repo's local `user.email`. Searched the tree and history for emails and token strings: none.
- B2: `base: './'` in `vite.config.ts`; `.github/workflows/pages.yml` tests, builds and deploys `dist` to Pages on push to `main`.
- B3: `public/manifest.webmanifest`, icons drawn by `scripts/make-icons.mjs` (Node built-ins, two bubbles on the dot grid, plus a maskable one), and hand-written `public/sw.js` (page network first, hashed assets cache first, old assets dropped, registered only in production).
- B4: pure `src/board/sync.ts` (`decide`, `isSeedLike`, `hashText`, `encodeText`, `decodeText`, `parseRepo`) with 13 tests.
- B5: `src/sync/github.ts` (contents API with `cache: 'no-store'`, blob fallback over 1 MB, errors sorted into auth, missing, conflict, rate, network) and `src/sync/controller.ts` (push 15s after the last change or every 60s while changing and when hidden; pull on start, on return, when back online and every 60s; waits while busy; clears undo on a pulled board; conflict notice with **Use other copy** and **Keep mine**, backing the losing copy up to `conflicts/` first; refuses public repos). 6 two-device tests in `tests/sync-controller.test.ts`. `SyncPanel.svelte` at the top of the sidebar Settings, which is now titled Settings.

### Verified (Plan 5, Chunk B)
- Automated: `npm test` (101 tests across 19 files), `npm run check` (0 errors, 0 warnings), `npm run build` (JS 563.94 kB, 183.32 kB gzip).
- Built app on `vite preview`: worker installs and caches the page and both assets; with the server stopped (a cache-bypassing probe fails), a reload still opens the full board. First attempt failed because the preview server sends `Vary: Origin`; fixed with `ignoreVary`.
- Sync UI in Chrome at 1280x800 and 375x812 against a pretend GitHub inside the page (no real token): empty Connect shows the owner/name hint; Connect reads the repo then writes `board.json` and `state.md`; a remote-only change arrives on Sync now and clears undo; changes on both sides show the conflict notice; Keep mine writes this board and saves the other to `conflicts/`; an unreachable GitHub shows the Offline message; Forget clears the token and returns to Not set up. 0 console errors.

### Not verified (Plan 5, Chunk B)
- Real GitHub: the token, CORS from the Pages address, and the Pages deploy itself (the owner does these steps).
- Installing on Android and opening with no signal on the real phone.

## Plan 5, Chunk A (done, verified in browser on 2026-12-13)
- Settled choices are recorded at the top of `PLAN-5A.md` ("Choices settled before building").
- A1: Removed the hold-menu header (title and path; the menu keeps `aria-label`). Phone Enter fix: the Portal and Pad buttons are `type="button"` and never disabled (`aria-disabled` plus a guard), and Enter that is not composing (not `isComposing`, not keyCode 229) submits with the last-used kind.
- A2: Added pure `src/board/select.ts` (`itemsInBox`, `topLevelOf`, `primaryOf`, `deepestFirst`, `applyBulkMove`, `applyBulkResize`, `matchSize`) and `tests/select.test.ts` (10 tests).
- A3: `view.ts` keeps a selection set plus a primary (`getSelectedIds`, `setSelection`, `toggleSelected`; `getSelected` still returns the primary). With 2 or more selected, `.board.multi` hides knots and every handle except the primary's. Double tap then drag on empty canvas or a bucket body draws a `.marquee` box that selects items fully inside; double tap without moving still opens the new note prompt. Shift+click adds or removes. Delete and the menu's Delete trash the whole selection deepest first as one undo step ("Deleted N items.").
- A4: Dragging or arrow-moving any selected item moves the top-level selected items together (snap uses the held item's box, one undo step). The primary's handle resizes the group by the same change from each start size. **Same size** shows in `.tools` (and the phone's bottom row) with 2 or more notes selected. Format applies to every selected note (`setFaceMany`, says "Changes apply to N selected notes", hides Fit to text). Menu colour and See-through apply to the whole selection (`setTintMany`).
- A5: In the pad editor, dragging selected text onto the canvas (PC) makes a new pad at the drop point; a **New pad from selection** button shows under the editor while text is selected (all screen sizes). Both close the editor and change the source plus add the pad as one undo step (`view.splitPad`), joining the leftover text with one space.
- Also fixed: focus from a pointer press no longer selects (it broke Shift+click); the phone note field minimum is now 72px so Pad no longer slides under the Add to picker at 375px.

### Verified (Plan 5, Chunk A)
- Automated: `npm test` (82 tests across 17 files), `npm run check` (0 errors, 0 warnings), and `npm run build` pass (JS 550.42 kB, 178.53 kB gzip).
- Chrome 1280x800 and 375x812 (0 console errors):
  - Phone Enter: Pad click, Enter, and a keyCode 229 keydown followed by form submit all create a pad.
  - Marquee selects 3 notes (top-left is primary); group drag moves all 3; Same size matches the primary; Undo restores sizes; group resize grows both selected notes by the same amount and neighbours settle.
  - Shift+click two notes, Delete: "Deleted 2 items.", trash 2; one Ctrl+Z restores both.
  - Right-click menu on a 2-item selection: Sage colour lands on both. Format shows "Format 2 notes" and Square applies to both.
  - Pad text: real mouse drag of a selected word onto the canvas makes a new pad there and removes the word once; the button works at both sizes; one Undo restores the single original pad.

### Not verified (Plan 5, Chunk A)
- Real Android phone: double tap then drag with a finger (no browser zoom), hold menu on a selection, the button while the soft keyboard is up, and soft keyboard Enter in the top bar (Gboard and others).
- Note: the browser pane pauses animation while hidden, so springs only settle when it is on screen. This is not an app bug.

## Plan 4, Chunk B (done, verified in browser on 2026-12-13)
- B1: Added `Tint` type and optional `color` and `clear` fields on `Item` in `src/board/types.ts`, added pure `src/board/tints.ts`, validated both fields in `src/board/storage.ts`, and added round-trip validation tests in `tests/storage.test.ts`.
- B2: Added 8 muted tint pairs (fill and ring) and see-through fill rules (55% notes, 35% buckets) in `src/styles.css` (all fills exceed 7:1 contrast against `--text`), added `applyTint` and `setTint` in `src/board/view.ts`, and added 10px tint dots on coloured rows in `Sidebar.svelte`.
- B3: Added a 3x3 radio colour swatch grid (Default + 8 tints) and **See-through** checkbox to `Menu.svelte` with live apply, coalesced `'tint-' + id` undo, native radio arrow navigation, and scrollable overflow on small screens.
- B4: Added `view.reveal(id, insets)` to slide open portals into view beside the desktop notepad, shifted `.tools`, `Format.svelte`, and `.notice` left by `--right-inset` with 180ms transition (disabled under reduced motion), and added **Undo** and **Redo** buttons to the canvas tools.
- B5: Folded phone canvas tools into **Undo** and **Tools** popover (staying open on Snap, closing on other choices/outside tap/Escape), kept the phone sidebar closed on load without overwriting the desktop preference, and widened the phone top-bar note input to 130px at 375px wide (61px tall, single row, `enterkeyhint="done"`).
- B6: Added double-tap on empty canvas or bucket body to open `view.promptNewNote` (portal or pad following last-used mode, snapped, parented to deepest bucket, Escape leaves nothing and adds no undo step), added `reveal` when adding notes from the top bar, and made Escape clear canvas selection when nothing else is open.
- B7: Made holding any tree row open the menu, updated the tree hint text, added pure `duplicateTree` in `src/board/model.ts` with unit tests plus **Duplicate** in `Menu.svelte` and `view.ts`, and added the verified **Keyboard shortcuts** section to `Settings.svelte`.
- Stop 2: Added tints and see-through fills to a share of notes and buckets in `src/board/stress.ts` (84 tinted, 42 see-through).

### Verified (Plan 4, Chunk B)
- Automated: `npm test` (72 tests across 16 files), `npm run check` (0 errors, 0 warnings), and `npm run build` all pass.
- Chrome 1280x800 and 375x812 (0 console errors across all checks):
  - Hold/right-click menu shows 9 radio swatches, See-through checkbox, and Duplicate; picking multiple colours and See-through applies live while keeping the menu open, shows tree dots, reverts in one canvas Undo step, restores with Redo, and persists across reload.
  - Duplicating a tinted note via menu creates a tinted copy; `duplicateTree` subtree deep-copy verified by unit tests.
  - Double-tap empty canvas opens note prompt, Escape leaves nothing behind, typing + Enter creates a note; Escape clears canvas selection.
  - Desktop notepad shifts `.tools` clear to the left (`toolsRight: 708` vs `notepadLeft: 720`); tree hint and 9 keyboard shortcuts verified in Settings.
  - Phone 375x812: sidebar starts closed (even after opening and reloading), canvas shows Undo and Tools buttons, Tools popover stays open on Snap and closes on Fit all, top bar is 61px tall with note input 130px wide and zero horizontal overflow.
  - `?stress=1` at 375x812 with 84 tinted and 42 see-through items: 10.29ms average drag frame time across 170 frames.

### Not verified (Plan 4, Chunk B)
- Real Android phone touch feel (double-tap empty canvas without browser zoom, 500ms finger hold on bubbles and tree rows, soft keyboard Enter submission in top bar).

## Plan 4, Chunk A (done, verified in browser on 2026-12-13)
- A1: Installed TipTap 3 (`3.35.2`): `@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit`, and `@tiptap/extension-list` (`TaskList` and `TaskItem` come from `@tiptap/extension-list`). Built JS grew from 141.96 kB (48.82 kB gzip) to 534.43 kB (173.68 kB gzip), a +392.47 kB (+124.86 kB gzip) change.
- A2: Added pure `src/board/pmdoc.ts` (`blocksToPM`, `pmToBlocks`) and 6 unit tests in `tests/pmdoc.test.ts` covering round-trips for every block type, separated bullet runs, nested list flattening, multi-paragraph list items, unknown nodes, and empty docs.
- A3 & A4: Built `src/notepad/editor.ts`, `src/notepad/nodes.ts`, `src/notepad/mountNode.svelte.ts`, `src/notepad/DropdownBlock.svelte`, and `src/notepad/TableBlock.svelte`. Replaced the per-line `<textarea>` loop in `src/Notepad.svelte` with one continuous TipTap page (headings 1 to 3, bullets, checkboxes without Tab-indent trapping, multi-line paste via `parseLine`, left accent focus bar, placeholder, selectable dropdown and table atom nodes with Arrow/Enter navigation and Remove button, and external doc/list sync). Removed unused per-line editing helpers from `src/board/doc.ts` and `tests/doc.test.ts`.
- A5: Extracted `src/Settings.svelte` from `src/Sidebar.svelte` and added a **Settings** / **Done** button in the notepad header that opens Settings over the editor, closes on Done or Escape, and refreshes dropdowns and tables immediately.
- A6: Audited `Notepad.svelte` styles (0 unused selector warnings) and measured `?stress=1` portal open-to-drawn times: 29.1ms, 30.2ms, 22.9ms across three consecutive portals.

### Verified (Plan 4, Chunk A)
- Automated: `npm test` (70 tests across 16 files), `npm run check` (0 errors, 0 warnings), and `npm run build` all pass.
- Chrome 1280x800 and 375x812 (0 console errors across all checks):
  - Typing paragraphs, `# ` headings, `[] ` checklists, Enter to add/leave list, ticking checkboxes, selecting across multiple lines, 5-line paste with markers, Ctrl+Z undo inside the page, reload persistence, and untouched canvas bubble size/text.
  - Inserting Dropdown and Table atom nodes, typing in cells, Enter adding a row on the last row, trailing paragraph below last atom, ArrowUp selecting the table node and Enter focusing cell 0-0, Remove button + app Undo restoring the dropdown, and 4-column table scrolling inside `.table-scroll` (833px inside 321px) at 375x812 with zero page horizontal overflow and all buttons >= 44px.
  - Opening Settings from the notepad header at both 1280x800 and 375x812, adding a list and two options, pressing Done, inserting a dropdown using the new list, renaming an option, closing Settings with Escape so the dropdown immediately shows the renamed option, and pressing Escape again to close the notepad and return focus to the bubble.
  - `?stress=1` opening 3 portals sequentially: 29.1ms, 30.2ms, 22.9ms.

### Not verified (Plan 4, Chunk A)
- Real Android phone keyboard behaviour (soft keyboard staying up on toolbar taps, long-press selection/copy across lines, touch ergonomics in tables and Settings overlay).

## Plan 3, Chunk C (done, verified in browser on 2026-12-13)
- C1: Added pure `src/board/doc.ts` and `tests/doc.test.ts` covering block creation, `ensureDoc`, `isEmptyDoc`, typing markers (`# `, `## `, `### `, `- `, `* `, `[] `, `- [ ] `, `- [x] `), Enter splitting, Backspace start rules, multi-line paste, and table row/column/cell operations with 1-row and 1-column lower limits.
- C2: Added pure `src/board/lists.ts` and `tests/lists.test.ts`, upgraded `Board` to version 3 with `Item.doc` and `Board.lists` (starter `Status` list when missing), migrated v1 and v2 `body` lines (including trash) to blocks in `validateBoard`, and replaced `view.setBody` with `view.setDoc` without touching canvas bubbles.
- C3: Created `src/Notepad.svelte` (right slide-in `min(560px, 50vw)` on PC, full-screen on phone closing the sidebar drawer, 180ms slide-in respecting reduced motion), removed the old note editor from `Sidebar.svelte`, recycled `src/board/lines.ts` and `tests/lines.test.ts`, added `.notepad` to `isUiTarget`, and added `right` inset to `view.flyTo`.
- C4: Built the block editor in `Notepad.svelte` with pinned formatting toolbar (`preventDefault` on `pointerdown` to keep the phone keyboard up), auto-growing single-line `<textarea>` blocks, heading/bullet/checkbox styles, typing shortcuts, Enter/Backspace/Arrow navigation, and multi-line paste.
- C5: Added **Settings** view in `Sidebar.svelte` next to Recycle bin for managing dropdown lists (add/rename/delete lists with inline confirm, add/rename-on-blur/remove options, empty state, and undoable view methods).
- C6: Added **Dropdown** and **Table** toolbar buttons and block UIs in `Notepad.svelte`: dropdown rows with label, value `<select>`, and list picker; horizontally scrollable real `<table>` blocks with editable headers, text or dropdown columns, Enter row advance, and row/column/type/remove controls.
- C7: Rewrote `src/board/markdown.ts` so each bucket lists simple notes first as bullets and detailed portals/multi-line pads as `###` sections with headings, bullets, checklists, dropdowns, pipe-escaped tables, clean blank lines, and the `## Links` section last.

### Verified (Chunk C)
- Automated: `npm test` (68 tests across 15 files), `npm run check` (0 errors, 0 warnings), and `npm run build` all pass.
- Chrome 1280x800 and 375x812 (0 console errors across all checks):
  - Opening portals from tree, double-click, and menu; right slide-in on desktop (560px) and full-screen with Back button on phone; Escape closes and restores focus to the bubble.
  - Typing `# ` heading, `[] ` checklist, ticking checkboxes, Enter split, Backspace join, 5-line paste with markers, reload persistence, and untouched canvas bubble dimensions.
  - Settings view: adding/renaming/deleting lists with inline confirm, adding/renaming/removing options, Undo restoring deleted lists, empty state, all buttons >= 44px on phone with no overflow.
  - Dropdown blocks and 4-column tables: picking dropdown values, converting a column to a dropdown column, Enter adding a row, reload persistence, and 4-column table scrolling sideways inside `.table-scroll` (833px inside 329px) at 375x812 with zero page horizontal overflow.
  - End-to-end v1 board checklist migration into Notepad blocks and Settings option rename (`To do` -> `Next up`) updating an open Notepad's dropdown immediately.

### Not verified (Chunk C)
- Real Android phone keyboard behaviour (toolbar `pointerdown` keeping soft keyboard open, scrolling long notepads above the soft keyboard).
- Live browser download of `state.md` (all block types, tables, pipe escaping, and ordering verified by unit tests in `tests/markdown.test.ts`).

## Plan 3, Chunk B & Chunk A polish (done, verified in browser on 2026-12-13)
- Chunk A polish: changed Round to be the default 8px rounded-corner rectangle and Square to hard 0px corners (`face.ts`, `view.ts`, `styles.css`, `Format.svelte`), and added a subtle top-to-bottom gradient on `.bucket-title` (`--bucket-grab`) to mark the draggable grab area.
- B1: Added `labelOf` in `src/board/model.ts` (used in tree rows, filter, trash, delete toast, menu title, and Markdown). Replaced top bar Add button with **Portal** and **Pad** submit buttons (last-used kind saved in `tna.ui` and used by Enter, one 61px row at 375px wide). Styled portals with a double inset hair ring, added `view.startEdit` multi-line `<textarea>` pad editor (16px font, Enter newline, Ctrl+Enter/blur save, Escape cancel), guarded pads against single-line rename everywhere, and added **Edit text**, **Make pad**, and **Make portal** in `Menu.svelte`.
- B2: Added pure `src/board/links.ts` and `src/board/strings.ts` with unit tests, wired `pruneLinks` into `emptyTrash`, and drew spring-driven sagging strings (stiffness 90, damping 9, `--string` colour) on the overlay canvas with zero idle redraws.
- B3: Added constant-size top `.knot` on selected notes, live string dragging with growing reception dots (3px to 9px within 160/zoom) and target snapping (28/zoom), tap-to-select strings with the **Remove string** button, Delete key removal, and full undo/restore support.
- B4: Updated `src/board/markdown.ts` to export multi-line pads as indented plain lines and append a sorted `## Links` section with bucket paths. Updated `src/board/stress.ts` so a third of the 300 notes are pads and added 60 links between neighbouring notes.

### Verified (Chunk B)
- Automated: `npm test` (61 tests across 14 files), `npm run check` (0 errors, 0 warnings), and `npm run build` all pass.
- Chrome 1280x800 and 375x812 (0 console errors across all checks):
  - Round (8px) vs Square (0px) corners and bucket title top gradient verified visually.
  - Adding Portals and Pads from the top bar, Enter using last-used kind, single 61px row on 375x812 with 44px+ buttons.
  - Double-ring portal look, double-click multi-line pad `<textarea>` editing, tree label using first line with no Open button on pads, Make portal/Make pad flipping with Ctrl+Z undo.
  - Dragging from top knot to empty canvas (no link), dragging to another note with live string and growing reception dot, tapping string to show **Remove string** (44px tall), removing and undoing, and deleting a linked note hiding its string until Undo restores both.
  - `?stress=1` (300 notes, 100 pads, 60 links) dragging linked note `sn0`: 15.45ms average frame time across 88 frames at 1280x800, and 15.46ms average across 86 frames at 375x812.

### Not verified (Chunk B)
- Real touch/finger feel on Android phone for dragging from the knot, tapping strings, and opening the on-screen keyboard in the pad editor.
- Live browser file download of `state.md` (format verified by unit tests in `tests/markdown.test.ts`).

## Plan 3, Chunk A (done, verified in browser on 2026-12-13)
- A0: Removed four duplicate notice/delete-toast blocks in `src/App.svelte`, keeping only the direct child of `.shell`.
- A1: Upgraded `Board` to version 2 (`types.ts`, `storage.ts`, `seed.ts`, `stress.ts`, `view.ts`) with `Face`, `Link`, and optional note `mode`, `face`, and `sized`. `validateBoard` upgrades v1 boards, sanitizes face fields, clamps font size to 10..48, and drops invalid, self, or duplicate links.
- A2: Aligned spacing, bucket header (28), minimum bucket size (126x84), `KEY_STEP` (14), new note height (42), and `noteWidth` (rounded up to multiples of 14 in 70..280) to the 14-unit grid without altering saved boards.
- A3: Added pure `src/board/face.ts`, new note face DOM (`div.face > span.face-text`), round bubble shape with inscribed `14.6%` text inset, alignment/size/wrap styles, `view.setFace`, and `view.fitToText`. Removed the checkbox count badge from bubbles.
- A4: Enabled note resizing down to 56x28 (`sized: true`), constant 36-screen-pixel handles (`min(calc(var(--hair) * 36), 50%)`) on notes and buckets, selected note `z-index: 600`, and **Fit to text** in `Menu.svelte` for sized notes.
- A5: Added pure `src/board/snap.ts` and `src/board/overlay.ts`, wired grid and neighbour snapping into drag, resize, bucket draw, arrow keys, and new notes, with 180ms reveal/fade local grid and 1px guide lines, Alt bypass, and persisted **Snap** toggle in `.tools`.
- A6: Added `src/Format.svelte` floating panel (Shape, Align, Vertical, Size, Wrap text, Fit to text, Close) opened from `.tools` or `Menu.svelte`, coalescing quick changes into one undo step.
- Stop 1: Added round and resized notes to `src/board/stress.ts` and updated `AGENTS.md`.

### Verified (Chunk A)
- Automated: `npm test` (52 tests across 12 files), `npm run check` (0 errors, 0 warnings), and `npm run build` all pass.
- Chrome 1280x800 and 375x812 (0 console errors across all checks):
  - Single `.notice` toast on delete and undo.
  - v1 board upgrade keeping old 36-tall notes, 28px bucket headers, and 42-tall / 14-multiple new notes.
  - Round oval bubbles with centred text and zero `.note-count` badges.
  - Note and bucket resizing (including 36px screen handle grab at zoom 0.2), neighbour settle, and Fit to text.
  - Alignment guide lines, 14-unit grid snapping, resize snapping, Alt bypass, Snap button toggle and persistence, and 0 idle overlay draws after release (checked with temporary `console.count`).
  - `?stress=1` at 375x812 drag frame time: 12.81ms average across 89 frames.
  - Format panel controls live-update, Ctrl+Z undo, switching between notes, closing on bucket select or Escape, and all 14 controls >= 44px tall with no clipping at 375x812.

### Not verified (Chunk A)
- Real touch/finger feel on Android phone (handle grab on touch, Format panel touch ergonomics, pinch/drag transitions).
- OS-level `prefers-reduced-motion: reduce` setting in a live browser.

## Part B, steps 5 to 7 & Rendering fix (done, verified in browser on 2026-12-13)
- Rendering fix (`FIX-rendering.md`): removed `will-change: transform` from notes and buckets, replaced borders with zoom-scaled `--hair` inset box-shadows, cached dot color, woke only dragged item and descendants, and added `?stress=1` mode (300 notes, 30 buckets, 4 deep, saving off).
- B5 & B6: added pure `lines.ts`, note editor view in `Sidebar.svelte` (Back to list, live title, path, Checkbox toggle, lines with Enter/Backspace/prefix conversion, Add line), Open button on note tree rows and in `Menu.svelte`, double-tap on canvas notes opens editor, and `done/total` checkbox count badge on note bubbles.
- Verified in Chrome at 1280x800 and 375x812 with 0 console errors; `test` (41 pass), `check` (0 errors/warnings), and `build` all pass.

## Part B, steps 1 to 4 (done, verified in browser on 2026-12-13)
- Added a compact "Add" submit button beside the New note input in the top bar (still 61px tall on one row at 375x812).
- B1: Extended `Board` with `version: 1`, `trash`, and optional `body` lines; added pure `validateBoard` and debounced + `pagehide` localStorage saving (`tna.board.v1`, `tna.camera`), corrupt backup handling, and `view.load`.
- B2: Added pure undo/redo history stack (`history.ts`, 100-step cap, 1500ms coalescing), Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y shortcuts, and Undo/Redo buttons in the sidebar header.
- B3: Added recycle bin (`trash.ts`) with 6-second Deleted toast + Undo button, Recycle bin view in sidebar with Restore, inline Empty bin confirmation, and empty state.
- B4 (+ B7 exporter): Added Board footer in sidebar with Export board (`trent-notes-board.json`), validated Import board with confirmation, and Export Markdown (`state.md` via `markdown.ts`).
- Verified in Chrome at 1280x800 and 375x812 with 0 console errors; `test` (37 pass), `check` (0 errors/warnings), and `build` all pass.

## Part A (done, verified in browser on 2026-12-13)
- Isolated board styles under `.board` with `isolation: isolate`, renamed tree bucket rows to `is-bucket`, and moved shell, sidebar, and menu styles into scoped Svelte `<style>` blocks.
- Replaced `Details.svelte` and the phone bottom sheet with a single collapsible left `Sidebar.svelte` (docked 300px on desktop, slide-in drawer with dim backdrop on phone, persisted in `localStorage` under `tna.ui`, buckets expanded by default).
- Simplified the top bar to one row (sidebar toggle, New note, Add to picker; 61px tall at 375x812, leaving 751px for the canvas) and moved Draw bucket and Fit all to a bottom-right floating tool cluster.
- Removed the selected-item bottom strip and replaced it with `Menu.svelte` (opened by right-click on canvas or tree, 500ms touch/pen hold, or Menu/Shift+F10).
- Guarded canvas keyboard shortcuts against all form controls and UI chrome, read board computed font for `noteWidth`, and updated `flyTo` paddings.
- Verified in Chrome at 1280x800 and 375x812 with 0 console errors; `test` (28 pass), `check`, and `build` all pass.

## Milestone 2 (code written, first seen in a browser on 2026-12-13)
- "Add to" picker in the top bar: new notes go into the chosen bucket (placed under its children, bucket grows). It follows the selection.
- Details panel ("Details" button): left sidebar on desktop, bottom sheet on phone. Canvas is the root, buckets are folders (listed first), notes are files. Chevrons expand and collapse. Filter field. A- and A+ buttons change text size.
- Tap selects. Double click or double tap zooms the camera to the item (spring). Hold 0.5s renames in place. There is no double click zoom on the canvas itself.
- Tests: 28 pass (added tree ordering, filter, ancestors, picker labels). Not verified in a browser.

## Before: Milestone 1
Milestone 1 was finished and accepted by the owner.

## What works
- Pan, wheel zoom, pinch zoom centred on cursor or fingers. Dot grid moves with the canvas.
- Top field adds a note at the view centre. Notes lag, stretch gently and settle with no bounce (springs 170/25 resting, 420/41 held, 380/39 for things inside a held bucket).
- Draw bucket, move by title strip, corner resize, rename, delete, select, arrow keys.
- Nesting by centre point, drop highlight, depth shading, path strip, moving a bucket carries its contents.
- Settle: buckets grow to fit, overlaps push apart with the same spring. The pushed item lands on whole grid squares (14); locked items are never pushed.
- Dot ripple (at most 4px, only from items on the bare canvas, fresh each frame), "Fit all" with a camera spring (120/16), reduced motion snaps everything and disables squash and ripple.
- A still screen does no DOM writes or canvas drawing (the frame loop returns early).

## Verified
- Automated: 23 unit tests, `check` and `build` all pass.
- By the owner by hand on PC and phone: chunk 1 (feel) and chunk 2 (buckets, nesting, settle) both "work perfectly".

## Not verified
- Ripple, Fit all and reduced motion: not yet tried by the owner. The agent had no browser, so none of it was clicked through by the agent. Verified by reading code and unit tests only.
- Phone-width layout of the top bar with the extra buttons.
- Console errors were not read by the agent.

## Visual choices (one line each)
- Dark neutral palette, all in CSS variables: quiet canvas tool, owner has not picked colours (draft).
- One accent (light blue): only for selection, drop target, draw mode, focus. Keeps the accent meaningful.
- Dot grid and spring motion are the identity. No gradients, glow or icons.
- Only the dragged item has a shadow: it marks real lift.
- Deeper buckets are slightly lighter so layers read at a glance.
- Buttons are real elements, 44px tall, with visible focus rings.

## Open
- GitHub: `origin` is the public https://github.com/trentbredahl-sudo/TrentNotes (plain git push works; `gh` not signed in). `old-private` is the old private TrentNotesApp repo, which still has the pre-rewrite history with the personal email. Never push to it and never make it public.
- Palette is a draft, awaiting the owner's choice.
