# Plan 4: a real notepad, colours, and quality of life

This file is the index. The work is in two chunk files. Read this file first, then one chunk file.

| Chunk | File | What it builds | Ends at |
|---|---|---|---|
| A | `PLAN-4A.md` | The notepad becomes one continuous page (ProseMirror through TipTap). A Settings button in the notepad. | Stop 1 |
| B | `PLAN-4B.md` | Colours and see-through for every bubble and bucket, then the quality-of-life sweep. | Stop 2 |

## How to run it
- One chunk per fresh session, in order A then B. Chunk B assumes chunk A is done and committed.
- At the start of a session read `AGENTS.md`, `STATE.md`, this file, and the one chunk file. Do not read the other chunk file.
- Do the steps of the chunk in order. Finish and verify a step before starting the next.
- At the stop: update `STATE.md`, commit, push, and stop. The owner tries the app on the PC and the phone between chunks.
- If anything in a chunk file is unclear or does not match the code, ask the owner. Do not guess and do not redesign.

## What the owner decided (fixed, do not reopen)
1. The portal notepad must feel like a normal notepad: one continuous page, not a box per line. Selecting and copying across lines must work.
2. It is built on an editor library: TipTap (which runs on ProseMirror). This is the one new runtime library Plan 4 allows. Headings, bullets, checkboxes, dropdowns and tables all stay.
3. The notepad has its own Settings button.
4. Holding a bubble (portal or pad) or a bucket, or right clicking it, offers colours: a preset of muted tones, plus a "See-through" checkbox that makes its fill slightly transparent.
5. The quality-of-life sweep is in: notepad and canvas work together, a phone layout pass, faster capture, and small fixes. Chunk B lists each one.

## Rules for every session
These are the Plan 3 rules, unchanged except for rule 2.

1. Read `C:/Users/Trent/.agent-policy/ui-anti-slop.md` before any interface work and follow it.
2. The only new runtime packages allowed are the TipTap packages named in `PLAN-4A.md`. No icon fonts. Text labels on buttons.
3. `src/board/` stays plain TypeScript and never imports Svelte or TipTap. New logic goes in small pure modules with unit tests in `tests/`.
4. Board data stays plain JSON and must survive a JSON round trip. The saved note content stays `Block[]`. ProseMirror JSON is never saved.
5. Data holds where an item should be. The view springs toward it. Never animate by editing data a little at a time.
6. Every change to the board calls `hooks.beforeChange` first so undo works. Use a tag for changes that repeat quickly.
7. Do not add `will-change`, `translateZ`, `translate3d` or other GPU layer hints.
8. Lines and rings on the canvas use `var(--hair)`.
9. A still screen does no work. The frame loop must still return early when nothing is moving.
10. Honour `prefers-reduced-motion`.
11. Buttons are real `<button>` elements, at least 44px tall, with a visible focus ring. Never block page zoom.
12. No em dashes in any text the app shows.
13. After each step run `npm test`, `npm run check` and `npm run build`. All three must pass.
14. After each step that changes what is on screen, open the app in Chrome and check it at 1280x800 and 375x812. Click through the new behaviour. Read the console: 0 errors. Say what you clicked and what you saw.
15. Commit after each step. Subject `type: brief summary`, body of short bullets starting `- Feature add:`, `- Bug fix:` or `- Cleanup:`. Push at the stop.
16. Never delete files with raw delete commands. Use `pwsh -NoProfile -File C:/Users/Trent/.agent-policy/safe-delete.ps1 <path>`.

## Data changes in Plan 4
Only chunk B changes saved data. The board stays `version: 3`. Two optional fields are added to `Item`:

```ts
export type Tint = 'slate' | 'sage' | 'moss' | 'sand' | 'clay' | 'rose' | 'plum' | 'dusk';

export interface Item {
  // ...everything that is there today...
  color?: Tint;    // notes and buckets. Missing means the default colour.
  clear?: true;    // notes and buckets. Present means the fill is see-through.
}
```

## Out of scope for all of Plan 4
- Bold, italic, links, images, numbered lists or nested lists in the notepad.
- Custom colours, colour pickers, text colours, coloured strings.
- Google Drive sync, installable app, notifications, arrows and flows, multi-select.
- Tools for LLMs to edit the board.
