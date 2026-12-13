# Plan 3, chunk C: the notepad

Read `PLAN-3.md` first. It holds the rules and the data model. Chunks A and B must be done and committed. This chunk ends at Stop 3.

**What the owner gets:** opening a portal shows a notepad in a large panel. The notepad has headings, bullets, checkboxes, dropdowns and simple tables. Dropdown lists are edited in Settings.

This is the largest chunk. Do the steps strictly in order. The pure logic in C1 and C2 is written and tested before any screen is built.

## Where things are after chunk B
- A portal's content is still `body?: Line[]`, edited in the left sidebar by code in `src/Sidebar.svelte` that uses `src/board/lines.ts`.
- `hooks.openNote(id)` fires when a portal is opened. `App.svelte` keeps `openNoteId`.
- The board is version 2.

---

## C1. Blocks: pure logic
New `src/board/doc.ts`. No DOM. Types are in `PLAN-3.md`.

```ts
export function newBlock(type: Block['type'], id: Id, text?: string): Block
export function ensureDoc(doc: Block[] | undefined, makeId: () => Id): Block[]   // never empty: at least one empty text block
export function isEmptyDoc(doc?: Block[]): boolean                               // no block has any content

/** One line of pasted or migrated text to a block. */
export function parseLine(line: string, id: Id): Block
/** While typing in a text block: turns a leading marker into a block type. Returns null if there is no marker. */
export function shortcut(text: string): { type: Block['type']; text: string } | null

export function splitBlock(doc: Block[], index: number, caret: number, makeId: () => Id): { doc: Block[]; focus: number; caret: number }
export function backspaceAtStart(doc: Block[], index: number): { doc: Block[]; focus: number; caret: number } | null
export function setType(doc: Block[], index: number, type: Block['type']): Block[]
export function toggleDone(doc: Block[], index: number): Block[]
export function insertAfter(doc: Block[], index: number, block: Block): Block[]
export function removeBlock(doc: Block[], index: number, makeId: () => Id): Block[]   // never leaves the doc empty
export function pasteText(doc: Block[], index: number, caret: number, text: string, makeId: () => Id): { doc: Block[]; focus: number; caret: number }

// Tables. All return a new block. type TableBlock = Extract<Block, { type: 'table' }>.
export function addRow(t: TableBlock, at: number): TableBlock
export function removeRow(t: TableBlock, row: number): TableBlock       // never below 1 row
export function addCol(t: TableBlock, at: number): TableBlock
export function removeCol(t: TableBlock, col: number): TableBlock       // never below 1 column
export function setCell(t: TableBlock, row: number, col: number, value: string): TableBlock
export function setCol(t: TableBlock, col: number, patch: Partial<Col>): TableBlock
```

Markers, used by both `shortcut` and `parseLine`:

| Typed at the start | Becomes |
|---|---|
| `# ` | h1 |
| `## ` | h2 |
| `### ` | h3 |
| `- ` or `* ` | bullet |
| `[] ` or `- [ ] ` | check, not done |
| `- [x] ` | check, done (`parseLine` only) |

`shortcut` only applies to a block of type `text`.

**Enter** (`splitBlock`), for text, heading, bullet and check blocks:
- Text before the caret stays. Text after the caret moves to a new block below.
- The new block is the same type for bullet and check (a new check is not done). After a heading or text it is text.
- Enter on an empty bullet or check does not add a block. It turns that block into text.
- Focus goes to the new block, caret 0.

**Backspace with the caret at 0 and nothing selected** (`backspaceAtStart`):
- Heading, bullet or check: becomes text, keeping its text.
- Text, when the block above is text, heading, bullet or check: its text is joined onto the end of the block above. The caret goes to the join.
- Text, when the block above is a dropdown or a table: if the block is empty it is removed and focus goes up. If not, nothing happens.
- The first block: nothing happens. Return `null` for "nothing happens".

**Paste** (`pasteText`): text with one line is inserted normally. Text with several lines is split on newlines. The first line joins the current block at the caret, each further line becomes a block through `parseLine`.

A new table is 2 columns named `Column 1` and `Column 2` with 2 empty rows. Every row always has one cell per column.

**Tests** (`tests/doc.test.ts`): every marker; split in the middle, at the start and at the end; split of bullet, check and heading; Enter on an empty bullet; each backspace rule; paste of several lines with markers; every table function including the lower limits; row lengths always match the column count.

---

## C2. Lists and board version 3
### Pure module `src/board/lists.ts`
```ts
export function addList(board: Board, id: Id, name: string): OptionList
export function renameList(board: Board, id: Id, name: string): void
export function removeList(board: Board, id: Id): void                 // blocks and columns keep their values
export function addOption(board: Board, listId: Id, option: string): void       // ignores blanks and duplicates
export function removeOption(board: Board, listId: Id, option: string): void
/** Renames an option and updates every dropdown block and table cell that held the old value. */
export function renameOption(board: Board, listId: Id, from: string, to: string): void
/** What a dropdown shows: the list's options, plus the current value if it is no longer in the list. */
export function optionsFor(board: Board, listId: Id | undefined, current: string): string[]
```

