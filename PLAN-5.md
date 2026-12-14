# Plan 5: multi-select, pad text drag-out, and Google Drive live sync

This file is the index. The work is in two chunk files. Read this file first, then one chunk file.

| Chunk | File | What it builds | Ends at |
|---|---|---|---|
| A | `PLAN-5A.md` | Multi-select (double-tap drag marquee, bulk drag, resize, match-size, bulk format and colour), drag selected text out of a pad to spawn a new pad, hide hold-menu header, and mobile top-bar Enter submit fix. | Stop 1 |
| B | `PLAN-5B.md` | Google Drive for Desktop live sync server (PC and phone) plus a validated CLI helper so an LLM can safely read and edit the live board. | Stop 2 |

## How to run it
- One chunk per fresh session, in order A then B. Chunk B assumes chunk A is done and committed.
- At the start of a session read `AGENTS.md`, `STATE.md`, this file, and the one chunk file. Do not read the other chunk file.
- Do the steps of the chunk in order. Finish and verify a step before starting the next.
- At the stop: update `STATE.md`, commit, push, and stop. The owner tries the app on the PC and the phone between chunks.
- If anything in a chunk file is unclear or does not match the code, ask the owner. Do not guess and do not redesign.

## What the owner decided (fixed, do not reopen)
1. **Multi-select** is triggered by double-tap and drag on empty canvas (marquee selector box), plus Shift+click on desktop to add or remove items.
2. When multiple items are selected, you can drag them all together, resize them all together, tap a **Same size** button to match the dimensions of all selected pads and portals, and tap a **Format** / colour button to apply formatting or tint/see-through to all selected pads and portals at once.
3. **Drag selected text out of a pad:** selecting text inside a pad and dragging it out onto the canvas creates a new pad at the drop point with that text.
4. **Hold menu:** remove the title and path header from the hold/right-click menu (`Menu.svelte`) so holding down just highlights the item and shows the actions and colours.
5. **Mobile top-bar Enter:** pressing Enter/Done on an Android keyboard in the top note box must reliably create the portal or pad (matching the last-used kind).
6. **Google Drive live sync + LLM editing:** write `board.json` and `state.md` directly into a Google Drive for Desktop folder on the Windows PC through a small local sync server so both PC and phone stay in sync on gentle ticks (every 15 to 30 seconds when dirty, plus on blur/pagehide), and provide a small validated CLI tool using `src/board/` modules so an LLM can safely modify the live board.

## Rules for every session
1. Read `C:/Users/Trent/.agent-policy/ui-anti-slop.md` before any interface work and follow it.
2. No new frontend runtime packages. Chunk B may use Node built-ins (`node:http`, `node:fs`, `node:path`) or Vite dev server middleware for the local sync server and CLI. No icon fonts. Text labels on buttons.
3. `src/board/` stays plain TypeScript and never imports Svelte or TipTap. New logic goes in small pure modules with unit tests in `tests/`.
4. Board data stays plain JSON (`version: 3`) and must survive a JSON round trip. No saved data schema changes in Plan 5.
5. Data holds where an item should be. The view springs toward it. Never animate by editing data a little at a time.
6. Every change to the board calls `hooks.beforeChange` first so undo works. Bulk actions are one undo step. Use a tag for changes that repeat quickly.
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

## Data changes in Plan 5
None. `Board` remains `version: 3` with the exact same JSON shape.

## Out of scope for all of Plan 5
- Real-time character-by-character collaborative editing (CRDTs).
- Google Drive browser OAuth flow (Google Drive for Desktop on the PC handles cloud upload).
- Installable PWA, notifications, arrows and flows.
