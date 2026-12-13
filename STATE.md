# STATE

## Now
Milestone 2 built in one go (capture bar with bucket picker, details tree, zoom to item). Waiting for the owner to try it on PC and phone.

## Milestone 2 (code written, not yet seen in a browser)
- "Add to" picker in the top bar: new notes go into the chosen bucket (placed under its children, bucket grows). It follows the selection.
- Details panel ("Details" button): left sidebar on desktop, bottom sheet on phone. Canvas is the root, buckets are folders (listed first), notes are files. Chevrons expand and collapse. Filter field. A- and A+ buttons change text size.
- Tap selects. Double click or double tap zooms the camera to the item (spring). Hold 0.5s renames in place. There is no double click zoom on the canvas itself.
- Tests: 28 pass (added tree ordering, filter, ancestors, picker labels). Not verified in a browser.

## Before: Milestone 1
Milestone 1 was finished and accepted by the owner.

## What works
- Pan, wheel zoom, pinch zoom centred on cursor or fingers. Dot grid moves with the canvas.
- Top field adds a note at the view centre. Notes lag, stretch and settle (springs 220/22 resting, 600/40 held).
- Draw bucket, move by title strip, corner resize, rename, delete, select, arrow keys.
- Nesting by centre point, drop highlight, depth shading, path strip, moving a bucket carries its contents.
- Settle: buckets grow to fit, overlaps push apart with the same spring.
- Dot ripple (at most 3px, fresh each frame), "Fit all" with a camera spring (120/16), reduced motion snaps everything and disables squash and ripple.
- A still screen does no DOM writes or canvas drawing (the frame loop returns early).

## Verified
- Automated: 23 unit tests, `check` and `build` all pass.
- By the owner by hand on PC and phone: chunk 1 (feel) and chunk 2 (buckets, nesting, settle) both "work perfectly".

## Not verified
- Ripple, Fit all and reduced motion: not yet tried by the owner. The agent had no browser, so none of it was clicked through by the agent. Verified by reading code and unit tests only.
- Phone-width layout of the top bar with the extra buttons.
- Console errors were not read by the agent.

## Visual choices (one line each)
- Dark neutral palette, all in CSS variables: quiet canvas tool, owner has not picked colours (draft).
- One accent (light blue): only for selection, drop target, draw mode, focus. Keeps the accent meaningful.
- Dot grid and spring motion are the identity. No gradients, glow or icons.
- Only the dragged item has a shadow: it marks real lift.
- Deeper buckets are slightly lighter so layers read at a glance.
- Buttons are real elements, 44px tall, with visible focus rings.

## Open
- GitHub: `origin` is https://github.com/trentbredahl-sudo/TrentNotesApp (plain git push works; `gh` not signed in).
- Palette is a draft, awaiting the owner's choice.
