const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, session, webFrameMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const { spawn, execFile } = require('child_process');
const { pathToFileURL } = require('url');
const { autoUpdater } = require('electron-updater');
const { createPlayerDataStore } = require('./playerdata-store');
const { createCoverThumbs } = require('./cover-thumbs');

// ── GPU / rendering ────────────────────────────────
// Some machines (older laptops, integrated Intel GPUs, stale drivers) get put
// on Chromium's GPU blocklist and fall back to CPU/software rendering. That
// makes launcher SCROLLING stutter badly even though games (a single <canvas>)
// still run fine. Forcing acceleration back on restores smooth scrolling.
// These must run before app-ready. Safe and reversible: if a machine has a
// genuinely broken GPU driver, just delete these three lines.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
// Laptops with two GPUs (Intel/AMD integrated + an NVIDIA/AMD card) often got the weak integrated one, which halved
// frame rates in the 3D games and, on Nic's machine, gave Chromium a jittery ~56 Hz frame clock (steady micro-stutter).
// This asks for the discrete GPU for the whole app — launcher and game windows share one GPU process, so it can't be
// per-game. No effect on single-GPU machines; costs battery on a hybrid laptop while the app is open.
app.commandLine.appendSwitch('force_high_performance_gpu');

// ── Auto-updater ───────────────────────────────────────────────
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

// Forward every stage of the update lifecycle to the launcher window so the UI
// can show a progress bar and — importantly — surface errors instead of
// silently hanging on "Downloading…". launcherWin is assigned later; these
// closures only read it when an event fires, well after it's set.
function sendUpdateStatus(payload) {
  try {
    if (launcherWin && !launcherWin.isDestroyed()) {
      launcherWin.webContents.send('update-status', payload);
    }
  } catch {}
}

autoUpdater.on('checking-for-update', () => sendUpdateStatus({ type: 'checking' }));
autoUpdater.on('update-available', (info) =>
  sendUpdateStatus({ type: 'available', version: info && info.version }));
autoUpdater.on('update-not-available', () => sendUpdateStatus({ type: 'none' }));
autoUpdater.on('download-progress', (p) => sendUpdateStatus({
  type: 'progress',
  percent: Math.round(p.percent || 0),
  transferred: p.transferred || 0,
  total: p.total || 0,
  bytesPerSecond: p.bytesPerSecond || 0,
}));

autoUpdater.on('update-downloaded', (info) => {
  sendUpdateStatus({ type: 'downloaded', version: info && info.version });
  dialog.showMessageBox({
    type: 'info',
    title: 'Update ready',
    message: 'A new version of Pickle Arcade has been downloaded. It will be installed when you quit.',
    buttons: ['Restart now', 'Later']
  }).then(({ response }) => {
    if (response === 0) autoUpdater.quitAndInstall();
  });
});

autoUpdater.on('error', (err) => {
  console.error('Auto-updater error:', err);
  sendUpdateStatus({ type: 'error', message: (err && (err.message || String(err))) || 'Unknown error' });
});

// Set display name before any getPath calls so userData folder is named correctly
app.setName('Pickle Arcade');

// ── Partner mode ───────────────────────────────────────────────
// An outside developer (partners/README.md) runs the launcher from source with
// _dev/partner.json present. The FILE's existence is what turns the safety side
// on (own userData, owner features off, leaderboard posts off) even if its
// contents are broken — a typo must never send his test runs into a real
// profile. Bad fields only disable the portal actions (PARTNER.error says why).
// userData must switch HERE: everything below (USERDATA_DIR, playerdata, the
// single-instance lock, Chromium's localStorage) derives from it. An explicit
// --user-data-dir (test harnesses) wins.
const PARTNER = (() => {
  const file = path.join(__dirname, '_dev', 'partner.json');
  if (app.isPackaged || !fs.existsSync(file)) return null;
  const p = { id: '', name: '', github: '', upstream: 'nicgardiner/pickle-arcade', error: '' };
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
    if (typeof j.partner === 'string' && /^[a-z0-9_-]+$/.test(j.partner)) p.id = j.partner;
    if (typeof j.github === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(j.github)) p.github = j.github;
    if (typeof j.upstream === 'string' && /^[\w.-]+\/[\w.-]+$/.test(j.upstream)) p.upstream = j.upstream;
    if (!p.id) p.error = '_dev/partner.json: "partner" must be your folder name under partners/';
    else if (!fs.existsSync(path.join(__dirname, 'partners', p.id))) p.error = `no folder partners/${p.id}`;
    else if (!p.github) p.error = '_dev/partner.json: "github" must be your GitHub login';
  } catch (e) { p.error = '_dev/partner.json does not parse: ' + e.message; }
  p.name = p.id ? p.id[0].toUpperCase() + p.id.slice(1) : '';
  try { p.name = JSON.parse(fs.readFileSync(path.join(__dirname, 'partners', 'partners.json'), 'utf8'))[p.id].name || p.name; } catch {}
  return p;
})();
if (PARTNER && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Pickle Arcade Partner'));
}

// Register covers:// as a privileged scheme so the renderer can load cover images
// from userData (user covers) or the app bundle (bundled covers).
// Must be called before app is ready.
protocol.registerSchemesAsPrivileged([
  { scheme: 'covers', privileges: { secure: true, supportFetchAPI: true, bypassCSP: true } },
]);

// ── Directory constants ────────────────────────────────────────
const LIBRARY_DIR     = __dirname;
const COVERS_DIR      = path.join(LIBRARY_DIR, 'covers');   // bundled covers (read-only in prod)
const GAMES_JSON      = path.join(LIBRARY_DIR, 'games.json'); // bundled game list
const CHANGELOG_JSON  = path.join(LIBRARY_DIR, 'changelog.json'); // What's New / patch notes

// User-writable data — survives every app update and reinstall
const USERDATA_DIR    = app.getPath('userData'); // e.g. AppData\Roaming\Pickle Arcade
const PLAYERDATA_JSON = path.join(USERDATA_DIR, 'playerdata.json');
const USER_GAMES_DIR  = path.join(USERDATA_DIR, 'games');   // imported game HTML files
const USER_GAMES_JSON = path.join(USERDATA_DIR, 'user-games.json');
// Per-game overrides for BUNDLED games (whose full metadata ships with the app and
// can't be rewritten). Stores user-customizable fields — currently the chosen cover
// (activeCoverType) and any designed custom covers (customCovers) — keyed by game id.
const USER_OVERRIDES_JSON = path.join(USERDATA_DIR, 'user-game-overrides.json');
const USER_COVERS_DIR = path.join(USERDATA_DIR, 'covers');  // all runtime covers live here
// Records the verified sha256 of each downloaded external game, keyed by fileName.
// Lets the launcher tell a current copy from a stale one without re-hashing big
// files on every launch, and auto-redownload when a game's sha256 changes.
const EXTERNAL_VERSIONS_JSON = path.join(USERDATA_DIR, 'external-versions.json');
// Town Builder saved worlds — one .json file per town, per user, survives updates.
const TOWNBUILDER_SAVES_DIR = path.join(USERDATA_DIR, 'townbuilder-saves');
// Scribble Sled free-draw sketches — one .json per sketch, same file-backed shape.
const SLED_SAVES_DIR = path.join(USERDATA_DIR, 'scribblesled-saves');

function readExternalVersions() {
  try { return JSON.parse(fs.readFileSync(EXTERNAL_VERSIONS_JSON, 'utf8')) || {}; }
  catch { return {}; }
}
function writeExternalVersion(fileName, sha256) {
  try {
    const m = readExternalVersions();
    m[fileName] = String(sha256).toLowerCase();
    fs.writeFileSync(EXTERNAL_VERSIONS_JSON, JSON.stringify(m, null, 2));
  } catch {}
}
// Stream-hash a file → Promise<hex sha256>. Used to verify (and backfill the
// manifest for) external game files downloaded before versioning existed.
function hashFile(filePath) {
  return new Promise((resolve) => {
    try {
      const h = crypto.createHash('sha256');
      const s = fs.createReadStream(filePath);
      s.on('data', (c) => h.update(c));
      s.on('end', () => resolve(h.digest('hex').toLowerCase()));
      s.on('error', () => resolve(null));
    } catch { resolve(null); }
  });
}

