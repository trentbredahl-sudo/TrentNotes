# Fix: large buckets glitch on the phone, sidebar dies when zoomed out

For the coding agent. Do this before B5 and B6. It replaces the fix plan you proposed. Your diagnosis is right. Two of your fix steps change.

## Cause

`styles.css` has `will-change: transform` on `.board .note` and `.board .bucket`.

- That hint gives every note and every bucket its own GPU layer.
- Chrome does not draw such a layer below native resolution, however far the canvas is zoomed out. So a bucket that covers 370 pixels of screen at zoom 0.1 is still drawn at its full world size times the screen density.
- The owner's exported board has four buckets: 3694 x 3558, 3418 x 3494, 2990 x 2103 and 1167 x 934. On a phone with a density near 2.6 that is roughly 0.9 GB of texture when all four are on screen. The phone cannot hold that, so tiles go missing. The sidebar is a layer too, and it starves along with them.
- These buckets are not a mistake. Drawing a bucket while zoomed out makes one this size. Huge buckets are normal use and must work.
- The same hint also makes text blurry when zoomed in past 1x.

This was reasoned from the code, the board file and how Chrome draws layers. It was not reproduced on a phone.

## Changes

### 1. Remove the layer hints

- Delete both `will-change: transform` lines.
- Add no other layer hints anywhere under `.board`: no `translateZ`, no `translate3d`, no `backface-visibility`, no `will-change` on `.world`.
- **Keep `transform` for positioning buckets and notes. Do not switch buckets to `left` and `top`.** A plain 2D transform does not create a layer. Switching would add layout work every frame and split the drawing code in two for no gain.

Without the hint, Chrome draws only what is on screen, at the size it appears on screen. Cost then follows the screen, not the size of the world.

### 2. Borders that stay one screen pixel

Borders live inside the scaled world, so at zoom 0.1 a 1px border is a tenth of a pixel.

- In `view.ts`, when the zoom changes, set one CSS variable on `.world`: `--hair` = `1 / zoom` in px. Only write it when the zoom value actually changed.
- Replace `border` on notes and buckets with an inset shadow: `box-shadow: inset 0 0 0 var(--hair) <colour>`. A shadow repaints without layout. Changing `border-width` would re-lay-out every item on every zoom frame.
- Selected and drop-target states use the accent colour at `calc(var(--hair) * 2)`.
- The held state keeps its lift shadow. List both shadows in one `box-shadow` value.
- The resize handle's 3px lines become `calc(var(--hair) * 3)`.

### 3. Two small costs in the frame loop

- `frame()` calls `getComputedStyle` for the dot colour on every camera frame. Read it once at start-up and keep it.
- While dragging, `input.ts` calls `view.wake()` with no id, which wakes every item on every pointer move. Wake only the dragged item and its descendants.

### 4. Stray pinches on the shell

A pinch that lands on the top bar or the sidebar zooms the whole page. The fixed parts then sit half off screen, which looks like a broken sidebar.

- Add `touch-action: pan-x pan-y` to the top bar, the sidebar, the tool cluster, the menu and the toast.
- Leave the viewport meta tag alone. Do not add `user-scalable=no`.
- This bends the owner's "never block zoom" rule for the shell only. **Ask the owner before doing this step.** The tree already has its own text size buttons.

### 5. A stress board

Add `src/board/stress.ts` with a function that builds a board of 300 notes and 30 buckets, nested up to four deep, with the outermost bucket about 20,000 units wide.

- Load it when the address has `?stress=1`.
- **In stress mode, turn saving off completely.** It must never overwrite the owner's saved board.

## Done when

In desktop Chrome at 375 x 812, with the owner's `trent-notes-board.json` imported and then with the stress board:

1. The computed `will-change` of every note and bucket is `auto`.
2. At zoom 0.1 every bucket border is visible and steady while panning.
3. At zoom 4 note text is sharp.
4. Milestone 1 feel is unchanged: drag lag, squash, settle, ripple.
5. Time a scripted pan and a scripted zoom on the stress board with `requestAnimationFrame` and report the median and worst frame time. Report the numbers, not a verdict.
6. `test`, `check` and `build` pass.

Desktop Chrome cannot show a phone's GPU limits. So the real test is the owner's, on the phone, with both boards: zoom all the way out, pan and pinch, open and scroll the sidebar, then zoom all the way in. Do not call this fixed until the owner has done that.

## Not now

Do not rewrite the renderer. If the stress board is still rough on the phone after this fix, stop and report. The next steps, in order, would be hiding note text below zoom 0.3, then drawing far-zoom items on the existing canvas. Both stay inside `view.ts` and `dots.ts`.
