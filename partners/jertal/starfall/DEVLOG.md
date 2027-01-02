# starfall — Dev Log

**Status:** Published (onboarded 2026-09-30). Menu and Compendium redesign sent to Nic 2026-12-30, waiting for review. Root `starfall.html` is GENERATED from `source/starfall-standalone.html` by `patch.mjs` — never edit the root file.

## Now

## Next
- [ ] Live-test online over real PeerJS: app ↔ app and app ↔ website (lobby → crown pick → a full game → rematch → leave)
- [ ] Left deliberately (Nic's call, 2026-09-30): host doesn't validate guest prompt answers (dupes, min/max, option index) or declare mode; a double-click can send two resumes; Kaede's log line names the card taken into hand

## Done
- 2026-12-30 — menu refresh (nothing in a game changed): main menu with rotating king paintings (`MENU`), Compendium rebuilt as a realm rail + painted realm openings + a per-card reading page (`GAL.show/step/close`, `galPageHTML`), How to play on the same `.folio` layout, new picker placards with art, restyled settings/exit/online; rules-page star plates readable again and no longer throw on hover
- 2026-11-02 — Compendium sizing pass: Everything/Units views size cards from viewport HEIGHT so banner + 2 rows + next banner + half a card fit (`(100vh - 498px)/3.75`); each realm = `.galrow` of crown + courtiers, then a `.galrow` of units (units alone split ceil(n/2), extra on top); Kings/Courtiers filters use `.galgrid.big` (width-sized, ~204px at 1600w)
- 2026-11-02 — Compendium restyle: each realm wraps into two centered rows (`--cols` = ceil(n/2) inline on `.galgrid`, card width `--gw` sized for 6 per row, max 232px), medallion section banners, caption pills under cards, hover lift, and the star-level filter is now a coin selector (`.starpick`/`.sptrack`/`.spo`) instead of chips
- 2026-11-02 — readability pass: every dim brown/grey text color in source CSS brightened (star tooltip "INACTIVE — NEEDS…" line, inspector/gallery/setup footers, phase labels, pile notes, empty-slot labels, net box hints) and `--muted` #a3947a → #bcad8e
- 2026-10-03 — source of truth moved here from Nic's private `_dev/starfall/` (partner portal); `node partners/build.mjs jertal starfall` reproduces the shipped `starfall.html` byte-for-byte
- 2026-09-30 — online guest gets weather (fxInit on the first state snapshot of each game)
- 2026-09-30 — rules/AI pass and review fixes, all in `patch.mjs` (Emira's discount covers star pieces, Ryogen's star-cost tax removed, 80-turn draw only AI-vs-AI, White Lions/Oni read P.prevCard, Jarl shuffles only the discard, Taraldon's 4★ bonus survives lit power tiers, host validates guest resolveDefense, hotseat pass screen opaque, …)
- 2026-09-30 — online moved onto the library's LobbySDK (legacy 1-1 pattern): Play online opens the room browser; Direct Connect stays the fallback when the SDK is absent (standalone file)
- 2026-09-30 — onboarding: exit confirm, player chip, volume sliders, menu hover, 5 stats + per-king win stats, 8 achievements, covers (yours as Classic)

## Notes
**Menus vs. table:** `render()` puts `.mm` on the stage of every non-game screen and all menu CSS hangs off it (or off menu-only classes). The pause / settings / leave boxes are shared markup: `.ovbox` alone is the in-game look, `.mm .ovbox` the menu look. Menu sizes are stage pixels (1600x900); don't use vw/vh there, `fit()` already zooms the stage. The opening's title (`.intro .title`) shares one CSS rule with `.menuwrap h1` so it lands exactly on it; `MENU.dress()` hangs the paintings before the opening lifts.

**A new build:** copy your standalone HTML over `source/starfall-standalone.html`, then from the repo root:
```
node partners/build.mjs jertal starfall
npm test
```
Every replacement in `patch.mjs` must match exactly once or it throws and names the anchor — fix that anchor
(or delete the replacement if your build now does the same thing itself). The source is ~15 MB; git stores it
byte-for-byte (`-text` in `.gitattributes`), so don't worry about line endings.

**Online:** the patch's GLUE builds a stand-in data channel (`send`/`close` → LobbySDK, `onopen`/`onmessage`/`onclose`
fired from the SDK callbacks) and hands it to your `netBind`, so all your netcode (redacted snapshots, guest `do`
requests) runs unchanged. Messages sent before onConnected are buffered, not dropped.

**Stats:** hooks live in one `<script>` after the game's own: `render` is wrapped and `watch()` runs after each render.
Seat = 0 vs AI, NET host 0 / guest 1; hotseat only counts games_played. Per-king win stat keys are a literal map
(`WIN_KEYS`) because `npm test` only sees literal stat keys. Turn-based, so no P-pause; Esc already opens your pause.

Achievement / stat ids must stay in step with `entry.json` (`npm test` checks both directions).
Nic's cover renderer (`shoot-cover.js`) is in `work/tools/` on his machine (not committed).