// Ensure all user directories exist
for (const dir of [USERDATA_DIR, USER_GAMES_DIR, USER_COVERS_DIR, TOWNBUILDER_SAVES_DIR, SLED_SAVES_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// ── One-time migrations ────────────────────────────────────────
// playerdata: move from old app-folder location to userData
const LEGACY_PLAYERDATA = path.join(LIBRARY_DIR, 'playerdata.json');
if (!fs.existsSync(PLAYERDATA_JSON) && fs.existsSync(LEGACY_PLAYERDATA)) {
  try { fs.copyFileSync(LEGACY_PLAYERDATA, PLAYERDATA_JSON); } catch {}
}

// Migrate legacy "arcade" cover variant → "minimalist" (the variant was briefly
// named "arcade"; "Arcade" is no longer a cover type). Rename any leftover
// "*.arcade.svg" in the user covers dir to "*.minimalist.svg" (don't clobber an
// existing minimalist cover).
try {
  for (const f of fs.readdirSync(USER_COVERS_DIR)) {
    if (!f.endsWith('.arcade.svg')) continue;
    const minimalistName = f.replace(/\.arcade\.svg$/, '.minimalist.svg');
    const minimalistPath = path.join(USER_COVERS_DIR, minimalistName);
    const arcadePath = path.join(USER_COVERS_DIR, f);
    if (!fs.existsSync(minimalistPath)) fs.renameSync(arcadePath, minimalistPath);
    else fs.unlinkSync(arcadePath);
  }
} catch {}

// Bundled covers → USER_COVERS_DIR (copy any that aren't there yet so user covers
// survive updates; a user-customised cover already in USER_COVERS_DIR is never overwritten)
try {
  const bundledCovers = fs.readdirSync(COVERS_DIR).filter(f => /\.(svg|png)$/.test(f));
  for (const f of bundledCovers) {
    const dest = path.join(USER_COVERS_DIR, f);
    if (!fs.existsSync(dest)) fs.copyFileSync(path.join(COVERS_DIR, f), dest);
  }
} catch {}

// ── Cover sync (every launch) ──────────────────────────────────
// covers:// serves from USER_COVERS_DIR, so a stale userData copy used to
// shadow every bundled-cover redesign (the old fix was a one-time reseed tag
// that had to be bumped by hand — and never was). Now, on every launch, any
// bundled cover whose CONTENT changed since the last sync is re-copied.
// Rules: user-authored custom covers (`*.custom*.svg`) are never touched, and
// a game's plain active `<id>.svg` is only refreshed while it actually shows
// default art — if it matches the minimalist variant (individually picked OR
// via the customize panel's display-only "all minimalist" mode, which by
// design does not write activeCoverType anywhere) it is left alone.
// (A function so partner mode's Build & play can re-run it after a build
// rewrites root covers/ mid-session.)
syncBundledCovers();
function syncBundledCovers() {
try {
  let games = [];
  try {
    const gd = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    games = Array.isArray(gd) ? gd : (gd.games || []);
  } catch {}
  // The user's chosen cover for BUNDLED games lives in USER_OVERRIDES_JSON,
  // not games.json — reading only games.json here once clobbered every
  // minimalist pick back to default art on relaunch.
  let ov = {};
  try { ov = JSON.parse(fs.readFileSync(USER_OVERRIDES_JSON, 'utf8')) || {}; } catch {}
  const coverType = {};   // id → 'default' | 'minimalist' | null (custom)
  for (const g of games) {
    const t = (ov[g.id] && ov[g.id].activeCoverType) || g.activeCoverType || 'default';
    coverType[g.id] = (t === 'default' || t === 'minimalist') ? t : null;
  }
  // Change detection is CONTENT-based (manifest of bundle hashes), NOT mtime:
  // Windows CopyFile preserves the source's mtime, so an active cover the user
  // just set from an old variant file *looks* older than the bundle and an
  // mtime rule would clobber their pick on every launch.
  const MANIFEST = path.join(USER_COVERS_DIR, '.bundle-sync.json');
  let man = {};
  try { man = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) || {}; } catch {}
  const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
  const readOr = (p) => { try { return fs.readFileSync(p); } catch { return null; } };
  let manDirty = false;
  for (const f of fs.readdirSync(COVERS_DIR)) {
    if (!/\.(svg|png)$/.test(f)) continue;
    if (/\.custom/.test(f)) continue;                 // never fight user art
    const bundleBuf = readOr(path.join(COVERS_DIR, f));
    if (!bundleBuf) continue;
    const bh = sha(bundleBuf);
    if (man[f] === bh) continue;                      // bundle art unchanged since last sync
    const dstPath = path.join(USER_COVERS_DIR, f);
    const isVariant = /\.(default|minimalist)\.svg$/.test(f);
    let write = true;
    if (!isVariant) {
      // plain `<id>.svg`/`<id>.png` doubles as the game's ACTIVE cover — leave
      // it alone unless the user is actually showing the default art
      const id = f.replace(/\.(svg|png)$/, '');
      const cur = readOr(dstPath);
      if (cur) {
        if (coverType[id] === null) write = false;    // custom cover equipped
        else {
          const minBuf = readOr(path.join(USER_COVERS_DIR, `${id}.minimalist.svg`));
          if (minBuf && minBuf.equals(cur)) write = false;  // displaying minimalist (incl. "all minimalist" mode)
        }
      }
    }
    if (write) {
      try {
        if (fs.existsSync(dstPath)) { try { fs.chmodSync(dstPath, 0o666); } catch {} }
        fs.copyFileSync(path.join(COVERS_DIR, f), dstPath);
        try { fs.chmodSync(dstPath, 0o666); } catch {}
      } catch {}
    }
    man[f] = bh; manDirty = true;
  }
  // A cover dropped from the bundle (e.g. a variant turned into a bonus cover) would
  // otherwise linger in userData and still list in the picker. The manifest only
  // names files that came from the bundle, so user art is never touched here.
  const bundled = new Set(fs.readdirSync(COVERS_DIR));
  for (const f of Object.keys(man)) {
    if (bundled.has(f)) continue;
    try { fs.rmSync(path.join(USER_COVERS_DIR, f), { force: true }); } catch {}
    delete man[f]; manDirty = true;
  }
  if (manDirty) { try { fs.writeFileSync(MANIFEST, JSON.stringify(man, null, 1)); } catch {} }
  // Invariant + self-heal: a game on a built-in variant must have its active
  // `<id>.svg` byte-equal to that variant. Repairs stale variants after a
  // bundle refresh, active covers clobbered in the past, and a bundle whose
  // plain `<id>.svg` shipped stale relative to its `.default.svg`.
  for (const g of games) {
    const t = coverType[g.id];
    if (!t) continue;                                 // custom cover equipped - never touched
    const vp = path.join(USER_COVERS_DIR, `${g.id}.${t}.svg`);
    const ap = path.join(USER_COVERS_DIR, `${g.id}.svg`);
    try {
      if (!fs.existsSync(vp)) continue;
      const v = fs.readFileSync(vp);
      const a = fs.existsSync(ap) ? fs.readFileSync(ap) : null;
      if (!a || !v.equals(a)) {
        // "all minimalist" is display-only (it never writes activeCoverType),
        // so a game reading as 'default' may legitimately be showing the
        // minimalist art - leave its active file alone in that case.
        if (t === 'default' && a) {
          const minBuf = readOr(path.join(USER_COVERS_DIR, `${g.id}.minimalist.svg`));
          if (minBuf && minBuf.equals(a)) continue;
        }
        if (a) { try { fs.chmodSync(ap, 0o666); } catch {} }   /* Windows copies propagate read-only */
        fs.copyFileSync(vp, ap);
        try { fs.chmodSync(ap, 0o666); } catch {}
      }
    } catch {}
  }
} catch {}
}

// Imported game files: if any HTML files in LIBRARY_DIR aren't bundled games,
// move them to USER_GAMES_DIR so they survive the first update.
try {
  let bundledFiles = new Set();
  try {
    const gamesData = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    const gamesList = Array.isArray(gamesData) ? gamesData : (gamesData.games || []);
    gamesList.forEach(g => {
      // games.json calls this field `fileName`. Reading `g.file` left bundledFiles EMPTY,
      // so this migration was copying every bundled game into USER_GAMES_DIR as well —
      // and open-game falls back to that copy whenever the LIBRARY_DIR file is missing.
      // Rename a game's file and the launcher would silently serve a months-old snapshot
      // instead of failing loudly. (That is how an early Vectordrome prototype ended up
      // shadowing the real game.)
      // lowercased, defensively: games.json and disk once disagreed on case for a
      // game (backrooms_Maze.html vs backrooms_maze.html — since renamed) and Windows
      // does not care, so an exact-match Set would treat such a game as un-bundled
      // and copy it anyway.
      if (g.fileName) bundledFiles.add(String(g.fileName).toLowerCase());
    });
  } catch {}
  const htmlFiles = fs.readdirSync(LIBRARY_DIR).filter(f =>
    f.endsWith('.html') && f !== 'index.html' && f !== 'splash.html' &&
    !bundledFiles.has(f.toLowerCase())
  );
  for (const f of htmlFiles) {
    const dest = path.join(USER_GAMES_DIR, f);
    if (!fs.existsSync(dest)) {
      try { fs.copyFileSync(path.join(LIBRARY_DIR, f), dest); } catch {}
    }
  }
} catch {}

// Black Knight was a ~90 MB download until 2.0 shipped it inside the app as black_knight.html,
// so the old copy is dead weight. Only the download itself goes: a small file, or a game the
// player imported under the same name, stays (an unreadable user-games.json also means keep).
try {
  const old = path.join(USER_GAMES_DIR, 'black_knight_16.html');
  if (fs.existsSync(old) && fs.statSync(old).size > 80e6) {
    const imported = fs.existsSync(USER_GAMES_JSON) ? JSON.parse(fs.readFileSync(USER_GAMES_JSON, 'utf8')) : [];
    if (!imported.some(g => String(g.fileName).toLowerCase() === 'black_knight_16.html')) fs.rmSync(old);
  }
} catch (e) { console.warn('[cleanup] old Black Knight download:', e.message); }

let launcherWin = null;
const gameWindows = new Map(); // gameId -> BrowserWindow
const coverThumbs = createCoverThumbs(path.join(USERDATA_DIR, 'cover-thumbs'));
let cardThumbW = 0; // width the grid asks for (first covers:// request with w=)
const lsCache = {}; // mirrors localStorage keys synced from game windows

// ── Window identity (security) ─────────────────────────────────
// Which game owns a webContents. This map — not the page URL — is the authority:
// a game page can navigate itself to `?gameId=anything` (or to index.html), but it
// can't change which BrowserWindow it lives in.
function gameIdOf(wc) {
  for (const [id, win] of gameWindows) {
    if (!win.isDestroyed() && win.webContents === wc) return id;
  }
  return null;
}
const isLauncher = (wc) => !!launcherWin && !launcherWin.isDestroyed() && wc === launcherWin.webContents;

// preload.js asks this (sync, before page JS) to pick the bridge: the launcher
// gets the full electronAPI, everything else the small game subset.
ipcMain.on('get-window-kind', (event) => {
  const launcher = isLauncher(event.sender);
  event.returnValue = { launcher, gameId: launcher ? null : gameIdOf(event.sender), partner: !!PARTNER };
});

// Keys a non-launcher window may write/remove in playerdata + the launcher's
// localStorage. Measured 2026-10-03 — everything game windows legitimately sync:
//   gl_<gameId>_stats / _achievements / _save   GameSDK (preload)
//   gl_<gameId>_lb_rank, gl_<gameId>__<mode>_lb_rank   leaderboard-sdk.js noteRank
//                                  (every board id in games.json starts with its gameId)
//   gl_global_achievements         GameSDK unlockAchievement / unlockGlobalAchievement
//   gl_fb_refresh / gl_fb_uid      leaderboard-sdk.js re-persists them after every token
//                                  refresh, and mints new ones only when it had none — so
//                                  accepted only while the launcher has none (or the same
//                                  value): a game can't replace the player's identity.
function windowMayWrite(wc, key, value) {
  if (isLauncher(wc)) return true;
  const k = String(key);
  const gameId = gameIdOf(wc);
  if (gameId && (k.startsWith(`gl_${gameId}_`) || k === 'gl_global_achievements')) return true;
  if ((k === 'gl_fb_refresh' || k === 'gl_fb_uid') && value !== undefined &&
      (!playerData[k] || playerData[k] === value)) return true;
  console.warn(`[ipc] blocked storage key ${JSON.stringify(k)} from ${gameId ? 'game ' + gameId : 'a non-game window'}`);
  return false;
}

// http(s) only, so a compromised renderer can't hand shell.openExternal a
// file:// or custom-protocol URL and get code execution. Returns
// shell.openExternal's promise, or false when the URL is refused. Throws on a bad URL.
function openHttpExternal(url) {
  const u = new URL(String(url));
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  return shell.openExternal(u.href);
}

// ── Navigation / window-open guards: EVERY window (launcher, games, dev shelf,
// splash, and any window added later). A page may only navigate within file://;
// window.open / target=_blank never creates an Electron window (which would
// inherit the preload with no gameId) — http(s) goes to the system browser.
// PeerJS / Firestore are fetch/WebSocket/WebRTC, not navigation, so unaffected.
app.on('web-contents-created', (_, wc) => {
  if (wc.getType() !== 'window') return;   // leave DevTools alone
  wc.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  wc.setWindowOpenHandler(({ url }) => {
    try { const p = openHttpExternal(url); if (p) p.catch(() => {}); } catch {}
    return { action: 'deny' };
  });
});

// ── Persistent player data ─────────────────────────────────────
// playerData mirrors all gl_* localStorage keys to disk so stats/achievements
// survive localStorage clears, app updates, and reinstalls. It is the only
// durable copy of everything the player has earned, so the read/write side
// lives in playerdata-store.js: atomic (tmp + rename) writes, a known-good
// playerdata.bak snapshot, recovery-instead-of-overwrite when the file is
// damaged, and debounced writes so a game spamming stats doesn't hammer the
// main process with a full-file write per key.
//
// NOTE: playerDataStore.data is a STABLE object reference — playerData is only
// ever mutated (playerData[k] = v / delete playerData[k]), never reassigned, so
// everything holding it (get-playerdata, get-game-backup, get-player-identity,
// the playtime clocks) keeps seeing live data across a recovery load.
const playerDataStore = createPlayerDataStore(PLAYERDATA_JSON, {
  debounceMs: 250,
  maxDelayMs: 1000,
});
const playerData = playerDataStore.data;
playerDataStore.load();

// Marks the data dirty and schedules an atomic write ~250ms later (never more
// than ~1s after the first pending change). Same name/signature as the old
// synchronous writer, so every existing call site is unchanged.
function savePlayerData() { playerDataStore.save(); }

// Write immediately if anything is pending. Called when a game window closes
// and when the app quits, so the last stat of a session can't be lost.
function flushPlayerData(opts) { playerDataStore.flush(opts); }

// Push a launcher-side key to disk AND into the launcher window's localStorage,
// firing the same 'game-storage-sync' event a game's own stat write would.
function pushLauncherKey(key, value) {
  playerData[key] = value;
  lsCache[key] = value;
  savePlayerData();
  if (launcherWin && !launcherWin.isDestroyed()) {
    launcherWin.webContents.executeJavaScript(
      `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});` +
      `window.dispatchEvent(new CustomEvent('game-storage-sync',{detail:{key:${JSON.stringify(key)}}}));`
    ).catch(() => {});
  }
}

// ── Playtime clocks (crash-proof) ──────────────────────────────
// Playtime used to be a single stopwatch variable in the launcher RENDERER,
// committed in one lump when the game window closed. Every hard exit dropped
// the whole session: PC shutdown, crash, task-kill, closing the launcher
// mid-game (that quits the app, so the close event had nobody to deliver to),
// or reloading the launcher. Two games open at once was worse — the single
// timer was overwritten, so one game got the other's minutes and the other got
// zero. The main process now keeps one clock per game window and flushes it to
// playerdata.json every tick, so a crash costs at most PLAYTIME_TICK_MS.
const PLAYTIME_TICK_MS  = 30000;
// A flush can never legitimately cover much more than one tick, so anything
// larger means the machine slept/hibernated with the game open — bank a tick
// and drop the gap rather than crediting eight hours of sleep as playtime.
const PLAYTIME_MAX_TICK = (PLAYTIME_TICK_MS / 1000) * 2;
const playtimeClocks = new Map(); // gameId -> { timer, last }

function flushPlaytime(gameId) {
  const clock = playtimeClocks.get(gameId);
  if (!clock) return;
  const now = Date.now();
  let elapsed = Math.floor((now - clock.last) / 1000);
  if (elapsed <= 0) return;
  clock.last += elapsed * 1000;              // keep the sub-second remainder
  if (elapsed > PLAYTIME_MAX_TICK) { elapsed = PLAYTIME_MAX_TICK; clock.last = now; }
  const key  = `gl_${gameId}_playtime`;
  const prev = parseInt(playerData[key] || '0', 10) || 0;
  pushLauncherKey(key, String(prev + elapsed));
}

function startPlaytimeClock(gameId) {
  stopPlaytimeClock(gameId);
  const clock = { last: Date.now(), timer: null };
  clock.timer = setInterval(() => flushPlaytime(gameId), PLAYTIME_TICK_MS);
  playtimeClocks.set(gameId, clock);
}

function stopPlaytimeClock(gameId) {
  const clock = playtimeClocks.get(gameId);
  if (!clock) return;
  flushPlaytime(gameId);
  clearInterval(clock.timer);
  playtimeClocks.delete(gameId);
}

// Quitting closes game windows, but do a belt-and-braces flush in case a
// clock is still running when the app tears down. Bank the playtime FIRST
// (stopPlaytimeClock → pushLauncherKey → savePlayerData marks dirty), then
// force the pending write to disk and refresh the .bak snapshot.
app.on('before-quit', () => {
  for (const id of [...playtimeClocks.keys()]) stopPlaytimeClock(id);
  flushPlayerData({ backup: true });
});
// Belt and braces: 'will-quit' fires after 'before-quit' and covers anything
// that dirtied the data during teardown.
app.on('will-quit', () => {
  flushPlayerData({ backup: true });
});

// ── Single-instance lock ───────────────────────────────────────
// A shortcut in _dev/<project>/_open/ starts us with --dev-open=<file>; when the launcher is
// already up it is handed over through the lock and opens there (see openDevTarget).
const DEV_OPEN = app.isPackaged ? '' : (process.argv.find(a => a.startsWith('--dev-open=')) || '').slice(11);
const gotLock = app.requestSingleInstanceLock({ devOpen: DEV_OPEN });
if (!gotLock) {
  // A second instance was launched — show a notice then quit immediately
  if (!DEV_OPEN) app.whenReady().then(() => {
    dialog.showMessageBoxSync({
      type: 'info',
      title: 'Pickle Arcade Already Running',
      message: 'Pickle Arcade is already open.',
      detail: 'Only one instance can run at a time. Check your taskbar.',
      buttons: ['OK'],
    });
  });
  app.quit();
} else {
  // sessionStorage never outlives a window, so nothing needs this folder across launches — but its database keeps
  // the names of sites the arcade PC visited until it compacts (see clearDevWebData). Only the lock holder, and
  // before app ready, so no running session has it open.
  try { fs.rmSync(path.join(USERDATA_DIR, 'Session Storage'), { recursive: true, force: true }); } catch (e) { console.warn('[startup] Session Storage:', e.message); }
}

// If a second instance tries to launch, focus the existing window
app.on('second-instance', (_e, _argv, _cwd, data) => {
  if (data && data.devOpen) { openDevTarget(data.devOpen); return; }
  if (launcherWin) {
    if (launcherWin.isMinimized()) launcherWin.restore();
    launcherWin.focus();
  }
});

// Ensure covers directory exists
if (!fs.existsSync(COVERS_DIR)) fs.mkdirSync(COVERS_DIR);

function createLauncher() {
  // ── Splash window — shown immediately, closed once launcher is ready ──
  const splashWin = new BrowserWindow({
    width: 380,
    height: 280,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    frame: false,
    transparent: false,
    resizable: false,
    center: true,
    backgroundColor: '#0a0a0f',
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  });
  splashWin.loadFile('splash.html');
  splashWin.setMenuBarVisibility(false);
  splashWin.setAlwaysOnTop(true); // stays visible while main window renders underneath

  // ── Main launcher window — hidden until renderer signals ready ──
  launcherWin = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'Pickle Arcade',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#0a0a0f',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  launcherWin.loadFile('index.html');
  launcherWin.setMenuBarVisibility(false);
  launcherWin.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      launcherWin.webContents.toggleDevTools();
    }
  });

  // Renderer calls api.notifyReady() after init() completes.
  // Show the main window immediately (it renders under the splash),
  // then close the splash after 500ms so it's fully settled.
  ipcMain.once('launcher-ready', () => {
    launcherWin.maximize();
    launcherWin.show();
    if (DEV_OPEN) openDevTarget(DEV_OPEN);
    // Once things settle, draw the covers nobody has asked for yet, so the next
    // style switch finds them ready. Waits while any game is running.
    setTimeout(() => {
      if (!cardThumbW) return;
      coverThumbs.prewarm([USER_COVERS_DIR], cardThumbW, () => gameWindows.size > 0 || devWindows.size > 0)
        .catch(e => console.warn('[cover-thumbs] prewarm:', e.message));
    }, 5000);
    setTimeout(() => {
      if (!splashWin.isDestroyed()) splashWin.close();
    }, 500);
  });

  launcherWin.on('closed', () => {
    launcherWin = null;
    if (!splashWin.isDestroyed()) splashWin.close();
    app.quit();
  });
}