### Version 3
In `types.ts`: add `Block`, `Col`, `OptionList`; add `Item.doc`; remove `Item.body` and `Line`; `Board.version` is `3`; add `Board.lists`.

In `validateBoard`:
- Accept versions 1, 2, 3 or missing. Always return version 3.
- A note with an old `body` and no `doc`: turn each line into a block. A line with `check: true` becomes a check block with its `done`. Any other line becomes a text block. Then drop `body`. Do the same for notes in the trash.
- `doc`: validate each block by its type. Drop a block that is malformed instead of rejecting the board. Fix table rows so each has one cell per column.
- `lists`: missing means one starter list, `Status`, with options `To do`, `In progress`, `Done`, `Can't do`. This only happens when the field is missing, so a board whose owner deleted every list stays empty.
- Each list needs a string `id`, a string `name` and an array of strings.

Block ids only need to be unique inside one note.

`view.ts`: replace `setBody` with `setDoc(id, doc, tag?)`. It calls `beforeChange(tag)`, stores a deep copy, and calls `emit()`. It must not call `commit` and must not touch the bubble. Notepad content never changes the canvas.

**Tests:** a version 1 board with body lines loads with matching blocks; a version 2 board with a body loads the same; the starter list appears only when `lists` is missing; `renameOption` updates dropdown blocks and table cells; `optionsFor` keeps a value that is no longer in the list.

---

## C3. The notepad panel
New `src/Notepad.svelte`. Remove the note editor from `Sidebar.svelte` (the `openNote` view, its props, and the `lines.ts` imports). Move `src/board/lines.ts` and `tests/lines.test.ts` to the Recycle Bin with the safe-delete script. The sidebar's "Open" actions now open the panel.

Layout:
- PC (wider than 700px): fixed to the right edge, below the top bar, full height, width `min(560px, 50vw)`. It slides in over the canvas. The canvas beside it stays usable.
- Phone: covers the whole screen, top bar included. Opening it closes the sidebar drawer.
- Slide in over 180 ms. No slide with reduced motion.
- `role="dialog"` with `aria-label` "Notepad: " and the note's label. It is not modal on the PC.
- Add `.notepad` to `isUiTarget` in `input.ts`.

Header, top to bottom:
- A **Close** button on the PC, **Back** on the phone.
- The bubble's label in a text field labelled "Bubble label". It edits `item.title` through `view.setTitle`.
- The bucket path, read only.

Behaviour:
- Opening moves focus to the first block. Closing returns focus to the bubble with `view.focusItem`.
- Escape closes it, unless a dropdown is open.
- Opening another portal swaps the content. Selecting a different bubble does not.
- If the open note is deleted or turned into a pad, the panel closes.
- Undo and redo keep working while the panel is open and the content follows.
- `flyTo` takes a `right` inset so "Zoom to" keeps the item clear of the panel on the PC. Add `right` to `Insets`.

**Done when:** the panel opens from a double tap, the menu and the tree, at both sizes, and closes cleanly. The sidebar shows only the tree, the recycle bin and the board buttons.

---

## C4. The block editor
Inside the panel, under the header.

Toolbar, pinned to the top of the scrolling area so it stays above the phone keyboard:
- **Text**, **Heading 1**, **Heading 2**, **Heading 3**, **Bullet**, **Checkbox**: set the type of the block that has focus. The one that matches the focused block shows as pressed.
- **Dropdown**, **Table**: insert a new block below the focused one.
- On the phone the toolbar scrolls sideways in one row.
- Toolbar buttons must not take focus from the text. Call `preventDefault` on `pointerdown` so the phone keyboard stays up.

Each text, heading, bullet and check block is one `<textarea rows="1">` that grows with its content (set its height from `scrollHeight` on input). Long text wraps. It never holds a newline.
- Headings are larger and bolder: 1.5, 1.25 and 1.1 times the text size.
- A bullet shows a dot before the field. A check shows a real `<input type="checkbox">` before the field. A ticked check shows its text struck through.
- Each field has an `aria-label` that says its type and position, for example "Checkbox, line 3".

Keys in a block:
- Enter: `splitBlock`. Shift+Enter does the same.
- Backspace at caret 0 with nothing selected: `backspaceAtStart`.
- Arrow up with the caret at 0: focus the block above, caret at its end. Arrow down with the caret at the end: focus the block below, caret 0.
- Typing: after each input run `shortcut` on a text block.
- Paste: `pasteText` when the clipboard text has a newline.
- Block keys never reach the canvas shortcuts.

