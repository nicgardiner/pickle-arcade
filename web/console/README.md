# 🥒 Pickle Arcade — Console Edition (`/xbox/`)

The gamepad-first version of the Pickle Arcade website, for playing on a TV: Edge on Xbox
first, but any browser with a controller works. Live at
`https://nicgardiner.github.io/pickle-arcade/xbox/`.

## It updates itself

There are no console copies of games. The Console Edition is a **shell** (this folder) that:

- reads the website's own `games.json` and lists every entry with `"gamepad": true`;
- plays the website's own game page (`../<fileName>`) inside a full-screen same-origin `<iframe>`.

`web/build-site.mjs` copies this folder to `site/xbox/` and injects `web/console-bridge.js` as the
first script of every `"gamepad": true` game page. So a game update, a new game, a cover change or
a new achievement reaches the console on the same push to `main` that updates the website. Saves,
stats, achievements, favourites, recently played, playtime and the player name are the website's
own localStorage keys, shared by both editions in the same browser.

| File | Role |
|---|---|
| `index.html` | The shell: Continue Playing / Favorites / All Games, category chips (LB/RB), game info sheet (stats, playtime, achievements, global top 10, favourite), profile (name/emblem), the frame games run in, hold-☰-to-exit, the "Use game controls" helper. |
| `console.css` | 10-foot styles (scale with the screen, no scrollbars). |
| `console-pad.js` | Shell-only pad helper: `Pad` (buttons/axes/rumble, right-stick axis detection), `PadNav` (spatial focus navigation, `[data-pad-layer]` modals), `PadGlyph` (Xbox badges). `?pad=1` on the shell shows a live controller readout. |
| `../console-bridge.js` | In each game frame: `window.close()` → back to the grid; `navigator.getGamepads()` falls back to the shell's pads (a fresh frame may be refused its own) and remaps a right stick found on axes other than 2/3; announces `gamepadconnected`. Inert outside the console. |

Players get to it from the main site: `web/console-redirect.js` sends consoles and TV browsers here
by user agent, remembers the choice, and offers the switch when a controller appears. `?console=1`
forces it; `?noconsole=1` (or *Switch to the desktop website* in the profile sheet) opts out.

## Shell controls

D-pad / left stick move · **A** play · **X** game info · **Y** profile · **LB / RB** category ·
**B** back · right stick scrolls. In a game: the game's own controls; **hold ☰** (about a second)
always returns to the grid, and every game's own Exit does too.

## ⚠️ Edge on Xbox: "Use game controls"

Edge starts in **cursor mode**: the controller drives the pointer and the page's Gamepad API sees
nothing. Press **☰** on the controller (or the browser's **···** menu) and turn on **Use game
controls**. The shell detects this and shows the steps. The setting resets on every page load,
which is why games run in a frame instead of navigating the tab.

## The gamepad standard (every game with `"gamepad": true`)

New games get this during onboarding (game-onboarder Step 4f; partner onboarder 6j). `npm test`
check 13 fails `"gamepad": true` without real pad code and warns about pad code without a flag.
Third-party games (derpy_bird, cup-of-duck, hq_full, backrooms, rhino, switch_hunter) carry their pad
code in one `<!-- PICKLE GAMEPAD START/END -->` block: a fresh drop of such a game loses it, so paste it
back (re-apply notes: `_dev/console-2026-12-18/thirdparty-*/REPORT.txt`) — check 13 catches a lost block.

- Xbox labels, standard mapping. **A** confirm / primary; **B** back in menus (never destructive);
  **☰** pause / resume; **⧉ View** map, scores or controls (never quit); left stick + D-pad move
  and navigate; right stick camera/aim (squared response); **RT/LT** analog where it matters;
  **LB/RB** cycle. Radial deadzone ~0.18, analog ramps from 0 at its edge. Board/card games: a
  D-pad cursor where A does what a click does. Online: the pad plays the local seat only.
- Local multiplayer never needs a keyboard: one pad per player (lowest pad index = P1), or pass the
  pad for turn-based play. A mode that can do neither refuses to start on the console
  (`window.__pickleConsole`) and says why. (Sandfall local versus, Poke Clash 2-player.)
- Every screen works on the pad (title, modes, settings, pause, results, the game's own room
  browser); pad → synthetic arrow/Enter/Escape keys on menus is the easy pattern. A button held
  across a screen change, or a stick held into a new menu, is ignored until released / centred.
- Nothing gated on the mouse or on pointer lock (a framed page can be refused it).
- Pad-only UI only when a pad is detected; Controls page with a **Keyboard & mouse | Controller**
  toggle at the bottom. Existing key prompts swap to pad buttons; never add new hint text.
- Exit ends in `window.close()` (the console turns it into "back to the grid").

## Testing

`node web/build-site.mjs`, then
`node_modules/electron/dist/electron.exe _dev/console-2026-12-18/harness/sweep.mjs [gameId …] [--shell]`
serves `site/` locally, drives `xbox/` with a fake pad (muted, offline), launches each game,
checks the bridge, takes screenshots, and exits by hold-☰ and by the game's own `window.close()`.
