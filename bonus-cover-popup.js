// bonus-cover-popup.js: the "BONUS COVER UNLOCKED" card and its fanfare.
// One implementation, two hosts:
//  - the launcher loads it as a <script> (renderer.js queues and shows it, with buttons);
//  - main.js runs it in an isolated world inside a game window at the moment of
//    unlock (executeJavaScriptInIsolatedWorld), so it never touches the game's globals.
// Everything lives in a shadow root, so neither host's CSS can reach in or out.
(function () {
  if (window.BonusCoverPopup) return;

  // Fanfare as a game-audio kit spec (times in s; f = exponential pitch path over dur).
  // Arpeggio up → lock crack + low hit + bright chord on the reveal (~0.72 s) → sparkles.
  const R = 0.72;
  const FANFARE = { layers: [
    // rising C-major arpeggio, triangle lead + a filtered square for body
    ...[523.25, 659.25, 783.99, 1046.5].flatMap((f, i) => [
      { src: 'osc', wave: 'triangle', f: [f], vol: 0.06, a: 0.004, d: 0.2, delay: i * 0.09 },
      { src: 'osc', wave: 'square', f: [f / 2], vol: 0.022, a: 0.004, d: 0.14, delay: i * 0.09, filter: { type: 'lowpass', f: [1800] } },
    ]),
    // the lock cracks
    { src: 'noise', vol: 0.12, a: 0.001, d: 0.07, delay: R - 0.02, filter: { type: 'bandpass', f: [3200, 1400], q: 1.2 } },
    // soft low hit, with a click layer so laptop speakers hear it
    { src: 'osc', wave: 'sine', f: [140, 52], vol: 0.13, a: 0.003, d: 0.38, dur: 0.16, delay: R },
    { src: 'osc', wave: 'triangle', f: [900, 280], vol: 0.05, a: 0.002, d: 0.035, delay: R },
    // reveal chord, slight shimmer vibrato
    ...[1046.5, 1318.5, 1568].map(f =>
      ({ src: 'osc', wave: 'sine', f: [f], vol: 0.038, a: 0.01, d: 0.95, delay: R, vib: { hz: 5.5, depth: 12 } })),
    // air shimmer + sparkle pings
    { src: 'noise', vol: 0.05, a: 0.03, d: 0.7, delay: R, filter: { type: 'highpass', f: [6500] } },
    ...[2093, 2637, 3136, 2349, 3520].map((f, i) =>
      ({ src: 'osc', wave: 'sine', f: [f], vol: 0.022, a: 0.003, d: 0.14, delay: R + 0.07 + i * 0.075 })),
  ] };

  function playSpec(ctx, out, spec, t0) {
    let noise = null;
    for (const L of spec.layers) {
      const t = t0 + (L.delay || 0), dur = L.dur || (L.a + L.d), end = t + L.a + L.d;
      let src;
      if (L.src === 'noise') {
        if (!noise) {
          noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
          const d = noise.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
      } else {
        src = ctx.createOscillator(); src.type = L.wave || 'sine';
        ramp(src.frequency, L.f, t, dur);
        if (L.vib) {
          const lfo = ctx.createOscillator(), lg = ctx.createGain();
          lfo.frequency.value = L.vib.hz; lg.gain.value = L.vib.depth;
          lfo.connect(lg).connect(src.detune); lfo.start(t); lfo.stop(end + 0.05);
        }
      }
      let node = src;
      if (L.filter) {
        const fl = ctx.createBiquadFilter(); fl.type = L.filter.type;
        if (L.filter.q) fl.Q.value = L.filter.q;
        ramp(fl.frequency, L.filter.f, t, dur);
        node = node.connect(fl);
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(L.vol, t + L.a);
      g.gain.exponentialRampToValueAtTime(L.vol * 1e-4, end);   // -80 dB: no click
      node.connect(g).connect(out);
      src.start(t); src.stop(end + 0.05);
    }
  }
  function ramp(param, path, t, dur) {
    param.setValueAtTime(path[0], t);
    for (let i = 1; i < path.length; i++) param.exponentialRampToValueAtTime(path[i], t + dur * i / (path.length - 1));
  }

  // The padlock used everywhere a bonus cover is locked (launcher reuses it via
  // BonusCoverPopup.LOCK_SVG). Muted silver + graphite; flat fills, no gradient
  // ids, so many copies on one page (some display:none) can't break each other.
  const LOCK_SVG = '<svg class="bc-lock" viewBox="0 0 64 76" aria-hidden="true">'
    + '<path d="M17 35V23a15 15 0 0 1 30 0v12" fill="none" stroke="#2a2c35" stroke-width="10" stroke-linecap="round"/>'
    + '<path d="M17 35V23a15 15 0 0 1 30 0v12" fill="none" stroke="#b9bcc6" stroke-width="5.5" stroke-linecap="round"/>'
    + '<path d="M20 30V23a12 12 0 0 1 17-10.9" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.6" stroke-linecap="round"/>'
    + '<rect x="7" y="32" width="50" height="40" rx="9" fill="#d3d5dc" stroke="#2a2c35" stroke-width="2.5"/>'
    + '<path d="M9.5 60h45v3a7.5 7.5 0 0 1-7.5 7.5H17A7.5 7.5 0 0 1 9.5 63z" fill="#000" fill-opacity=".14"/>'
    + '<rect x="11.5" y="36.5" width="41" height="31" rx="5.5" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.3"/>'
    + '<path d="M32 44.5a6.2 6.2 0 0 0-3.1 11.6V62a3.1 3.1 0 0 0 6.2 0v-5.9A6.2 6.2 0 0 0 32 44.5z" fill="#2a2c35"/>'
    + '</svg>';

  let _ctx = null;
  function fanfare() {
    try {
      if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (_ctx.state === 'suspended') _ctx.resume();
      playSpec(_ctx, _ctx.destination, FANFARE, _ctx.currentTime + 0.03);
    } catch {}
  }

  // Styled like the launcher's own modals (style.css): --bg2 panel, header bar with
  // an emoji title, round ✕, footer with ghost Cancel + accent confirm. The flair is
  // the launcher's too: the gold UPDATED-badge pill with its sheen, the game card's
  // gold corner ribbon, twinkling ✦ glyphs. Launcher CSS vars cross the shadow
  // boundary; the fallbacks are the defaults for the game window, which has none.
  const CSS = `
:host { all: initial; }
.wrap { position: fixed; inset: 0; z-index: 2147483647; display: flex; align-items: center; justify-content: center;
  pointer-events: none; font-family: 'Segoe UI', system-ui, sans-serif; color: var(--text, #f2f2fb);
  --gold: #f5c518; --line: var(--border, #2e2e45); }
.wrap.modal { pointer-events: auto; background: rgba(0,0,0,.72); animation: fade .25s ease-out both; }
.wrap.modal.out { animation: fade .35s ease-in reverse both; }
.card { position: relative; width: 340px; overflow: hidden; border-radius: 14px;
  background: var(--bg2, #292948); border: 1px solid var(--line);
  box-shadow: 0 24px 80px rgba(0,0,0,.6), -3px 3px 8px rgba(0,0,0,.5), 0 0 0 1px rgba(245,197,24,.22), 0 0 46px rgba(245,197,24,.14);
  animation: pop .45s cubic-bezier(.2,1.35,.4,1) both; }
.wrap.out .card { animation: sink .35s ease-in both; }
.head { position: relative; z-index: 1; background: var(--bg2, #292948); display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-bottom: 1px solid var(--line); }
.head h2 { margin: 0; font-size: 15px; font-weight: 700; }
.pill { position: relative; overflow: hidden; display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px;
  border-radius: 5px; font-size: 10px; font-weight: 800; letter-spacing: 1.1px; color: #412402;
  background: var(--gold) linear-gradient(165deg, rgba(255,255,255,.42), rgba(255,255,255,0) 58%);
  text-shadow: 0 1px 0 rgba(255,255,255,.3);
  box-shadow: 0 2px 6px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.5), inset 0 -1px 0 rgba(0,0,0,.18); }
.pill::before { content: ''; position: absolute; top: -30%; bottom: -30%; left: 0; width: 40px;
  background: linear-gradient(105deg, transparent, rgba(255,255,255,.75) 50%, transparent);
  transform: translateX(-60px) skewX(-18deg); animation: pill-sheen 2.6s linear .9s infinite; }
.pill b { display: inline-block; animation: spin-glyph 3s cubic-bezier(.6,0,.3,1) infinite; }
.x { position: absolute; top: 9px; right: 12px; width: 30px; height: 30px; border-radius: 50%; border: none;
  background: rgba(255,255,255,.08); color: var(--muted, #d6d9ea); font-size: 14px; cursor: pointer; pointer-events: auto;
  font-family: inherit; transition: background .15s, color .15s; }
.x:hover { background: rgba(255,255,255,.16); color: var(--text, #f2f2fb); }
.stage { position: relative; display: grid; place-items: center; padding: 22px 0 16px;
  background: radial-gradient(circle at 50% 46%, rgba(245,197,24,.16), transparent 60%); }
.rays { position: absolute; left: 50%; top: 46%; width: 560px; height: 560px; margin: -280px 0 0 -280px; opacity: 0;
  background: repeating-conic-gradient(rgba(245,197,24,.12) 0 7deg, transparent 7deg 20deg);
  -webkit-mask: radial-gradient(circle, #000 12%, transparent 58%); mask: radial-gradient(circle, #000 12%, transparent 58%);
  animation: fade-in .9s ease-out ${R}s forwards, spin 30s linear infinite; }
.art { position: relative; width: 168px; aspect-ratio: 2/3; border-radius: 8px; overflow: hidden; background: #1a1a2e;
  box-shadow: 0 14px 34px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.06); }
.art img { width: 100%; height: 100%; object-fit: cover; display: block; animation: reveal .7s ease-out ${R}s both; }
.art .shine { position: absolute; top: -50%; left: -50%; width: 200%; height: 200%; pointer-events: none;
  background: linear-gradient(180deg, transparent 36%, rgba(245,197,24,.12) 42%, rgba(255,215,0,.34) 50%, rgba(245,197,24,.12) 58%, transparent 64%);
  transform: translateY(100%) rotate(45deg); animation: card-sheen .7s ease ${R + 0.4}s forwards; }
.ribbon { position: absolute; top: 16px; right: -28px; width: 108px; padding: 4px 0; background: var(--gold); color: #1a1100;
  font-size: 10px; font-weight: 900; letter-spacing: 1.4px; text-align: center; transform: rotate(45deg) translateY(-40px);
  opacity: 0; box-shadow: 0 2px 8px rgba(0,0,0,.5); animation: ribbon .45s cubic-bezier(.2,1.4,.4,1) ${R + 0.55}s forwards; }
.lock { position: absolute; inset: 0; display: grid; place-items: center;
  filter: drop-shadow(0 6px 14px rgba(0,0,0,.8)); animation: lock ${R + 0.18}s ease-in both; }
.lock svg { width: 52%; display: block; }
.shard { position: absolute; left: 50%; top: 50%; width: 14px; height: 14px; opacity: 0;
  background: linear-gradient(135deg, #f4f5f8, #9a9eaa); clip-path: polygon(50% 0, 100% 100%, 0 70%);
  animation: shard .75s cubic-bezier(.1,.7,.3,1) ${R}s both; }
.tw { position: absolute; color: var(--gold); font-size: 15px; line-height: 1; opacity: 0;
  text-shadow: 0 0 8px rgba(245,197,24,.7); animation: twinkle 2.4s ease-in-out infinite; }
.info { position: relative; padding: 0 20px 18px; text-align: center; }
.name { font-size: 20px; font-weight: 800; }
.sub { display: flex; align-items: center; justify-content: center; gap: 7px; margin-top: 6px; font-size: 13px; color: var(--muted, #d6d9ea); }
.badge { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; font-size: 10px;
  background: radial-gradient(#3a2d00, #1a1400); border: 1.5px solid var(--gold); box-shadow: 0 0 6px rgba(255,200,60,.45); }
.note { margin-top: 8px; font-size: 12px; color: var(--muted, #d6d9ea); opacity: .7; }
.foot { position: relative; background: var(--bg2, #292948); display: flex; justify-content: flex-end; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--line); }
.foot button { padding: 8px 20px; border-radius: 8px; font-size: 13.5px; font-family: inherit; cursor: pointer; transition: all .15s; }
.btn-cancel { background: transparent; border: 1px solid var(--line); color: var(--muted, #d6d9ea); }
.btn-cancel:hover { border-color: var(--accent2, #6ee7b7); color: var(--accent2, #6ee7b7); }
.btn-save { background: var(--accent, #10b981); border: none; color: #fff; font-weight: 600; }
.btn-save:hover { background: var(--accent2, #6ee7b7); }
@keyframes fade { from { opacity: 0; } }
@keyframes fade-in { to { opacity: 1; } }
@keyframes pop { from { opacity: 0; transform: scale(.9) translateY(14px); } }
@keyframes sink { to { opacity: 0; transform: scale(.94) translateY(12px); } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes card-sheen { to { transform: translateY(-100%) rotate(45deg); } }
@keyframes pill-sheen { 0% { transform: translateX(-60px) skewX(-18deg); } 45%, 100% { transform: translateX(120px) skewX(-18deg); } }
@keyframes spin-glyph { 0%, 72% { transform: rotate(0); } 88%, 100% { transform: rotate(360deg); } }
@keyframes ribbon { to { opacity: 1; transform: rotate(45deg) translateY(0); } }
@keyframes twinkle { 0%, 100% { transform: scale(.6) rotate(0); opacity: .25; } 50% { transform: scale(1.15) rotate(90deg); opacity: 1; } }
@keyframes reveal { from { filter: grayscale(1) brightness(.45); } to { filter: none; } }
@keyframes lock {
  0%, 30% { transform: none; opacity: 1; }
  40% { transform: rotate(-9deg); } 50% { transform: rotate(8deg); } 60% { transform: rotate(-6deg); }
  70% { transform: rotate(4deg) scale(1.05); }
  85% { transform: scale(1.25); opacity: 1; }
  100% { transform: scale(1.7); opacity: 0; } }
@keyframes shard {
  0% { opacity: 1; transform: translate(-50%,-50%) rotate(0); }
  100% { opacity: 0; transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) rotate(var(--r)); } }
@media (prefers-reduced-motion: reduce) {
  .card, .rays, .art img, .art .shine, .shard, .tw, .pill::before, .pill b, .ribbon { animation: none !important; }
  .lock, .shard, .art .shine { display: none; }
  .rays, .ribbon { opacity: 1; } .ribbon { transform: rotate(45deg); }
  .card { animation: fade .4s both !important; }
}`;

  // o: { name, icon, achLabel, img, note?, buttons?: [{ label, primary?, onClick }], autoCloseMs?, sound? }
  // With buttons it is a modal (blocks the page behind it, Esc = first button).
  // Without (game window), it freezes the game behind it and a click anywhere closes it.
  function show(o) {
    const host = document.createElement('div');
    host.setAttribute('data-bonus-cover-popup', '');
    const root = host.attachShadow({ mode: 'open' });
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const shards = Array.from({ length: 10 }, (_, i) => {
      const a = i / 10 * Math.PI * 2 + 0.3, d = 90 + (i % 3) * 30;
      return `<span class="shard" style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--r:${(i * 97) % 360}deg"></span>`;
    }).join('');
    // ✦ glyphs around the cover, starting on the reveal, out of phase.
    const twinkles = [[18, 22], [80, 14], [12, 70], [86, 64], [70, 88]].map(([x, y], i) =>
      `<span class="tw" style="left:${x}%;top:${y}%;animation-delay:${(R + 0.3 + i * 0.37).toFixed(2)}s;font-size:${[15, 11, 12, 16, 10][i]}px">✦</span>`).join('');
    const btns = o.buttons || [];
    const icon = esc(o.icon || '🏆');
    root.innerHTML = `<style>${CSS}</style>
<div class="wrap${btns.length ? ' modal' : ''}"><div class="card">
  <div class="head"><h2>🖼 Bonus Cover</h2><span class="pill"><b>★</b>UNLOCKED</span></div>
  ${btns.length ? '' : '<button class="x" title="Close">✕</button>'}
  <div class="stage"><div class="rays"></div>${twinkles}
    <div class="art"><img alt="" src="${esc(o.img)}"><div class="shine"></div><div class="ribbon">BONUS</div><div class="lock">${LOCK_SVG}</div>${shards}</div>
  </div>
  <div class="info">
    <div class="name">${esc(o.name)}</div>
    <div class="sub">Earned by <span class="badge">${icon}</span>${esc(o.achLabel)}</div>
    ${o.note ? `<div class="note">${esc(o.note)}</div>` : ''}
  </div>
  ${btns.length ? `<div class="foot">${btns.map((b, i) => `<button data-i="${i}" class="${b.primary ? 'btn-save' : 'btn-cancel'}">${esc(b.label)}</button>`).join('')}</div>` : ''}
</div></div>`;
    const wrap = root.querySelector('.wrap');
    let closed = false, timer = null;
    // In a game window (no buttons) the page behind is frozen silently while the card is
    // up (preload's installPickleFreeze), and a click anywhere dismisses it. The first
    // 600 ms ignore clicks, so a player mid-fire doesn't dismiss it unseen.
    const inGame = !btns.length, shownAt = Date.now();
    const onDismiss = () => { if (Date.now() - shownAt > 600) close(); };
    if (inGame) { window.dispatchEvent(new Event('pickle-freeze')); window.addEventListener('pickle-bonus-dismiss', onDismiss); }
    function close() {
      if (closed) return;
      closed = true; clearTimeout(timer);
      if (inGame) { window.removeEventListener('pickle-bonus-dismiss', onDismiss); window.dispatchEvent(new Event('pickle-thaw')); }
      document.removeEventListener('keydown', onKey, true);
      wrap.classList.add('out');
      setTimeout(() => host.remove(), 420);
    }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); if (btns[0] && btns[0].onClick) btns[0].onClick(); } }
    root.addEventListener('click', e => {
      if (e.target.closest('.x')) return close();
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      const def = btns[+b.dataset.i];
      close();
      if (def && def.onClick) def.onClick();
    });
    if (btns.length) document.addEventListener('keydown', onKey, true);
    if (o.autoCloseMs) timer = setTimeout(close, o.autoCloseMs);
    (document.body || document.documentElement).appendChild(host);
    if (o.sound !== false) fanfare();
    return close;
  }

  window.BonusCoverPopup = { show, fanfare, FANFARE, playSpec, LOCK_SVG };
})();
