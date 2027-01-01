**What the player will notice**
- New main menu: the six crowns' paintings fill the right side and change every few seconds, or pick one from the row of portraits. "See this realm's cards" opens that realm in the Compendium.
- New Compendium: a rail of realms, each opening on its king's painting, with much larger cards. Clicking (or right-clicking) a card opens a full page with everything it does and what each star level turns it into. Arrow keys step through the cards.
- How to play, Settings, the exit dialog, the realm picker, Direct Connect and the online crown lobby share the same new look, with larger text throughout. Esc now goes back to the menu from the Compendium and How to play.
- Fixed: the example cards on the "star track" rules page had unreadable star plates, and hovering them threw an error.

**For Nic**
- Nothing on the table changes. All menu styling hangs off a `.mm` class that only non-game screens carry, so pause, settings and leave-game look as they did when opened during a game.
- `patch.mjs`: the Exit Game and Play online anchors follow the new menu buttons; the Compendium click handler and hint replacement are gone because the source now does that itself; the player chip scales with the window.
- No new stats, achievements, save keys or network hosts. Nothing is needed outside this folder.
- Worth a look: Play online through the real lobby. The crown lobby was only checked with a simulated opponent.