Saving: every change calls `view.setDoc(id, doc, 'doc-' + id)`. Typing in one note becomes one undo step per pause.

Focus: after an operation that returns `focus` and `caret`, wait a tick, then focus that block and set the caret. Blocks are keyed by `id`.

**Done when:** on the PC and at phone size you can type three lines, turn one into a heading with `# `, make a checklist with `[] ` and Enter, tick a box, split a line in the middle with Enter, join it back with Backspace, and paste five lines. Reloading the page keeps it all. Nothing on the canvas changed.

---

## C5. Settings: dropdown lists
Add a third view, **Settings**, to the sidebar next to the tree and the recycle bin, using the same switch control.

One section, "Dropdown lists":
- Each list shows its name in a text field, then its options, each in a text field with a **Remove** button, then an **Add option** field with a button.
- **Add list** at the bottom. **Delete list** on each list, with the same inline confirm the "Empty bin" action uses.
- Renaming an option calls `renameOption` when the field loses focus, so notes that used the old name follow.
- Deleting a list or an option leaves existing values in notes as they are.
- An empty state line when there are no lists: "No lists yet. Add one to use dropdowns."
- All changes go through new view methods that call `beforeChange('lists')` and `emit()`, so they save and undo.

**Done when:** you can add a list, add and rename and remove options, and delete a list, at both sizes, and undo each one.

---

## C6. Dropdown blocks and tables
### Dropdown block
- A row with a text field for the label (placeholder "Label") and a native `<select>` for the value.
- The select's first entry is an empty choice shown as "None". The rest come from `optionsFor`.
- A second, smaller native `<select>` labelled "List" picks which list the block uses. A new dropdown block uses the first list.
- If there are no lists at all, the **Dropdown** toolbar button is disabled and its `title` says "Add a list in Settings first".
- Enter in the label adds a text block below. Backspace in an empty label at caret 0 removes the block.

### Table block
- A real `<table>` inside a wrapper that scrolls sideways when it is wider than the panel.
- The header row holds one text field per column for the column's name.
- Each cell is a text field, or a native `<select>` when its column has a list.
- Under the table, one row of buttons that act on the cell that last had focus: **Add row**, **Add column**, **Remove row**, **Remove column**, **Remove table**, and a native select **Column type** with "Text" and each list name.
- Remove row and Remove column are disabled at one row or one column.
- Enter in a cell moves to the cell below. In the last row it adds a row first.
- Tab moves through cells in the normal browser order.
- Changing a column from a list back to "Text" keeps the cell values as text.

**Done when:** at both sizes you can insert a dropdown, pick a value, switch its list; insert a table, type in cells, add and remove rows and columns, make a column a dropdown column; and all of it survives a reload and an undo. At 375px wide a four-column table scrolls sideways inside the panel and the page itself does not scroll sideways.

---

## C7. Markdown
Rewrite the note part of `src/board/markdown.ts`. Bucket headings stay `## Path > To > Bucket`, and `## Top level` for notes outside every bucket. The `## Links` section from chunk B stays last.

Under each bucket heading:
1. First, the simple notes as one bullet list, sorted by name. A simple note is a portal whose doc is empty, or a pad with one line. Each is `- Label`.
2. Then each other note as its own section, sorted by name:

```
### Buy paint
#### Shopping
- brushes
- [ ] masking tape
- [x] ~~rollers~~
Status: Done

| Item | Qty |
| --- | --- |
| Paint | 2 |
```

Block rules:
- text: the text as a line. An empty text block is a blank line.
- h1, h2, h3: `####`, `#####`, `######`.
- bullet: `- text`.
- check: `- [ ] text`, or `- [x] ~~text~~` when done.
- dropdown: `Label: Value`. With no label, just the value. With no value, `Label: None`.
- table: a pipe table with the column names as the header. A `|` inside a cell is written `\|`. Put a blank line before and after it.
- A pad with several lines: `### First line`, then the other lines as text.
- Never write two blank lines in a row. No blank lines at the start or end of a note.

**Tests** (`tests/markdown.test.ts`): simple notes list; a portal with every block type; a pad with several lines; a table with a pipe in a cell; the order of simple notes, sections, child buckets and links.

---

## Stop 3
- Update `STATE.md`: what was built, what was checked and at which sizes, what was not checked.
- Update `AGENTS.md`: the data rules now cover blocks, lists and links, and the current plan line says Plan 3 is finished.
- Commit, push, and stop. Tell the owner what to try on the phone:
  1. Open a portal, write a heading and a checklist, tick a box.
  2. Add a dropdown and change its value.
  3. Add a table and make one column a dropdown.
  4. In Settings, rename an option and see the note follow.
  5. Check that an old note still has its checklist after the update.
  6. Export Markdown and read a note with a table in it.
