import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { T, L, setLang, getLang } from './lang.js';
import { ENEMIES, FLOORS } from './data.js';
import { reduce, newState, migrate } from './engine.js';
import { SFX, Music } from './audio.js';
import { Btn, CardGrid, Icon, Modal, Scene, art } from './ui.jsx';
import { MapScreen } from './map.jsx';
import { CombatScreen } from './combat.jsx';
import * as S from './screens.jsx';

// ── Storage (same keys as 1.x, so settings, bestiary and runs carry over) ──
// The test build keeps its own copy, so trying things out never touches a real run.
const K = __DEV__ ? 'dev_' : '';
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(K + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch {} }, del: k => { try { localStorage.removeItem(K + k); } catch {} } };
const loadRun = () => { const r = migrate(store.get('bk_save', null)); return r && r.player?.weapon && !['title', 'intro', 'class', 'pact', 'gameover', 'victory', 'bestiary'].includes(r.screen) ? r : null; };
const vol = v => (typeof v === 'number' && v >= 0 && v <= 1 ? v : 0.5);
const SET = { sfx: 0.8, music: 0.5, reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, brightness: 1, lang: 'en', ...store.get('bk_settings', {}) }; SET.sfx = vol(SET.sfx); SET.music = vol(SET.music);
if (!(SET.brightness >= 0.7 && SET.brightness <= 1.4)) SET.brightness = 1;
function applySettings(s) {
  setLang(s.lang); SFX.setVolume(s.sfx); Music.setVolume(s.music); document.documentElement.lang = s.lang === 'pt' ? 'pt-BR' : 'en';
  document.body.classList.toggle('calm', !!s.reduceMotion); document.getElementById('root').style.filter = s.brightness === 1 ? '' : `brightness(${s.brightness})`;
  const x = (id, t) => { document.getElementById(id).textContent = t; };
  x('gl-exit-title', T('Exit Game?', 'Sair do Jogo?')); x('gl-exit-body', T('Your progress is saved automatically.', 'Seu progresso é salvo automaticamente.')); x('gl-exit-no', T('Cancel', 'Cancelar')); x('gl-exit-yes', T('Exit', 'Sair'));
}
applySettings(SET);

// ── Pickle Arcade: stats and achievements ────────────────
function report(state, events) {
  const sdk = window.GameSDK; if (!sdk) return;
  try {
    for (const e of events) {
      if (e.k === 'start') { sdk.incrementStat('total_runs', 1); sdk.setStat('deepest_floor', 1, true); sdk.unlockAchievement('into_the_dark', 'Into the Dark'); if ((sdk.getStats().total_runs || 0) >= 10) sdk.unlockAchievement('veteran', 'Dark Veteran'); }
      if (e.k === 'kill') { sdk.incrementStat('total_kills', 1); sdk.unlockAchievement('first_blood', 'First Blood'); if ((sdk.getStats().total_kills || 0) >= 50) sdk.unlockAchievement('kill_50', 'Blade of Ruin'); if (Object.values(FLOORS).some(f => f && f.boss === e.id)) sdk.unlockAchievement('boss_slayer', 'Crypt Fallen'); }
      if (e.k === 'win' || e.k === 'enter' || e.k === 'victory') { sdk.setStat('best_player_level', state.player.level, true); if (state.player.level >= 10) sdk.unlockAchievement('max_level', 'Ascendant'); }
      if (e.k === 'floor') { sdk.setStat('deepest_floor', e.floor, true); if (e.floor >= 2) sdk.unlockAchievement('floor_2', 'Going Deeper'); if (e.floor >= 3) sdk.unlockAchievement('floor_3', 'The Abyss'); if (e.floor >= 5) sdk.unlockAchievement('into_the_void', 'Into the Void'); if (e.floor >= 6) sdk.unlockAchievement('conqueror', 'Conqueror'); }
    }
  } catch {}
}
const NOISE = { play: 'card', step: 'footstep', door: 'door', boss: 'bossStarts', kill: 'enemyDeath', death: 'playerDeath', gold: 'gold', levelup: 'levelUp', forge: 'forge', potion: 'potion', block: 'block', gain: 'card', victory: 'levelUp', undying: 'bossStarts', phase: 'bossStarts', floor: 'door' };
function sounds(events) {
  let t = 0; const at = f => { setTimeout(() => { try { f(); } catch {} }, t); }, once = new Set();
  for (const e of events) {
    if (e.k === 'hit') { const n = e.blocked || e.shield ? 'block' : e.el === 'burst' ? 'hellfireIgnite' : e.who === 'hero' ? 'hurt' : e.crit ? 'crit' : 'hit'; at(() => SFX[n]()); t += 130; continue; }
    const n = e.k === 'element' ? e.el : e.k === 'heal' ? 'heal' : NOISE[e.k]; if (n && !once.has(n)) { once.add(n); at(() => SFX[n]()); }
  }
}

