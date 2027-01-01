**Black Knight goes back to being a normal game**

We're changing Black Knight from its separate release format back to a normal game that ships with the launcher like everything else, because the file is so much smaller now: 89 MB is down to 2.7 MB. This pull request already makes that change:
- `entry.json` no longer has `external`, `download` or `installSizeMB`, and the folder now has `source/` and `patch.mjs` like the other games.
- The shipped file is `black_knight.html`. The old name, `black_knight_16.html`, is excluded by name in `package.json` (`build.files`) and `.gitignore`, so under that name the installer would have left the game out. The game id is still `black_knight_16`, so stats, achievements and covers are unaffected.
- Nothing outside the partner folder has to change for it to ship.

**Optional cleanup on your side, whenever you like**
- The old name can go from `.gitignore`, `package.json` and `test/verify.mjs` (`REQUIRED_EXCLUSIONS` and `ROOT_ALWAYS`).
- Players who installed 1.x still have the 89 MB file in their `games` folder in userData. Nothing uses it any more, so the launcher could delete it.
- Please keep the `game-black-knight-v2` release up for now: launchers that haven't updated still download from it.

**About the check's warnings**
- `process.` is only in the build and test scripts and `patch.mjs`, which never ship.
- The new hosts are links in the font licences, npm's lock file, and a web address inside React's error messages. The game contacts none of them and now runs fully offline.
- Save keys are unchanged from 1.x: `bk_save`, `bk_settings`, `bk_bestiary_seen`.

**Worth a look:** one fight through the real launcher, to see stats and achievements arrive. They were only checked against a stand-in GameSDK.
