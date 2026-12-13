# Plan 3: bubbles, pads, strings and the notepad

This file is the index. The work is in three chunk files. Read this file first, then one chunk file.

| Chunk | File | What it builds | Ends at |
|---|---|---|---|
| A | `PLAN-3A.md` | Resizable bubbles, round shape, text formatting, grid snapping, alignment guides | Stop 1 |
| B | `PLAN-3B.md` | Portal and pad bubbles, typing on the canvas, strings between bubbles | Stop 2 |
| C | `PLAN-3C.md` | The notepad panel: headings, bullets, checkboxes, dropdowns, tables, settings | Stop 3 |

## How to run it
- One chunk per fresh session. Do the chunks in order A, B, C. Each chunk assumes the one before it is done and committed.
- At the start of a session read `AGENTS.md`, `STATE.md`, this file, and the one chunk file. Do not read the other chunk files.
- Do the steps of the chunk in order. Finish and verify a step before starting the next.
- At the stop: update `STATE.md`, commit, push, and stop. Do not start the next chunk. The owner tries the app on the PC and the phone between chunks.
- If anything in a chunk file is unclear or does not match the code, ask the owner. Do not guess and do not redesign.

## What the owner decided (fixed, do not reopen)
1. There are two kinds of note bubble.
   - A **portal** is a labelled bubble. Opening it shows a full notepad in a panel. What is written in the notepad never changes how the bubble looks.
   - A **pad** is a bubble you type into right on the canvas. It has no notepad behind it.
2. The notepad opens in a large panel that slides in from the right. On the phone it is full screen. The left sidebar goes back to being the tree, the recycle bin and settings.
3. A **string** joins two note bubbles. It is saved with the board and listed in the Markdown file. It never moves or changes notes. Arrows and flows are a later feature.
4. Moving and resizing snap to the grid, for notes and buckets, with faint guide lines to nearby items that line up. A Snap button turns it off. Items the app pushes aside on its own do not snap.
5. Bubbles can be square or round, can be resized, and their text has left, center, right, top, middle, bottom, font size, and wrap or clip.
6. The checkbox count badge on bubbles is removed.
7. Notepad content is built from blocks (one block per line), not free rich text. No bold or italic.
8. A dropdown is a chip that picks one value from a named list. Lists are edited in Settings and shared by all notes.

## Rules for every session
- Read `C:/Users/Trent/.agent-policy/ui-anti-slop.md` before any interface work and follow it.
- No new runtime libraries. No icon fonts. Text labels on buttons.
- `src/board/` stays plain TypeScript and never imports Svelte. New logic goes in small pure modules with unit tests in `tests/`.
- Board data stays plain JSON and must survive a JSON round trip.
- Data holds where an item should be. The view springs toward it. Never animate by editing data a little at a time.
- Every change to the board calls `hooks.beforeChange` first so undo works. Use a tag for changes that repeat quickly (typing, steppers).
- Do not add `will-change`, `translateZ`, `translate3d` or other GPU layer hints anywhere.
- Lines and rings on the canvas use `var(--hair)` so they stay one screen pixel at any zoom.
- A still screen does no work. The frame loop must still return early when nothing is moving.
- Honour `prefers-reduced-motion`: springs snap, reveals and wobbles are skipped.
- Buttons are real `<button>` elements, at least 44px tall, with a visible focus ring. Never block page zoom.
- No em dashes in any text the app shows.
- After each step run `npm test`, `npm run check` and `npm run build`. All three must pass.
- After each step that changes what is on screen, open the app in Chrome and check it at 1280x800 and at 375x812. Click through the new behaviour. Read the console. It must show 0 errors. A step is not done until this is done. Say what you clicked and what you saw.
- Commit after each step. Subject line is `type: brief summary`. The body is a few short bullets starting `- Feature add:`, `- Bug fix:` or `- Cleanup:`. Push at the stop.
- Never delete files with raw delete commands. Use `pwsh -NoProfile -File C:/Users/Trent/.agent-policy/safe-delete.ps1 <path>`.

## Words used in this plan
- **Note**: an item with `kind: 'note'`. Every note is a portal or a pad.
- **Bubble**: how a note is drawn on the canvas.
- **Face**: the text drawn on the bubble and how it is aligned.
- **Step**: the snap step, in world units. The base step is 14.
- **World units** and **screen pixels**: `screen = world * zoom + camera`.

## Data model when all three chunks are done
Chunk A takes the board from version 1 to version 2. Chunk C takes it to version 3. The storage key stays `tna.board.v1`. Do not rename the key.

```ts
export type Id = string;

export interface Face {
  shape: 'rect' | 'round';
  halign: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom';
  size: number;            // font size in world px, 10 to 48
  wrap: 'clip' | 'wrap';
}

export interface Col { name: string; list?: Id }   // list set: every cell in the column is a dropdown

export type Block =
  | { id: Id; type: 'text' | 'h1' | 'h2' | 'h3' | 'bullet'; text: string }
  | { id: Id; type: 'check'; text: string; done: boolean }
  | { id: Id; type: 'select'; text: string; list: Id; value: string }
  | { id: Id; type: 'table'; cols: Col[]; rows: string[][] };

export interface Item {
  id: Id;
  kind: 'note' | 'bucket';
  title: string;           // the bubble's text. A pad's title may hold newlines.
  parent: Id | null;
  x: number; y: number; w: number; h: number;
  mode?: 'portal' | 'pad'; // notes only. Missing means portal.          (chunk A)
  face?: Partial<Face>;    // notes only. Missing fields use the default. (chunk A)
  sized?: boolean;         // notes only. True once resized by hand.      (chunk A)
  doc?: Block[];           // notes only. Replaces `body`. Shown for portals. A pad keeps one, hidden, if it was a portal before. (chunk C)
}

export interface Link { id: Id; a: Id; b: Id }                 // a string    (chunk A adds the field, chunk B uses it)
export interface OptionList { id: Id; name: string; options: string[] }   // (chunk C)

export interface Board {
  version: 3;              // 2 after chunk A, 3 after chunk C
  items: Record<Id, Item>;
  trash: TrashEntry[];
  links: Link[];           // chunk A
  lists: OptionList[];     // chunk C
}
```

## New files (by the end)
- `src/board/snap.ts`, `src/board/overlay.ts`, `src/board/face.ts` (chunk A)
- `src/board/links.ts`, `src/board/strings.ts` (chunk B)
- `src/board/doc.ts`, `src/board/lists.ts`, `src/Notepad.svelte` (chunk C)
- `src/Format.svelte` (chunk A)
- `src/board/lines.ts` is removed in chunk C.

## Out of scope for all of Plan 3
- Google Drive sync, installable app, notifications.
- Arrows, flows, and anything that moves notes automatically between buckets.
- Bold, italic, links, images or nested lists in the notepad. Table formulas, sorting, merged cells.
- Checkboxes or tables inside pads.
- Multi-select, colours per bubble, themes.
- Keeping bucket title strips readable at far zoom.
- Tools for LLMs to edit the board.
