# Plan 4, chunk B: colours and quality of life

Read `PLAN-4.md` first. It holds the rules and the data change. Chunk A must be done and committed. This chunk ends at Stop 2.

**What the owner gets:** every bubble and bucket can be coloured and made see-through from the hold menu. The notepad and the canvas stop getting in each other's way. The phone layout has more room. Notes can be made by double tapping the canvas. A handful of small fixes.

## Where things are today
- `src/Menu.svelte` is the hold and right-click menu: a title, a path, then a column of `role="menuitem"` buttons. Arrow keys move between them.
- `src/App.svelte` holds the top bar, the tool cluster (`.tools`: Format, Snap, Draw bucket, Fit all, stacked bottom right), the toast, the menu, the Format panel and the notepad. UI prefs are saved in `tna.ui` by `loadUi` and the save at about line 106.
- Note fill is `--note`, ring `--note-border`. Bucket fill is `hsl(215 9% calc(11% + var(--depth) * 2.4%))` in `src/styles.css`.
- `view.ts` has `flyTo(box, insets)`, `zoomTo`, `fitAll`, `addNote`, `startRename`, `startEdit`.
- `input.ts` treats a press that ends without moving as a tap. It already detects a double tap on a note or bucket title.

---

## B1. Colour data
In `src/board/types.ts` add `Tint` and the two optional `Item` fields from `PLAN-4.md`.

In `src/board/storage.ts`, `validateItem`:
- Keep `color` only when it is one of the eight `Tint` names. Otherwise drop it.
- Keep `clear` only when it is `true`.
- Both are allowed on notes and buckets.
- Never reject a board because of these fields.

New pure module `src/board/tints.ts`:

```ts
export const TINTS: { key: Tint; name: string }[] = [
  { key: 'slate', name: 'Slate' }, { key: 'sage', name: 'Sage' },
  { key: 'moss', name: 'Moss' },   { key: 'sand', name: 'Sand' },
  { key: 'clay', name: 'Clay' },   { key: 'rose', name: 'Rose' },
  { key: 'plum', name: 'Plum' },   { key: 'dusk', name: 'Dusk' },
];
export function isTint(v: unknown): v is Tint
```

Duplicating, restoring from the bin, and undo must keep both fields. Check that `trash.ts` and the JSON copies already do.

**Tests:** valid colours kept, an unknown colour dropped, `clear: false` and `clear: 'yes'` dropped, round trip keeps both.

---

## B2. Colour drawing
Add to `:root` in `src/styles.css`, one pair per tint, fill then ring. These are a draft, chosen to stay muted on the dark canvas and keep the text readable:

```css
--tint-slate: #3b4252;  --tint-slate-ring: #56607a;
--tint-sage:  #3d4a40;  --tint-sage-ring:  #586b5b;
--tint-moss:  #454a36;  --tint-moss-ring:  #646b4c;
--tint-sand:  #4d4536;  --tint-sand-ring:  #6e634c;
--tint-clay:  #4f3d36;  --tint-clay-ring:  #72574c;
--tint-rose:  #4d3a40;  --tint-rose-ring:  #6f535c;
--tint-plum:  #433a4d;  --tint-plum-ring:  #5f536f;
--tint-dusk:  #34454d;  --tint-dusk-ring:  #4a636f;
```

In `view.ts`, a new `applyTint(item, d)` sets `data-tint` (or removes it) and toggles the class `clear` on the element. Call it in `makeEl`, `load`, and whenever colour changes.

CSS, under `.board`:
- Each `[data-tint="x"]` sets two local variables, `--fill` and `--ring`, from its pair.
- Notes: `background: var(--fill, var(--note))` and the hair ring uses `var(--ring, var(--note-border))`. Keep the portal double ring, the selected ring and the held shadow working with the new variables.
- Buckets: the fill becomes `color-mix(in srgb, var(--fill) 55%, <today's depth colour>)` when tinted, so nested buckets still get lighter with depth. The ring uses `--ring`.
- `.clear` notes: the fill is mixed with `transparent` at 55% (`color-mix(in srgb, <fill> 55%, transparent)`). `.clear` buckets: 35%. Text, rings and the bucket title strip stay solid.
- Check the text on every tint at both sizes. If any pair fails 4.5:1 contrast with `--text`, darken that fill and say which.

