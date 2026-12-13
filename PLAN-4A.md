# Plan 4, chunk A: one continuous notepad, and Settings in the notepad

Read `PLAN-4.md` first. It holds the rules. This chunk ends at Stop 1.

**What the owner gets:** opening a portal shows one page you write on like any notepad. You can select and copy across lines. Headings, bullets, checkboxes, dropdowns and tables still work. The notepad has a Settings button.

**Not in this chunk:** colours, and every item of the quality-of-life sweep. Those are chunk B.

## Where things are today
- `src/Notepad.svelte` (about 1,000 lines) renders one `<textarea>` per text block, plus a dropdown row and a table UI per block. Its header (Close or Back, "Bubble label" field, path) and its slide-in panel work well and stay.
- `src/board/doc.ts` holds the block logic: `parseLine`, `shortcut`, `splitBlock`, `backspaceAtStart`, `setType`, `toggleDone`, `insertAfter`, `removeBlock`, `pasteText`, and the table functions `addRow`, `removeRow`, `addCol`, `removeCol`, `setCell`, `setCol`.
- Saved content is `Item.doc: Block[]` (types in `src/board/types.ts`). `view.setDoc(id, doc, tag)` saves it without touching the bubble.
- Dropdown lists are edited in the Settings view inside `src/Sidebar.svelte` (the `tab === 'settings'` branch).
- `src/board/markdown.ts` writes `Block[]` to Markdown. It does not change in this chunk.

## The approach in one paragraph
The notepad becomes one TipTap editor. Text, headings, bullets and checkboxes are normal editor content, so the page is continuous. Dropdowns and tables are "atom" nodes: each is one solid unit in the page that holds its whole `Block` as data and draws the same controls as today. The editor never saves its own format. A pure module converts `Block[]` to editor JSON when a note opens, and editor JSON back to `Block[]` on every change. So storage, undo, migration and the Markdown export keep working unchanged.

---

## A1. Install TipTap and check it builds
- Install the current TipTap: `@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit`, and the task list extension. In TipTap 3 the task list lives in `@tiptap/extension-list` (exports `TaskList` and `TaskItem`). In TipTap 2 it is `@tiptap/extension-task-list` plus `@tiptap/extension-task-item`. Check which major version npm installs, then read the installed packages' type definitions and README. Do not guess option names.
- These go in `dependencies`, with the versions npm picks. No other new packages. Do not install the TipTap Svelte, React or Vue wrappers. Use `@tiptap/core`'s `Editor` directly.
- Write down in `STATE.md` which TipTap major version is used and which package exports the task list.

**Done when:** `npm run build` passes with a throwaway `new Editor(...)` import, and the change in built JavaScript size is written in `STATE.md`. Remove the throwaway code before committing.

---

## A2. Pure conversion: `src/board/pmdoc.ts`
No TipTap imports. Plain objects only. Define the shapes it uses:

```ts
export interface PMNode { type: string; attrs?: Record<string, unknown>; content?: PMNode[]; text?: string }

export function blocksToPM(doc: Block[]): PMNode            // returns { type: 'doc', content: [...] }
export function pmToBlocks(node: PMNode, makeId: () => Id): Block[]
```

Mapping, `Block` to editor:

| Block | Editor node |
|---|---|
| `text` | `paragraph` with one text child (no child when empty) |
| `h1`, `h2`, `h3` | `heading` with `attrs.level` 1, 2, 3 |
| a run of consecutive `bullet` blocks | one `bulletList`, one `listItem` per block, each holding one `paragraph` |
| a run of consecutive `check` blocks | one `taskList`, one `taskItem` per block with `attrs.checked = done`, each holding one `paragraph` |
| `select` | `boardDropdown` with `attrs.block` = the whole block |
| `table` | `boardTable` with `attrs.block` = the whole block |

Use the node names TipTap actually uses for lists and task items in the installed version. If they differ from the names above, use TipTap's and update this table in your commit message.

Editor to `Block`:
- Walk the top-level nodes in order.
- A list item or task item that holds more than one paragraph gives one block per paragraph, all of the same type and, for tasks, the same `done`.
- A nested list inside a list item is flattened: its items become blocks of their own type, in order. Nesting is not kept.
- Text is the concatenation of the text children. Marks are ignored. Newlines are replaced with spaces.
- Any node type not in the table becomes a `text` block with its text, so nothing is ever lost.
- `boardDropdown` and `boardTable` give back `attrs.block` with a fresh id.
- Every block gets a fresh id from `makeId`. Block ids are not stable across edits. That is fine. Nothing outside the notepad uses them.
- An empty result becomes one empty `text` block.

**Tests** (`tests/pmdoc.test.ts`): a doc with every block type survives `pmToBlocks(blocksToPM(doc))` with the same types, texts, `done` values, dropdown fields and table cells (ids ignored); two bullet runs separated by a paragraph stay as two runs; a nested list is flattened in order; a list item with two paragraphs gives two blocks; an unknown node becomes text; an empty doc gives one empty text block.

