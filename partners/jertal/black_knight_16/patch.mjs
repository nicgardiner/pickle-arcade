// Ships Jertal's Black Knight build as the root black_knight.html.
// node partners/jertal/black_knight_16/patch.mjs <outFile>   (partners/build.mjs runs it)
// Black Knight is built from source/src with esbuild, so its Pickle layer (player chip, exit confirm, GameSDK calls,
// audio settings, screen scaling) lives in that source and there is nothing to patch in here. This only checks that the
// built page still carries it. source/game.html is made by `npm run build` in source/: rebuild it after any change.
import fs from 'node:fs';
const h = fs.readFileSync(new URL('./source/game.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
for (const s of ['id="gl-player-chip"', 'id="gl-exit-confirm"', 'id="gl-exit-no"', 'id="gl-exit-yes"', 'gl-exit-btn', 'window.close()', 'window.GameSDK'])
  if (!h.includes(s)) throw new Error(`source/game.html has lost ${s}: run npm run build in source/`);
for (const s of ['DEV_FIGHT', 'Dev menu'])   // the test menu belongs in `npm run dev` only
  if (h.includes(s)) throw new Error(`source/game.html has the test menu in it (${s}): run npm run build in source/`);
fs.writeFileSync(process.argv[2], h);
