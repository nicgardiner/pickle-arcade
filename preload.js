const { contextBridge, ipcRenderer } = require('electron');

// ── Online Lobby SDK injection ─────────────────────────────────────────────
// Inject lobby-sdk.js into multiplayer game windows so games can call LobbySDK.*
const ONLINE_MULTIPLAYER_GAMES = new Set([
  'chess', 'checkers', 'connect4', 'battleship',
  'ultimate-tic-tac-toe', 'poke_clash_v7',
  'rhino-pile-up_v37', 'settlers', 'floe-fighters',
  'baseline', 'windward_isles', 'shellshock',
  'hanbun', 'dub_club', 'samewave',
  'sandfall', 'volt_rush', 'busy_byways',
  'starfall', 'hoop_fever', 'roblins', 'blackout',
  'touch_grass', 'galaxy_rush', 'turbo_derby',
  'aftershock',
]);
(function injectLobbySDK() {
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('gameId') || '';
  if (!ONLINE_MULTIPLAYER_GAMES.has(gameId)) return;
  // Expose player name + emblem so lobby-sdk.js can read them.
  // contextIsolation puts this preload in its OWN JS world — a plain
  // `window.x =` assignment never reaches the page, so games only ever saw
  // the 'Player' fallback. contextBridge is the sanctioned way across; the
  // direct assignment stays as a fallback for any window without isolation.
  const playerName   = params.get('playerName')   || 'Player';
  const playerEmblem = params.get('playerEmblem') || '🎮';
  try {
    contextBridge.exposeInMainWorld('__picklePlayerName', playerName);
    contextBridge.exposeInMainWorld('__picklePlayerEmblem', playerEmblem);
  } catch (e) {
    window.__picklePlayerName   = playerName;
    window.__picklePlayerEmblem = playerEmblem;
  }
  window.addEventListener('DOMContentLoaded', () => {
    const script = document.createElement('script');
    script.src = './lobby-sdk.js';
    document.head.appendChild(script);
  });
})();

// ── Global leaderboard SDK injection ───────────────────────────────────────
// Games in this allowlist get leaderboard-sdk.js (window.LeaderboardSDK) plus
// the launcher's Firebase identity copied into their localStorage origin, so a
// score posted from the game belongs to the same anonymous user the launcher
// shows as "you". web/build-site.mjs parses this set too, so the website
// injects the SDK into exactly the same games.
const LEADERBOARD_GAMES = new Set([
  'glitchline',
  'hedgerows',
  'busy_byways',
  'vectordrome_v1',
  'void_assault_v2',
  'sandfall',
  'floe-fighters',
  'alien_alps',
  'mountain_goat_climber_v2',
  'coldmere_v1.0',
  'minesweeper',
  'derpy_bird_v43',
  'game_2048',
  'snake',
  'switch_hunter_9',
  'stations',
  'vehicle_crimes',
  'closing_time',
  'void_assault_2',
]);
(function injectLeaderboardSDK() {
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('gameId') || '';
  if (!LEADERBOARD_GAMES.has(gameId)) return;
  // Seed identity keys BEFORE page scripts run. These are overwritten every
  // launch (not "only if missing"): the launcher is the authority on who you are.
  try {
    const ident = ipcRenderer.sendSync('get-player-identity') || {};
    for (const k in ident) {
      try { if (ident[k]) localStorage.setItem(k, ident[k]); } catch {}
    }
  } catch {}
  if (!ONLINE_MULTIPLAYER_GAMES.has(gameId)) {
    const playerName   = params.get('playerName')   || 'Player';
    const playerEmblem = params.get('playerEmblem') || '🎮';
    try {
      contextBridge.exposeInMainWorld('__picklePlayerName', playerName);
      contextBridge.exposeInMainWorld('__picklePlayerEmblem', playerEmblem);
    } catch (e) {
      window.__picklePlayerName   = playerName;
      window.__picklePlayerEmblem = playerEmblem;
    }
  }
  window.addEventListener('DOMContentLoaded', () => {
    const script = document.createElement('script');
    script.src = './leaderboard-sdk.js';
    document.head.appendChild(script);
  });
})();