---

## A3. The editor in the notepad
Create `src/notepad/editor.ts`. It is the only file that imports TipTap, apart from the two node view files in A4.

```ts
export function createNoteEditor(opts: {
  element: HTMLElement;
  doc: Block[];
  onChange: (doc: Block[]) => void;   // called on every content change
  lists: () => OptionList[];          // read fresh each time a dropdown or table draws
}): {
  setDoc(doc: Block[]): void;         // replace content without calling onChange
  run(cmd: ToolbarCommand): void;
  active(): ToolbarState;             // which toolbar button is pressed, which are disabled
  focus(): void;
  refreshLists(): void;               // redraw dropdowns and tables after lists change
  destroy(): void;
}
```

Extensions:
- StarterKit with only these on: document, paragraph, text, heading (levels 1 to 3), bullet list, list item, the editor's own undo history, and gap cursor. Turn off everything else in StarterKit: bold, italic, strike, code, code block, blockquote, horizontal rule, ordered list, hard break, links, underline, and anything else the installed version adds.
- TaskList and TaskItem, with `nested: false`.
- The two atom nodes from A4.
- Do not bind Tab to indent lists. Tab must leave the editor as normal.

Typing shortcuts (TipTap input rules):
- `# `, `## `, `### ` make headings. `- ` and `* ` make a bullet. `[ ] ` makes a checkbox. `[x] ` makes a ticked checkbox. These come with TipTap. Check each one works.
- Add one input rule so `[] ` (no space inside) also makes a checkbox, because the old notepad accepted it.

Paste:
- Plain text with no newline: normal paste.
- Plain text with newlines: split it into lines, run each through `parseLine` from `doc.ts`, convert with `blocksToPM`, and insert that content at the cursor. Use `editorProps.handlePaste`.
- HTML paste: let TipTap handle it. Anything it makes that the schema does not allow is dropped by ProseMirror.

Changes:
- On every editor update, call `pmToBlocks(editor.getJSON())` and `onChange(blocks)`.
- In `Notepad.svelte`, `onChange` calls `onUpdateDoc(note.id, blocks, 'doc-' + note.id)` as today. The tag already makes a typing burst one undo step.

Two kinds of undo:
- Ctrl+Z inside the editor uses the editor's own history. This is already safe: the app's window key handler skips content-editable targets. Check that it does.
- The app's Undo button can also change the note while the notepad is open. Keep `lastSent` (the JSON string of the last blocks sent by `onChange`). When the `note.doc` prop changes and its JSON string differs from `lastSent`, call `setDoc` so the page shows the restored content. Keep the cursor near where it was if the position still exists.
- `setDoc` must not call `onChange`, or it would add an undo step.

Opening another portal while the notepad is open: call `setDoc` with the new note's blocks and clear the editor's own history (create a fresh editor if the installed version has no way to clear it).

The page look (scoped styles in `Notepad.svelte`):
- No borders, boxes or gaps between lines. Paragraph spacing 0.35em. Line height 1.55. Text size the same as today.
- Headings 1.5, 1.25 and 1.1 times the text size, bold, with 0.6em space above.
- Bullets use a normal list dot with a 1.4em indent.
- Task items: the checkbox sits in the left margin at the same indent as bullets, vertically centred on the first line. A ticked item shows its text struck through and in `--text-dim`.
- Empty page placeholder "Write something...". Use TipTap's placeholder extension only if it ships inside an allowed package. Otherwise draw it with a CSS `::before` on the empty first paragraph.
- Focus: the page has no outline ring of its own. Instead, a 2px `--accent` bar runs down the left edge of the page while the editor has focus. The caret and the selection colour use `--accent`.
- The page area scrolls. The toolbar stays pinned above it, as today.

Toolbar (same buttons and order as today, all `pointerdown` prevented so the phone keyboard stays up):
- **Text**: turn the current line into a paragraph (also lifts it out of a list).
- **Heading 1**, **Heading 2**, **Heading 3**: toggle that heading.
- **Bullet**: toggle a bullet list.
- **Checkbox**: toggle a task list.
- **Dropdown**: insert a `boardDropdown` after the current block. Disabled when there are no lists, with the same "Add a list in Settings first" hint.
- **Table**: insert a `boardTable` (2 columns named `Column 1` and `Column 2`, 2 empty rows) after the current block.
- After an insert, an empty paragraph must exist below the new block so the owner can keep typing. Add one if the inserted block is last.
- The pressed state follows the cursor, updated on every selection change.

Remove the old per-line editing code from `Notepad.svelte`: `autosize`, `focusBlock`, `onBlockInput`, `onBlockKeyDown`, `onSelectLabelKeyDown`, `onBlockPaste`, the `{#each blocks}` markup, and their styles.