app.whenReady().then(() => {
  // Check for updates (only runs in packaged production builds)
  if (app.isPackaged) autoUpdater.checkForUpdatesAndNotify();

  // Partner mode: a "Pickle Arcade Partner" desktop + Start-menu icon that starts this checkout,
  // so `npm start` is a one-time step. Made once (a deleted icon stays deleted); an existing one is
  // re-pointed every launch so a moved checkout heals. Skipped for harness runs (--user-data-dir).
  if (PARTNER && process.platform === 'win32' && !app.commandLine.hasSwitch('user-data-dir')) {
    const made = path.join(app.getPath('userData'), 'partner-shortcut-made');
    const link = { target: process.execPath, args: `"${__dirname}"`, cwd: __dirname,
      icon: path.join(__dirname, 'build', 'icon.ico'), iconIndex: 0, description: 'Pickle Arcade (partner mode)' };
    for (const dir of [app.getPath('desktop'), path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')]) {
      const lnk = path.join(dir, 'Pickle Arcade Partner.lnk');
      const exists = fs.existsSync(lnk);
      if (!exists && fs.existsSync(made)) continue;
      try { shell.writeShortcutLink(lnk, exists ? 'update' : 'create', link); } catch (e) { console.warn('[partner] shortcut:', e.message); }
    }
    try { fs.writeFileSync(made, ''); } catch {}
  }

  // ── Permissions: game allowlist ───────────────────────────────
  // Before these handlers existed Electron auto-granted everything, so the
  // allowlist has to keep the capabilities games already rely on: pointer lock,
  // fullscreen, and clipboard — plus 'media', which Electron denies for
  // getUserMedia in file:// windows unless the session says otherwise (Dub Club
  // and any future recording game need it). Everything else — geolocation,
  // notifications, midi, HID, … — stays denied. The check handler is what makes
  // enumerateDevices() return real device LABELS instead of blank strings.
  const GAME_PERMISSIONS = new Set(['media', 'pointerLock', 'fullscreen', 'clipboard-read', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(GAME_PERMISSIONS.has(permission)));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => GAME_PERMISSIONS.has(permission));
  clearDevWebData();     // a Dev Shelf / Classic Arcade window that died with the launcher left its web data behind

  // covers:// protocol — serves from USER_COVERS_DIR (user-customised or seeded bundled covers).
  // This keeps cover loading working in production where __dirname is inside a read-only asar.
  protocol.handle('covers', async (request) => {
    // Without standard: true, url is opaque: 'covers://void_assault_v2.svg'
    // Strip scheme and any query string to get the bare filename.
    const [urlPath, query] = request.url.replace(/^covers:\/\/\/?/, '').split('?');
    const raw = decodeURIComponent(urlPath);
    // `w=<px>` asks for a ready-made bitmap at least that wide instead of the SVG.
    const w = Number(new URLSearchParams(query || '').get('w')) || 0;
    // Harden against path traversal: path.basename() strips any directory or
    // "../" components, so covers://../../<file> cannot escape the covers dirs.
    // Covers are only ever .svg / .png, so reject anything else.
    const fileName = path.basename(raw);
    if (!/\.(svg|png)$/i.test(fileName)) return new Response(null, { status: 400 });
    // Check userData covers first (user-saved or seeded), fall back to bundled covers dir
    const candidates = [
      path.join(USER_COVERS_DIR, fileName),
      path.join(COVERS_DIR, fileName),
    ];
    for (const filePath of candidates) {
      try {
        // Async read: a burst of 26 cover requests (fresh launch / style switch)
        // used to serialize through readFileSync on the main-process event loop,
        // so covers popped in one at a time. readFile lets them overlap.
        const data     = await fs.promises.readFile(filePath);
        if (w && filePath.endsWith('.svg')) {
          if (!cardThumbW) cardThumbW = w;
          const webp = await coverThumbs.get(data, w);
          if (webp) return new Response(webp, { headers: { 'Content-Type': 'image/webp' } });
        }
        const mimeType = filePath.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
        // Let Chromium cache the decoded cover so re-renders / scrolling don't
        // trigger fresh fetches + synchronous disk reads. Cache busting is handled
        // by the `?v=<timestamp>` query the renderer appends when a cover changes,
        // so a long max-age is safe (a different URL is requested after an edit).
        return new Response(data, {
          headers: {
            'Content-Type': mimeType,
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
      } catch {}
    }
    return new Response(null, { status: 404 });
  });

  createLauncher();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!launcherWin) createLauncher(); });

// ── IPC: Games metadata ────────────────────────────────────────
ipcMain.handle('get-games', () => {
  let bundled = [];
  let userGames = [];
  try {
    const gamesData = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    bundled = Array.isArray(gamesData) ? gamesData : (gamesData.games || []);
  } catch {}
  try { userGames = JSON.parse(fs.readFileSync(USER_GAMES_JSON, 'utf8')); } catch {}
  // Merge persisted per-game overrides (e.g. user-chosen cover) onto bundled metadata,
  // so customizations to bundled games survive relaunch.
  let overrides = {};
  try { overrides = JSON.parse(fs.readFileSync(USER_OVERRIDES_JSON, 'utf8')) || {}; } catch {}
  for (const g of bundled) {
    const o = overrides[g.id];
    if (o && typeof o === 'object') Object.assign(g, o);
  }
  return [...bundled, ...userGames];
});

// ── IPC: Per-game update tracking ──────────────────────────────
// Fingerprints every game (its raw games.json / user-games.json entry plus
// the game file's bytes) and stamps the current time whenever a fingerprint
// changes, so the renderer can sort by "Recently updated". Stamps live in
// userData, so they survive app updates — which is exactly when they change.
const GAME_UPDATES_JSON = path.join(USERDATA_DIR, 'game-updates.json');
let gameUpdatesCache = null; // { gameId: updatedAt-ms }, computed once per run

ipcMain.handle('get-game-updates', () => {
  if (gameUpdatesCache) return gameUpdatesCache;
  let bundled = [];
  let userGames = [];
  try {
    const gamesData = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    bundled = Array.isArray(gamesData) ? gamesData : (gamesData.games || []);
  } catch {}
  try { userGames = JSON.parse(fs.readFileSync(USER_GAMES_JSON, 'utf8')) || []; } catch {}

  let stored = null;
  try { stored = JSON.parse(fs.readFileSync(GAME_UPDATES_JSON, 'utf8')); } catch {}
  // First run ever: baseline everything at 0 (unknown) instead of stamping the
  // whole library as freshly updated the day this feature arrives.
  const firstRun = !stored || typeof stored !== 'object';
  if (firstRun) stored = {};

  const next = {};
  const result = {};
  for (const g of [...bundled, ...userGames]) {
    if (!g || !g.id) continue;
    // User-customizable cover fields don't count as a game update.
    const { activeCoverType, customCovers, ...entry } = g;
    const h = crypto.createHash('sha256').update(JSON.stringify(entry));
    // External games update via their games.json entry (download.sha256
    // changes), so the entry alone is the fingerprint — hashing the local
    // file would stamp "updated" the moment the user merely installs it.
    if (!g.external && g.fileName) {
      for (const dir of [LIBRARY_DIR, USER_GAMES_DIR]) {
        try { h.update(fs.readFileSync(path.join(dir, g.fileName))); break; } catch {}
      }
    }
    const fp = h.digest('hex');
    const prev = stored[g.id];
    const at = (prev && prev.fp === fp) ? (prev.at || 0) : (firstRun ? 0 : Date.now());
    next[g.id] = { fp, at };
    result[g.id] = at;
  }
  try { fs.writeFileSync(GAME_UPDATES_JSON, JSON.stringify(next, null, 1)); } catch {}
  gameUpdatesCache = result;
  return result;
});

// ── IPC: What's New / changelog ────────────────────────────────
// Returns { version, releases }. `version` is the running app version so the
// renderer can flag the newest release as unseen on first launch after update.
ipcMain.handle('get-changelog', () => {
  let releases = [];
  try {
    const data = JSON.parse(fs.readFileSync(CHANGELOG_JSON, 'utf8'));
    releases = Array.isArray(data) ? data : (data.releases || []);
  } catch {}
  return { version: app.getVersion(), releases };
});

// ── IPC: App info (version + dev flag) ─────────────────────────
// Used by the feedback module: version is attached to submitted feedback,
// and isDev auto-enables owner/inbox mode when running from source — unless
// `partner` is set (partner mode: an outside dev's source run, never the owner).
ipcMain.handle('get-app-info', () => {
  return {
    version: app.getVersion(), isDev: !app.isPackaged,
    partner: PARTNER ? { id: PARTNER.id, name: PARTNER.name, github: PARTNER.github, upstream: PARTNER.upstream } : null,
  };
});

// ── IPC: the caller's own window fullscreen. Game windows open natively fullscreen, which the page's
// Fullscreen API can neither see nor leave, so a game's Fullscreen setting goes through here.
// want: true/false sets it, anything else only reads. Returns the state after.
ipcMain.handle('window-fullscreen', (e, want) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w.isDestroyed()) return null;
  if (typeof want === 'boolean') w.setFullScreen(want);
  return w.isFullScreen();
});

// ── IPC: Open a URL in the user's default browser (http(s) only) ──
ipcMain.handle('open-external', async (_, url) => {
  try {
    const p = openHttpExternal(url);
    if (!p) return { ok: false, error: 'blocked-protocol' };
    await p;
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle('get-global-achievements', () => {
  try {
    const gamesData = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    return !Array.isArray(gamesData) && gamesData.globalAchievements ? gamesData.globalAchievements : [];
  } catch {}
  return [];
});

ipcMain.handle('save-games', (_, games) => {
  // Only persist user-imported entries in full; bundled game metadata ships with the app.
  const userGames = games.filter(g => g.party === 'imported');
  fs.writeFileSync(USER_GAMES_JSON, JSON.stringify(userGames, null, 2));
  // Bundled games can't be rewritten wholesale, but users can customize their cover.
  // Persist just those override fields per id so they survive relaunch (see get-games).
  const overrides = {};
  for (const g of games) {
    if (g.party === 'imported') continue;
    const o = {};
    if (g.activeCoverType && g.activeCoverType !== 'default') o.activeCoverType = g.activeCoverType;
    if (Array.isArray(g.customCovers) && g.customCovers.length) o.customCovers = g.customCovers;
    if (Object.keys(o).length) overrides[g.id] = o;
  }
  try { fs.writeFileSync(USER_OVERRIDES_JSON, JSON.stringify(overrides, null, 2)); } catch {}
});

ipcMain.handle('scan-games', () => {
  const fromLibrary = fs.readdirSync(LIBRARY_DIR).filter(f =>
    f.endsWith('.html') && f !== 'index.html' && f !== 'splash.html'
  );
  let fromUser = [];
  try { fromUser = fs.readdirSync(USER_GAMES_DIR).filter(f => f.endsWith('.html')); } catch {}
  return [...new Set([...fromLibrary, ...fromUser])];
});

// ── IPC: Cover art ─────────────────────────────────────────────
// All runtime covers (bundled + user) are written to USER_COVERS_DIR so they
// survive app updates. Bundled covers are seeded there on first launch (above).
ipcMain.handle('save-cover', (_, gameId, data) => {
  if (typeof data === 'string' && data.trimStart().startsWith('<svg')) {
    const filePath = path.join(USER_COVERS_DIR, `${gameId}.svg`);
    fs.writeFileSync(filePath, data, 'utf8');
    return filePath;
  }
  // Legacy PNG data URL
  const base64 = data.replace(/^data:image\/png;base64,/, '');
  const filePath = path.join(USER_COVERS_DIR, `${gameId}.png`);
  fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
  return filePath;
});

ipcMain.handle('cover-exists', (_, gameId) => {
  return fs.existsSync(path.join(USER_COVERS_DIR, `${gameId}.svg`));
});

// Batch cover lookup: one stat pass instead of N `cover-exists` round-trips.
// Returns { [gameId]: mtimeMs } for every game whose active `<id>.svg` exists.
// The mtime doubles as a cache-busting version: the renderer appends it as
// `?v=<mtime>` to each cover URL, so the URL changes exactly when the file
// changes — which makes the long-lived covers:// cache safe (a different URL is
// requested after any edit, in this session or a future one).
ipcMain.handle('list-covers', () => {
  let ids = [];
  try {
    const gamesData = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    const bundled = Array.isArray(gamesData) ? gamesData : (gamesData.games || []);
    ids = bundled.map(g => g.id);
  } catch {}
  try {
    const userGames = JSON.parse(fs.readFileSync(USER_GAMES_JSON, 'utf8'));
    ids = ids.concat(userGames.map(g => g.id));
  } catch {}
  const out = {};
  for (const id of ids) {
    if (!id) continue;
    for (const dir of [USER_COVERS_DIR, COVERS_DIR]) {
      try {
        out[id] = fs.statSync(path.join(dir, `${id}.svg`)).mtimeMs;
        break;
      } catch {}
    }
  }
  return out;
});

// List the cover *variant* keys that have a file on disk for a game.
// e.g. files "chess.default.svg" / "chess.minimalist.svg" / "chess.custom1.svg"
// → returns ['default','minimalist','custom1']. The active copy ("chess.svg") is excluded.
ipcMain.handle('list-cover-variants', (_, gameId) => {
  const esc = String(gameId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + esc + '\\.(.+)\\.svg$');
  const variants = new Set();
  for (const dir of [USER_COVERS_DIR, COVERS_DIR]) {
    try {
      for (const f of fs.readdirSync(dir)) {
        const m = f.match(re);
        if (m) variants.add(m[1]);
      }
    } catch {}
  }
  return [...variants];
});

// Save an SVG as a named cover variant: "{gameId}.{variantId}.svg".
ipcMain.handle('save-cover-variant', (_, gameId, variantId, data) => {
  const filePath = path.join(USER_COVERS_DIR, `${gameId}.${variantId}.svg`);
  fs.writeFileSync(filePath, data, 'utf8');
  return filePath;
});

// Delete a named cover variant file.
ipcMain.handle('delete-cover-variant', (_, gameId, variantId) => {
  try {
    const p = path.join(USER_COVERS_DIR, `${gameId}.${variantId}.svg`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return true;
  } catch { return false; }
});

// ── IPC: Opening games ─────────────────────────────────────────
// preload.js's ONLINE_MULTIPLAYER_GAMES, parsed the same way web/build-site.mjs does.
let onlineIdsCache = null;
function onlineGameIds() {
  if (!onlineIdsCache) {
    const m = fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8')
      .match(/ONLINE_MULTIPLAYER_GAMES\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
    onlineIdsCache = new Set(m ? [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map(x => x[1]) : []);
  }
  return onlineIdsCache;
}

ipcMain.handle('open-game',(_, gameId, fileName, preferredWidth, preferredHeight, winConstraints = {}) => {
  // If already open, focus it
  if (gameWindows.has(gameId)) {
    const existing = gameWindows.get(gameId);
    if (!existing.isDestroyed()) {
      existing.focus();
      return;
    }
  }

  // Resolve game file — check bundled library first, then user games folder.
  // fileName must be a bare name that stays inside one of those two folders.
  // Only a hostile caller sends anything else, so refuse quietly (no modal).
  const name = String(fileName || '');
  const inside = (dir, p) => p.startsWith(path.resolve(dir) + path.sep);
  const refuse = () => console.warn(`[open-game] refused fileName ${JSON.stringify(name)}`);
  if (!name || name !== path.basename(name) || name === '..') return refuse();
  let gamePath = path.resolve(LIBRARY_DIR, name);
  if (!fs.existsSync(gamePath)) gamePath = path.resolve(USER_GAMES_DIR, name);
  if (!inside(LIBRARY_DIR, gamePath) && !inside(USER_GAMES_DIR, gamePath)) return refuse();
  if (!fs.existsSync(gamePath)) {
    dialog.showErrorBox('Game Not Found', `Could not find: ${fileName}`);
    return;
  }

  // Online games keep simulating while minimised (a throttled host stalls everyone),
  // so they opt out of background throttling. visibilitychange still fires.
  const online = onlineGameIds().has(gameId);
  // The window wears its loading screen's edge colour, so nothing else can show before the first paint.
  const splashBg = (((fs.statSync(gamePath).size < 3e7 ? fs.readFileSync(gamePath, 'utf8') : '').match(/#splash \{[^}]*?background:([^;}]*)/) || [])[1] || '').match(/#[0-9a-f]{6}\b/gi);
  const gameWin = new BrowserWindow({
    // Games always launch fullscreen (windowed size below is only the
    // fallback if a window ever leaves fullscreen). Every game ships an
    // in-game "Exit Game" button (window.close()) as the way out.
    fullscreen: true,
    // No menu strip from the start: hiding it afterwards resized the page mid-load, wiping what it had painted (a flash).
    autoHideMenuBar: true,
    show: false,   // shown by `reveal` below, once there is something to see
    width: preferredWidth || 1024,
    height: preferredHeight || 768,
    ...(winConstraints.minWidth  != null && { minWidth:  winConstraints.minWidth }),
    ...(winConstraints.maxWidth  != null && { maxWidth:  winConstraints.maxWidth }),
    ...(winConstraints.minHeight != null && { minHeight: winConstraints.minHeight }),
    ...(winConstraints.maxHeight != null && { maxHeight: winConstraints.maxHeight }),
    title: gameId,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: splashBg ? splashBg.at(-1) : '#111',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required', // game audio starts without a first click
      ...(online && { backgroundThrottling: false }),
    },
  });

  gameWin.setMenuBarVisibility(false);
  const playerName   =(playerData['gl_player_name']   || '').trim() || 'Player';
  const playerEmblem = (playerData['gl_player_emblem'] || '').trim() || '🎮';
  gameWin.loadFile(gamePath, { query: { gameId, playerName, playerEmblem } });
  gameWindows.set(gameId, gameWin);
  startPlaytimeClock(gameId);

  // Claim keyboard/wheel focus explicitly.
  // A window created with `fullscreen: true` on Windows can end up visible but
  // with an UNFOCUSED webContents: mouse-move events are routed by cursor
  // position, so hover states and clicks all look fine, while wheel and key
  // events — which go to the *focused* webContents — go nowhere. The user only
  // gets it back by clicking something in the window (which is why grabbing the
  // scrollbar, or opening and cancelling a file dialog, "fixes" scrolling).
  // Focusing the native window alone is not enough; the webContents needs it too.
  const claimFocus = () => {
    if (gameWin.isDestroyed() || !gameWin.isVisible()) return;   // focusing a hidden window does nothing useful
    gameWin.focus();
    gameWin.webContents.focus();
  };
  if (gameId === 'classic_arcade') keepLinksInFrame(gameWin.webContents);   // its back-room PC browses real sites
  // First paint (the game's loading screen) or 1.5 s, whichever comes first: never an empty grey window.
  const reveal = () => { if (!gameWin.isDestroyed() && !gameWin.isVisible()) { gameWin.show(); claimFocus(); } };
  gameWin.once('ready-to-show', reveal);
  setTimeout(reveal, 1500);
  gameWin.webContents.once('did-finish-load', claimFocus);

  // (Durable backup is restored in preload.js via the synchronous
  // 'get-game-backup' IPC, before the game's own scripts run.)

  gameWin.on('closed', () => {
    gameWindows.delete(gameId);
    stopPlaytimeClock(gameId);   // banks the final partial tick
    flushPlayerData();           // the session's last stat write hits disk now
    if (gameId === 'classic_arcade') clearDevWebData();   // its back-room PC browses real sites (see clearDevWebData)
    // Send snapshot of all synced localStorage so launcher applies it synchronously
    if (launcherWin && !launcherWin.isDestroyed()) {
      launcherWin.webContents.send('game-closed', gameId, { ...lsCache });
    }
  });
});

// ── IPC: Add game (file picker + copy) ────────────────────────
ipcMain.handle('pick-game-file', async () => {
  const result = await dialog.showOpenDialog(launcherWin, {
    title: 'Select a Game File',
    filters: [{ name: 'HTML Games', extensions: ['html'] }],
    properties: ['openFile'],
  });
  if (result.canceled) return null;
  return result.filePaths[0];
});

// Never silently overwrites an imported game of the same name: asks first
// (cancel left, replace right). Returning null leaves the Add Game modal open.
ipcMain.handle('copy-game-file', async (_, srcPath) => {
  const fileName = path.basename(srcPath);
  const destPath = path.join(USER_GAMES_DIR, fileName);
  if (fs.existsSync(destPath)) {
    const { response } = await dialog.showMessageBox(launcherWin, {
      type: 'warning',
      title: 'Replace game?',
      message: `An imported game named "${fileName}" already exists.`,
      detail: 'Replacing it overwrites that game file.',
      buttons: ['Cancel', 'Replace'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response !== 1) return null;
  }
  fs.copyFileSync(srcPath, destPath);
  return fileName;
});

// ── IPC: External (on-demand) games ───────────────────────────
// Large games are excluded from the installer and downloaded the first time
// the player opens them. "Installed" = the file is present either in the
// bundled library dir (dev machine) or in the userData games dir (downloaded).
// Version-aware: a file counts as "installed" only if it's the CURRENT version.
// expectedHash is the game's download.sha256 from games.json. If a user has a
// stale copy (downloaded before the game was finalized, or before a later fix),
// its hash won't match → reported not-installed → the launcher re-downloads the
// good copy. Matching files are confirmed cheaply via the manifest; a present
// file with no/old manifest entry is hashed once and backfilled.
ipcMain.handle('is-game-installed', async (_, fileName, expectedHash) => {
  try {
    // Dev machines keep external games in the bundled library dir — trust those as-is.
    if (fs.existsSync(path.join(LIBRARY_DIR, fileName))) return true;

    const userPath = path.join(USER_GAMES_DIR, fileName);
    if (!fs.existsSync(userPath)) return false;

    // No expected hash to compare against → fall back to existence (legacy behavior).
    if (!expectedHash) return true;
    const want = String(expectedHash).toLowerCase();

    // Fast path: manifest already records this file's verified hash.
    const recorded = readExternalVersions()[fileName];
    if (recorded) return recorded === want;

    // Slow path (once): file present but unversioned → hash it to decide.
    const got = await hashFile(userPath);
    if (got && got === want) { writeExternalVersion(fileName, got); return true; }
    return false; // stale or unreadable → treat as not installed so it re-downloads
  } catch { return false; }
});

// Download a game's payload to USER_GAMES_DIR, streaming progress to the
// renderer and (optionally) verifying a sha256. Downloads to a temp file and
// only moves it into place on success, so a failed/partial download leaves
// nothing behind.
ipcMain.handle('install-game', async (evt, gameId, fileName, download) => {
  return await new Promise((resolve) => {
    if (!download || !download.url) { resolve({ ok: false, error: 'No download URL' }); return; }
    let settled = false;
    const done = (r) => { if (!settled) { settled = true; resolve(r); } };
    const tmpPath  = path.join(app.getPath('temp'), `${gameId}.download`);
    const destPath = path.join(USER_GAMES_DIR, fileName);
    let file;
    try { file = fs.createWriteStream(tmpPath); }
    catch (e) { done({ ok: false, error: String(e) }); return; }
    const cleanupTmp = () => { try { fs.unlinkSync(tmpPath); } catch {} };

    const request = net.request(download.url);
    let received = 0, total = 0;
    const hash = crypto.createHash('sha256');

    request.on('response', (response) => {
      // GitHub release asset URLs redirect; Electron's net follows redirects automatically.
      if (response.statusCode !== 200) {
        try { file.close(); } catch {}
        cleanupTmp();
        done({ ok: false, error: `HTTP ${response.statusCode}` });
        return;
      }
      total = parseInt(response.headers['content-length'] || '0', 10);
      response.on('data', (chunk) => {
        received += chunk.length;
        hash.update(chunk);
        file.write(chunk);
        if (evt.sender && !evt.sender.isDestroyed()) {
          evt.sender.send('install-progress', { gameId, received, total });
        }
      });
      response.on('end', () => {
        file.end(() => {
          const got = hash.digest('hex').toLowerCase();
          if (download.sha256 && got !== String(download.sha256).toLowerCase()) {
            cleanupTmp();
            done({ ok: false, error: 'Checksum mismatch — download was corrupted' });
            return;
          }
          // Remove any existing (possibly stale) copy first so the move can't
          // fail on Windows when the destination already exists.
          try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch {}
          try {
            fs.renameSync(tmpPath, destPath);
          } catch {
            // cross-device move fallback
            try { fs.copyFileSync(tmpPath, destPath); cleanupTmp(); }
            catch (e) { cleanupTmp(); done({ ok: false, error: String(e) }); return; }
          }
          // Record the verified version so future launches trust this copy
          // without re-hashing, and detect when it later goes stale.
          writeExternalVersion(fileName, got);
          done({ ok: true });
        });
      });
      response.on('error', (err) => { try { file.close(); } catch {} cleanupTmp(); done({ ok: false, error: String(err) }); });
    });
    request.on('error', (err) => { try { file.close(); } catch {} cleanupTmp(); done({ ok: false, error: String(err) }); });
    request.end();
  });
});

// ── IPC: Achievement notifications (game → launcher) ──────────
ipcMain.on('achievement-unlocked', (event, gameId, achievementId) => {
  if (launcherWin && !launcherWin.isDestroyed()) {
    launcherWin.webContents.send('achievement-toast', { gameId, achievementId });
  }
  showBonusCoverInGame(event.sender, gameId, achievementId);
});

// Bonus covers (games.json `bonusCovers`): when a game window unlocks the
// achievement a bonus cover is tied to, pop the "BONUS COVER UNLOCKED" card in
// THAT window. bonus-cover-popup.js runs in its own isolated world (not the
// game's, not the preload's), with the SVG inlined as a data: URL so the game
// window needs no covers:// access. Only for the sender's own game.
const BONUS_POPUP_WORLD = 1501;
function showBonusCoverInGame(wc, gameId, achievementId) {
  if (gameIdOf(wc) !== gameId) return;
  try {
    const gd = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    const g = (Array.isArray(gd) ? gd : (gd.games || [])).find(x => x.id === gameId);
    const ach = g && (g.achievements || []).find(a => a.id === achievementId);
    const covers = ((g && g.bonusCovers) || []).filter(b => b.achievement === achievementId);
    if (!covers.length) return;
    const popupSrc = fs.readFileSync(path.join(__dirname, 'bonus-cover-popup.js'), 'utf8');
    covers.forEach((b, i) => {
      let svg = null;
      for (const dir of [USER_COVERS_DIR, COVERS_DIR]) {
        try { svg = fs.readFileSync(path.join(dir, `${gameId}.${b.id}.svg`), 'utf8'); break; } catch {}
      }
      if (!svg) return;
      const opts = {
        name: b.name, icon: (ach && ach.icon) || '🏆', achLabel: (ach && ach.label) || achievementId,
        img: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
        note: 'Equip it in the launcher · click to continue', autoCloseMs: 6500,
      };
      // ~1.2 s after the achievement toast so that lands first; stagger multiples.
      setTimeout(() => {
        if (wc.isDestroyed()) return;
        wc.executeJavaScriptInIsolatedWorld(BONUS_POPUP_WORLD, [{
          code: `${popupSrc}\n;window.BonusCoverPopup.show(${JSON.stringify(opts)});void 0;`,
        }]).catch(() => {});
      }, 1200 + i * 7000);
    });
  } catch {}
}

// ── IPC: Sync game localStorage → launcher localStorage ────────
// Game windows have a separate localStorage origin from the launcher.
// Games call sync-game-storage so stats/achievements appear in the launcher.
ipcMain.on('sync-game-storage', (event, key, value) => {
  if (!windowMayWrite(event.sender, key, value)) return;
  lsCache[key] = value; // cache so we can send a reliable snapshot on game-close
  playerData[key] = value; // persist to disk
  savePlayerData();
  if (launcherWin && !launcherWin.isDestroyed()) {
    launcherWin.webContents.executeJavaScript(
      `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});` +
      `window.dispatchEvent(new CustomEvent('game-storage-sync',{detail:{key:${JSON.stringify(key)}}}));`
    ).catch(() => {});
  }
});

// ── IPC: Sync launcher-side localStorage keys → playerdata.json ──
// Called by renderer when it writes keys that don't come from game windows
// (recently played, favorites, playtime, global achievements, etc.)
// Unrestricted for the launcher; game windows reach this too (leaderboard-sdk.js
// persists its rank/identity keys through it), so they get the same scoping.
ipcMain.on('sync-launcher-storage', (event, key, value) => {
  if (!windowMayWrite(event.sender, key, value)) return;
  playerData[key] = value;
  savePlayerData();
});

// ── IPC: Drop a key from playerdata.json ───────────────────────
// The counterpart to sync-launcher-storage. Without it a localStorage.removeItem
// in the renderer only lasted until the next launch, because startup re-seeds
// localStorage from playerdata.json — so removing a game left its stats behind
// forever. Used by the data migrations and by "remove from library".
ipcMain.on('remove-launcher-storage', (event, key) => {
  if (!windowMayWrite(event.sender, key)) return;
  delete playerData[key];
  delete lsCache[key];
  savePlayerData();
});

// ── IPC: Load playerdata → used by renderer to seed localStorage ──
ipcMain.handle('get-playerdata', () => playerData);

// ── IPC (sync): game preload pulls this game's durable backup before page JS ──
// Returns only this game's mirrored keys (gl_<gameId>_*) plus global
// achievements, so the game window can restore stats/achievements/save on a
// fresh install. Synchronous so it completes before the game's scripts run.
ipcMain.on('get-game-backup', (event, gameId) => {
  gameId = gameIdOf(event.sender) || gameId;   // a game window only ever gets its own keys
  const out = {};
  if (gameId) {
    const prefix = `gl_${gameId}_`;
    for (const k in playerData) {
      if (k.startsWith(prefix) || k === 'gl_global_achievements') out[k] = playerData[k];
    }
  }
  event.returnValue = out;
});

// ── IPC (sync): the launcher's online identity, for leaderboard game windows ──
// leaderboard-sdk.js signs in with the launcher's persistent anonymous Firebase
// user (refresh token minted by feedback.js) so a score posted from inside a
// game belongs to the same "you" the launcher shows. Game windows have their
// own localStorage origin, so preload copies these keys in before page JS runs.
ipcMain.on('get-player-identity', (event) => {
  const out = {};
  for (const k of ['gl_fb_refresh', 'gl_fb_uid', 'gl_player_id', 'gl_player_name', 'gl_player_emblem']) {
    if (playerData[k]) out[k] = playerData[k];
  }
  event.returnValue = out;
});

// ── IPC: Select a cover variant (copy {gameId}.{type}.svg → {gameId}.svg) ───
// Returns the active file's mtimeMs (number) when the cover was actually
// rewritten, 'unchanged' when it already matched the requested variant (no
// copy, no mtime churn), or false when the variant file doesn't exist / the
// copy failed. This is what keeps cover loading instant: the renderer only
// cache-busts a card's ?v= when the file really changed, and it busts to the
// same mtime value list-covers will report on the next launch — so the URL
// stays identical across sessions and Chromium serves every cover straight
// from its year-long immutable covers:// cache.
ipcMain.handle('select-native-cover', (_, gameId, type) => {
  // type = 'default' | 'minimalist' | 'custom1' | …
  // Source variant can be in USER_COVERS_DIR (if previously saved there) or COVERS_DIR (bundled)
  const src = fs.existsSync(path.join(USER_COVERS_DIR, `${gameId}.${type}.svg`))
    ? path.join(USER_COVERS_DIR, `${gameId}.${type}.svg`)
    : path.join(COVERS_DIR, `${gameId}.${type}.svg`);
  const dst = path.join(USER_COVERS_DIR, `${gameId}.svg`);
  if (!fs.existsSync(src)) return false;
  try {
    // Skip the copy entirely when the active cover is already byte-identical
    // to the requested variant. This is the common case on every launch (the
    // wall-style re-assert loop) and on re-pressing an already-active style.
    const srcBuf = fs.readFileSync(src);
    try {
      if (fs.existsSync(dst) && srcBuf.equals(fs.readFileSync(dst))) return 'unchanged';
    } catch {}
    // NOTE: on Windows fs.copyFileSync preserves the source's read-only
    // attribute. A cover copied from a read-only bundled file therefore leaves
    // the active <id>.svg read-only, and the NEXT copy onto it fails with EPERM
    // — which is why some covers (e.g. a newly-onboarded game) appeared
    // impossible to select and were skipped by the "apply to all" toggle. Clear
    // the read-only flag on the destination before and after writing so
    // re-selecting a cover always succeeds.
    if (fs.existsSync(dst)) { try { fs.chmodSync(dst, 0o666); } catch {} }
    fs.copyFileSync(src, dst);
    try { fs.chmodSync(dst, 0o666); } catch {}
    // Windows CopyFile carries the SOURCE file's mtime onto the copy, so the
    // active cover comes back wearing its variant's timestamp — and covers
    // written in one pass share a timestamp (Windows' clock ticks every ~15ms):
    // a freshly onboarded game's `<id>.svg`/`.default.svg`/`.minimalist.svg`,
    // and EVERY cover seeded out of app.asar on a packaged build's first launch.
    // Switching such a game's cover could therefore hand back the exact mtime it
    // already had, leaving the renderer's `?v=` unchanged for art that did
    // change — a stale cover that only a relaunch clears. Stamp the active file
    // so its version always moves when its bytes do (the stamp is what
    // list-covers reports next launch, so the URL still stays stable across
    // sessions and covers keep coming from cache).
    try { const now = new Date(); fs.utimesSync(dst, now, now); } catch {}
    // Report the new mtime so the renderer's ?v= matches what list-covers
    // returns next launch (same URL → cache hit instead of one more refetch).
    try { return fs.statSync(dst).mtimeMs; } catch { return Date.now(); }
  } catch (e) {
    console.error('[select-native-cover] copy failed for', gameId, type, '->', e && e.message);
    return false;
  }
});

// ── IPC: Delete imported game ──────────────────────────────────
ipcMain.handle('delete-game', (_, gameId, fileName) => {
  try {
    // Game file lives in user games dir; also check legacy LIBRARY_DIR just in case
    for (const dir of [USER_GAMES_DIR, LIBRARY_DIR]) {
      const p = path.join(dir, fileName);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    // Covers always in USER_COVERS_DIR now
    for (const ext of ['svg', 'png']) {
      const p = path.join(USER_COVERS_DIR, `${gameId}.${ext}`);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  } catch {}
});

// ── IPC: Manual update check ───────────────────────────────────
ipcMain.handle('check-for-updates-manual', async () => {
  if (!app.isPackaged) return { status: 'dev' };
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result || !result.updateInfo) return { status: 'up-to-date' };
    const latestVer = result.updateInfo.version;
    if (latestVer && latestVer !== app.getVersion()) {
      return { status: 'found', version: latestVer };
    }
    return { status: 'up-to-date' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
});

// ── IPC: Stats (read localStorage from launcher context) ───────
ipcMain.handle('get-ls-key', async (_, key) => {
  if (!launcherWin || launcherWin.isDestroyed()) return null;
  try {
    const result = await launcherWin.webContents.executeJavaScript(
      `JSON.parse(localStorage.getItem(${JSON.stringify(key)}) || 'null')`
    );
    return result;
  } catch {
    return null;
  }
});

// ── IPC: Town Builder saved worlds (file-backed, in userData/townbuilder-saves) ─
// Each town is one <file>.json holding { format, name, time, grid, blocks }.
// The `file` id passed across IPC is the base filename WITHOUT the .json extension.
// All names are sanitized to safe filenames; the display name is kept inside the JSON.
function tbSanitizeName(name) {
  const s = String(name == null ? '' : name)
    .replace(/[\x00-\x1f\\/:*?"<>|]/g, '')     // illegal Windows filename chars
    .replace(/[\x00-\x1f]/g, '')   // control chars
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')               // no leading dots
    .trim()
    .slice(0, 48);
  return s || 'town';
}
function tbFileId(file) {
  // Reduce any incoming id/path to a safe base filename (no dirs, no extension).
  return tbSanitizeName(path.basename(String(file == null ? '' : file)).replace(/\.json$/i, ''));
}
function tbPathFor(file) {
  return path.join(TOWNBUILDER_SAVES_DIR, tbFileId(file) + '.json');
}
function tbUniqueId(baseName, excludeId) {
  const base = tbSanitizeName(baseName);
  let id = base, i = 2;
  while (id !== excludeId && fs.existsSync(path.join(TOWNBUILDER_SAVES_DIR, id + '.json'))) {
    id = base + ' ' + (i++);
  }
  return id;
}

ipcMain.handle('tb-list-saves', () => {
  const out = [];
  try {
    for (const f of fs.readdirSync(TOWNBUILDER_SAVES_DIR)) {
      if (!/\.json$/i.test(f)) continue;
      const file = f.replace(/\.json$/i, '');
      try {
        const d = JSON.parse(fs.readFileSync(path.join(TOWNBUILDER_SAVES_DIR, f), 'utf8'));
        out.push({ file, name: d.name || file, time: d.time || 0, blockCount: Array.isArray(d.blocks) ? d.blocks.length : 0 });
      } catch { out.push({ file, name: file, time: 0, blockCount: 0 }); }
    }
  } catch {}
  return out;
});

ipcMain.handle('tb-read-save', (_, file) => {
  try { return JSON.parse(fs.readFileSync(tbPathFor(file), 'utf8')); }
  catch { return null; }
});

ipcMain.handle('tb-write-save', (_, file, data) => {
  try {
    const id = file ? tbFileId(file) : tbUniqueId((data && data.name) || 'town');
    fs.writeFileSync(path.join(TOWNBUILDER_SAVES_DIR, id + '.json'), JSON.stringify(data, null, 2), 'utf8');
    return { ok: true, file: id, name: (data && data.name) || id };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});

ipcMain.handle('tb-delete-save', (_, file) => {
  try { fs.unlinkSync(tbPathFor(file)); return { ok: true }; }
  catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});

ipcMain.handle('tb-rename-save', (_, file, newName) => {
  try {
    const oldId = tbFileId(file);
    const oldPath = path.join(TOWNBUILDER_SAVES_DIR, oldId + '.json');
    const d = JSON.parse(fs.readFileSync(oldPath, 'utf8'));
    const name = String(newName == null ? '' : newName).trim().slice(0, 48) || 'town';
    const newId = tbUniqueId(name, oldId);
    d.name = name;
    fs.writeFileSync(path.join(TOWNBUILDER_SAVES_DIR, newId + '.json'), JSON.stringify(d, null, 2), 'utf8');
    if (newId !== oldId) { try { fs.unlinkSync(oldPath); } catch {} }
    return { ok: true, file: newId, name };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});

ipcMain.handle('tb-copy-save', (_, file) => {
  try {
    const d = JSON.parse(fs.readFileSync(tbPathFor(file), 'utf8'));
    const name = String((d.name || 'town') + ' copy').slice(0, 48);
    const newId = tbUniqueId(name);
    d.name = name; d.time = Date.now();
    fs.writeFileSync(path.join(TOWNBUILDER_SAVES_DIR, newId + '.json'), JSON.stringify(d, null, 2), 'utf8');
    return { ok: true, file: newId, name };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});

// Export a copy of a town's .json to the user's Downloads folder, then reveal it.
ipcMain.handle('tb-export-save', (_, file) => {
  try {
    const src = tbPathFor(file);
    if (!fs.existsSync(src)) return { ok: false, error: 'not found' };
    const downloads = app.getPath('downloads');
    const stem = tbFileId(file);
    let dest = path.join(downloads, stem + '.json'), i = 2;
    while (fs.existsSync(dest)) dest = path.join(downloads, stem + ' (' + (i++) + ').json');
    fs.copyFileSync(src, dest);
    try { fs.chmodSync(dest, 0o666); } catch {}
    try { shell.showItemInFolder(dest); } catch {}
    return { ok: true, path: dest };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});

// ── IPC: generic per-game save folders (file-backed, one .json per save) ───────
// Same contract as the tb-* handlers above (which predate this helper and are
// left alone): the `file` id crossing IPC is the base filename WITHOUT .json,
// and the display name lives inside the JSON so renaming never loses a save.
//   registerSaveFolderIpc('ss', SLED_SAVES_DIR, 'sketch', d => ({ lineCount: … }))
// gives ss-list-saves / ss-read-save / ss-write-save / ss-delete-save /
//       ss-rename-save / ss-copy-save / ss-export-save.
function registerSaveFolderIpc(prefix, dir, fallbackName, metaOf) {
  const sanitize = (name) => {
    const s = String(name == null ? '' : name)
      .replace(/[\\/:*?"<>|]/g, '')        // illegal Windows filename chars
      .replace(/[\x00-\x1f]/g, '')          // control chars
      .replace(/\s+/g, ' ')
      .replace(/^\.+/, '')                  // no leading dots
      .trim()
      .slice(0, 48);
    return s || fallbackName;
  };
  const fileId = (file) =>
    sanitize(path.basename(String(file == null ? '' : file)).replace(/\.json$/i, ''));
  const pathFor = (file) => path.join(dir, fileId(file) + '.json');
  const uniqueId = (baseName, excludeId) => {
    const base = sanitize(baseName);
    let id = base, i = 2;
    while (id !== excludeId && fs.existsSync(path.join(dir, id + '.json'))) id = base + ' ' + (i++);
    return id;
  };
  const meta = (d, file) => {
    let extra = {};
    try { extra = (metaOf && metaOf(d)) || {}; } catch {}
    return Object.assign({ file, name: (d && d.name) || file, time: (d && d.time) || 0 }, extra);
  };

  ipcMain.handle(prefix + '-list-saves', () => {
    const out = [];
    try {
      for (const f of fs.readdirSync(dir)) {
        if (!/\.json$/i.test(f)) continue;
        const file = f.replace(/\.json$/i, '');
        try { out.push(meta(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), file)); }
        catch { out.push(meta(null, file)); }
      }
    } catch {}
    return out;
  });

  ipcMain.handle(prefix + '-read-save', (_, file) => {
    try { return JSON.parse(fs.readFileSync(pathFor(file), 'utf8')); }
    catch { return null; }
  });

  ipcMain.handle(prefix + '-write-save', (_, file, data) => {
    try {
      const id = file ? fileId(file) : uniqueId((data && data.name) || fallbackName);
      fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(data), 'utf8');
      return { ok: true, file: id, name: (data && data.name) || id };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  });

  ipcMain.handle(prefix + '-delete-save', (_, file) => {
    try { fs.unlinkSync(pathFor(file)); return { ok: true }; }
    catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  });

  ipcMain.handle(prefix + '-rename-save', (_, file, newName) => {
    try {
      const oldId = fileId(file);
      const oldPath = path.join(dir, oldId + '.json');
      const d = JSON.parse(fs.readFileSync(oldPath, 'utf8'));
      const name = String(newName == null ? '' : newName).trim().slice(0, 48) || fallbackName;
      const newId = uniqueId(name, oldId);
      d.name = name;
      fs.writeFileSync(path.join(dir, newId + '.json'), JSON.stringify(d), 'utf8');
      if (newId !== oldId) { try { fs.unlinkSync(oldPath); } catch {} }
      return { ok: true, file: newId, name };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  });

  ipcMain.handle(prefix + '-copy-save', (_, file) => {
    try {
      const d = JSON.parse(fs.readFileSync(pathFor(file), 'utf8'));
      const name = String((d.name || fallbackName) + ' copy').slice(0, 48);
      const newId = uniqueId(name);
      d.name = name; d.time = Date.now();
      fs.writeFileSync(path.join(dir, newId + '.json'), JSON.stringify(d), 'utf8');
      return { ok: true, file: newId, name };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  });

  // Copy a save's .json into the user's Downloads folder, then reveal it.
  ipcMain.handle(prefix + '-export-save', (_, file) => {
    try {
      const src = pathFor(file);
      if (!fs.existsSync(src)) return { ok: false, error: 'not found' };
      const downloads = app.getPath('downloads');
      const stem = fileId(file);
      let dest = path.join(downloads, stem + '.json'), i = 2;
      while (fs.existsSync(dest)) dest = path.join(downloads, stem + ' (' + (i++) + ').json');
      fs.copyFileSync(src, dest);
      try { fs.chmodSync(dest, 0o666); } catch {}
      try { shell.showItemInFolder(dest); } catch {}
      return { ok: true, path: dest };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  });
}

// Scribble Sled: each sketch is { app:'scribble-sled', v, name, time, start, goal, lines }.
registerSaveFolderIpc('ss', SLED_SAVES_DIR, 'sketch',
  (d) => ({ lineCount: (d && Array.isArray(d.lines)) ? d.lines.length : 0 }));

// ── IPC: Dub Club — video import and saving a finished dub (dub-import.js) ─────
require('./dub-import.js')({ app, net, shell, ipcMain, channel: 'dub-' });

// ── IPC: Dev Shelf (dev machine only) ─────────────────────────
// A launcher view over the in-development projects in _dev/. Only exists when
// running from source (_dev never ships and app.isPackaged builds hide the
// whole feature). Per-project metadata (emoji, hidden, pinned) lives in
// _dev/devshelf.json — inside _dev on purpose, so it's gitignored and never
// bundled. Folder names are the project ids; they're validated with
// path.basename before touching disk so IPC can't escape _dev.
const DEV_DIR        = path.join(LIBRARY_DIR, '_dev');
const DEVSHELF_JSON  = path.join(DEV_DIR, 'devshelf.json');
const DEVNOTES_JSON  = path.join(DEV_DIR, 'devshelf-notes.json');

function readDevShelfMeta() {
  try { return JSON.parse(fs.readFileSync(DEVSHELF_JSON, 'utf8')) || {}; } catch { return {}; }
}

// ── DEVLOG.md — the cross-chat progress record ────────────────
// Each project can carry a DEVLOG.md at its root. It lives as plain markdown
// *inside the project folder* on purpose: the Dev Shelf edits it, and any
// future chat can just read the file to pick up where the last one left off.
// Shape (round-trips through parse → edit → serialize):
//
//   # <Project> — Dev Log
//   **Status:** one-line summary
//   ## Now      - [ ] item
//   ## Next     - [ ] item
//   ## Done     - 2026-08-27 — item
//   ## Notes    free text
function devLogPath(name) { return path.join(DEV_DIR, name, 'DEVLOG.md'); }

function parseDevLog(text) {
  const log = { status: '', now: [], next: [], done: [], notes: '' };
  if (!text) return log;
  let section = '';
  const notes = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { section = h[1].toLowerCase(); continue; }
    if (/^#\s/.test(line)) { section = ''; continue; }
    const st = line.match(/^\*\*Status:\*\*\s*(.*)$/i);
    if (st) { log.status = st[1].trim(); continue; }
    if (section === 'now' || section === 'next') {
      const it = line.match(/^\s*-\s*\[[ xX]\]\s*(.*)$/);
      if (it && it[1].trim()) log[section].push(it[1].trim());
    } else if (section === 'done') {
      const it = line.match(/^\s*-\s*(.*)$/);
      if (it && it[1].trim()) log.done.push(it[1].trim());
    } else if (section === 'notes') {
      notes.push(raw);
    }
  }
  log.notes = notes.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
  return log;
}

function serializeDevLog(name, log) {
  const list = (arr) => (arr || []).map(s => `- [ ] ${String(s).trim()}`).join('\n');
  const out = [
    `# ${name} — Dev Log`,
    '',
    `**Status:** ${String(log.status || '').trim()}`,
    '',
    '## Now',
    list(log.now) || '- [ ] ',
    '',
    '## Next',
    list(log.next),
    '',
    '## Done',
    (log.done || []).map(s => `- ${String(s).trim()}`).join('\n'),
    '',
    '## Notes',
    String(log.notes || '').trim(),
    '',
  ];
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

function readDevLog(name) {
  try { return parseDevLog(fs.readFileSync(devLogPath(name), 'utf8')); } catch { return null; }
}

// Build/output/dependency dirs are skipped: their mtimes just mirror source
// edits (or worse, npm installs), and node_modules alone would make the scan
// minutes instead of milliseconds.
const DS_SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'tmp', '_open']);
const DS_MAX_FILES = 5000;   // per-project cap so one asset dump can't wedge the scan
const DS_MAX_DEPTH = 6;

// All Dev Shelf disk walks are async (fs.promises): a sync walk of _dev blocks
// the main process, which freezes every window for seconds on each shelf open.
const fsp = fs.promises;

async function dsWalkProject(root) {
  const files = [];
  let count = 0, bytes = 0, capped = false;
  const stack = [{ dir: root, depth: 0, rel: '' }];
  while (stack.length) {
    const { dir, depth, rel } = stack.pop();
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    const todo = [];
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) {
        if (DS_SKIP_DIRS.has(e.name.toLowerCase())) continue;
        if (depth < DS_MAX_DEPTH) stack.push({ dir: path.join(dir, e.name), depth: depth + 1, rel: r });
      } else if (e.isFile()) {
        if (count + todo.length >= DS_MAX_FILES) { capped = true; continue; }
        todo.push({ r, p: path.join(dir, e.name) });
      }
    }
    const stats = await Promise.all(todo.map(t => fsp.stat(t.p).catch(() => null)));
    stats.forEach((st, i) => {
      if (!st) return;
      count++; bytes += st.size;
      files.push({ rel: todo[i].r, mtime: st.mtimeMs, size: st.size });
    });
  }
  return { files, count, bytes, capped };
}

// Playable-file hunt. Deliberately does NOT skip dist/build the way the stats
// walk does: several projects (Pickle Racer, Turbo Derby…) are bundled by a
// build script and the only playable file lives in their dist/ folder.
const DS_HTML_SKIP = new Set(['node_modules', 'coverage', 'tmp', '.git']);
async function dsHtmlFiles(root) {
  const out = [];
  const stack = [{ dir: root, depth: 0, rel: '' }];
  while (stack.length && out.length < 200) {
    const { dir, depth, rel } = stack.pop();
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    const todo = [];
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) {
        if (DS_HTML_SKIP.has(e.name.toLowerCase())) continue;
        if (depth < 5) stack.push({ dir: path.join(dir, e.name), depth: depth + 1, rel: r });
      } else if (e.isFile() && /\.html?$/i.test(e.name)) {
        todo.push({ r, p: path.join(dir, e.name) });
      }
    }
    const stats = await Promise.all(todo.map(t => fsp.stat(t.p).catch(() => null)));
    stats.forEach((st, i) => { if (st) out.push({ rel: todo[i].r, mtime: st.mtimeMs, size: st.size }); });
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

// ── _dev/<project>/_open/ — the one place to open things from ──
// Double-clickable .vbs shortcuts: Play.vbs is the game, every other one is a tool (level editor,
// animation lab…) named by its file name. Each holds a `target = "<path from the library root>"` line,
// which the shelf reads too, so Explorer and the launcher can't disagree.
// partners/open-shortcut.mjs writes the same file — keep the two in step.
const dsOpenDir = (name) => path.join(DEV_DIR, name, '_open');
const dsShortcutText = (target) => `' Double-click to open. Also listed on the launcher's Dev Shelf.
target = "${target}"
Set fso = CreateObject("Scripting.FileSystemObject")
root = WScript.ScriptFullName
For i = 1 To 4: root = fso.GetParentFolderName(root): Next
CreateObject("WScript.Shell").Run """" & root & "\\node_modules\\electron\\dist\\electron.exe"" """ & root & """ ""--dev-open=" & target & """", 1, False
`.replace(/\n/g, '\r\n');

// → { play, tools: [{ label, rel }] }, paths relative to the project folder.
async function dsShortcuts(name) {
  const out = { play: null, tools: [] };
  let files = [];
  try { files = (await fsp.readdir(dsOpenDir(name))).filter(f => /\.vbs$/i.test(f)); } catch { return out; }
  await Promise.all(files.map(async f => {
    const m = (await fsp.readFile(path.join(dsOpenDir(name), f), 'utf8')).match(/^target = "([^"]+)"/m);
    const file = m && path.resolve(LIBRARY_DIR, m[1]);
    const rel = file && path.relative(path.join(DEV_DIR, name), file).replace(/\\/g, '/');
    if (!rel || !dsResolveFile(name, rel)) { console.warn(`[dev-shelf] ${name}/_open/${f}: target not found`); return; }
    const label = f.slice(0, -4);
    if (label.toLowerCase() === 'play') out.play = rel; else out.tools.push({ label, rel });
  }));
  out.tools.sort((a, b) => a.label.localeCompare(b.label));
  return out;
}

// Which onboarded game a project folder belongs to: devshelf.json "gameId" when the names differ,
// else a games.json id/title/file name that matches the folder name. Onboarding a game is therefore
// all it takes to move its card to the Onboarded tab.
function dsGameMatcher() {
  const norm = (s) => String(s || '').toLowerCase().replace(/\.html$/, '').replace(/[^a-z0-9]/g, '');
  const ids = new Set(), byName = new Map();
  try {
    const j = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8'));
    for (const g of (Array.isArray(j) ? j : j.games)) {
      ids.add(g.id);
      for (const k of [g.id, g.title, g.fileName]) if (norm(k)) byName.set(norm(k), g.id);
    }
  } catch {}
  return (name, gameId) => (ids.has(gameId) ? gameId : byName.get(norm(name)) || null);
}

async function dsProjectInfo(name) {
  const root = path.join(DEV_DIR, name);
  const [{ files, count, bytes, capped }, htmlFiles] = await Promise.all([dsWalkProject(root), dsHtmlFiles(root)]);
  files.sort((a, b) => b.mtime - a.mtime);
  let last = files.length ? files[0].mtime : 0;
  if (!last) { try { last = (await fsp.stat(root)).mtimeMs; } catch {} }
  // Activity sparkline: how many files were last touched on each of the past
  // 14 days (index 13 = today). mtime-based, so it's edits-per-day, roughly.
  const days = new Array(14).fill(0);
  const now = Date.now();
  for (const f of files) {
    const d = Math.floor((now - f.mtime) / 86400000);
    if (d >= 0 && d < 14) days[13 - d]++;
  }
  let log = null, logMtime = 0;
  try {
    const [text, st] = await Promise.all([fsp.readFile(devLogPath(name), 'utf8'), fsp.stat(devLogPath(name))]);
    log = parseDevLog(text); logMtime = st.mtimeMs;
  } catch {}
  return {
    name,
    lastActivity: last,
    fileCount: count,
    totalBytes: bytes,
    capped,
    htmlFiles,
    // Card-face summary only; the full log is fetched on demand when the
    // editor opens (dev-shelf-log-read).
    log: log ? {
      status: log.status,
      now: log.now.length, next: log.next.length, done: log.done.length,
      nowTop: log.now.slice(0, 2),
      updated: logMtime,
    } : null,
    days,
    scanned: now,
  };
}

// Walking all of _dev stats ~60,000 files, so each project's info is kept and only folders that
// changed since are walked again. One recursive watcher on _dev says which (a single OS handle on
// Windows). The last result is also saved, so the first open after a launch has cards at once.
const DS_CACHE_JSON = path.join(app.getPath('userData'), 'devshelf-cache.json');
const dsCache = new Map();   // folder name → dsProjectInfo() promise; no entry = needs a walk
let dsWatcher = null;

function dsWatch() {
  if (dsWatcher) return;
  dsCache.clear();           // nothing was watching until now
  try {
    dsWatcher = fs.watch(DEV_DIR, { recursive: true, persistent: false }, (_, file) => {
      if (file) dsCache.delete(String(file).split(/[\\/]/)[0]);
      else dsCache.clear();   // too many changes at once for Windows to list them
    });
    dsWatcher.on('error', () => { try { dsWatcher.close(); } catch {} dsWatcher = null; });
  } catch { dsWatcher = null; }   // no watcher → every scan walks everything
}

async function dsCachedInfo(name) {
  // Stored before the walk ends, so a change during it drops the entry and the next scan walks again.
  if (!dsCache.has(name)) dsCache.set(name, dsProjectInfo(name));
  const info = await dsCache.get(name);
  // The sparkline's last column is today: slide it along when days have passed since the walk.
  const gone = Math.min(14, Math.floor((Date.now() - info.scanned) / 86400000));
  return gone > 0 ? { ...info, days: [...info.days, ...new Array(gone).fill(0)].slice(-14) } : info;
}

ipcMain.handle('dev-shelf-available', () => {
  return !app.isPackaged && fs.existsSync(DEV_DIR);
});

// saved = true: the last scan's folder info straight from disk (null if there is none), no walking.
ipcMain.handle('dev-shelf-scan', async (_, saved) => {
  if (app.isPackaged) return null;
  let dirents, old;
  if (saved) { try { old = JSON.parse(await fsp.readFile(DS_CACHE_JSON, 'utf8')); } catch { return null; } }
  else dsWatch();
  try { dirents = await fsp.readdir(DEV_DIR, { withFileTypes: true }); } catch { return null; }
  dirents = dirents.filter(e => e.isDirectory() && !e.name.startsWith('.') && !DS_SKIP_DIRS.has(e.name.toLowerCase()));
  // Shortcuts are read every time: they can point outside the project folder.
  const infos = saved ? dirents.map(e => old[e.name]) : await Promise.all(dirents.map(async e => {
    try { const [info, open] = await Promise.all([dsCachedInfo(e.name), dsShortcuts(e.name)]); return { ...info, ...open }; } catch { return null; }
  }));
  if (!saved) fsp.writeFile(DS_CACHE_JSON, JSON.stringify(Object.fromEntries(dirents.map((e, i) => [e.name, infos[i]])))).catch(() => {});
  const meta = readDevShelfMeta();   // after the walk, so a pin or hide clicked during it counts
  const gameFor = dsGameMatcher();
  const projects = [];
  dirents.forEach((e, i) => {
    const info = infos[i];
    if (!info) return;
    const m = meta[e.name] || {};
    info.gameId = gameFor(e.name, m.gameId);
    info.emoji  = typeof m.emoji === 'string' ? m.emoji : null;
    // Underscore-prefixed folders (backups, _to_delete…) start hidden; an
    // explicit hidden flag in devshelf.json always wins either way.
    info.hidden = typeof m.hidden === 'boolean' ? m.hidden : e.name.startsWith('_');
    // Second hide step: buried cards drop below the Hidden strip and render
    // small. Buried always implies hidden, whatever the file says.
    info.buried = !!m.buried && info.hidden;
    info.pinned = !!m.pinned;
    // Not a game (covers gallery, mocap…) → Tools tab.
    info.tool = !!m.tool && !info.gameId;
    // Someone else's project that isn't in the library yet (partners/ folder id) → Partners tab.
    info.partner = typeof m.partner === 'string' ? m.partner : null;
    // Rough build complexity, Nic's call — everything starts at medium.
    info.complexity = ['low', 'medium', 'high'].includes(m.complexity) ? m.complexity : 'medium';
    // Play target: _open/Play.vbs, else an old devshelf.json pin, else the newest .html.
    info.playFile = info.play || (typeof m.playFile === 'string' && info.htmlFiles.some(f => f.rel === m.playFile)
      ? m.playFile
      : (info.htmlFiles[0] ? info.htmlFiles[0].rel : null));
    info.playPinned = info.playFile != null && (info.playFile === info.play || info.playFile === m.playFile);
    // Partner mode's Submit for onboarding dialog: a cover he attached earlier.
    if (PARTNER) {
      try { const f = fs.readdirSync(path.join(DEV_DIR, e.name)).find(n => /^cover-submitted\./i.test(n)); if (f) info.coverSubmitted = `_dev/${e.name}/${f}`; } catch {}
    }
    projects.push(info);
  });
  return { dir: DEV_DIR, projects };
});

ipcMain.handle('dev-shelf-set-meta', (_, name, patch) => {
  const safe = path.basename(String(name || ''));
  if (!safe || safe !== name) return false;
  const meta = readDevShelfMeta();
  const cur = meta[safe] && typeof meta[safe] === 'object' ? meta[safe] : {};
  if (patch && typeof patch === 'object') {
    if (typeof patch.emoji === 'string') cur.emoji = patch.emoji.slice(0, 8);
    if (patch.emoji === null) delete cur.emoji;   // back to auto-assigned
    if (typeof patch.hidden === 'boolean') {
      cur.hidden = patch.hidden;
      if (!patch.hidden) delete cur.buried;   // unhiding always un-buries too
    }
    if (typeof patch.buried === 'boolean') {
      cur.buried = patch.buried;
      if (patch.buried) cur.hidden = true;
    }
    if (typeof patch.pinned === 'boolean') cur.pinned = patch.pinned;
    if (['low', 'medium', 'high'].includes(patch.complexity)) cur.complexity = patch.complexity;
    if (patch.playFile !== undefined) {
      const play = path.join(dsOpenDir(safe), 'Play.vbs');
      const file = patch.playFile && dsResolveFile(safe, patch.playFile);
      if (patch.playFile && !file) return false;
      try {
        if (file) {
          fs.mkdirSync(dsOpenDir(safe), { recursive: true });
          fs.writeFileSync(play, dsShortcutText(path.relative(LIBRARY_DIR, file).replace(/\\/g, '/')));
        } else fs.rmSync(play, { force: true });   // back to newest-html
      } catch { return false; }
      delete cur.playFile;
    }
  }
  meta[safe] = cur;
  try { fs.writeFileSync(DEVSHELF_JSON, JSON.stringify(meta, null, 2)); return true; }
  catch { return false; }
});

// Open a project folder in File Explorer.
ipcMain.handle('dev-shelf-open', async (_, name) => {
  const safe = path.basename(String(name || ''));
  if (!safe || safe !== name) return false;
  const p = path.join(DEV_DIR, safe);
  try { if (!fs.statSync(p).isDirectory()) return false; } catch { return false; }
  const err = await shell.openPath(p);
  return !err;
});

// Reveal one file inside a project (Explorer window with the file selected).
ipcMain.handle('dev-shelf-reveal', (_, name, rel) => {
  const safe = path.basename(String(name || ''));
  if (!safe || safe !== name) return false;
  const root = path.join(DEV_DIR, safe);
  const target = path.resolve(root, String(rel || ''));
  if (target !== root && !target.startsWith(root + path.sep)) return false;  // no traversal
  if (!fs.existsSync(target)) return false;
  shell.showItemInFolder(target);
  return true;
});

// Resolve "project + rel path" to a real page. A tool can live in another project's folder and an
// onboarded game's Play can be the library's own file, so anything inside the library root counts.
function dsResolveFile(name, rel) {
  const safe = path.basename(String(name || ''));
  if (!safe || safe !== name) return null;
  const target = path.resolve(DEV_DIR, safe, String(rel || ''));
  if (!target.startsWith(LIBRARY_DIR + path.sep) || !/\.html?$/i.test(target)) return null;   // no traversal
  try { if (!fs.statSync(target).isFile()) return null; } catch { return null; }
  return target;
}

// Play an in-development build straight from the shelf. Deliberately NO
// preload: an un-onboarded game has no games.json entry, so letting GameSDK
// attach would write stats/achievements for a gameId that doesn't exist.
// Windowed (not fullscreen) and F12 opens DevTools — this is a test run.
const devWindows = new Map();
// The arcade hall's back-room computer (_dev/arcade-classics) browses real websites in a credentialless iframe. That
// keeps their cookies off disk, but NOT their localStorage/sessionStorage/IndexedDB/CacheStorage, the HTTP and code
// caches, or the host lists in Network Persistent State / DIPS (all measured in a throwaway profile, 2026-10-11).
// Dev Shelf windows share the launcher's default session (so does the onboarded classic_arcade game window), so when
// one closes (and at startup, after a crash) every web origin's site data and both caches are wiped. Every window the
// app opens is file:// (launcher, games, hall, dev shelf), so excluding file:// keeps all saves — verified that
// file:// localStorage + IndexedDB survive the clear. Deleted leveldb records linger as bytes until it compacts.
// Cookies stay targeted: googleapis.com (Firebase) is deliberately not in the list.
const DEV_WEB_COOKIE_DOMAINS = /(^|\.)(google\.com|gstatic\.com|youtube\.com|wikipedia\.org|wikimedia\.org|redactle\.net|duotrigordle\.com|quordle-wordle\.com|wordlegame\.org|nytimes\.com|bing\.com)$/;
async function clearDevWebData() {
  try {
    const ses = session.defaultSession;
    await ses.closeAllConnections();   // a live connection writes its host back into Network Persistent State at quit
    await ses.clearData({ excludeOrigins: ['file://'],
      dataTypes: ['localStorage', 'indexedDB', 'serviceWorkers', 'fileSystems', 'webSQL', 'backgroundFetch', 'cache'] });
    await ses.clearCodeCaches({});
    for (const c of await ses.cookies.get({})) {
      const domain = c.domain.replace(/^\./, '');
      if (DEV_WEB_COOKIE_DOMAINS.test(domain)) await ses.cookies.remove(`http${c.secure ? 's' : ''}://${domain}${c.path}`, c.name);
    }
  } catch (e) { console.warn('[dev-shelf] clearing web data:', e.message); }
}

// The back-room PC's iframe has no allow-popups, so nothing it loads can leave the monitor — but Bing opens every
// result (and its Images/Videos tabs) with target=_blank, so those clicks did nothing. After each web page loads in
// a subframe, retarget its links/forms to the frame itself and turn window.open into a plain navigation. No popup
// path is added: anything this misses is still blocked by the sandbox, never opened externally.
const KEEP_LINKS_IN_FRAME = `(() => {
  if (window.__pcKeepLinks) return; window.__pcKeepLinks = 1;
  const self = (e) => { const el = e.target && e.target.closest && e.target.closest('a[target], area[target], form[target]'); if (el) el.target = '_self'; };
  document.addEventListener('click', self, true);
  document.addEventListener('auxclick', self, true);
  document.addEventListener('submit', self, true);
  window.open = (u) => { if (u) location.href = new URL(String(u), location.href).href; return null; };
})();`;
// Classic Arcade's "Word Nerd" achievement: wordlegame.org adds .poof to its finish card only on a win. Tell the hall
// (top frame, which checks the origin) once per page.
const WORDLE_WIN_WATCH = `(() => {
  if (window.__pcWordle) return; window.__pcWordle = 1;
  const t = setInterval(() => { if (document.querySelector('.modal_finish.poof')) { clearInterval(t); top.postMessage('pickle-wordle-win', '*'); } }, 1000);
})();`;
function keepLinksInFrame(wc) {
  wc.on('did-frame-finish-load', (_e, isMainFrame, processId, routingId) => {
    if (isMainFrame) return;
    const frame = webFrameMain.fromId(processId, routingId);
    if (!frame || !/^https?:/.test(frame.url)) return;
    frame.executeJavaScript(KEEP_LINKS_IN_FRAME).catch(() => {});
    if (frame.url.startsWith('https://wordlegame.org/')) frame.executeJavaScript(WORDLE_WIN_WATCH).catch(() => {});
  });
  // A site that refuses framing (or no internet) leaves the frame blank, so tell the hall (pc.js __pcFrameStatus) to
  // say why; a page that loads clears it and shows its address. Only the hall page's own http(s) children count — ads inside a page fail
  // all the time, and the arcade cabinets are srcdoc frames.
  const tell = (info) => wc.mainFrame.executeJavaScript(`window.__pcFrameStatus && window.__pcFrameStatus(${JSON.stringify(info)})`).catch(() => {});
  const pcFrame = (isMainFrame, processId, routingId, url) => {
    if (isMainFrame || !/^https?:/.test(url)) return false;
    const frame = webFrameMain.fromId(processId, routingId);
    return !!(frame && frame.parent && frame.parent.frameTreeNodeId === wc.mainFrame.frameTreeNodeId);
  };
  // back/fwd: whether this window's history can move, for the PC's ← → buttons (only the PC frame makes entries).
  // Not canGoBack(): it skips entries made without a user gesture, so it says false while history.back() works.
  const nav = () => { const h = wc.navigationHistory, i = h.getActiveIndex(); return { back: i > 0, fwd: i < h.length() - 1 }; };
  wc.on('did-frame-navigate', (_e, url, _code, _status, isMainFrame, processId, routingId) => {
    if (pcFrame(isMainFrame, processId, routingId, url)) tell({ url, ...nav() });   // no code = loaded fine
    else if (!isMainFrame) tell({ ...nav() });   // our srcdoc Home page: just the ← → state
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame, processId, routingId) => {
    if (code !== -3 && pcFrame(isMainFrame, processId, routingId, url)) tell({ url, code, desc, ...nav() });   // -3 = aborted by a newer navigation
  });
}

ipcMain.handle('dev-shelf-play', (_, name, rel) => {
  if (app.isPackaged) return false;
  const file = dsResolveFile(name, rel);
  return file ? openDevWindow(file) : false;
});

// A double-clicked _open shortcut: `target` is relative to the library root. A library game goes
// through the launcher's own Play, so it gets GameSDK, stats and achievements as usual.
function openDevTarget(target) {
  const file = dsResolveFile('_', path.resolve(LIBRARY_DIR, String(target)));   // absolute, so the project name is moot
  if (!file) { dialog.showErrorBox('Not found', `${target} isn't there any more.`); return; }
  if (path.dirname(file) === LIBRARY_DIR && launcherWin) {
    launcherWin.webContents.executeJavaScript(`launchGame((allGames.find(g => g.fileName === ${JSON.stringify(path.basename(file))}) || {}).id)`).catch(() => {});
  } else openDevWindow(file);
}

// The covers gallery is a built snapshot: bring it up to date with games.json + covers/ each time it is opened.
// `done(rebuilt)` always runs; a failed build just shows the last snapshot.
function refreshCoversGallery(done) {
  execFile(process.execPath, [path.join(DEV_DIR, 'covers-gallery', 'build.mjs'), '--if-stale'],
    { windowsHide: true, timeout: 15000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } },
    (err, stdout) => { if (err) console.warn('[dev-shelf] covers gallery:', err.message); done(!err && !!stdout); });   // prints only when it rebuilt
}

function openDevWindow(file) {
  const key = path.relative(DEV_DIR, file).replace(/\\/g, '/');
  const isGallery = key === 'covers-gallery/covers-gallery.html';
  const existing = devWindows.get(key);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    if (isGallery) refreshCoversGallery(rebuilt => { if (rebuilt && !existing.isDestroyed()) existing.loadFile(file); });
    return true;
  }

  // An in-progress game that needs the main process puts <page>.dev.cjs beside its page: it registers its own
  // ipc and returns the preload to use. Only pages inside _dev/, so nothing shipped can come through here.
  const kit = file.replace(/\.html?$/i, '.dev.cjs');
  let preload;
  if (!key.startsWith('..') && fs.existsSync(kit)) {
    try { preload = require(kit)({ app, net, shell, ipcMain }); } catch (err) { console.error(`[dev-shelf] ${key} kit:`, err); }
  }
  const win = new BrowserWindow({
    width: 1280, height: 800,
    autoHideMenuBar: true,   // see open-game: hiding it later resizes the page mid-load
    title: key,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#111',
    webPreferences: { contextIsolation: true, nodeIntegration: false, ...(preload && { preload }) },
  });
  win.setMenuBarVisibility(false);
  if (isGallery) refreshCoversGallery(() => { if (!win.isDestroyed()) win.loadFile(file); });
  else win.loadFile(file);
  devWindows.set(key, win);
  keepLinksInFrame(win.webContents);   // the arcade hall's PC (see keepLinksInFrame)

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      win.webContents.toggleDevTools();
      e.preventDefault();
    }
  });
  // Dev games get no crash reporting anywhere else, so a "it crashed after a few minutes"
  // report has nothing behind it. Say what happened, in the launcher's own console.
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[dev-shelf] ${key} renderer gone:`, JSON.stringify(details));
  });
  win.webContents.on('unresponsive', () => console.error(`[dev-shelf] ${key} unresponsive`));
  win.webContents.on('responsive', () => console.error(`[dev-shelf] ${key} responsive again`));

  win.on('closed', () => { devWindows.delete(key); clearDevWebData(); });
  return true;
}

// Full DEVLOG.md for the log editor (null = no log file yet).
ipcMain.handle('dev-shelf-log-read', (_, name) => {
  const safe = path.basename(String(name || ''));
  if (!safe || safe !== name) return null;
  return readDevLog(safe);
});

// Renderer-supplied log → the plain shape serializeDevLog writes.
function cleanDevLog(log) {
  const clean = (arr) => (Array.isArray(arr) ? arr : [])
    .map(s => String(s).replace(/\r?\n/g, ' ').trim()).filter(Boolean).slice(0, 200);
  return {
    status: String(log.status || '').replace(/\r?\n/g, ' ').slice(0, 300),
    now: clean(log.now), next: clean(log.next), done: clean(log.done),
    notes: String(log.notes || ''),
  };
}

ipcMain.handle('dev-shelf-log-write', (_, name, log) => {
  const safe = path.basename(String(name || ''));
  if (!safe || safe !== name || !log || typeof log !== 'object') return false;
  const dir = path.join(DEV_DIR, safe);
  try { if (!fs.statSync(dir).isDirectory()) return false; } catch { return false; }
  try { fs.writeFileSync(devLogPath(safe), serializeDevLog(safe, cleanDevLog(log)), 'utf8'); return true; }
  catch { return false; }
});

// ── Idea notes ────────────────────────────────────────────────
// A flat pile of note cards, stored beside the shelf metadata in _dev so it's
// gitignored and never bundled. Not per-project: an idea can outlive (or
// predate) any folder, and cards carry an optional project link instead.
ipcMain.handle('dev-shelf-notes-read', () => {
  if (app.isPackaged) return { cards: [] };
  try {
    const j = JSON.parse(fs.readFileSync(DEVNOTES_JSON, 'utf8'));
    return { cards: Array.isArray(j && j.cards) ? j.cards : [] };
  } catch { return { cards: [] }; }
});

ipcMain.handle('dev-shelf-notes-write', (_, cards) => {
  if (app.isPackaged || !Array.isArray(cards)) return false;
  const safe = cards.slice(0, 2000).map(c => ({
    id:      String(c && c.id || ''),
    title:   String(c && c.title || '').slice(0, 200),
    body:    String(c && c.body || '').slice(0, 40000),
    project: c && typeof c.project === 'string' ? path.basename(c.project) : '',
    created: Number(c && c.created) || 0,
    updated: Number(c && c.updated) || 0,
  })).filter(c => c.id);
  try { fs.writeFileSync(DEVNOTES_JSON, JSON.stringify({ cards: safe }, null, 2), 'utf8'); return true; }
  catch { return false; }
});

// ── IPC: Partner portal ───────────────────────────────────────
// The Dev Shelf's My Games tab and the request/onboarding dialogs for an
// outside developer (PARTNER, top of this file; contract in partners/README.md).
// Building and sending refuse unless partner mode is on. Scan, open and dev log
// also answer Nic's source run, for every partner: his Dev Shelf's Partners tab.
// Commands run through execFile with argument arrays — nothing typed in a form
// ever reaches a shell.
const PARTNERS_DIR = path.join(LIBRARY_DIR, 'partners');

// Nic's source run only: [{ id, name, github: [logins] }] from partners/partners.json.
function shelfPartners() {
  if (PARTNER || app.isPackaged) return [];
  try {
    const j = JSON.parse(fs.readFileSync(path.join(PARTNERS_DIR, 'partners.json'), 'utf8'));
    return Object.keys(j).filter(id => /^[a-z0-9_-]+$/.test(id) && fs.existsSync(path.join(PARTNERS_DIR, id)))
      .map(id => ({ id, name: String(j[id].name || id), github: [].concat(j[id].github || []).map(String) }));
  } catch { return []; }
}

// → { code, stdout, stderr, missing }   (missing = the program isn't installed)
function pRun(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = execFile(cmd, args, {
      cwd: LIBRARY_DIR, env: opts.env || process.env, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    }, (err, stdout, stderr) => resolve({
      code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
      stdout: String(stdout || ''),
      stderr: String(stderr || '') || (err && typeof err.code !== 'number' ? String(err.message) : ''),
      missing: !!err && err.code === 'ENOENT',
    }));
    if (opts.input != null) { child.stdin.on('error', () => {}); child.stdin.end(opts.input); }
  });
}
const pOut = (r) => (r.stdout + (r.stderr ? '\n' + r.stderr : '')).trim();

function runPartnerBuild(id, check) {
  return pRun(process.execPath, [path.join(PARTNERS_DIR, 'build.mjs'), PARTNER.id, id, ...(check ? ['--check'] : [])],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
}

// Resolve one of the partner's game folders; { ok:false, error } otherwise.
function partnerGame(id, pid = PARTNER && PARTNER.id) {
  if (!pid && !PARTNER) return { ok: false, error: 'Partner mode is off.' };
  if (PARTNER && PARTNER.error) return { ok: false, error: PARTNER.error };
  const safe = path.basename(String(id || ''));
  if (!safe || safe !== id || safe.startsWith('.')) return { ok: false, error: 'Bad game id.' };
  const rel = `partners/${pid}/${safe}`;
  const dir = path.join(PARTNERS_DIR, pid, safe);
  let entry;
  try { entry = JSON.parse(fs.readFileSync(path.join(dir, 'entry.json'), 'utf8')); }
  catch { return { ok: false, error: `${rel}/entry.json is missing or does not parse.` }; }
  return { ok: true, id: safe, dir, rel, entry };
}
// The same, but on Nic's run it finds the game in whichever partner's folder has it.
function shelfPartnerGame(id) {
  const p = shelfPartners().find(p => partnerGame(id, p.id).ok);
  return p ? partnerGame(id, p.id) : partnerGame(id);
}
const readText = (p, max = 200000) => { try { return fs.readFileSync(p, 'utf8').slice(0, max); } catch { return ''; } };

// Ids in upstream's games.json — a folder whose id isn't there is a DRAFT
// (contract: upstream/main, then origin/main, then HEAD).
async function partnerUpstreamIds() {
  for (const ref of ['upstream/main', 'origin/main', 'HEAD']) {
    const r = await pRun('git', ['show', `${ref}:games.json`]);
    if (r.code) continue;
    try {
      const j = JSON.parse(r.stdout);
      return { ref, ids: new Set((Array.isArray(j) ? j : (j.games || [])).map(g => g && g.id)) };
    } catch {}
  }
  return null;
}

// The top-level "games" array's object spans in games.json text — same scan as
// partners/build.mjs, so a spliced file keeps its hand formatting byte-for-byte.
function gameSpans(text) {
  const open = text.indexOf('[', text.indexOf('"games"'));
  const spans = [];
  let depth = 0, inStr = false, start = -1;
  for (let i = open + 1; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') { if (depth++ === 0) start = i; }
    else if (c === '}' || c === ']') {
      if (depth === 0) break;
      if (--depth === 0) {
        const lineStart = text.lastIndexOf('\n', start) + 1;
        spans.push({ id: JSON.parse(text.slice(start, i + 1)).id, start, end: i + 1, indent: text.slice(lineStart, start) });
      }
    }
  }
  return spans;
}

ipcMain.handle('partner-scan', async () => {
  if (!PARTNER) {
    const partners = shelfPartners();
    if (!partners.length) return null;
    // Nic's checkout IS the library, so a draft here is just a folder with no games.json entry.
    let live = null;
    try { const j = JSON.parse(fs.readFileSync(GAMES_JSON, 'utf8')); live = new Set((Array.isArray(j) ? j : j.games).map(g => g.id)); } catch {}
    return { partners, games: (await Promise.all(partners.map(p => partnerGameList(p.id, live)))).flat() };
  }
  const out = { partner: { id: PARTNER.id, name: PARTNER.name, github: PARTNER.github, upstream: PARTNER.upstream },
                error: PARTNER.error, upstreamRef: null, games: [] };
  if (PARTNER.error) return out;
  const up = await partnerUpstreamIds();
  out.upstreamRef = up && up.ref;
  out.games = await partnerGameList(PARTNER.id, up && up.ids);
  return out;
});

// Pull requests (read-only gh calls). Nic's run: the open ones from every partner.
// Partner mode: where his own newest request for each game stands.
const PR_FAILED = /^(FAILURE|ERROR|CANCELLED|TIMED_OUT|STARTUP_FAILURE|ACTION_REQUIRED)$/;

// One `gh pr list` entry → its badge. kind: changes / checks / conflict (his to fix), open, merged, closed.
// replyAt/replyBy = the newest comment or review by someone else; the shelf remembers which he has seen.
function partnerPrStatus(pr, me, owner) {
  const login = x => String((x.author || {}).login || '');
  const others = list => (list || []).filter(x => login(x).toLowerCase() !== me.toLowerCase());
  const nameOf = l => l.toLowerCase() === owner.toLowerCase() ? 'Nic' : l || 'Someone';
  const reviews = others(pr.reviews).sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt));
  const out = { number: pr.number, title: String(pr.title), url: String(pr.url), kind: 'open', text: 'Waiting for Nic', replyAt: 0, replyBy: '',
    closedAt: Date.parse(pr.closedAt) || 0, game: (/^partner\/(.+)-\d{8}-\d{4}$/.exec(pr.headRefName || '') || [])[1] || null };
  for (const x of [...others(pr.comments), ...reviews.filter(r => r.state !== 'CHANGES_REQUESTED')]) {
    const at = Date.parse(x.createdAt || x.submittedAt) || 0;
    if (at > out.replyAt) { out.replyAt = at; out.replyBy = nameOf(login(x)); }
  }
  if (pr.state === 'MERGED') return { ...out, kind: 'merged', text: 'Merged: sync your fork' };
  if (pr.state === 'CLOSED') return { ...out, kind: 'closed', text: 'Closed without merging' };
  // Each reviewer's last verdict counts, until he pushes something newer than what they reviewed.
  const verdict = new Map();
  for (const r of reviews) if (/^(CHANGES_REQUESTED|APPROVED|DISMISSED)$/.test(r.state)) verdict.set(login(r), r);
  const asked = [...verdict.values()].find(r => r.state === 'CHANGES_REQUESTED' && !(r.commit && r.commit.oid && r.commit.oid !== pr.headRefOid));
  if (asked) return { ...out, kind: 'changes', text: nameOf(login(asked)) + ' asked for changes' };
  // Not his to fix: a run waiting for Nic's approval, and "library" on a new game (it can need Nic's allowlist entry).
  const failed = (pr.statusCheckRollup || []).filter(c => PR_FAILED.test(c.conclusion || c.state || '') && c.conclusion !== 'ACTION_REQUIRED'
    && !(c.name === 'library' && /^\[[^\]]*\] Onboard /.test(out.title)));
  if (failed.length) return { ...out, kind: 'checks', text: 'Check failed: ' + failed.map(c => c.name || c.context || '?').join(', ') };
  if (pr.mergeable === 'CONFLICTING') return { ...out, kind: 'conflict', text: 'Merge conflict' };
  return out;
}

async function myPartnerRequests() {
  if (PARTNER.error) return { ok: false };
  const r = await pRun('gh', ['pr', 'list', '--repo', PARTNER.upstream, '--author', PARTNER.github, '--state', 'all', '--limit', '50', '--json',
    'number,title,url,state,headRefName,headRefOid,closedAt,mergeCommit,mergeable,statusCheckRollup,comments,reviews']);
  if (r.code) return { ok: false };
  try {
    const newest = new Map();
    for (const pr of JSON.parse(r.stdout).sort((a, b) => b.number - a.number)) {
      const s = partnerPrStatus(pr, PARTNER.github, PARTNER.upstream.split('/')[0]);
      const key = s.game || s.title;
      if (newest.has(key)) continue;
      // Merged and already in the code he is running → nothing left to do.
      const oid = s.kind === 'merged' && pr.mergeCommit && pr.mergeCommit.oid;
      if (oid && !(await pRun('git', ['merge-base', '--is-ancestor', oid, 'HEAD'])).code) s.kind = 'done';
      newest.set(key, s);
    }
    return { ok: true, requests: [...newest.values()] };
  } catch { return { ok: false }; }
}

ipcMain.handle('partner-requests', async () => {
  if (PARTNER) return myPartnerRequests();
  const partners = shelfPartners();
  if (!partners.length) return { ok: false };
  const r = await pRun('gh', ['pr', 'list', '--repo', 'nicgardiner/pickle-arcade', '--state', 'open', '--limit', '100',
    '--json', 'number,title,url,author,createdAt,statusCheckRollup']);
  if (r.code) return { ok: false };
  try {
    const requests = [];
    for (const pr of JSON.parse(r.stdout)) {
      const login = String((pr.author || {}).login || '').toLowerCase();
      const p = partners.find(p => p.github.some(l => l.toLowerCase() === login));
      if (!p) continue;
      const all = pr.statusCheckRollup || [];
      const failed = all.filter(c => PR_FAILED.test(c.conclusion || c.state || ''));
      const running = all.some(c => c.status ? c.status !== 'COMPLETED' : /^(PENDING|EXPECTED)$/.test(c.state || ''));
      requests.push({ partner: p.id, number: pr.number, title: String(pr.title), url: String(pr.url), created: Date.parse(pr.createdAt) || 0,
        checks: failed.length ? 'failed' : running ? 'running' : all.length ? 'passed' : 'none',
        failed: failed.map(c => c.name || c.context || '?') });
    }
    return { ok: true, requests };
  } catch { return { ok: false }; }
});

// Card info for every game folder of one partner. liveIds: ids already in the library (null = unknown).
async function partnerGameList(pid, liveIds) {
  const pdir = path.join(PARTNERS_DIR, pid);
  const out = [];
  const st = await pRun('git', ['status', '--porcelain', '-uall', '--', `partners/${pid}`]);
  const dirtyLines = st.code ? [] : st.stdout.split('\n');
  let dirents = [];
  try { dirents = fs.readdirSync(pdir, { withFileTypes: true }); } catch {}
  await Promise.all(dirents.map(async d => {
    if (!d.isDirectory()) return;
    const g = partnerGame(d.name, pid);
    if (!g.ok) return;
    const has = (f) => fs.existsSync(path.join(g.dir, f));
    const coverFile = ['svg', 'png'].map(x => path.join(g.dir, 'covers', `${g.id}.${x}`)).find(f => fs.existsSync(f));
    let cover = null;
    if (coverFile) { try { cover = pathToFileURL(coverFile).href + '?v=' + Math.round(fs.statSync(coverFile).mtimeMs); } catch {} }
    const files = (await dsWalkProject(g.dir)).files.filter(f => !f.rel.startsWith('work/'));
    const lc = await pRun('git', ['log', '-1', '--format=%cI', '--', g.rel]);
    let log = null;
    try {
      const l = parseDevLog(fs.readFileSync(path.join(g.dir, 'DEVLOG.md'), 'utf8'));
      log = { status: l.status, now: l.now.length, next: l.next.length, done: l.done.length,
              nowTop: l.now.slice(0, 2), updated: fs.statSync(path.join(g.dir, 'DEVLOG.md')).mtimeMs };
    } catch {}
    out.push({
      id: g.id, partner: pid, title: String(g.entry.title || g.id), fileName: g.entry.fileName || '',
      external: !!g.entry.external,
      draft: liveIds ? !liveIds.has(g.id) : false,
      cover,
      lastCommit: lc.code ? null : (lc.stdout.trim() || null),
      modified: files.reduce((m, f) => Math.max(m, f.mtime), 0),
      uncommitted: dirtyLines.filter(s => s.slice(3).replace(/^"|"$/g, '').startsWith(g.rel + '/')).length,
      hasNotes: has('REQUEST-NOTES.md'), hasPreview: has('ONBOARDING-PREVIEW.md'), hasReadme: has('README.md'),
      log,
    });
  }));
  return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

// Build one game into the root (no npm test — the partner's Claude runs that).
ipcMain.handle('partner-build', async (_, id) => {
  const g = partnerGame(id);
  if (!g.ok) return g;
  const r = await runPartnerBuild(g.id, false);
  if (r.code) return { ok: false, error: `Build failed for ${g.id}.`, output: pOut(r) };
  gameUpdatesCache = null;
  syncBundledCovers();   // covers:// serves userData copies; refresh them now, not next launch
  return { ok: true, output: pOut(r) };
});

// Open the game folder (rel '') or one file inside it (e.g. README.md).
ipcMain.handle('partner-open', async (_, id, rel) => {
  const g = shelfPartnerGame(id);
  if (!g.ok) return false;
  const target = path.resolve(g.dir, String(rel || ''));
  if (target !== g.dir && !target.startsWith(g.dir + path.sep)) return false;
  if (!fs.existsSync(target)) return false;
  return !(await shell.openPath(target));
});

ipcMain.handle('partner-log-read', (_, id) => {
  const g = shelfPartnerGame(id);
  if (!g.ok) return null;
  try { return parseDevLog(fs.readFileSync(path.join(g.dir, 'DEVLOG.md'), 'utf8')); } catch { return null; }
});

ipcMain.handle('partner-log-write', (_, id, log) => {
  const g = shelfPartnerGame(id);
  if (!g.ok || !log || typeof log !== 'object') return false;
  try { fs.writeFileSync(path.join(g.dir, 'DEVLOG.md'), serializeDevLog(g.id, cleanDevLog(log)), 'utf8'); return true; }
  catch { return false; }
});

// Prefill for the Request update / Send onboarding request dialog.
ipcMain.handle('partner-request-info', async (_, id) => {
  const g = partnerGame(id);
  if (!g.ok) return g;
  const up = await partnerUpstreamIds();
  return {
    ok: true, id: g.id, title: String(g.entry.title || g.id), external: !!g.entry.external,
    draft: up ? !up.ids.has(g.id) : false,
    notes: readText(path.join(g.dir, 'REQUEST-NOTES.md')),
    preview: readText(path.join(g.dir, 'ONBOARDING-PREVIEW.md')),
    partner: PARTNER.id, github: PARTNER.github, upstream: PARTNER.upstream,
  };
});

// Send a game folder as a pull request. The commit is built in a TEMPORARY
// index on top of HEAD (read-tree → add → write-tree → commit-tree) and gets a
// branch ref without a checkout, so his real index, his other staged/unstaged
// work and the checked-out branch never ride along. It holds exactly: the game
// folder, its root file, its covers, and games.json = HEAD's games.json with
// only THIS game's entry spliced in (other uncommitted games.json edits are
// never shipped). Push is a plain push of a new branch (never forced). Step 6
// then returns just the sent paths to HEAD — the "switch back" of the contract.
ipcMain.handle('partner-submit', async (_, id, form) => {
  const g = partnerGame(id);
  if (!g.ok) return g;
  form = form && typeof form === 'object' ? form : {};
  const field = (k) => String(form[k] || '').replace(/\r\n/g, '\n').trim().slice(0, 20000);
  const what = field('whatChanged');
  if (!what) return { ok: false, error: 'Fill in "What changed".' };
  const fail = (error, output) => ({ ok: false, error, output: output || '' });

  // 1. The committed outputs must be exactly what the folder builds.
  const chk = await runPartnerBuild(g.id, true);
  if (chk.code === 1) return fail(`The built files for ${g.id} are out of date. Click "Build & play" first (and run npm test), then send.`, pOut(chk));
  if (chk.code) return fail(`build.mjs --check could not run for ${g.id}.`, pOut(chk));

  // 2. Tools.
  const manual = 'To send it by hand instead, see "Doing it by hand" in partners/README.md.';
  const gitV = await pRun('git', ['--version']);
  if (gitV.missing) return fail(`Git isn't installed (or isn't on PATH). Install it from https://git-scm.com and restart the launcher. ${manual}`);
  const ghV = await pRun('gh', ['--version']);
  if (ghV.missing) return fail(`The GitHub CLI (gh) isn't installed (or isn't on PATH). Install it from https://cli.github.com, run "gh auth login" in a terminal, and restart the launcher. ${manual}`);
  const auth = await pRun('gh', ['auth', 'status']);
  if (auth.code) return fail(`The GitHub CLI isn't signed in. Run "gh auth login" in a terminal, then try again. ${manual}`, pOut(auth));

  // 3. What may go in the commit.
  const draft = await partnerUpstreamIds().then(up => up ? !up.ids.has(g.id) : false);
  const title = String(g.entry.title || g.id);
  const prTitle = `[${PARTNER.id}] ${draft ? 'Onboard' : 'Update'} ${title}`;
  const outputs = new Set(['games.json']);
  if (!g.entry.external && g.entry.fileName) outputs.add(String(g.entry.fileName));
  try { for (const f of fs.readdirSync(path.join(g.dir, 'covers'))) outputs.add('covers/' + f); } catch {}
  const allowed = (p) => p.startsWith(g.rel + '/') || outputs.has(p);

  const work = fs.readFileSync(GAMES_JSON, 'utf8');
  const headGames = await pRun('git', ['show', 'HEAD:games.json']);
  if (headGames.code) return fail('Could not read games.json from your last commit (is this folder a git clone?).', pOut(headGames));
  let games;
  try {
    const w = gameSpans(work).find(s => s.id === g.id);
    if (!w) return fail(`games.json has no "${g.id}" entry. Click "Build & play" first.`);
    const head = headGames.stdout, hs = gameSpans(head), h = hs.find(s => s.id === g.id);
    const obj = work.slice(w.start, w.end);
    games = h ? head.slice(0, h.start) + obj + head.slice(h.end)
              : head.slice(0, hs[hs.length - 1].end) + ',\n' + w.indent + obj + head.slice(hs[hs.length - 1].end);
    JSON.parse(games);
  } catch (e) { return fail('Could not prepare games.json: ' + e.message); }

  // 4. Commit in a temporary index.
  const d = new Date(), z = (n) => String(n).padStart(2, '0');
  const branch = `partner/${g.id}-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
  const idx = path.join(os.tmpdir(), `pickle-partner-${process.pid}-${Date.now()}.index`);
  const genv = { ...process.env, GIT_INDEX_FILE: idx };
  const bodyFile = idx.replace(/\.index$/, '.md');
  try {
    const steps = [
      ['read-tree', 'HEAD'],
      ['add', '-A', '--', g.rel, ...[...outputs].filter(p => p !== 'games.json' && fs.existsSync(path.join(LIBRARY_DIR, p)))],
    ];
    for (const a of steps) {
      const r = await pRun('git', a, { env: genv });
      if (r.code) return fail(`git ${a[0]} failed.`, pOut(r));
    }
    const blob = await pRun('git', ['hash-object', '-w', '--path=games.json', '--stdin'], { env: genv, input: games });
    if (blob.code) return fail('git hash-object failed.', pOut(blob));
    const ui = await pRun('git', ['update-index', '--add', '--cacheinfo', `100644,${blob.stdout.trim()},games.json`], { env: genv });
    if (ui.code) return fail('git update-index failed.', pOut(ui));
    const tree = await pRun('git', ['write-tree'], { env: genv });
    const headTree = await pRun('git', ['rev-parse', 'HEAD^{tree}']);
    if (tree.code || headTree.code) return fail('git write-tree failed.', pOut(tree) + pOut(headTree));
    if (tree.stdout.trim() === headTree.stdout.trim()) return fail(`Nothing to send: ${g.rel}/ and its built files match your last commit.`);
    const commit = await pRun('git', ['commit-tree', tree.stdout.trim(), '-p', 'HEAD', '-m', prTitle,
      '-m', 'Sent from the Pickle Arcade launcher (partner mode).']);
    if (commit.code) return fail('git commit-tree failed (is git user.name / user.email set?).', pOut(commit));
    const sha = commit.stdout.trim();
    // Belt and braces: never push a path outside the game's allowed set.
    const names = await pRun('git', ['diff-tree', '-r', '--name-only', '--no-commit-id', 'HEAD', sha]);
    const bad = names.stdout.split('\n').map(s => s.trim()).filter(Boolean).filter(p => !allowed(p));
    if (names.code || bad.length) return fail('Refusing to send: the commit would touch paths outside your game.', bad.join('\n') || pOut(names));
    const br = await pRun('git', ['branch', branch, sha]);
    if (br.code) return fail(`Could not create branch ${branch}.`, pOut(br));

    // 5. Push to HIS fork (origin) and open the PR against upstream.
    const push = await pRun('git', ['push', 'origin', `refs/heads/${branch}:refs/heads/${branch}`]);
    if (push.code) return fail(`Pushing ${branch} to your fork (origin) failed. ${manual}`, pOut(push));
    const body = [
      '## What changed', what, '',
      '## Notes & extras', field('notes') || 'None', '',
      "## Claude's notes", field('claudeNotes') || 'None', '',
      ...(draft ? ['## Onboarding', field('onboarding') || '(no preview)', ''] : []),
    ].join('\n');
    fs.writeFileSync(bodyFile, body, 'utf8');
    const pr = await pRun('gh', ['pr', 'create', '--repo', PARTNER.upstream, '--base', 'main',
      '--head', `${PARTNER.github}:${branch}`, '--title', prTitle, '--body-file', bodyFile]);
    if (pr.code) return fail(`Branch ${branch} is on your fork, but opening the pull request failed. Open it on GitHub, or run: gh pr create --repo ${PARTNER.upstream} --base main --head ${PARTNER.github}:${branch}`, pOut(pr));
    const url = (pOut(pr).match(/https:\/\/github\.com\/\S+\/pull\/\d+/) || [])[0] || '';

    // 6. "Switch back to the previous branch": what was sent now lives on the
    //    branch, so exactly those paths return to HEAD (as checking the previous
    //    branch back out would do) and his main stays a mirror of upstream, which
    //    keeps the README's fork sync clean. Everything else is untouched; for
    //    games.json only THIS entry goes back to HEAD's text.
    const sent = names.stdout.split('\n').map(s => s.trim()).filter(p => p && p !== 'games.json');
    const inHead = sent.length ? (await pRun('git', ['ls-tree', '-r', '--name-only', 'HEAD', '--', ...sent])).stdout.split('\n').filter(Boolean) : [];
    if (inHead.length) await pRun('git', ['checkout', 'HEAD', '--', ...inHead]);
    const fresh = sent.filter(p => !inHead.includes(p));
    if (fresh.length) await pRun('git', ['rm', '--cached', '-q', '--ignore-unmatch', '--', ...fresh]);
    for (const p of fresh) { try { fs.unlinkSync(path.join(LIBRARY_DIR, p)); } catch {} }
    try {
      const cur = fs.readFileSync(GAMES_JSON, 'utf8'), cs = gameSpans(cur), ci = cs.findIndex(s => s.id === g.id);
      const head = headGames.stdout, h = gameSpans(head).find(s => s.id === g.id);
      if (ci >= 0 && (h || ci > 0)) {
        const next = h ? cur.slice(0, cs[ci].start) + head.slice(h.start, h.end) + cur.slice(cs[ci].end)
                       : cur.slice(0, cs[ci - 1].end) + cur.slice(cs[ci].end);
        JSON.parse(next);
        fs.writeFileSync(GAMES_JSON, next);
      }
    } catch {}
    gameUpdatesCache = null;
    syncBundledCovers();
    return { ok: true, url, branch, title: prTitle, files: names.stdout.trim().split('\n') };
  } finally {
    for (const f of [idx, bodyFile]) { try { fs.unlinkSync(f); } catch {} }
  }
});

// Submit-for-onboarding dialog: attach a cover image to one of his _dev/ projects
// → _dev/<project>/cover-submitted.<ext> (the onboarder wraps it into covers).
ipcMain.handle('partner-attach-cover', async (_, project) => {
  if (!PARTNER) return { ok: false, error: 'Partner mode is off.' };
  const safe = path.basename(String(project || ''));
  const dir = path.join(DEV_DIR, safe);
  if (!safe || safe !== project) return { ok: false, error: 'Bad project.' };
  try { if (!fs.statSync(dir).isDirectory()) return { ok: false, error: 'No such project.' }; } catch { return { ok: false, error: 'No such project.' }; }
  const pick = await dialog.showOpenDialog(launcherWin, {
    title: 'Attach a cover image',
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }],
    properties: ['openFile'],
  });
  if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true };
  const ext = path.extname(pick.filePaths[0]).slice(1).toLowerCase();
  if (!['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(ext)) return { ok: false, error: 'Pick a png, jpg, webp or svg.' };
  try {
    for (const f of fs.readdirSync(dir)) if (/^cover-submitted\./i.test(f)) fs.unlinkSync(path.join(dir, f));
    fs.copyFileSync(pick.filePaths[0], path.join(dir, `cover-submitted.${ext}`));
  } catch (e) { return { ok: false, error: e.message }; }
  return { ok: true, rel: `_dev/${safe}/cover-submitted.${ext}` };
});
