# Black Knight

A normal bundled game since 2.0: the launcher ships it like every other game. (Up to 1.x it was ~90 MB and was downloaded
separately from a GitHub release. 2.0 is 2.7 MB, so that is no longer needed.)

The game id stays `black_knight_16`, which is what stats, achievements and covers are stored under. Only the shipped file is
called `black_knight.html`, because the repo's `.gitignore` and the installer's exclusion list still name the old
`black_knight_16.html`.

## Working on it

```
cd partners/jertal/black_knight_16/source
npm install          # first time only
npm run build        # writes source/game.html
npm run dev          # writes work/black-knight-dev.html, the same game plus the test menu (Ctrl+Shift+D)
npm test             # rule checks
npm run sim          # balance: win rates by class, pact and quest
npm run cards        # balance: how much each card helps
```
Then, from the repo root:
```
node partners/build.mjs jertal black_knight_16     # source/game.html -> root black_knight.html, covers, games.json
npm test
```
Always run `npm run build` first: the arcade ships `source/game.html`, not the files in `src/`. Then play it from the Dev
Shelf and use **Request update**, like any other game.

| File | What it holds |
|---|---|
| `source/src/data.js` | every number: cards, enemies, classes, pacts, floors |
| `source/src/story.js` | quests and mysteries |
| `source/src/engine.js` | the rules, with no drawing code |
| `source/src/style.css`, `*.jsx` | the look and the screens |
| `source/src/app.jsx` | saving, settings, stats and achievements, exit confirm, player chip |
| `source/assets/` | art (AVIF) and fonts |

The test menu (jump to any fight or room, 500 HP and gold) is only in the `npm run dev` page: open
`work/black-knight-dev.html` in a browser. It keeps its own save. Players' games never carry test tools, so `patch.mjs` stops
if `source/game.html` has the menu in it.

Every text is an `[English, Portuguese]` pair. The Pickle layer is part of the source, so `patch.mjs` only copies the build
and checks that the layer is still in it.