Then in `src/board/doc.ts` remove the functions nothing uses any more (expected: `splitBlock`, `backspaceAtStart`, `setType`, `toggleDone`, `insertAfter`, `removeBlock`, `pasteText`) and their tests. Keep `newBlock`, `ensureDoc`, `isEmptyDoc`, `parseLine`, `shortcut` if still used, `isTextLike`, and all the table functions. Run `npm run check` to confirm nothing still imports a removed function.

**Done when:** at both sizes you can type a paragraph, press Enter, make a heading with `# `, make a checklist with `[] ` and keep pressing Enter for more items, press Enter on an empty item to leave the list, tick a box, drag-select across three lines and copy them, paste five lines with markers, and undo with Ctrl+Z inside the page. A reload keeps everything. The bubble on the canvas did not change size or text.

---

## A4. Dropdowns and tables as atom nodes
Move the current dropdown markup and table markup out of `Notepad.svelte` into two Svelte components, with no change to how they look or behave:
- `src/notepad/DropdownBlock.svelte`
- `src/notepad/TableBlock.svelte`

Props for both: `block` (the `Block`), `lists` (the current `OptionList[]`), `onChange(block)`, `onRemove()`. The table component keeps its own focused-cell state and its control row (Add row, Add column, Remove row, Remove column, Column type, Remove table). The dropdown component gains a **Remove** button, since it can no longer be removed with Backspace on an empty label.

Then in `src/notepad/nodes.ts` define the two TipTap nodes, `boardDropdown` and `boardTable`:
- `group: 'block'`, `atom: true`, `selectable: true`, `draggable: false`.
- One attribute, `block`, default `null`. It does not render to HTML attributes.
- A node view that mounts the Svelte component with Svelte 5's `mount()` into the node view's `dom`, passing props through a `$state` object so they can change. Unmount it in `destroy()`.
- `update(node)`: if the node type matches, set the new `block` on the props object and return `true`.
- `stopEvent()` returns `true` for events whose target is inside an `input`, `select`, `textarea` or `button`, so typing in a cell never reaches the editor.
- `ignoreMutation()` returns `true`.
- `onChange(block)` writes the new block with one transaction that sets the node's attribute at `getPos()`.
- `onRemove()` deletes the node and places the cursor in the block that was before it.
- `refreshLists()` from A3 re-reads the lists into every mounted props object.

Keyboard around atoms (check each):
- Arrow down from the line above a table, or arrow up from below it, selects the whole table node (it gets a 2px `--accent` outline). Pressing Enter then focuses its first cell. Pressing Backspace or Delete removes it, and the app's undo can bring it back.
- Enter in the last row of a table adds a row, as today.
- Tab moves through cells, then out of the table.

**Done when:** at both sizes you can insert a dropdown and a table, use every control, type in cells without the page reacting, move into and out of them with the arrow keys, remove each one and undo it. A 4-column table still scrolls sideways inside the panel at 375px wide and the page itself does not scroll sideways.

---

## A5. Settings button in the notepad
Move the dropdown list editor out of `Sidebar.svelte` into `src/Settings.svelte`, unchanged in look and behaviour. It takes the same props and callbacks the sidebar used for it. The sidebar's Settings view now renders `<Settings>`.

In the notepad header, on the same row as Close or Back, add a **Settings** button on the right.
- It opens `<Settings>` as a layer that fills the notepad panel below the header, covering the toolbar and the page.
- While it is open, the button reads **Done**. Pressing it, or Escape, returns to the page with the cursor where it was.
- Changes made there (rename an option, add a list) show in the page's dropdowns and tables as soon as Settings closes. Call `refreshLists()`.
- On the phone, where the notepad is full screen, this is the only way to reach Settings without closing the note. Check it there.

**Done when:** from an open portal at both sizes: open Settings, add a list, add two options, press Done, insert a dropdown using the new list, pick a value. Then open Settings again, rename that option, press Done, and the dropdown shows the new name.

---

## A6. Clean up and measure
- Remove styles in `Notepad.svelte` that no markup uses any more.
- Check the stress board (`?stress=1`): open three portals one after another. Opening must feel instant. Write the time from double click to the page drawn (use `performance.now()` around it, remove before commit) in `STATE.md`.
- Check that the notepad slide-in, Escape to close and focus return to the bubble still work.

## Stop 1
- Update `STATE.md`: what was built, the TipTap version, the bundle size change, what was checked and at which sizes, and what was not checked (the real Android keyboard).
- Update `AGENTS.md`: TipTap is used only in `src/notepad/`. `src/board/pmdoc.ts` is pure and tested.
- Commit, push, and stop. Tell the owner what to try on the phone:
  1. Open a portal and write a few lines, a heading and a checklist with the phone keyboard.
  2. Long-press to select across two lines and copy.
  3. Add a table and a dropdown, type in a cell.
  4. Tap Settings in the notepad, add an option, tap Done.
