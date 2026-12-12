# black_knight_16 — Dev Log

**Status:** Published as an external release asset (`game-black-knight-v2`). Updates go through `SUBMISSION.json` — see README.md.

## Now

## Next
- [ ] Start your next build from v2 (`get-current.mjs` fetches it) or carry its `FloorClearScreen` last-floor branch over, or the ending is lost again
- [ ] `runStats.startTime` is never set, so the Game Over summary always reads "0m 0s"

## Done
- 2026-12-09 — v2 (Nic's side): beating the Floor 6 boss now shows a VICTORY screen + Return to Title (clears the run save) instead of "Descend to Floor 7" and a blank floor. `FloorClearScreen` branches when `FLOOR_THEMES[state.floor+1]` is missing; two PT strings added
- 2026-10-03 — partner folder created (partner portal): entry.json, covers, README.md, get-current.mjs

## Notes
The shipped build is byte-identical to the release asset (sha256 in `entry.json`). Its Forge confirm has confirm-on-left,
against the library's cancel-left / confirm-right rule — it was left alone because changing it needs a new build from you.
React/Babel load from unpkg, so the game needs internet; bundling them is a candidate for your next build.
