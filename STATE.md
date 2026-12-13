# STATE

## Now
`PLAN-2.md` (Part A, Part B steps 1 to 7, plus the mobile rendering fix from `FIX-rendering.md`) is complete and verified in Chrome at 1280x800 and 375x812. Stopping at Stop 3 for the owner to try it.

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
- Top field adds a note at the view centre. Notes lag, stretch and settle (springs 220/22 resting, 600/40 held).
- Draw bucket, move by title strip, corner resize, rename, delete, select, arrow keys.
- Nesting by centre point, drop highlight, depth shading, path strip, moving a bucket carries its contents.
- Settle: buckets grow to fit, overlaps push apart with the same spring.
- Dot ripple (at most 3px, fresh each frame), "Fit all" with a camera spring (120/16), reduced motion snaps everything and disables squash and ripple.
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
- GitHub: `origin` is https://github.com/trentbredahl-sudo/TrentNotesApp (plain git push works; `gh` not signed in).
- Palette is a draft, awaiting the owner's choice.
