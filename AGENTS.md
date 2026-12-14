# TrentNotesApp

Personal notes and task board. Notes are bubbles on a huge zoomable canvas. Buckets nest inside buckets. Web app (Vite, TypeScript, Svelte 5), used on a Windows PC and an Android phone. Current plan: `PLAN-5.md` (index) with chunk files `PLAN-5A.md` and `PLAN-5B.md`. One chunk per fresh session. `PLAN.md`, `PLAN-2.md`, `FIX-rendering.md`, `PLAN-3.md` (`3A`, `3B`, `3C`) and `PLAN-4.md` (`4A`, `4B`) are finished and kept for reference.

## Layout
- `src/board/` is plain TypeScript and never imports Svelte or TipTap. `model`, `settle`, `spring`, `camera`, `face`, `snap`, `links`, `strings`, `doc`, `lists`, `pmdoc`, `tints`, `select`, `sync`, `boards`, `checks`, and `markdown` are pure (no DOM) and unit tested.
- TipTap is used only inside `src/notepad/`.
- `src/sync/` talks to GitHub (`github.ts`, plain fetch) and runs the sync rules (`controller.ts`, tested with a fake repo in `tests/sync-controller.test.ts`). The token lives only in the browser (`tna.sync.token`). Agents never ask for, read or handle it.
- `public/sw.js` (offline) and `public/manifest.webmanifest` make the app installable. Icons come from `node scripts/make-icons.mjs`.
- `src/board/project.ts` (pure) builds project boards: the State pad, the six stage buckets and their flow arrows, and adds, finds and moves cards.
- `tools/board.mjs` is the agents' board writer (Node built-ins only; it loads `src/board/*.ts` through Node's type stripping). It works on the local clone `C:/GeneralProjects/TrentNotesData` and commits and pushes each change. The workspace `AGENTS.md` ("Tracking") has the rules.
- `src/App.svelte` is only the shell (top bar and tool cluster).
- All colours are CSS variables at the top of `src/styles.css`.

## Run
- `npm run dev` (reachable from the phone at `http://<PC address>:5173`)
- `npm test`, `npm run check`, `npm run build`
- Every push to `main` publishes to GitHub Pages (`.github/workflows/pages.yml`) at `https://trentbredahl-sudo.github.io/TrentNotes/` (public repo `trentbredahl-sudo/TrentNotes`).
- The app repo is meant to be public: no notes, tokens or personal data in it. Commits use the GitHub no-reply email (set in this repo's local git config).

## Data rules
- Board data is plain JSON (`Item`, `Block`, `Col`, `Link`, `OptionList`, `Board`, `Camera` in `src/board/types.ts`). No classes, functions or DOM refs. It must survive a JSON round trip.
- `parent` is the truth for structure. Positions only say where things are drawn.
- `parent` changes only on drop, bucket create, or bucket delete. Settle never changes it.
- Data holds where an item should be. The view springs toward it each frame. Never animate by editing data gradually.
- No em dashes in text the app shows.
