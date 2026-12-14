# Plan 5, chunk B: hosted on GitHub Pages, installable, synced through a private GitHub repo

Read `PLAN-5.md` first. It holds the rules. Chunk A is done. This chunk ends at Stop 2.

Rewritten on 2026-12-13 after the owner chose this design over the earlier Google Drive for Desktop server (that design needed the PC switched on and on home Wi-Fi).

**What the owner gets:** the app opens from a GitHub Pages address on any device, installs on the Android phone like an app and opens with no signal, and the PC and phone share one board through a private data repo, with no PC left running. An AI helper can read `state.md` by pulling the data repo.

## The pieces
- **App repo** `trentbredahl-sudo/TrentNotesApp`: public, code only. Notes never go in it.
- **Data repo** (the owner makes it, for example `trentbredahl-sudo/TrentNotesData`): private. Holds `board.json`, `state.md`, and `conflicts/` backups.
- **Token:** a fine-grained GitHub token limited to the data repo, Contents read and write. The owner pastes it into the app on each device. It stays in that browser's localStorage (`tna.sync.token`). The agent never sees, logs or handles it.

## B1. Commit email and public repo
1. Every commit used the owner's personal email. Rewrite history so author and committer use `255630351+trentbredahl-sudo@users.noreply.github.com`, set that as the repo's local `user.email`, and force-push `main` with lease.
2. Check the tree has no secrets or personal data before the owner makes it public.

## B2. GitHub Pages publishing
1. `vite.config.ts`: `base: './'` so the build works under `/TrentNotesApp/`.
2. `.github/workflows/pages.yml`: on push to `main`, `npm ci`, `npm test`, `npm run build`, upload `dist`, deploy with `actions/deploy-pages`.
3. Owner: make the repo public, then Settings, Pages, Source: GitHub Actions.

## B3. Installable and offline
1. `public/manifest.webmanifest` (name, short name, dark theme colour, `display: standalone`, start URL `./`) and PNG icons 192 and 512 plus a maskable 512, drawn by a small Node script with no new packages.
2. `public/sw.js`, hand-written: the page is network first (falls back to the cached copy offline); hashed `assets/` files are cache first. On install it caches the page and the assets it names. Old assets are dropped once a newer page is cached.
3. Register the worker only in production builds.

## B4. Pure sync helpers: `src/board/sync.ts`
- `decide(localSha, remoteSha, dirty)` returns `noop`, `pull`, `push` or `conflict`. Never-synced device plus an existing remote counts as `conflict` unless the local board is still the untouched seed.
- UTF-8 safe base64 `encodeText` and `decodeText`, and `parseRepo('owner/name')`.
- Unit tests in `tests/sync.test.ts`.

## B5. GitHub client and sync loop
1. `src/sync/github.ts` (browser `fetch`, no packages): read a file with its `sha` (falls back to the blobs API above 1 MB), write a file with `sha` (a 409 or 422 means someone else wrote first), check the repo is reachable and private.
2. `src/sync/controller.ts` keeps `{repo, sha, dirty}` in `tna.sync`:
   - Any board change marks dirty. Push after 15 seconds without changes, at most 60 seconds while changing, and when the page is hidden.
   - Push writes `board.json` with the last known `sha`, then `state.md` (from `boardToMarkdown`). A stale `sha` turns into a pull and then the conflict path.
   - Pull on start, when the page becomes visible, and every 60 seconds while visible and clean. A clean device loads the remote board, clears undo history, and waits while something is held, being edited, or typed in.
   - Conflict: a calm notice says the board changed on another device, with **Use other copy** and **Keep mine**. The copy that loses is saved to `conflicts/board-<time>.json` first. Nothing is ever silently overwritten.
   - Offline: keeps working locally and retries later.
3. Settings gets a **Sync** section: data repo field, token field (password type), **Connect**, status line (Synced at 7:15 PM, Saving, Offline, Not set up, or the error), **Sync now**, and **Forget on this device**.

## Stop 2
- `npm test`, `npm run check`, `npm run build`. Browser checks at 1280x800 and 375x812 with 0 console errors, including the Sync section with no token. Live GitHub sync is tested by the owner, since the agent never handles the token.
- Update `STATE.md`, `AGENTS.md`, `PLAN-5.md`. Commit, push, stop.

## Owner steps, in order
1. Make the app repo public. Settings, Pages, Source: GitHub Actions.
2. Create the private data repo, empty.
3. Create a fine-grained token: only the data repo, Contents read and write, an expiry you are happy with.
4. On the PC, open the Pages address, Settings, Sync: enter the repo and token, Connect. Then the same on the phone, and choose which board to keep if asked.
5. On the phone in Chrome: menu, Add to home screen (or Install app).