function Settings({ set, change, onClose, onQuit, playing }) {
  const slide = (k, name, min = 0, max = 1) => <label className="slide"><span>{name}</span><input type="range" min={min} max={max} step="0.05" value={set[k]} onChange={e => change({ [k]: +e.target.value })} onPointerUp={() => k === 'sfx' && SFX.block()} /></label>;
  return <Modal title={T('Settings', 'Configurações')} onClose={onClose}>
    {slide('music', T('Music', 'Música'))}{slide('sfx', T('Sound effects', 'Efeitos sonoros'))}{slide('brightness', T('Brightness', 'Brilho'), 0.7, 1.4)}
    <label className="slide"><span>{T('Reduce motion', 'Reduzir movimento')}</span><input type="checkbox" checked={!!set.reduceMotion} onChange={e => change({ reduceMotion: e.target.checked })} /></label>
    <div className="slide"><span>{T('Language', 'Idioma')}</span><span className="langs">{[['en', 'English'], ['pt', 'Português']].map(([k, n]) => <button type="button" key={k} className={getLang() === k ? 'on' : ''} onClick={() => change({ lang: k })}>{n}</button>)}</span></div>
    {playing && <div className="row foot"><Btn quiet onClick={onQuit}>{T('Save and quit to title', 'Salvar e voltar ao título')}</Btn></div>}
  </Modal>;
}
/** Test menu: Ctrl+Shift+D. Only in the test build (npm run dev), never in the player's game. */
function Dev({ go, onClose, begin }) {
  const [f, setF] = useState(1), F = FLOORS[f];
  return <Modal wide title="Dev menu" onClose={onClose}><div className="dev"><p>{[1, 2, 3, 4, 5, 6].map(k => <button key={k} className={k === f ? 'on' : ''} onClick={() => setF(k)}>Floor {k}</button>)}</p>
    <p>{[...F.foes, F.elite, F.boss, 'living_tome', 'unchained_beast', 'cloaked_stranger'].map(id => <button key={id} onClick={() => { begin(); go('DEV_FIGHT', { id, floor: f, kind: id === F.boss ? 'boss' : id === F.elite ? 'elite' : 'mystery' }); onClose(); }}>{L(ENEMIES[id].name)}</button>)}</p>
    <p>{['map', 'rest', 'forge', 'merchant', 'mystery', 'treasure', 'shrine', 'levelup', 'quest', 'floorclear'].map(k => <button key={k} onClick={() => { begin(); go('DEV_SCREEN', { screen: k, floor: f }); onClose(); }}>{k}</button>)}</p>
    <p><button onClick={() => { go('DEV_SET', { player: { maxHp: 500, hp: 500, gold: 500 } }); onClose(); }}>500 HP, 500 gold</button></p></div></Modal>;
}

const RUN = ['map', 'combat', 'reward', 'levelup', 'floorclear', 'rest', 'forge', 'merchant', 'mystery', 'treasure', 'shrine', 'quest', 'gained'];
const VIEW = { title: S.Title, intro: S.Intro, class: S.ClassSelect, pact: S.PactSelect, map: MapScreen, combat: CombatScreen, reward: S.Reward, treasure: S.Treasure, gained: S.Gained, levelup: S.LevelUp, floorclear: S.FloorClear, gameover: S.GameOver, victory: S.Victory, forge: S.Forge, rest: S.Rest, shrine: S.Shrine, merchant: S.Merchant, mystery: S.Mystery, quest: S.Quest, bestiary: S.Bestiary };
const HOLD = { enemy: 650, dying: 850, lost: 1500 }, NEXT = { enemy: 'FOE_ACT', dying: 'RESOLVE', lost: 'RESOLVE' };

