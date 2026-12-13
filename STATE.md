# STATE

## Now
Milestone 1 code is complete (steps 0 to 7 done on the code side). Waiting for the owner's final try on the Android phone, with the new dot ripple and "Fit all". Do not call the milestone finished until they have.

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
