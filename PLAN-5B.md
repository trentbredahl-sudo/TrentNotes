# Plan 5, chunk B: Google Drive live sync and LLM editing tool

Read `PLAN-5.md` first. It holds the rules. Chunk A must be done and committed. This chunk ends at Stop 2.

**What the owner gets:** the board automatically syncs `board.json` and `state.md` into a Google Drive for Desktop folder on this PC whether edited on desktop or phone (on gentle 20-second ticks plus blur/pagehide), and an LLM can run a small validated CLI tool to read or modify the live board safely without corrupting IDs or layout.

## Architecture in one paragraph
Google Drive for Desktop on Windows already syncs any local folder (for example `G:\My Drive\TrentNotes\`) to Google Drive automatically. We add a tiny sync endpoint to the local dev/app server (Vite middleware in dev + a standalone `scripts/sync-server.mjs` for always-on use) that reads and writes `board.json` and `state.md` in a configured `TRENT_NOTES_SYNC_DIR` folder with atomic writes and a revision number. Both PC and phone browsers push dirty changes every 20 seconds (and on pagehide) and poll for newer revisions every 20 seconds, so edits from either device or from an LLM appear live. A small CLI (`scripts/board-cli.mjs`) imports the app's own pure `src/board/` modules to inspect and mutate `board.json` and regenerate `state.md`.

---

## B1. Sync protocol and pure merge helper: `src/board/sync.ts`
Create a pure module `src/board/sync.ts` with unit tests in `tests/sync.test.ts`:
- `SyncPayload`: `{ rev: number; updatedAt: number; board: Board }`.
- `shouldPull(localRev: number, remoteRev: number, localDirty: boolean)`: returns `'pull'` when `remoteRev > localRev && !localDirty`, `'conflict'` when `remoteRev > localRev && localDirty`, `'noop'` otherwise.
- Conflict rule (simple, honest, safe): never silently overwrite unsaved local work; if a conflict occurs, save a timestamped backup copy on the server (`board.conflict-<ts>.json`), keep the user's choice or show a calm notice banner with **Use Drive copy** and **Keep mine** buttons.

**Tests** (`tests/sync.test.ts`): clean pull, clean push, dirty conflict detection, and JSON round-trip of `SyncPayload`.

---

## B2. Local sync endpoint (Google Drive for Desktop folder)
1. Configure sync folder via environment variable `TRENT_NOTES_SYNC_DIR` (with a sensible default or clear "Sync folder not configured" status in Settings if unset).
2. Add a small Node module `server/sync-store.ts` (plain Node `fs` + `path`, no new dependencies):
   - `GET /api/sync`: returns `{ enabled: boolean, rev: number, updatedAt: number, board?: Board }`.
   - `POST /api/sync`: validates incoming `board` with `validateBoard()`, checks `baseRev`, writes `board.json` atomically (`board.json.tmp` -> rename) and writes regenerated `state.md` using `exportMarkdown(board)` into `TRENT_NOTES_SYNC_DIR`, increments `rev`, and returns `{ ok: true, rev, updatedAt }`.
   - Never crashes if `TRENT_NOTES_SYNC_DIR` is missing; returns `{ enabled: false, reason: 'Set TRENT_NOTES_SYNC_DIR to your Google Drive folder' }`.
3. Mount this endpoint in `vite.config.ts` dev server middleware so `npm run dev` immediately serves `/api/sync` to both PC (`localhost:5173`) and phone (`http://<PC-IP>:5173`), AND provide a tiny production server script (`npm run serve`) that serves `dist/` plus `/api/sync`.

**Done when:** `GET /api/sync` and `POST /api/sync` work against a temp folder, write both `board.json` and `state.md`, reject invalid boards with HTTP 400, and return a clear status when `TRENT_NOTES_SYNC_DIR` is unset.

---

## B3. Browser auto-sync loop and status indicator
1. In `src/App.svelte`:
   - On mount (skip when `?stress=1`): probe `GET /api/sync`. If enabled and `remote.rev > 0`, load the Drive board if local storage is empty or older (never wipe unsaved local edits without asking).
   - Every 20 seconds (while tab is visible):
     - If `dirtySinceSync`: `POST /api/sync` with current `view.board` and `baseRev`.
     - Else: `GET /api/sync` and if `remote.rev > localRev`, call `view.load(remote.board)` smoothly.
   - On `pagehide` / `visibilitychange (hidden)`: fire `navigator.sendBeacon('/api/sync', ...)` if dirty so closing the phone tab pushes immediately.
2. In `src/Settings.svelte`:
   - Add a calm **Drive sync** status line (e.g., `Synced at 7:15 PM`, `Syncing...`, `Offline, saved locally`, or `Not configured`) plus a **Sync now** button (>= 44px).
   - Never run timers or network requests when nothing is changing on a hidden tab.

**Done when:** editing on one browser tab (or desktop) pushes `board.json` and `state.md` to the sync folder within 20 seconds (or immediately via Sync now), and a second browser window (simulating phone) pulls the update automatically with 0 console errors.

---

## B4. Validated LLM CLI helper: `scripts/board-cli.mjs`
Create a small Node CLI (run via `npx tsx` or compiled/node-strippable TypeScript) that reads and writes `TRENT_NOTES_SYNC_DIR/board.json` + `state.md` using `src/board/` modules (`storage.ts`, `model.ts`, `settle.ts`, `doc.ts`, `markdown.ts`):
- `status`: prints board summary (item counts, buckets, rev).
- `read`: prints `state.md` (the clean Markdown view of the board).
- `add-note --title "..." [--bucket "Work"] [--mode portal|pad] [--color sage]`: adds a note into the named bucket (or canvas), runs `settle()`, validates, writes `board.json` and `state.md`, and bumps `rev`.
- `append-doc --id <noteId> --line "- [ ] New task"`: appends a parsed block to a portal's `doc`, validates, writes `board.json` and `state.md`, and bumps `rev`.
- Document the CLI usage in `AGENTS.md` so any future LLM session can inspect and modify the owner's live board in one command.

**Done when:** running `add-note` and `append-doc` from the terminal updates `board.json` and `state.md` in a test sync folder, passes `validateBoard`, and an open Chrome window pulls the LLM's new note automatically on the next sync tick.

---

## Stop 2
- Run `npm test`, `npm run check`, `npm run build`.
- Verify two browser windows syncing through a temporary `TRENT_NOTES_SYNC_DIR` and verify the CLI adding a note that appears in the live app, with 0 console errors.
- Update `STATE.md` and `AGENTS.md`, commit, push, and stop for the owner to set their real `TRENT_NOTES_SYNC_DIR` (e.g. `G:\My Drive\TrentNotes`) and test PC + phone sync.