In the tree (`Sidebar.svelte`), a coloured row gets a small 10px round dot of its fill colour before the label. It is decoration only (`aria-hidden`).

The Markdown export does not change.

---

## B3. Colours in the hold menu
New view method `setTint(id, color: Tint | null, clear: boolean, tag?)`: calls `beforeChange(tag)`, sets or removes `color` and `clear`, calls `applyTint`, then `emit()`. No `commit`, since size and place do not change.

In `Menu.svelte`, for every note and every bucket, add a colour section between the title and the first menu item:
- A `<fieldset>` with the legend "Colour" (visually small, like the menu path).
- Nine radio inputs in a 3 by 3 grid: **Default** first, then the eight tints in `TINTS` order. Each is a 44px square showing its fill and ring. Default shows today's note or bucket colour. The checked one shows a 2px `--accent` ring. Each has an `aria-label` with the tint's name. The inputs stay real radios, so arrow keys move between them.
- Under the grid, a checkbox **See-through**.
- Choosing a colour or ticking See-through applies at once and the menu stays open, so the owner can compare. Escape, a tap outside or any menu item closes it as today.
- Both use the tag `'tint-' + id`, so trying several colours in a row is one undo step.
- The menu's arrow-key handling must keep working for the menu items. When focus is inside the colour fieldset, let the radios handle the arrow keys (do not move to menu items).
- Tab moves from the menu items to the colour section and back.
- On the phone the menu must still fit on screen. If it is taller than the screen, it scrolls inside itself. Check it at 375x812 with a bucket and a pad.

**Done when:** at both sizes, holding or right clicking a portal, a pad and a bucket shows the swatches. Each colour applies live, See-through lets the dot grid show through, undo reverts a burst of colour changes in one step, and a reload keeps them.

---

## B4. Notepad and canvas together
1. **Bubble stays in view.** New view method `reveal(id, insets)`. If the item is fully inside the visible board area minus the insets, do nothing. Otherwise spring the camera (same camera spring as `flyTo`) so the item sits in the middle of that area, keeping the current zoom. Only zoom out if the item does not fit, using `fitCamera`. On the PC, opening a portal calls `reveal` with a `right` inset of the notepad's width. On the phone, skip it.
2. **Tools move clear of the panel.** While the notepad is open on the PC, the tool cluster, the Format panel and the toast keep the same gap from the panel's left edge that they normally keep from the screen's right edge. Use a CSS variable set on `.shell`, for example `--right-inset`, equal to the panel's width, and add it to their `right`. Animate with the panel's 180ms slide. No animation with reduced motion.
3. **Undo and Redo on the canvas.** Add **Undo** and **Redo** buttons to the tool cluster, disabled when there is nothing to undo or redo. They call the same `doUndo` and `doRedo` as the sidebar.

**Done when:** at 1280x800, with the sidebar open, opening a portal whose bubble is at the right edge slides the canvas so the bubble is visible beside the panel. The tools sit left of the panel and are all clickable. Undo and Redo work from the tool cluster.

---

## B5. Phone layout (700px wide or less)
1. **Tools fold.** The tool cluster shows two buttons in one row at the bottom right: **Undo** and **Tools**. Tools (with `aria-expanded`) opens a small panel above it with Redo, Format, Snap, Draw bucket and Fit all, the same buttons as on the PC. It closes on a choice (except Snap, which toggles and stays), on a tap outside, or on Escape. On the PC nothing changes except the B4 additions.
2. **Sidebar starts closed.** On the phone the sidebar is always closed when the app loads. Save `open` in `tna.ui` only when the change happens on the PC, so opening the drawer on the phone never makes it open on the next load. The PC keeps remembering its own choice.
3. **More room for typing.** In the top bar on the phone:
   - Hide the visible "New note" and "Add to" label text, keeping them for screen readers.
   - The "Add to" select gets `max-width: 96px` and shows the chosen bucket's name cut with an ellipsis.
   - The Portal and Pad buttons keep a 44px minimum width with less side padding.
   - The note field must be at least 130px wide at 375px. The bar stays one row, at most 64px tall.

