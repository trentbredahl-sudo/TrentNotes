# STATE

## Now
Chunk 1 (steps 0 to 2) built, waiting for the owner to try it on PC and phone. Owner then decides spring tuning. Next chunk: steps 3 to 5 (buckets, nesting, settle).

## Works (checked by tests, check and build only)
- Camera, dot grid, pan, wheel zoom, pinch, note dragging with spring lag and squash, new-note field.
- Tests: camera, spring, seed JSON round trip. `check` and `build` pass.

## Not verified
- Nothing has been seen in a real browser or on the phone yet.

## Open
- GitHub: `gh` is not signed in in the agent shell. No remote yet.
- Spring and squash numbers are first guesses (see `spring.ts`, `view.ts`).