// ── electronAPI ────────────────────────────────────────────────
// Split by window type. The LAUNCHER window gets LAUNCHER_API (everything);
// every other window (games, imported games, anything a game navigates to) gets
// GAME_API, a few methods picked from it. Which window this is comes from main
// (get-window-kind), never from the URL — a game can navigate itself to
// index.html or ?gameId=other, but not into another BrowserWindow.
//
// ADD NEW LAUNCHER-ONLY METHODS TO LAUNCHER_API. Game windows never see them.
// A method only reaches games by being named in GAME_API_ALL / GAME_API_BY_GAME.
// (npm test's web-shim parity check reads this object.)
const LAUNCHER_API = {
  // Metadata
  getGames: () => ipcRenderer.invoke('get-games'),
  getGlobalAchievements: () => ipcRenderer.invoke('get-global-achievements'),
  getChangelog: () => ipcRenderer.invoke('get-changelog'),
  saveGames: (games) => ipcRenderer.invoke('save-games', games),
  scanGames: () => ipcRenderer.invoke('scan-games'),
  // Per-game "last updated" stamps: { gameId: ms-timestamp, 0 = never/unknown }
  getGameUpdates: () => ipcRenderer.invoke('get-game-updates'),

  // Covers
  saveCover: (gameId, dataUrl) => ipcRenderer.invoke('save-cover', gameId, dataUrl),
  coverExists: (gameId) => ipcRenderer.invoke('cover-exists', gameId),
  listCovers: () => ipcRenderer.invoke('list-covers'),

  // Game launching
  openGame: (gameId, fileName, preferredWidth, preferredHeight, winConstraints) =>
    ipcRenderer.invoke('open-game', gameId, fileName, preferredWidth, preferredHeight, winConstraints),

  // Adding games
  pickGameFile: () => ipcRenderer.invoke('pick-game-file'),
  copyGameFile: (srcPath) => ipcRenderer.invoke('copy-game-file', srcPath),

  // External (on-demand) games: check if downloaded, and download/install
  isGameInstalled: (fileName, expectedHash) => ipcRenderer.invoke('is-game-installed', fileName, expectedHash),
  installGame: (gameId, fileName, download) => ipcRenderer.invoke('install-game', gameId, fileName, download),
  onInstallProgress: (cb) => {
    ipcRenderer.removeAllListeners('install-progress');
    ipcRenderer.on('install-progress', (_, d) => cb(d));
  },

  // Events (launcher only) — removeAllListeners first so re-registering never stacks up
  onAchievementToast: (cb) => {
    ipcRenderer.removeAllListeners('achievement-toast');
    ipcRenderer.on('achievement-toast', (_, data) => cb(data));
  },
  onGameClosed: (cb) => {
    ipcRenderer.removeAllListeners('game-closed');
    ipcRenderer.on('game-closed', (_, gameId, lsSnapshot) => cb(gameId, lsSnapshot));
  },

  // localStorage passthrough (launcher reads stats after game closes)
  getLsKey: (key) => ipcRenderer.invoke('get-ls-key', key),

  // Remove an imported game from disk
  deleteGame: (gameId, fileName) => ipcRenderer.invoke('delete-game', gameId, fileName),

  // Native cover selection: copies .default.svg or .minimalist.svg → .svg
  selectNativeCover: (gameId, type) => ipcRenderer.invoke('select-native-cover', gameId, type),

  // Cover variants (named covers: default / minimalist / custom1 …)
  listCoverVariants: (gameId) => ipcRenderer.invoke('list-cover-variants', gameId),
  saveCoverVariant: (gameId, variantId, data) => ipcRenderer.invoke('save-cover-variant', gameId, variantId, data),
  deleteCoverVariant: (gameId, variantId) => ipcRenderer.invoke('delete-cover-variant', gameId, variantId),

  // Persistent player data — survives localStorage clears and reinstalls
  getPlayerData: () => ipcRenderer.invoke('get-playerdata'),
  syncLauncherStorage: (key, value) => ipcRenderer.send('sync-launcher-storage', key, value),
  removeLauncherStorage: (key) => ipcRenderer.send('remove-launcher-storage', key),
  notifyReady: () => ipcRenderer.send('launcher-ready'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates-manual'),
  // Live update lifecycle (checking / available / progress / downloaded / none / error)
  onUpdateStatus: (cb) => {
    ipcRenderer.removeAllListeners('update-status');
    ipcRenderer.on('update-status', (_, data) => cb(data));
  },

  // App info (version + dev flag) — used by the feedback module
  getAppInfo: () => ipcRenderer.invoke('get-app-info'),

  // This window's native fullscreen: setWindowFullscreen(true|false) sets it, () reads it → Promise<bool>
  setWindowFullscreen: (want) => ipcRenderer.invoke('window-fullscreen', want),

  // Open an http(s) URL in the default browser (main.js rejects other protocols)
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Town Builder saved worlds — one .json file per town in userData/townbuilder-saves.
  // `file` is the base filename (no .json). Games feature-check these before using them.
  townbuilderList:   () => ipcRenderer.invoke('tb-list-saves'),
  townbuilderRead:   (file) => ipcRenderer.invoke('tb-read-save', file),
  townbuilderWrite:  (file, data) => ipcRenderer.invoke('tb-write-save', file, data),
  townbuilderDelete: (file) => ipcRenderer.invoke('tb-delete-save', file),
  townbuilderRename: (file, newName) => ipcRenderer.invoke('tb-rename-save', file, newName),
  townbuilderCopy:   (file) => ipcRenderer.invoke('tb-copy-save', file),
  townbuilderExport: (file) => ipcRenderer.invoke('tb-export-save', file),

  // Scribble Sled free-draw sketches — one .json file per sketch in
  // userData/scribblesled-saves. Same shape as the town builder API above.
  sledList:   () => ipcRenderer.invoke('ss-list-saves'),
  sledRead:   (file) => ipcRenderer.invoke('ss-read-save', file),
  sledWrite:  (file, data) => ipcRenderer.invoke('ss-write-save', file, data),
  sledDelete: (file) => ipcRenderer.invoke('ss-delete-save', file),
  sledRename: (file, newName) => ipcRenderer.invoke('ss-rename-save', file, newName),
  sledCopy:   (file) => ipcRenderer.invoke('ss-copy-save', file),
  sledExport: (file) => ipcRenderer.invoke('ss-export-save', file),

  // Dub Club — download progress for a video import, and saving a finished dub
  // to Downloads. Both app-only; games feature-check first.
  dubSceneImportProgress: (cb) => {
    ipcRenderer.removeAllListeners('dub-scene-progress');
    ipcRenderer.on('dub-scene-progress', (_, p) => cb(p));
  },
  dubExportClip: (fileNameHint, arrayBuffer) => ipcRenderer.invoke('dub-export-clip', fileNameHint, arrayBuffer),

  // YouTube import. App-only on purpose — it drives a yt-dlp subprocess, which
  // a browser tab cannot do, so there is no web-shim counterpart and the game
  // hides this UI when dubYtProbe is missing. Progress arrives on the
  // 'dub-scene-progress' channel above (dubSceneImportProgress), with an extra
  // {stage:'setup'} phase while the downloader installs itself.
  dubYtProbe:  (url)  => ipcRenderer.invoke('dub-yt-probe', url),
  dubYtImport: (url)  => ipcRenderer.invoke('dub-yt-import', url),
  dubYtSearch: (opts) => ipcRenderer.invoke('dub-yt-search', opts),
  dubYtCancel: () => ipcRenderer.invoke('dub-yt-cancel'),

  // Dev Shelf — cards for the in-development projects in _dev/. Dev machine
  // only: main answers available=false in packaged builds (where _dev doesn't
  // exist anyway), and the renderer hides the whole view unless it's true.
  devShelfAvailable: () => ipcRenderer.invoke('dev-shelf-available'),
  devShelfScan:      (saved) => ipcRenderer.invoke('dev-shelf-scan', saved),
  devShelfOpen:      (name) => ipcRenderer.invoke('dev-shelf-open', name),
  devShelfReveal:    (name, rel) => ipcRenderer.invoke('dev-shelf-reveal', name, rel),
  devShelfSetMeta:   (name, patch) => ipcRenderer.invoke('dev-shelf-set-meta', name, patch),
  devShelfPlay:      (name, rel) => ipcRenderer.invoke('dev-shelf-play', name, rel),
  devShelfLogRead:   (name) => ipcRenderer.invoke('dev-shelf-log-read', name),
  devShelfLogWrite:  (name, log) => ipcRenderer.invoke('dev-shelf-log-write', name, log),
  devShelfNotesRead: () => ipcRenderer.invoke('dev-shelf-notes-read'),
  devShelfNotesWrite:(cards) => ipcRenderer.invoke('dev-shelf-notes-write', cards),

  // Partner portal — Dev Shelf's My Games tab in partner mode (_dev/partner.json),
  // Partners on Nic's source run. Outside partner mode main answers only scan,
  // requests, open and the dev log.
  partnerScan:         () => ipcRenderer.invoke('partner-scan'),
  partnerRequests:     () => ipcRenderer.invoke('partner-requests'),
  partnerBuild:        (id) => ipcRenderer.invoke('partner-build', id),
  partnerOpen:         (id, rel) => ipcRenderer.invoke('partner-open', id, rel),
  partnerLogRead:      (id) => ipcRenderer.invoke('partner-log-read', id),
  partnerLogWrite:     (id, log) => ipcRenderer.invoke('partner-log-write', id, log),
  partnerRequestInfo:  (id) => ipcRenderer.invoke('partner-request-info', id),
  partnerSubmit:       (id, form) => ipcRenderer.invoke('partner-submit', id, form),
  partnerAttachCover:  (project) => ipcRenderer.invoke('partner-attach-cover', project),
};

// What game windows may call — measured 2026-10-03 by grepping every root game,
// lobby-sdk.js and leaderboard-sdk.js for electronAPI usage. Main additionally
// scopes the storage keys a game window may write (windowMayWrite in main.js).
const GAME_API_ALL = [
  'getAppInfo',
  'syncLauncherStorage',   // leaderboard-sdk.js persists rank + identity keys
  'setWindowFullscreen',   // a game's own Fullscreen setting (windows open natively fullscreen)
];
const GAME_API_BY_GAME = {
  scribble_sled:  ['sledList', 'sledRead', 'sledWrite', 'sledDelete', 'sledRename', 'sledCopy', 'sledExport'],
  windward_isles: ['townbuilderList', 'townbuilderRead', 'townbuilderWrite', 'townbuilderDelete',
                   'townbuilderRename', 'townbuilderCopy', 'townbuilderExport'],
  dub_club:       ['dubExportClip', 'dubSceneImportProgress', 'dubYtProbe', 'dubYtImport', 'dubYtSearch', 'dubYtCancel'],
};
// (Baseline feature-checks electronAPI.setMinimumSize, which never existed — leave it.)

const WINDOW_KIND = (() => {
  try { return ipcRenderer.sendSync('get-window-kind') || {}; } catch { return {}; }
})();
contextBridge.exposeInMainWorld('electronAPI', WINDOW_KIND.launcher ? LAUNCHER_API : (() => {
  const api = {};
  for (const k of [...GAME_API_ALL, ...(GAME_API_BY_GAME[WINDOW_KIND.gameId] || [])]) api[k] = LAUNCHER_API[k];
  return api;
})());

// ── Silent freeze (game windows) ───────────────────────────────
// The bonus-cover popup (main.js → bonus-cover-popup.js, isolated world) dispatches
// window events 'pickle-freeze' / 'pickle-thaw'. Installed in the MAIN world before
// any game script runs, so every game freezes with no code of its own and no pause
// screen: rAF and setTimeout callbacks are held, setInterval ticks dropped, the clocks
// (performance.now, Date.now, rAF timestamps) stop, the game's AudioContexts suspend,
// and input is swallowed. While frozen, a click anywhere fires 'pickle-bonus-dismiss'.
// ponytail: a game timing itself with `new Date()` or ctx.currentTime of a context it
// re-creates sees the gap; HTML <audio>/<video> keep playing.
function installPickleFreeze() {
  const w = window;
  if (w.__pickleFreeze) return;
  const raf = w.requestAnimationFrame.bind(w), sT = w.setTimeout.bind(w), sI = w.setInterval.bind(w);
  const pnow = performance.now.bind(performance), dnow = Date.now;
  let depth = 0, at = 0, off = 0, held = [], eatUntil = 0;
  const frozen = () => depth > 0;
  w.requestAnimationFrame = cb => raf(function f(t) { frozen() ? held.push(() => raf(f)) : cb(t - off); });
  w.setTimeout = (fn, ms, ...a) => typeof fn !== 'function' ? sT(fn, ms, ...a)
    : sT(function g() { frozen() ? held.push(g) : fn.apply(this, a); }, ms);
  w.setInterval = (fn, ms, ...a) => typeof fn !== 'function' ? sI(fn, ms, ...a)
    : sI(function () { if (!frozen()) fn.apply(this, a); }, ms);
  performance.now = () => (frozen() ? at : pnow()) - off;
  // floor: the real Date.now is an integer; a fractional one broke Firestore integerValue writes (lobby rooms)
  Date.now = () => Math.floor((frozen() ? at : pnow()) - off + (dnow() - pnow()));
  const ctxs = new Set(), paused = new Set();
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    const AC = w[k];
    if (typeof AC === 'function') w[k] = class extends AC {
      // No latencyHint asked for → a 20 ms buffer, not Chromium's 10: at 10 a busy PC crackles (Nic 2026-12-23).
      // A game that is an instrument asks for 'interactive' itself and gets it.
      constructor(o, ...a) { super({ latencyHint: 'playback', ...o }, ...a); ctxs.add(this); }
    };
  }
  w.addEventListener('pickle-freeze', () => {
    if (depth++) return;
    at = pnow();
    // The freeze can't reach inside an iframe (Pippin, Classic Arcade run their game in one):
    // pull keyboard focus up to this window so keys pressed during the hold get swallowed here.
    try { const f = document.activeElement; if (f && f.tagName === 'IFRAME') { f.blur(); w.focus(); } } catch {}
    for (const c of ctxs) { if (c.state === 'closed') ctxs.delete(c); else if (c.state === 'running') { paused.add(c); c.suspend().catch(() => {}); } }
  });
  w.addEventListener('pickle-thaw', () => {
    if (!depth || --depth) return;
    off += pnow() - at;
    for (const c of paused) c.resume().catch(() => {});
    paused.clear();
    const h = held; held = [];
    h.forEach(fn => { try { fn(); } catch (e) { sT(() => { throw e; }); } });
  });
  // Input: swallow presses and motion while frozen; releases (keyup/mouseup/pointerup/
  // touchend) pass so held keys don't stick. The click that dismisses is eaten whole.
  const TAIL = new Set(['pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu']);
  const swallow = e => {
    if (!frozen()) {
      if (!TAIL.has(e.type) || pnow() > eatUntil) return;   // only the dismissing click's tail
      if (e.type === 'click') eatUntil = 0;
    } else if (e.type === 'pointerup' || e.type === 'mouseup') {
      return;                                               // releases always reach the game
    } else if (e.type === 'pointerdown') {
      eatUntil = pnow() + 800;
      w.dispatchEvent(new Event('pickle-bonus-dismiss'));
    }
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
  };
  for (const t of ['keydown', 'keypress', 'pointerdown', 'mousedown', 'click', 'dblclick', 'auxclick', 'contextmenu',
    'wheel', 'touchstart', 'touchmove', 'pointermove', 'mousemove', 'pointerup', 'mouseup'])
    w.addEventListener(t, swallow, { capture: true, passive: false });
  Object.defineProperty(w, '__pickleFreeze', { value: { frozen } });
}
if (!WINDOW_KIND.launcher) {
  try { contextBridge.executeInMainWorld({ func: installPickleFreeze }); } catch {}
}

