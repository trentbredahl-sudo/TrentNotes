# TrentNotesApp

Personal notes and task board. Notes are bubbles on a huge zoomable canvas. Buckets nest inside buckets. Web app (Vite, TypeScript, Svelte 5), used on a Windows PC and an Android phone. It is also the tracker for every project in `C:\GeneralProjects`. This app's own state, bugs and features are on its TrentNotesApp board (`node tools/board.mjs show TrentNotesApp`); history is in `git log`.

## Git
- `origin` is the public `trentbredahl-sudo/TrentNotes`; plain `git push` works (`gh` is not signed in).
- `old-private` is the old private repo with the pre-rewrite history, which contains the personal email. Never push to it, never merge it, and never make it public.

## Visual choices
- Dark neutral palette, all in CSS variables (a draft; the owner has not picked colours). One light-blue accent, only for selection, drop target, draw mode and focus.
- Dot grid and spring motion are the identity. Only the dragged item has a shadow. Deeper buckets are slightly lighter.
- Buttons are real elements, 44px tall, with visible focus rings.
- Compact board scale: note text defaults to 4, gaps and bucket padding are 7, the bucket header is 14, the default grid is 14 (Medium). Note padding is in em, so tiny text gets tiny margins. The Shrink board button is gone; `compact.ts` is no longer used by the app.
- Tidy layout (`tidy.ts`, used by `board.mjs tidy` and new cards): text 4, everything on the 14 grid, cards 133 wide, rows share a height, columns share a width, each flow stays in one row.
- Priorities use WoW rarity colours (Extreme is legendary orange). Agent questions are pink (`--ask`).

## Layout
- `src/board/` is plain TypeScript and never imports Svelte or TipTap. `model`, `settle`, `spring`, `camera`, `face`, `snap`, `links`, `strings`, `doc`, `lists`, `pmdoc`, `tints`, `select`, `sync`, `boards`, `checks`, `markdown`, `arrange`, `tidy`, `priority`, `asks`, `home`, `pics` and `compact` are pure (no DOM) and unit tested.
- TipTap is used only inside `src/notepad/`.
- `src/sync/` talks to GitHub (`github.ts`, plain fetch) and runs the sync rules (`controller.ts`, tested with a fake repo in `tests/sync-controller.test.ts`). The token lives only in the browser (`tna.sync.token`). Agents never ask for, read or handle it.
- `public/sw.js` (offline) and `public/manifest.webmanifest` make the app installable. Icons come from `node scripts/make-icons.mjs`.
- `src/board/project.ts` (pure) builds project boards: the State pad, the six stage buckets and their flow arrows, and adds, finds and moves cards.
- `tools/board.mjs` is the agents' board writer (Node built-ins only; it loads `src/board/*.ts` through Node's type stripping). It works on the local clone `C:/GeneralProjects/TrentNotesData` and commits and pushes each change. The workspace `AGENTS.md` ("Tracking") has the rules.
- Pictures: `src/board/pics.ts` has the rules (pure), `src/pictures.ts` keeps the files in IndexedDB under the hash of their contents. Sync puts them in `pictures/` in the private data repo. The original file is never changed: a crop is only numbers on the item.
- `src/board/requests.ts` (pure): agent requests on a card (`item.request`: text, turns with outcome and usage, branch). `RequestPanel.svelte` shows it (Format menu and right-click menu); the `R` node under a card is filled while it waits on an agent. `board.mjs requests` and `request-reply` are what the DailyDataDump runner uses.
- `testing.json` in the data repo: for each card in Ready to test / Fix ready to test, the project's main commit when it got there. Every `board.mjs` write keeps it current; `board.mjs testing` lists it and `testing-reset` restarts a card. The DailyDataDump Git tidy uses it to flag cards whose project changed since testing started. The app does not read it.
- `src/board/upkeep.ts` (pure) backs `board.mjs` upkeep commands: `finish`, `clear-ticked`, `clear-done` (to the recycle bin), `pad` and `logline`. The DailyDataDump pipeline runs the first three with no AI before its rollover.
- `src/board/home.ts` (pure) keeps the Home board's Agent changes log and Urgent questions bucket. Copies there have ids starting `uq-`; `board.mjs` refreshes them on every write and carries answers back.
- `locked: true` on a `BoardMeta` (in `boards.json`, set from the board list's Lock buttons) means the project is on the back burner: agents and git sweeps skip it. `node tools/board.mjs locked` lists them.
- `src/App.svelte` is only the shell (top bar and tool cluster).
- All colours are CSS variables at the top of `src/styles.css`.

## Run
- `npm run dev` (reachable from the phone at `http://<PC address>:5173`)
- `npm test`, `npm run check`, `npm run build`
- Every push to `main` publishes to GitHub Pages (`.github/workflows/pages.yml`) at `https://trentbredahl-sudo.github.io/TrentNotes/` (public repo `trentbredahl-sudo/TrentNotes`).
- Always publish: the owner tests on the phone from the live site. Once `npm run check` and `npm run build` pass, commit to `main` and push without asking (merge a work branch into `main` first). The owner has OK'd this; it is a personal app, not a sensitive production site. Still never push notes, tokens or personal data.
- The app repo is meant to be public: no notes, tokens or personal data in it. Commits use the GitHub no-reply email (set in this repo's local git config).

## Data rules
- Board data is plain JSON (`Item`, `Block`, `Col`, `Link`, `OptionList`, `Board`, `Camera` in `src/board/types.ts`). No classes, functions or DOM refs. It must survive a JSON round trip.
- `validateItem` in `storage.ts` drops fields it does not know. Publish the app before writing board data that uses a new field, or an open older app strips it.
- `parent` is the truth for structure. Positions only say where things are drawn.
- `parent` changes only on drop, bucket create, or bucket delete. Settle never changes it.
- Data holds where an item should be. The view springs toward it each frame. Never animate by editing data gradually.
- No em dashes in text the app shows.
