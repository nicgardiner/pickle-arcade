/* ──────────────────────────────────────────────────────────────────────────
 * console-pad.js — Gamepad helper for the Pickle Arcade CONSOLE shell.
 *
 * Loaded by the shell only (web/console/index.html). Games bring their own pad
 * code; console-bridge.js reads this file's Pad.rightStickRemap() for them.
 * Wraps the standard W3C Gamepad API ("standard" mapping — Xbox controllers
 * in Edge/Chrome report this) and provides:
 *
 *   window.Pad — polling + edge events
 *     Pad.connected            → bool
 *     Pad.pressed(name)        → bool                (held right now)
 *     Pad.axis('lx'|'ly'|'rx'|'ry') → -1..1          (deadzone applied)
 *     Pad.axisRaw(name)        → -1..1               (no deadzone)
 *     Pad.onPress(fn) / Pad.offPress(fn)             fn(name)  — edge down
 *     Pad.onRelease(fn) / Pad.offRelease(fn)         fn(name)  — edge up
 *     Pad.onNav(fn) / Pad.offNav(fn)                 fn('up'|'down'|'left'|'right')
 *         — d-pad OR left-stick flicks, with hold auto-repeat. Use for menus.
 *     Pad.rumble(ms, strong, weak)                   best-effort vibration
 *
 *   Button names: a b x y lb rb lt rt view menu l3 r3 up down left right
 *   (lt/rt fire as buttons at >0.5 pull; analog value via Pad.trigger('lt'))
 *
 *   Events are also dispatched on window as CustomEvents:
 *     'padpress' / 'padrelease' / 'padnav'  with e.detail.btn
 *     'padconnect' / 'paddisconnect'
 *
 *   window.PadNav — spatial DOM menu navigator (for HTML menus/dialogs)
 *     PadNav.start(opts?)  — d-pad/left stick moves a focus ring between
 *        visible interactive elements; A "clicks" the focused one; B clicks
 *        the nearest [data-pad-back] element if one is visible.
 *        opts.selector — override the default interactive-element selector
 *        opts.onBack   — function called on B when no [data-pad-back] visible
 *     PadNav.stop() / PadNav.pause(bool) — suspend while gameplay owns the pad
 *     PadNav.refresh() — rescan now (also auto-rescans on DOM mutations)
 *     Skip elements with class "pad-skip"; force-include with [data-pad].
 *
 *   window.PadGlyph(name) → HTML string for an Xbox button glyph, e.g.
 *     PadGlyph('A')  PadGlyph('B')  PadGlyph('X')  PadGlyph('Y')
 *     PadGlyph('LT') PadGlyph('RT') PadGlyph('LB') PadGlyph('RB')
 *     PadGlyph('LS') PadGlyph('RS') PadGlyph('L3') PadGlyph('R3')
 *     PadGlyph('DPAD') PadGlyph('MENU') PadGlyph('VIEW')
 *   Rendered as styled inline badges (CSS is injected by this file).
 * ────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.Pad) return; // double-include guard

  const NAMES = ['a','b','x','y','lb','rb','lt','rt','view','menu','l3','r3','up','down','left','right'];
  const DEAD = 0.25;
  const TRIG_ON = 0.5;

  const held = Object.create(null);
  const axes = { lx: 0, ly: 0, rx: 0, ry: 0 };
  const rawAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
  const trig = { lt: 0, rt: 0 };
  let padIndex = -1;
  let connected = false;

  const pressCbs = [], releaseCbs = [], navCbs = [];
  function fire(list, name) { for (let i = 0; i < list.length; i++) { try { list[i](name); } catch (e) {} } }
  function evt(type, btn) { try { window.dispatchEvent(new CustomEvent(type, { detail: { btn: btn } })); } catch (e) {} }

  function dz(v) { return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD); }

  // ── nav (d-pad + left stick) auto-repeat ─────────────────────────────────
  const NAV_FIRST = 400, NAV_REPEAT = 150, STICK_ON = 0.55, STICK_OFF = 0.4;
  const navHeld = { up: 0, down: 0, left: 0, right: 0 };   // 0=off else next-fire time
  const stickDir = { up: false, down: false, left: false, right: false };

  function navSet(dir, on, now) {
    if (on && !navHeld[dir]) {
      navHeld[dir] = now + NAV_FIRST;
      fire(navCbs, dir); evt('padnav', dir);
    } else if (!on && navHeld[dir]) {
      navHeld[dir] = 0;
    } else if (on && navHeld[dir] && now >= navHeld[dir]) {
      navHeld[dir] = now + NAV_REPEAT;
      fire(navCbs, dir); evt('padnav', dir);
    }
  }

  // Games run inside a full-screen iframe in the shell (see console-sdk.js for
  // why). Chromium will not hand a frame any gamepads until that frame has seen
  // a user gesture of its own, and the gesture that launched the game landed on
  // the shell — so a freshly-loaded game frame can come up believing no
  // controller exists. The shell's document has the gesture, is same-origin,
  // and sees the same hardware, so fall back to reading through it. Ordered
  // own-frame-first: when the frame does have its own access, nothing changes.
  function padSources() {
    const list = [navigator];
    try {
      const up = window.parent;
      if (up && up !== window && up.navigator && up.navigator.getGamepads) list.push(up.navigator);
    } catch (e) {}   // cross-origin parent — not reachable, own frame only
    return list;
  }
  let padNav = null;   // which navigator the current pad came from

  function pickPad() {
    const sources = padSources();
    if (padNav) {
      const pads = padNav.getGamepads();
      if (padIndex >= 0 && pads[padIndex] && pads[padIndex].connected) return pads[padIndex];
    }
    for (const nav of sources) {
      let pads;
      try { pads = nav.getGamepads ? nav.getGamepads() : []; } catch (e) { continue; }
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) { padIndex = i; padNav = nav; return pads[i]; }
      }
    }
    padIndex = -1; padNav = null;
    return null;
  }

  // ── Which axes are the right stick? ──────────────────────────────────────
  // A "standard" pad reports axes [lx, ly, rx, ry] and that is what we assume.
  // Real hardware doesn't always agree: several browser/OS/console combinations
  // expose the very same controller with the triggers sitting on axes 2 and 5
  // and the right stick pushed out to [3, 4]. Reading 2/3 blindly then leaves
  // the look stick dead in every game while movement and buttons work fine.
  // So: default to [2, 3], watch what actually moves, and adopt whichever axes
  // behave like a centred stick if 2/3 never wake up. Requiring an axis to have
  // rested near zero keeps triggers (which idle at -1) from being mistaken for
  // a stick. Locks in as soon as it is sure, so this costs one cheap scan.
  let rsIdx = [2, 3];
  let rsLocked = false;
  const axSeen = [];
  function noteAxes(gp) {
    if (rsLocked) return;
    const ax = gp.axes || [];
    for (let i = 0; i < ax.length; i++) {
      const v = ax[i] || 0;
      const a = axSeen[i] || (axSeen[i] = { centred: false, swung: false });
      if (Math.abs(v) < 0.2) a.centred = true;
      if (Math.abs(v) > 0.55) a.swung = true;
    }
    // "Stick-like" = index 2 or higher and seen resting near centre at least
    // once. That single condition is what disqualifies triggers, which sit
    // pegged at -1 until pulled and would otherwise look like a hard-left stick.
    const stickish = (i) => i >= 2 && axSeen[i] && axSeen[i].centred;
    const live = [];
    for (let i = 2; i < ax.length; i++) if (stickish(i) && axSeen[i].swung) live.push(i);
    if (!live.length) return;

    let pair;
    if (live.length >= 2) pair = [live[0], live[1]];
    else if (stickish(live[0] + 1)) pair = [live[0], live[0] + 1];
    else if (stickish(live[0] - 1)) pair = [live[0] - 1, live[0]];
    else return;                       // only one axis has spoken — wait for more
    rsIdx = pair; rsLocked = true;
    if (pair[0] !== 2 || pair[1] !== 3) {
      try { console.log('[console-pad] right stick is on axes ' + pair.join('/') + ', not the standard 2/3'); } catch (e) {}
    }
  }

  function poll() {
    const gp = pickPad();
    const now = performance.now();

    if (!gp) {
      if (connected) { connected = false; evt('paddisconnect', null); }
      for (const n of NAMES) if (held[n]) { held[n] = false; fire(releaseCbs, n); evt('padrelease', n); }
      axes.lx = axes.ly = axes.rx = axes.ry = 0;
      rawAxes.lx = rawAxes.ly = rawAxes.rx = rawAxes.ry = 0;
      trig.lt = trig.rt = 0;
      navSet('up', false, now); navSet('down', false, now);
      navSet('left', false, now); navSet('right', false, now);
      requestAnimationFrame(poll);
      return;
    }
    if (!connected) { connected = true; evt('padconnect', null); }

    noteAxes(gp);
    rawAxes.lx = gp.axes[0] || 0; rawAxes.ly = gp.axes[1] || 0;
    rawAxes.rx = gp.axes[rsIdx[0]] || 0; rawAxes.ry = gp.axes[rsIdx[1]] || 0;
    axes.lx = dz(rawAxes.lx); axes.ly = dz(rawAxes.ly);
    axes.rx = dz(rawAxes.rx); axes.ry = dz(rawAxes.ry);

    const b = gp.buttons;
    function bv(i) { return b[i] ? (typeof b[i].value === 'number' ? b[i].value : (b[i].pressed ? 1 : 0)) : 0; }
    trig.lt = bv(6); trig.rt = bv(7);

    const down = {
      a: !!(b[0] && b[0].pressed), b: !!(b[1] && b[1].pressed),
      x: !!(b[2] && b[2].pressed), y: !!(b[3] && b[3].pressed),
      lb: !!(b[4] && b[4].pressed), rb: !!(b[5] && b[5].pressed),
      lt: trig.lt > TRIG_ON, rt: trig.rt > TRIG_ON,
      view: !!(b[8] && b[8].pressed), menu: !!(b[9] && b[9].pressed),
      l3: !!(b[10] && b[10].pressed), r3: !!(b[11] && b[11].pressed),
      up: !!(b[12] && b[12].pressed), down: !!(b[13] && b[13].pressed),
      left: !!(b[14] && b[14].pressed), right: !!(b[15] && b[15].pressed),
    };

    for (const n of NAMES) {
      if (down[n] && !held[n]) { held[n] = true; fire(pressCbs, n); evt('padpress', n); }
      else if (!down[n] && held[n]) { held[n] = false; fire(releaseCbs, n); evt('padrelease', n); }
    }

    // nav = d-pad OR left stick (with hysteresis)
    stickDir.up    = stickDir.up    ? rawAxes.ly < -STICK_OFF : rawAxes.ly < -STICK_ON;
    stickDir.down  = stickDir.down  ? rawAxes.ly >  STICK_OFF : rawAxes.ly >  STICK_ON;
    stickDir.left  = stickDir.left  ? rawAxes.lx < -STICK_OFF : rawAxes.lx < -STICK_ON;
    stickDir.right = stickDir.right ? rawAxes.lx >  STICK_OFF : rawAxes.lx >  STICK_ON;
    navSet('up',    down.up    || stickDir.up,    now);
    navSet('down',  down.down  || stickDir.down,  now);
    navSet('left',  down.left  || stickDir.left,  now);
    navSet('right', down.right || stickDir.right, now);

    requestAnimationFrame(poll);
  }
  requestAnimationFrame(poll);

  window.Pad = {
    get connected() { return connected; },
    pressed(n) { return !!held[n]; },
    axis(n) { return axes[n] || 0; },
    axisRaw(n) { return rawAxes[n] || 0; },
    trigger(n) { return trig[n] || 0; },
    onPress(fn) { pressCbs.push(fn); }, offPress(fn) { const i = pressCbs.indexOf(fn); if (i >= 0) pressCbs.splice(i, 1); },
    onRelease(fn) { releaseCbs.push(fn); }, offRelease(fn) { const i = releaseCbs.indexOf(fn); if (i >= 0) releaseCbs.splice(i, 1); },
    onNav(fn) { navCbs.push(fn); }, offNav(fn) { const i = navCbs.indexOf(fn); if (i >= 0) navCbs.splice(i, 1); },
    rumble(ms, strong, weak) {
      try {
        const gp = pickPad();
        const act = gp && (gp.vibrationActuator || (gp.hapticActuators && gp.hapticActuators[0]));
        if (act && act.playEffect) {
          act.playEffect('dual-rumble', { duration: ms || 120, strongMagnitude: strong == null ? 0.6 : strong, weakMagnitude: weak == null ? 0.4 : weak });
        }
      } catch (e) {}
    },
    // [rx, ry] axis indices when the right stick turned out NOT to be on the
    // standard 2/3, else null. console-bridge.js remaps game frames' pads by it.
    rightStickRemap() { return rsLocked && (rsIdx[0] !== 2 || rsIdx[1] !== 3) ? rsIdx.slice() : null; },
    // Raw state, for the ?pad=1 overlay and for diagnosing a controller that
    // reports something other than the standard layout.
    debug() {
      const gp = pickPad();
      return {
        id: gp ? gp.id : null,
        mapping: gp ? gp.mapping : null,
        axesRaw: gp ? Array.prototype.slice.call(gp.axes) : [],
        buttonsDown: gp ? Array.prototype.slice.call(gp.buttons).map((b, i) => (b && b.pressed ? i : -1)).filter(i => i >= 0) : [],
        rightStickAxes: rsIdx.slice(),
        rightStickResolved: rsLocked,
        named: { lx: axes.lx, ly: axes.ly, rx: axes.rx, ry: axes.ry, lt: trig.lt, rt: trig.rt },
      };
    },
  };

  /* ── Xbox button glyphs ──────────────────────────────────────────────────── */
  const GLYPH_CSS = [
    '.xbtn{display:inline-flex;align-items:center;justify-content:center;vertical-align:-0.18em;',
    'min-width:1.5em;height:1.5em;padding:0 .18em;border-radius:50%;font-family:"Segoe UI",Arial,sans-serif;',
    'font-size:.85em;font-weight:800;color:#fff;background:#333;border:.09em solid rgba(255,255,255,.55);',
    'box-shadow:0 .1em .25em rgba(0,0,0,.55),inset 0 -0.15em .2em rgba(0,0,0,.35);line-height:1;margin:0 .12em;}',
    '.xbtn-a{background:#1f7a1f;}.xbtn-b{background:#c22a2a;}.xbtn-x{background:#2a5fc2;}.xbtn-y{background:#c2a12a;color:#221;}',
    '.xbtn-pill{border-radius:.65em;min-width:2.2em;font-size:.78em;background:#3a3a44;}',
    '.xbtn-stick{background:#2c2c34;border-radius:50%;}',
    '.xbtn-flat{background:#3a3a44;border-radius:.3em;min-width:1.5em;}',
  ].join('');
  const GLYPHS = {
    A:    '<span class="xbtn xbtn-a">A</span>',
    B:    '<span class="xbtn xbtn-b">B</span>',
    X:    '<span class="xbtn xbtn-x">X</span>',
    Y:    '<span class="xbtn xbtn-y">Y</span>',
    LB:   '<span class="xbtn xbtn-pill">LB</span>',
    RB:   '<span class="xbtn xbtn-pill">RB</span>',
    LT:   '<span class="xbtn xbtn-pill">LT</span>',
    RT:   '<span class="xbtn xbtn-pill">RT</span>',
    LS:   '<span class="xbtn xbtn-stick">⬤L</span>',
    RS:   '<span class="xbtn xbtn-stick">⬤R</span>',
    L3:   '<span class="xbtn xbtn-stick">L3</span>',
    R3:   '<span class="xbtn xbtn-stick">R3</span>',
    DPAD: '<span class="xbtn xbtn-flat">✚</span>',
    MENU: '<span class="xbtn xbtn-flat">☰</span>',
    VIEW: '<span class="xbtn xbtn-flat">⧉</span>',
  };
  function injectCss(css) {
    const s = document.createElement('style');
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
  if (document.head) injectCss(GLYPH_CSS);
  else document.addEventListener('DOMContentLoaded', () => injectCss(GLYPH_CSS));
  window.PadGlyph = function (name) { return GLYPHS[String(name).toUpperCase()] || ''; };

  /* ── PadNav: spatial navigator for DOM menus ─────────────────────────────── */
  const NAV_CSS = [
    '.pad-focus{outline:3px solid #6ee7b7 !important;outline-offset:3px;border-radius:6px;',
    'box-shadow:0 0 0 6px rgba(16,185,129,.25),0 0 22px rgba(16,185,129,.55) !important;',
    'transition:box-shadow .12s;z-index:2;}',
  ].join('');
  if (document.head) injectCss(NAV_CSS);
  else document.addEventListener('DOMContentLoaded', () => injectCss(NAV_CSS));

  const DEFAULT_SEL = 'button, a[href], input, select, textarea, [data-pad], [role="button"], [onclick]';
  let navOn = false, navPaused = false, current = null, selector = DEFAULT_SEL, onBackFn = null;
  let observer = null;

  function visible(el) {
    if (!el || el.classList.contains('pad-skip') || el.disabled) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || parseFloat(st.opacity) === 0 || st.pointerEvents === 'none') return false;
    // any hidden ancestor?
    let p = el.parentElement;
    while (p && p !== document.body) {
      const ps = getComputedStyle(p);
      if (ps.visibility === 'hidden' || ps.display === 'none' || parseFloat(ps.opacity) === 0) return false;
      p = p.parentElement;
    }
    return true;
  }

  // Off-screen elements count (the page scrolls to them), so "is it behind a
  // modal?" is answered by layers instead of hit-testing: an open element
  // marked [data-pad-layer] confines navigation to itself (highest z wins).
  function layerRoot() {
    let best = null, bestZ = -Infinity;
    const layers = document.querySelectorAll('[data-pad-layer]');
    for (let i = 0; i < layers.length; i++) {
      const el = layers[i];
      if (el.hidden) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const z = parseInt(st.zIndex, 10) || 0;
      if (z >= bestZ) { bestZ = z; best = el; }
    }
    return best || document;
  }

  function candidates() {
    const els = Array.prototype.slice.call(layerRoot().querySelectorAll(selector));
    return els.filter(visible);
  }

  function setFocus(el) {
    if (current === el) return;
    if (current) current.classList.remove('pad-focus');
    current = el || null;
    if (current) {
      current.classList.add('pad-focus');
      try { current.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
    }
  }

  function ensureFocus() {
    if (!navOn || navPaused) return;
    if (current && visible(current)) return;
    const c = candidates();
    setFocus(c.length ? c[0] : null);
  }

  function move(dir) {
    const c = candidates();
    if (!c.length) { setFocus(null); return; }
    if (!current || !visible(current)) { setFocus(c[0]); return; }
    const cr = current.getBoundingClientRect();
    const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of c) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
      const dx = ex - cx, dy = ey - cy;
      let fwd, side;
      if (dir === 'up')    { fwd = -dy; side = Math.abs(dx); }
      if (dir === 'down')  { fwd =  dy; side = Math.abs(dx); }
      if (dir === 'left')  { fwd = -dx; side = Math.abs(dy); }
      if (dir === 'right') { fwd =  dx; side = Math.abs(dy); }
      if (fwd < 4) continue; // must actually be in that direction
      const score = fwd + side * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) setFocus(best);
    else if (dir === 'up' || dir === 'down') scrollBy(current, dir === 'down' ? 0.45 : -0.45);
  }

  // Nothing further that way: scroll the content instead (a sheet's
  // achievements list has no buttons to step onto).
  function scroller(from) {
    for (let p = from && from.parentElement; p && p !== document.body; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return null;
  }
  function scrollBy(from, pages) {
    const box = scroller(from);
    if (box) box.scrollBy({ top: box.clientHeight * pages, behavior: 'smooth' });
    else window.scrollBy({ top: innerHeight * pages, behavior: 'smooth' });
  }

  function activate(el) {
    if (!el) return;
    const tag = el.tagName;
    if (tag === 'INPUT' && (el.type === 'text' || el.type === 'password' || el.type === 'search' || el.type === 'number') || tag === 'TEXTAREA') {
      el.focus(); // brings up the console virtual keyboard
      return;
    }
    el.focus && el.focus();
    el.click();
  }

  function navHandler(dir) {
    if (!navOn || navPaused) return;
    move(dir);
  }
  function pressHandler(btn) {
    if (!navOn || navPaused) return;
    if (btn === 'a') { ensureFocus(); activate(current); }
    else if (btn === 'b') {
      // blur a focused text field first so B = "done typing"
      const ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) { ae.blur(); return; }
      const backs = Array.prototype.slice.call(layerRoot().querySelectorAll('[data-pad-back]')).filter(visible);
      if (backs.length) activate(backs[backs.length - 1]);
      else if (onBackFn) { try { onBackFn(); } catch (e) {} }
    }
  }

  /* ── Mouse/cursor hover moves the focus ring ─────────────────────────────
     The console build is gamepad-first, but Edge on Xbox drives an on-screen
     cursor and the same pages open on desktops — so a card the pointer is over
     should look every bit as "live" as one the stick is on, and A/X should act
     on it. Gated on a real mousemove so the pointer parked wherever the page
     happened to load can't steal the opening focus. */
  let mouseLive = false;
  document.addEventListener('mousemove', function () { mouseLive = true; }, true);
  document.addEventListener('mouseover', function (e) {
    if (!navOn || navPaused || !mouseLive) return;
    const t = e.target;
    if (!t || !t.closest) return;
    let el = null;
    try { el = t.closest(selector); } catch (err) { return; }
    if (el && el !== current && visible(el)) setFocus(el);
  }, true);

  let scanTimer = 0;
  window.PadNav = {
    start(opts) {
      opts = opts || {};
      selector = opts.selector || DEFAULT_SEL;
      onBackFn = opts.onBack || null;
      if (navOn) { this.refresh(); return; }
      navOn = true; navPaused = false;
      window.Pad.onNav(navHandler);
      window.Pad.onPress(pressHandler);
      observer = new MutationObserver(() => {
        clearTimeout(scanTimer);
        scanTimer = setTimeout(ensureFocus, 60);
      });
      observer.observe(document.body || document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'disabled'] });
      ensureFocus();
    },
    stop() {
      if (!navOn) return;
      navOn = false;
      clearTimeout(scanTimer);
      window.Pad.offNav(navHandler);
      window.Pad.offPress(pressHandler);
      if (observer) { observer.disconnect(); observer = null; }
      setFocus(null);
    },
    pause(v) { navPaused = !!v; if (!navPaused) ensureFocus(); },
    get paused() { return navPaused; },
    get active() { return navOn && !navPaused; },
    refresh() { ensureFocus(); },
    focus(el) { setFocus(el); },
    // Analog scroll (right stick): px this frame, inside the focused element's
    // scroll box or the page.
    scroll(px) {
      if (!navOn || navPaused || !px) return;
      const box = scroller(current);
      if (box) box.scrollTop += px; else window.scrollBy(0, px);
    },
    get current() { return current; },
    // Manual drivers — used by the shell's keyboard fallback (arrows/Enter/Esc)
    move(dir) { if (navOn && !navPaused) move(dir); },
    press(btn) { pressHandler(btn); },
  };

  /* ── ?pad=1 — live controller readout ────────────────────────────────────
     Append ?pad=1 to any console page (the shell or a game) to get an overlay
     showing exactly what this browser reports: the pad's id and mapping, every
     raw axis, which buttons are down, and which axes ended up being treated as
     the right stick. This is the fastest way to tell "the look stick is on
     unexpected axes" apart from "the console isn't reporting it at all". */
  if (/[?&]pad(?![a-z0-9_-])/i.test(location.search)) {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:10px;top:10px;z-index:2147483647;padding:12px 14px;' +
      'background:rgba(8,14,11,.92);color:#cdebdd;border:1px solid rgba(110,231,183,.5);border-radius:10px;' +
      'font:400 13px/1.55 ui-monospace,Consolas,monospace;white-space:pre;pointer-events:none;max-width:70vw;';
    function mount() { (document.body || document.documentElement).appendChild(box); }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
    function bar(v) {
      const n = Math.round((v + 1) / 2 * 20);
      return '[' + '-'.repeat(Math.max(0, n)) + '|' + '-'.repeat(Math.max(0, 20 - n)) + '] ' + v.toFixed(2);
    }
    (function tick() {
      const d = window.Pad.debug();
      box.textContent =
        'PAD  ' + (window.Pad.connected ? 'connected' : 'NOT CONNECTED — press a button') + '\n' +
        'id       ' + (d.id || '—') + '\n' +
        'mapping  ' + (d.mapping || '(none)') + '   axes: ' + d.axesRaw.length + '\n' +
        'right stick → axes ' + d.rightStickAxes.join('/') + (d.rightStickResolved ? ' (confirmed)' : ' (assumed)') + '\n\n' +
        d.axesRaw.map((v, i) => ('axis ' + i).padEnd(8) + bar(v)).join('\n') + '\n\n' +
        'lx/ly ' + d.named.lx.toFixed(2) + '/' + d.named.ly.toFixed(2) +
        '   rx/ry ' + d.named.rx.toFixed(2) + '/' + d.named.ry.toFixed(2) +
        '   lt/rt ' + d.named.lt.toFixed(2) + '/' + d.named.rt.toFixed(2) + '\n' +
        'buttons down: ' + (d.buttonsDown.length ? d.buttonsDown.join(', ') : '—');
      requestAnimationFrame(tick);
    })();
  }

})();
