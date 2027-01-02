# black_knight_16 — Dev Log

**Status:** 2.0 is merged: a normal bundled game, on the website and in the next launcher update.

## Now

## Next
- [ ] Sync the fork before the next change (Nic's side touched the build: see Done, 2027-01-01)

## Done
- 2027-01-01 — (Nic's side) Test menu left the player's game and moved to its own page: `npm run dev`. Loading screen added (`splash.html`). Played a fight in the real launcher: stats and achievements arrive
- 2026-12-30 — Back to a normal bundled game, now that it is small enough: ships as `black_knight.html`, `external`/`download` dropped from entry.json, `patch.mjs` added, `get-current.mjs` removed
- 2026-12-30 — **2.0**, rebuilt from a clean source project in `source/` (see README.md):
  - Look: parchment, gold and crimson over brightened floor art, much larger text that scales with the window, drawn icons, numbers and hits shown on the fighters instead of a combat log. Story, mystery and card text cut to short lines, EN and PT-BR.
  - Size: 89.3 MB → 2.65 MB (AVIF art; React and the fonts are bundled, so it runs offline).
  - Fixed rules: draw cards replaced the hand; multi-hit moves hit once; levels never went up; cards were lost or doubled between enemies; the Warchief never stopped using War Cry; Exposed, Weakened and several enemy traits did nothing; mystery text could differ from the result; Game Over summary was empty; some fights never ended.
  - Balance: every class, pact, quest and card tuned with `test/sim.mjs`. The test bot wins 28–43% by class.
  - New: potion belt (3), 1 Mana every turn so every class can cast, true damage shown on enemy intents, pick 1 of 3 cards, travel through cleared rooms, keys 1–0 / E / arrows.
  - 1.x settings, bestiary and saves carry over (a saved run restarts at the top of its floor). Same stat and achievement ids.
- 2026-12-09 — v2 (Nic's side): beating the Floor 6 boss now shows a VICTORY screen + Return to Title (clears the run save) instead of "Descend to Floor 7" and a blank floor. `FloorClearScreen` branches when `FLOOR_THEMES[state.floor+1]` is missing; two PT strings added
- 2026-10-03 — partner folder created (partner portal): entry.json, covers, README.md, get-current.mjs

## Notes
Balance numbers come from a bot (a small look-ahead player), so read them as a comparison between options, not as real players' win rates.
Test menu: `npm run dev`, then Ctrl+Shift+D in `work/black-knight-dev.html` (jump to any fight or room). Not in the player's game.