**Done when:** at 375x812 the canvas shows two tool buttons, not four. Tools opens and closes correctly. Reloading after opening the drawer starts with it closed. The note field is at least 130px wide, measured in the console.

---

## B6. Faster capture
1. **Double tap empty canvas to make a note.** In `input.ts`, track the last tap on empty canvas (no item, or a bucket's body below its title strip) with its screen position. A second tap within 350ms and 24 screen pixels of the first calls `view.promptNewNote(worldX, worldY)`. Not in draw mode.
   - `promptNewNote` shows a text field at that point, the same style as the rename field. For a pad it is the multi-line field from `startEdit`. Which one follows the last-used kind (`tna.ui` `kind`).
   - Enter (Ctrl+Enter for a pad) with some text creates the note there, centred on the point, snapped when Snap is on, parent set by the point (the deepest bucket under it), then `commit`. One undo step.
   - Escape, or leaving the field empty, creates nothing and adds no undo step.
   - On the phone this must not trigger page zoom. The board already has `touch-action: none`. Check it.
2. **New notes come into view.** After a note is added from the top bar, call `reveal(id, insets())`, so a note added into a bucket that is off screen is shown.
3. **Escape clears the selection** when no menu, panel, field or draw mode is open. Escape in those keeps doing what it does today.

**Done when:** at both sizes, double tapping empty canvas and typing makes a note there, inside a bucket when tapped inside one. Escape on the prompt leaves nothing behind and Undo is not enabled by it. Adding into an off-screen bucket from the top bar slides the camera to it.

---

## B7. Small fixes
1. **Tree hold opens the menu.** In `Sidebar.svelte`, holding a tree row now opens the same menu as holding a bubble (which has Rename), for every kind. Today it starts a rename for portals and buckets and opens the menu for pads. Double click a row still zooms.
2. **Correct hint.** The hint at the foot of the tree reads: "Double click a row to zoom to it. Hold or right click for more."
3. **Duplicate.** Add **Duplicate** to the menu for notes and buckets, after Format. It deep copies the item and everything inside it with new ids, offset by 28 world units right and down, same parent, and keeps title, face, size, `doc`, colour and see-through. Strings are not copied. The copy is selected and `commit` runs so it settles. One undo step.
   - Put the copy logic in a pure function `duplicateTree(board, id, makeId)` in `src/board/model.ts` and test it: ids are all new, parents inside the copy point at the copied buckets, the top copy keeps the original's parent, positions are offset, the original is unchanged.
4. **Shortcuts list.** In `Settings.svelte`, under the lists, add a section "Keyboard shortcuts" with a plain list: Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo, Delete removes the selection, Enter or F2 renames or edits, arrow keys move the selection, Alt while dragging skips snapping, Escape closes or clears, Shift+F10 or the Menu key opens the menu, double click empty canvas makes a note. Check each against the code and leave out any that does not work.

**Done when:** each of the four works at both sizes, and the duplicate tests pass.

---

## Stop 2
- Add colours and see-through to a share of items in `src/board/stress.ts`. Measure the drag frame time on `?stress=1` at 375x812 and write it in `STATE.md`.
- Update `STATE.md`: what was built, what was checked and at which sizes, what was not checked.
- Commit, push, and stop. Tell the owner what to try on the phone:
  1. Hold a bubble and a bucket, try a few colours and See-through.
  2. Double tap empty canvas and type a note.
  3. Open Tools, try Fit all and Snap.
  4. Hold a row in the tree and use Duplicate.