function App() {
  const [s, dispatch] = useReducer(reduce, null, newState), [set, setSet] = useState(SET), [open, setOpen] = useState(null), [saved, setSaved] = useState(loadRun);
  const [seen, setSeen] = useState(() => new Set(store.get('bk_bestiary_seen', []))), clock = useRef({ base: 0, from: Date.now() });
  const go = useCallback((type, o) => dispatch({ type, ...o }), []), inRun = RUN.includes(s.screen), c = s.combat;
  const change = o => setSet(v => { const n = { ...v, ...o }; applySettings(n); store.set('bk_settings', n); return n; });
  const elapsed = () => clock.current.base + Date.now() - clock.current.from;

  useEffect(() => { if (s.events.length) { sounds(s.events); report(s, s.events); } if (s.events.some(e => e.k === 'start')) clock.current = { base: 0, from: Date.now() }; }, [s.seq]);
  // Save after every step of a run. A finished run clears its save.
  useEffect(() => {
    if (inRun) store.set('bk_save', { ...s, run: { ...s.run, elapsed: elapsed() } });
    else if (s.screen === 'gameover' || s.screen === 'victory') store.del('bk_save');
    else if (s.screen === 'title') setSaved(loadRun());
  }, [s]);
  useEffect(() => { const id = c?.foe.id; if (id && !seen.has(id)) { const n = new Set(seen).add(id); setSeen(n); store.set('bk_bestiary_seen', [...n]); } }, [c?.foe.id]);
  // The enemy's turn and deaths play out by themselves after a short pause.
  useEffect(() => { const ph = c?.phase; if (!HOLD[ph]) return; const t = setTimeout(() => go(NEXT[ph]), HOLD[ph]); return () => clearTimeout(t); }, [c?.phase, c?.turn, c?.foe.id, c?.queue.length]);
  // Heartbeat when a hit leaves you badly hurt.
  const hp = s.player.hp, was = useRef(hp); useEffect(() => { const low = c && hp > 0 && hp < s.player.maxHp * 0.25; if (low && hp < was.current) { SFX.stopHeartbeat(); SFX.startHeartbeat(); } if (!low) SFX.stopHeartbeat(); was.current = hp; }, [hp, !!c]);
  useEffect(() => {
    const wake = () => { Music.start(); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); }; addEventListener('pointerdown', wake); addEventListener('keydown', wake);
    const hide = () => Music.pause(document.hidden); document.addEventListener('visibilitychange', hide);
    return () => { removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); document.removeEventListener('visibilitychange', hide); };
  }, []);
  useEffect(() => {
    const k = e => { if (__DEV__ && e.ctrlKey && e.shiftKey && e.code === 'KeyD') { e.preventDefault(); setOpen('dev'); } else if (e.key === 'Escape' && !open && !document.querySelector('.modal')) setOpen('settings'); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [open]);
  useEffect(() => { glChip(s.screen === 'title'); if (s.screen !== 'title') scrollTo(0, 0); }, [s.screen]);

  const View = VIEW[s.screen], f = FLOORS[s.floor], deep = s.screen === 'floorclear' ? FLOORS[s.floor + 1] : f;
  const bg = !inRun ? { title: 'bg6b', intro: 'bg6', class: 'bg1', pact: 'bg6', victory: 'bg6b', bestiary: 'bg_library' }[s.screen] || f.bg
    : c?.foe.id === 'living_tome' ? 'bg_library' : c?.foe.id === 'cloaked_stranger' ? 'bg_vault' : s.screen === 'treasure' ? 'bg_vault' : c?.kind === 'boss' && f.bossBg ? f.bossBg : deep.bg;
  return <>
    <Scene fight={s.screen === 'combat'} bg={bg} floor={inRun ? (deep === f ? s.floor : s.floor + 1) : s.screen === 'class' ? 1 : 6} soft={!['combat', 'title', 'intro', 'floorclear', 'victory'].includes(s.screen)} />
    <main className={'screen at-' + s.screen} key={s.screen + (s.screen === 'levelup' ? s.levelUps : '') + (s.screen === 'quest' ? s.room.stage : '')}>
      <View s={s} go={go} seen={seen} saved={saved} elapsed={elapsed()} onContinue={() => { clock.current = { base: saved.run.elapsed || 0, from: Date.now() }; go('LOAD', { state: saved }); }} onSettings={() => setOpen('settings')} onExit={() => glExitShow()} />
    </main>
    {s.screen !== 'title' && <div className="corner">{inRun && s.screen !== 'map' && <span className="hud"><span><Icon i="heart" />{hp}/{s.player.maxHp}</span><span><Icon i="coin" />{s.player.gold}</span></span>}{inRun && <button type="button" onClick={() => setOpen('deck')}><Icon i="cards" />{T('Deck', 'Baralho')} {s.player.deck.length}</button>}<button type="button" onClick={() => setOpen('settings')} aria-label={T('Settings', 'Configurações')}><Icon i="gear" /></button></div>}
    {open === 'deck' && <Modal wide title={T('Your deck', 'Seu baralho')} onClose={() => setOpen(null)}><CardGrid deck={s.player.deck} /></Modal>}
    {open === 'settings' && <Settings set={set} change={change} onClose={() => setOpen(null)} playing={inRun} onQuit={() => { setOpen(null); go('TITLE'); }} />}
    {__DEV__ && open === 'dev' && <Dev go={go} onClose={() => setOpen(null)} begin={() => { if (!s.player.weapon) { go('NEW'); go('CLASS', { id: 'sword' }); go('PACT', { id: 'blood' }); } }} />}
  </>;
}

// ── Pickle Game Library: exit confirm and player chip ────
const ov = document.getElementById('gl-exit-confirm'), no = document.getElementById('gl-exit-no'), chip = document.getElementById('gl-player-chip');
const glHide = () => { ov.style.display = 'none'; };
const glExitShow = () => { ov.style.display = 'flex'; no.focus(); };
no.addEventListener('click', glHide);
document.getElementById('gl-exit-yes').addEventListener('click', () => { window.close(); });
ov.addEventListener('mousedown', e => { if (e.target === ov) glHide(); });
addEventListener('keydown', e => { if (ov.style.display === 'none') return; if (e.key === 'Escape') { e.preventDefault(); glHide(); } if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopImmediatePropagation(); }, true);
let named = false;
try { const q = new URLSearchParams(location.search), n = (q.get('playerName') || '').trim(); if (n) { const em = document.createElement('span'); em.textContent = q.get('playerEmblem') || ''; chip.append(em, ' ' + n); named = true; } } catch {}
const glChip = on => { chip.style.display = named && on ? 'inline-flex' : 'none'; };

createRoot(document.getElementById('root')).render(<App />);