// Partner mode (an outside dev's source run): leaderboard-sdk.js reads this in
// every window, launcher and games, and turns submit() into a no-op.
if (WINDOW_KIND.partner) {
  try { contextBridge.exposeInMainWorld('__picklePartner', true); } catch { window.__picklePartner = true; }
}

// ── GameSDK: exposed to all windows so games can call it ───────
// Works in game windows; safe no-op in launcher window.
// Games call: GameSDK.setStat('best_score', 1500)
//             GameSDK.unlockAchievement('first_blood')
// GameId is read from the URL query string (set by main.js on open).

contextBridge.exposeInMainWorld('GameSDK', (() => {
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('gameId') || '';

  // ── Restore durable backup BEFORE the game's own scripts run ──
  // Preload executes before page JS and shares the game window's localStorage
  // origin. On a fresh install / data-clear that origin is empty, so we pull
  // this game's mirrored gl_* keys (stats, achievements, durable save) from
  // playerdata.json via a synchronous IPC and write any that are missing.
  // Only missing keys are seeded, so a newer on-disk value is never clobbered.
  if (gameId) {
    try {
      const backup = ipcRenderer.sendSync('get-game-backup', gameId) || {};
      for (const k in backup) {
        try { if (localStorage.getItem(k) === null) localStorage.setItem(k, backup[k]); } catch {}
      }
    } catch {}
  }

  const STATS_KEY = `gl_${gameId}_stats`;
  const ACH_KEY   = `gl_${gameId}_achievements`;
  const SAVE_KEY  = `gl_${gameId}_save`;
  const GLOBAL_ACH_KEY = 'gl_global_achievements';

  function readStats() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); }
    catch { return {}; }
  }

  function writeStats(obj) {
    const json = JSON.stringify(obj);
    try { localStorage.setItem(STATS_KEY, json); } catch {}
    // Sync to launcher window (separate localStorage origin)
    try { ipcRenderer.send('sync-game-storage', STATS_KEY, json); } catch {}
  }

  function readAch() {
    try { return JSON.parse(localStorage.getItem(ACH_KEY) || '{}'); }
    catch { return {}; }
  }

  function readGlobalAch() {
    try { return JSON.parse(localStorage.getItem(GLOBAL_ACH_KEY) || '{}'); }
    catch { return {}; }
  }

  function showToast(label) {
    // In-game toast (shows even outside the launcher, e.g. browser)
    const toast = document.createElement('div');
    toast.style.cssText = [
      'position:fixed', 'top:18px', 'right:18px',
      'background:#1a1a2e', 'border:1.5px solid #6c63ff',
      'border-radius:10px', 'padding:12px 18px',
      'color:#e0e0f0', 'font-family:Segoe UI,sans-serif', 'font-size:13px',
      'z-index:999999', 'box-shadow:0 4px 20px rgba(108,99,255,0.4)',
      'opacity:0', 'transition:opacity 0.3s',
      'pointer-events:none',
    ].join(';');
    toast.innerHTML = `<div style="color:#f5c518;font-weight:bold;margin-bottom:3px">🏆 Achievement Unlocked!</div><div>${label}</div>`;
    document.body.appendChild(toast);
    requestAnimationFrame(() => { toast.style.opacity = '1'; });
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 400);
    }, 3500);
  }

  return {
    gameId,

    // Set a stat. Pass keepMax=true to only update if value > current.
    setStat(key, value, keepMax = false) {
      if (!gameId) return;
      const stats = readStats();
      if (keepMax) {
        if (typeof stats[key] !== 'number' || value > stats[key]) {
          stats[key] = value;
          writeStats(stats);
        }
      } else {
        stats[key] = value;
        writeStats(stats);
      }
    },

    // Increment a numeric stat (creates it at 0 if missing).
    incrementStat(key, amount = 1) {
      if (!gameId) return;
      const stats = readStats();
      stats[key] = (stats[key] || 0) + amount;
      writeStats(stats);
    },

    // Get all stats for this game.
    getStats() {
      if (!gameId) return {};
      return readStats();
    },

    // Unlock an achievement (idempotent — won't double-unlock).
    unlockAchievement(achievementId, label = achievementId) {
      if (!gameId) return;
      const ach = readAch();
      if (ach[achievementId]) return; // already unlocked

      ach[achievementId] = { unlockedAt: Date.now() };
      const achJson = JSON.stringify(ach);
      try { localStorage.setItem(ACH_KEY, achJson); } catch {}
      try { ipcRenderer.send('sync-game-storage', ACH_KEY, achJson); } catch {}

      // Also track in global achievements
      const global = readGlobalAch();
      if (!global[`${gameId}::${achievementId}`]) {
        global[`${gameId}::${achievementId}`] = { gameId, achievementId, unlockedAt: Date.now() };
        const globalJson = JSON.stringify(global);
        try { localStorage.setItem(GLOBAL_ACH_KEY, globalJson); } catch {}
        try { ipcRenderer.send('sync-game-storage', GLOBAL_ACH_KEY, globalJson); } catch {}
      }

      // Notify main process → launcher toast
      ipcRenderer.send('achievement-unlocked', gameId, achievementId);

      // Show in-game toast too
      showToast(label);
    },

    // Get unlocked achievements for this game.
    getAchievements() {
      if (!gameId) return {};
      return readAch();
    },

    // ── Durable game save ──────────────────────────────────────────────
    // Persist the game's OWN progression (coins, owned items, equipped
    // cosmetics, permanent upgrades, etc.) under a gl_-namespaced key so it
    // is mirrored to playerdata.json and survives localStorage clears, app
    // updates, and reinstalls — exactly like stats/achievements.
    //
    // Pass any JSON-serializable object. It is merged-by-replacement (the
    // whole blob is stored), so call it with your complete save state.
    saveGameData(data) {
      if (!gameId) return;
      let json;
      try { json = JSON.stringify(data); } catch { return; }
      try { localStorage.setItem(SAVE_KEY, json); } catch {}
      try { ipcRenderer.send('sync-game-storage', SAVE_KEY, json); } catch {}
    },

    // Read the durable save blob back (returns {} if none). On a fresh
    // install the launcher seeds this key from playerdata.json before the
    // game loads, so loadGameData() returns the player's restored progress.
    loadGameData() {
      if (!gameId) return {};
      try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); }
      catch { return {}; }
    },

    // Unlock a global achievement (not tied to any specific game).
    unlockGlobalAchievement(achievementId, label = achievementId) {
      const global = readGlobalAch();
      if (global[`global::${achievementId}`]) return; // already unlocked

      global[`global::${achievementId}`] = { achievementId, unlockedAt: Date.now() };
      const globalJson = JSON.stringify(global);
      try { localStorage.setItem(GLOBAL_ACH_KEY, globalJson); } catch {}
      try { ipcRenderer.send('sync-game-storage', GLOBAL_ACH_KEY, globalJson); } catch {}

      // Notify main process → launcher toast
      ipcRenderer.send('achievement-unlocked', 'global', achievementId);

      // Show in-game toast
      showToast(label);
    },
  };
})());
