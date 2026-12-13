# STATE

## Now
Chunk 2 (steps 3 to 5: buckets, nesting, settle) built. Waiting for the owner to try drawing, nesting and crowding a bucket on PC and phone. Next chunk: steps 6 and 7 (ripple, Fit all, reduced motion, tuning, final checks).

## Works
- Chunk 1: camera, dot grid, pan, wheel zoom, pinch, spring notes with squash, new-note field. Owner tried it and said it feels good.
- Chunk 2 (code written, not yet seen in a browser): Draw bucket mode, move by title strip, corner resize, rename (double click or tap, Enter, F2, Rename button), delete, select, arrow keys, nesting with drop highlight, depth shading, path strip, settle (grow and push).
- Tests: 21 pass (camera, spring, model, settle, seed round trip). `check` and `build` pass.

## Not verified
- Nothing from chunk 2 has been seen in a real browser or on the phone.

## Notes
- Drawing a bucket runs `reparent` before `adoptInto`, because `adoptInto` needs the new bucket's parent to find its siblings.
- Spring and squash numbers unchanged from chunk 1 (owner approved the feel).
- GitHub: `origin` is https://github.com/trentbredahl-sudo/TrentNotesApp (plain git push works; `gh` is not signed in).
