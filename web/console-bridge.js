/* ──────────────────────────────────────────────────────────────────────────
 * console-bridge.js — joins a website game page to the Console Edition shell.
 *
 * build-site.mjs injects this as the FIRST script in <head> of every game page
 * whose games.json entry has "gamepad": true. Opened normally (website tab) it
 * does nothing at all. Inside the Console Edition (site/xbox/index.html loads
 * games into a full-screen same-origin <iframe>) it:
 *
 *   1. Reroutes window.close() — every game's Exit ends there — up to the
 *      shell, which takes the player back to the game grid.
 *   2. Shares the shell's controllers. Chromium can withhold gamepads from a
 *      frame until that frame has had a gesture of its own, and the press that
 *      launched the game landed on the shell. So navigator.getGamepads() falls
 *      back to the shell's list whenever this frame sees no connected pad, and
 *      a synthetic `gamepadconnected` tells the game a pad is there (games
 *      re-render their pad-only UI on that event).
 *   3. Normalises the right stick. Some browser/console combinations report a
 *      standard pad with the triggers on axes 2/5 and the right stick on 3/4;
 *      the shell's Pad works out which axes really are the right stick, and
 *      pads handed to the game here are remapped to axes [lx, ly, rx, ry].
 *
 * Hold-☰-to-exit lives in the shell (it reads the same pads), so a game whose
 * scripts have died can still be left. Sets window.__pickleConsole so
 * gamesdk-web.js skips its own fullscreen-on-first-input.
 *
 * DO NOT add Electron/Node references here — this runs on GitHub Pages only.
 * ────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var shell = null;
  try {
    if (window.parent && window.parent !== window && window.parent.__pickleConsoleShell) shell = window.parent;
  } catch (e) {}   // cross-origin parent: not the console
  if (!shell) return;

  window.__pickleConsole = true;

  // ── 1. Exit → back to the shell ──────────────────────────────────────────
  try {
    window.close = function () { try { shell.__pickleExitGame(); } catch (e) {} };
  } catch (e) {}

  // ── 2 + 3. Gamepads ──────────────────────────────────────────────────────
  // A frame refused gamepads by permissions policy throws SecurityError here: treat as none.
  var realOwn = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null;
  function own() { try { return realOwn ? realOwn() : []; } catch (e) { return []; } }

  function anyConnected(list) {
    for (var i = 0; i < (list ? list.length : 0); i++) if (list[i] && list[i].connected) return true;
    return false;
  }

  // A remapped pad is a plain object with the Gamepad fields games read. The
  // buttons array and the vibration actuator are the real ones.
  function remap(gp, rs) {
    if (!gp) return gp;
    var a = gp.axes || [];
    return {
      id: gp.id, index: gp.index, connected: gp.connected, mapping: gp.mapping,
      timestamp: gp.timestamp, buttons: gp.buttons,
      axes: [a[0] || 0, a[1] || 0, a[rs[0]] || 0, a[rs[1]] || 0],
      vibrationActuator: gp.vibrationActuator, hapticActuators: gp.hapticActuators,
    };
  }

  function pads() {
    var list = own();
    if (!anyConnected(list)) {
      try { list = shell.navigator.getGamepads(); } catch (e) {}
    }
    var rs = null;
    try { rs = shell.Pad && shell.Pad.rightStickRemap && shell.Pad.rightStickRemap(); } catch (e) {}
    if (!rs) return list;
    var out = [];
    for (var i = 0; i < list.length; i++) out.push(remap(list[i], rs));
    return out;
  }

  try {
    Object.defineProperty(navigator, 'getGamepads', { value: pads, configurable: true, writable: true });
  } catch (e) {
    try { navigator.getGamepads = pads; } catch (e2) {}
  }

  // Tell the game about pads it can only see through the shell. Checked on a
  // slow timer: the event is a hint for pad-only UI, gameplay polls directly.
  var announced = {};
  function announce() {
    if (anyConnected(own())) return;           // the frame has its own access: real events flow
    var list = [];
    try { list = shell.navigator.getGamepads(); } catch (e) { return; }
    for (var i = 0; i < list.length; i++) {
      var gp = list[i], key = 'p' + i;
      var on = !!(gp && gp.connected);
      if (on === !!announced[key]) continue;
      announced[key] = on;
      var type = on ? 'gamepadconnected' : 'gamepaddisconnected';
      var ev;
      try { ev = new GamepadEvent(type, { gamepad: gp }); }
      catch (e) { ev = new Event(type); try { Object.defineProperty(ev, 'gamepad', { value: gp }); } catch (e2) {} }
      try { window.dispatchEvent(ev); } catch (e) {}
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(announce, 0); });
  else setTimeout(announce, 0);
  window.addEventListener('load', announce);
  setInterval(announce, 1000);
})();
