// The whole game as one pure reducer: reduce(state, action) -> new state. No DOM, sound or storage in here.
// Things the UI should show or play are listed in state.events after each action.
import { CARDS, SPECIALS, SPELLS, POTIONS, BELT, CLASSES, PACTS, STATS, XP, ELEMENTS, FLOORS, ENEMIES } from './data.js';
import { QUESTS, MYSTERIES } from './story.js';

export const HAND = 5, MAX_HAND = 10, MAX_MANA = 10, MAX_ENERGY = 6, LAST_FLOOR = 6;

// ── Random helpers (the tests swap in a seeded source) ───
let rng = Math.random;
export const setRng = f => { rng = f || Math.random; };
const rand = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = a => a[Math.floor(rng() * a.length)];
const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const weighted = list => { let r = rng() * list.reduce((s, [w]) => s + w, 0); for (const [w, v] of list) { r -= w; if (r < 0) return v; } return list[list.length - 1][1]; };
const uid = () => Math.floor(rng() * 2 ** 40).toString(36);

// ── Cards ────────────────────────────────────────────────
// Decks store small records {uid,id,up,bless}; card() gives the full stats.
export const mk = (id, up = false) => ({ uid: uid(), id, up, bless: [] });
const cache = {};
export const card = c => (cache[c.id + (c.up ? '+' : '')] ??= { id: c.id, hits: 1, manaCost: 0, ...CARDS[c.id], ...(c.up ? CARDS[c.id].up : {}) });
export const isAttack = d => d.type === 'attack' || d.type === 'special';
export const canForge = c => !c.up && !!CARDS[c.id].up;
export const canBless = c => !!CARDS[c.id].dmg;

export function energyCost(s, c) {
  const d = card(c), w = s.player.weapon;
  if (isAttack(d) && w === 'gauntlets' && s.combat?.attacks === 2) return 0;
  if (d.id === 'heavy_atk' && w === 'greatsword') return d.cost - 1;
  return d.cost;
}
/** Why a card can't be played: null | 'energy' | 'mana' | 'guard' | 'hp' | 'curse' */
export function blockedBy(s, c) {
  const d = card(c), p = s.player;
  if (d.type === 'curse') return 'curse';
  if (d.needsGuard && !s.combat.guarded) return 'guard';
  if (d.hpCost && p.hp <= d.hpCost) return 'hp';
  if (p.energy < energyCost(s, c)) return 'energy';
  if (p.mana < d.manaCost) return 'mana';
  return null;
}
export const cardBlock = (s, d) => (d.block ? d.block + (s?.player.stats.shd || 0) * 2 + (d.type === 'guard' && s?.flags.steady ? 2 : 0) : 0);

/** Damage of one hit before the enemy's block. sure = the crit is certain. Used for both the real hit and the number on the card. */
export function hitDamage(s, d, crit = false) {
  const p = s.player, c = s.combat, foe = c?.foe, atk = isAttack(d);
  let n = d.dmg;
  if (d.execute && foe && foe.hp / foe.maxHp < 0.3) n = d.execute;
  if (d.combo && c) n += d.combo * c.attacks;
  if (d.type === 'spell') n += p.stats.vow * 4;
  if (atk) {
    n += (p.fx.atkBuff?.[0] || 0) + (p.fx.nextAtk || 0);
    if (p.weapon === 'sword' && c?.guarded) n += CLASSES.sword.parry;
    if (s.pact === 'scales') n += Math.floor((p.maxHp - p.hp) / 15) * 2;
  }
  let m = atk ? 1 + p.stats.str * 0.12 : 1;
  if (atk && p.fx.weak > 0) m *= 0.75;
  if (crit || (atk && p.weapon === 'bow' && c?.attacks === 0)) m *= 1.5;
  if (foe?.fx.marked && atk) m *= 1.5;
  if (atk && s.flags.burst && c?.attacks === 0) m *= 2;
  return Math.floor(n * m) + (foe?.fx.exposed > 0 ? 4 : 0);
}

// ── State ────────────────────────────────────────────────
export const newState = () => ({
  v: 2, screen: 'title', floor: 1, events: [], seq: 0, next: [], levelUps: 0,
  player: { hp: 50, maxHp: 50, energy: 4, maxEnergy: 4, mana: 0, startMana: 1, regen: 0, gold: 20, xp: 0, level: 1, block: 0, hold: 0, weapon: null,
    stats: { str: 0, end: 0, vow: 0, gri: 0, shd: 0, ins: 0 }, deck: [], hand: [], draw: [], discard: [], potions: [], fx: {} },
  combat: null, map: null, pact: null, quest: null, stage: 0, flags: {}, room: null, run: { kills: 0, dmg: 0, best: 0, floor: 1, elapsed: 0 },
});
const clone = s => ({
  ...s, events: [], seq: s.seq + 1, next: [...s.next], flags: { ...s.flags }, run: { ...s.run },
  player: { ...s.player, stats: { ...s.player.stats }, fx: { ...s.player.fx }, deck: [...s.player.deck], hand: [...s.player.hand], draw: [...s.player.draw], discard: [...s.player.discard], potions: [...s.player.potions] },
  combat: s.combat && { ...s.combat, queue: [...s.combat.queue], foe: { ...s.combat.foe, fx: { ...s.combat.foe.fx }, el: { ...s.combat.foe.el } } },
});
const ev = (s, k, o = {}) => s.events.push({ k, ...o });

// ── Map ──────────────────────────────────────────────────
export const COLS = 9, ROWS = 6;
const ROOMS = ['combat', 'combat', 'combat', 'combat', 'combat', 'combat', 'elite', 'elite', 'rest', 'rest', 'forge', 'forge', 'merchant', 'mystery', 'mystery', 'treasure', 'shrine'];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const neighbours = (map, id) => map.edges.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
function path(map, from, to, through) {
  const prev = { [from]: -1 }, q = [from];
  while (q.length) { const cur = q.shift(); if (cur === to) break; for (const n of neighbours(map, cur)) if (prev[n] === undefined && (n === to || !through || through(n))) { prev[n] = cur; q.push(n); } }
  if (prev[to] === undefined) return null;
  const out = []; for (let c = to; c !== -1; c = prev[c]) out.unshift(c); return out;
}
export function makeMap(force) {
  const at = {}, rooms = [], total = ROOMS.length + 2;
  const add = (col, row) => { at[col + ',' + row] = rooms.length; rooms.push({ id: rooms.length, col, row, type: null, cleared: false }); };
  add(rand(0, 1), rand(1, ROWS - 2));
  while (rooms.length < total) {
    const from = rng() < 0.45 ? rooms[rooms.length - 1] : pick(rooms), [dc, dr] = pick(DIRS), col = from.col + dc, row = from.row + dr;
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS || at[col + ',' + row] !== undefined) continue;
    const n = DIRS.filter(([a, b]) => at[(col + a) + ',' + (row + b)] !== undefined).length;
    if (n > 1 && rng() < 0.65) continue;
    add(col, row);
  }
  const edges = [];
  rooms.forEach(r => [[1, 0], [0, 1]].forEach(([dc, dr]) => { const n = at[(r.col + dc) + ',' + (r.row + dr)]; if (n !== undefined) edges.push([r.id, n]); }));
  const map = { rooms, edges, at: 0, seen: [] };
  const far = rooms.map(r => path(map, 0, r.id).length), boss = far.indexOf(Math.max(...far));
  rooms[0].type = 'start'; rooms[0].cleared = true; rooms[boss].type = 'boss';
  const types = shuffle(ROOMS); rooms.forEach(r => { r.type ??= types.pop(); });
  // The first step should never be an elite, and a quest room must lie on the way to the boss.
  neighbours(map, 0).forEach(n => { if (rooms[n].type === 'elite') { const o = rooms.find(r => r.type === 'combat' && !neighbours(map, 0).includes(r.id)); if (o) { o.type = 'elite'; rooms[n].type = 'combat'; } } });
  if (force) {
    const way = path(map, 0, boss).slice(1, -1);
    if (!way.some(i => rooms[i].type === force)) {
      const have = rooms.find(r => r.type === force), spot = way.filter(i => rooms[i].type !== 'elite');
      const to = rooms[(spot.length ? spot : way)[Math.floor((spot.length || way.length) / 2)]];
      if (to) { if (have) have.type = to.type; to.type = force; }
    }
  }
  map.seen = [0, ...neighbours(map, 0)];
  return map;
}
/** Rooms can be entered when seen and reachable through cleared rooms. Returns the walk, or null. */
export function route(map, id) {
  if (id === map.at || !map.seen.includes(id)) return null;
  return path(map, map.at, id, n => map.rooms[n].cleared);
}

// ── Quests ───────────────────────────────────────────────
export const stageOf = s => (s.quest ? QUESTS[s.quest][s.stage] : null);
function questAt(s, when) {
  // A stage whose floor has passed is skipped so the story can still finish.
  while (stageOf(s) && stageOf(s).floor < s.floor) s.stage++;
  const q = stageOf(s); return q && q.floor === s.floor && q.when === when;
}
const forced = s => { const q = stageOf(s); return q && q.floor === s.floor ? q.force : null; };

// ── Shared effects for quests, mysteries and rewards ─────
function applyFx(s, fx) {
  const p = s.player, got = {};
  if (fx.maxHp) { p.maxHp = Math.max(15, p.maxHp + fx.maxHp); p.hp = fx.maxHp > 0 ? p.hp + fx.maxHp : Math.min(p.hp, p.maxHp); }
  if (fx.hp) p.hp = Math.max(1, p.hp + fx.hp);
  if (fx.heal) heal(s, fx.heal);
  if (fx.healPct) heal(s, Math.ceil(p.maxHp * fx.healPct / 100));
  if (fx.gold) { p.gold += fx.gold; ev(s, 'gold'); }
  if (fx.energy) p.maxEnergy = Math.min(MAX_ENERGY, p.maxEnergy + fx.energy);
  if (fx.startMana) p.startMana += fx.startMana;
  if (fx.regen) p.regen += fx.regen;
  if (fx.flag) s.flags[fx.flag] = true;
  if (fx.stat) p.stats[fx.stat]++;
  if (fx.potion) got.potion = addPotion(s, fx.potion === 'random' ? randomPotion() : fx.potion);
  if (fx.card) {
    let c;
    if (fx.card === 'copy') { const a = p.deck.filter(k => isAttack(card(k))); c = { ...pick(a), uid: uid() }; }
    else c = mk(fx.card === 'spell' ? pick(SPELLS) : fx.card === 'special' ? pick(SPECIALS) : fx.card);
    p.deck.push(c); got.card = c;
  }
  return got;
}
function heal(s, n) { const p = s.player, h = Math.min(p.maxHp - p.hp, n); if (h > 0) { p.hp += h; ev(s, 'heal', { who: 'hero', n: h }); } return h; }
const randomPotion = () => pick(Object.keys(POTIONS));
/** Adds to the belt; with a full belt the potion is turned into gold instead. */
function addPotion(s, id) { if (s.player.potions.length < BELT) { s.player.potions.push(id); return id; } s.player.gold += 10; return 'gold'; }

// ── Moving between screens ───────────────────────────────
function go(s) {
  const n = s.next.shift() || 'map';
  s.screen = n;
  if (n === 'levelup') { s.levelUps--; s.room = { stats: shuffle(Object.keys(STATS).filter(k => !(STATS[k].max <= s.player.stats[k]))).slice(0, 3) }; ev(s, 'levelup'); }
  if (n === 'quest') s.room = { quest: s.quest, stage: s.stage };
  if (n === 'boss') return startCombat(s, [FLOORS[s.floor].boss], 'boss');
  if (n === 'merchant') openShop(s);
  if (n === 'shrine') s.room = { element: pick(Object.keys(ELEMENTS)), left: 2 + (s.pact === 'elements' ? 2 : 0) + (s.flags.shrine ? 1 : 0), blessed: [] };
  if (n === 'treasure') s.room = { cards: shuffle(SPECIALS).slice(0, 3).map(id => mk(id, true)) };
  if (n === 'mystery') s.room = { event: pick(Object.keys(MYSTERIES).filter(k => !(s.flags.met || []).includes(k))) || 'weeping_altar', result: null };
  if (n === 'mystery') s.flags.met = [...(s.flags.met || []), s.room.event].slice(-10);
  if (n === 'rest' || n === 'forge' || n === 'map') s.room = null;
  return s;
}
function openShop(s) {
  const k = s.flags.discount ? 0.7 : 1, price = n => Math.round(n * k);
  delete s.flags.discount;
  s.room = { remove: price(35), removed: false, items: [
    ...shuffle(SPECIALS).slice(0, 2).map(id => ({ card: mk(id), price: price(rand(38, 46)) })),
    { card: mk(pick(SPELLS)), price: price(rand(38, 46)) },
    ...shuffle(Object.keys(POTIONS)).slice(0, 3).map(id => ({ potion: id, price: price(POTIONS[id].price) }))] };
}

// ── Combat ───────────────────────────────────────────────
export const floorScale = f => FLOORS[f] || FLOORS[1];
function makeFoe(s, id) {
  const e = ENEMIES[id], hp = Math.round(e.hp * floorScale(s.floor).hp);
  return { id, hp, maxHp: hp, block: 0, fx: e.boneShield ? { boneShield: true } : {}, el: {} };
}
function drawCards(s, n) {
  const p = s.player;
  while (n-- > 0 && p.hand.length < MAX_HAND) {
    if (!p.draw.length) { if (!p.discard.length) break; p.draw = shuffle(p.discard); p.discard = []; }
    const c = p.draw.shift(), d = card(c);
    if (d.type === 'curse') { p.hp = Math.max(1, p.hp - d.curse); ev(s, 'hit', { who: 'hero', n: d.curse, curse: true }); continue; }  // a curse bites once, then is gone
    p.hand.push(c);
  }
}
const handSize = s => HAND + s.player.stats.ins;
function startCombat(s, ids, kind, prize) {
  const p = s.player;
  Object.assign(p, { draw: shuffle(p.deck), hand: [], discard: [], block: 0, hold: 0, energy: p.maxEnergy, fx: {},
    mana: Math.min(MAX_MANA, p.startMana + p.stats.vow + (s.pact === 'knowledge' ? 2 : 0)) });
  if (s.pact === 'blood') p.block += 8;
  s.combat = { foe: makeFoe(s, ids[0]), queue: ids.slice(1), kind, prize: prize || null, phase: 'player', turn: 1, attacks: 0, guarded: false, intent: null, gold: 0, xp: 0 };
  if (kind === 'elite' && s.flags.ambush && s.floor === 5) { s.combat.foe.hp -= Math.round(s.combat.foe.maxHp * 0.15); delete s.flags.ambush; }
  if (kind === 'boss' && s.floor === LAST_FLOOR) { if (s.flags.parting) p.block += 25; if (s.flags.fullboss) p.hp = p.maxHp; }
  s.combat.intent = chooseMove(s);
  drawCards(s, handSize(s) + (s.pact === 'knowledge' ? 2 : 0));
  s.screen = 'combat'; s.next = []; s.room = null;
  ev(s, kind === 'boss' ? 'boss' : 'door');
  return s;
}
export function chooseMove(s) {
  const { foe, turn } = s.combat, e = ENEMIES[foe.id], ms = e.moves;
  if (foe.fx.then) return foe.fx.then;
  const opener = Object.keys(ms).find(k => ms[k].only === 'opener');
  if (opener && turn === 1) return opener;
  if (e.timed && turn % e.timed[1] === 0) return e.timed[0];
  if (e.low && !foe.fx.lowDone && foe.hp < foe.maxHp * 0.4) return e.low;
  const pool = Object.entries(ms).filter(([k, m]) => m.w && (!m.only || (m.only === 'phase3' && foe.fx.phase === 3)))
    .filter(([k, m]) => !(m.block && !m.dmg && s.combat.last === k));                                  // never two pure guards in a row
  return weighted(pool.map(([k, m]) => [m.w, k]));
}
export const moveOf = c => ENEMIES[c.foe.id].moves[c.intent];
/** What one hit of the enemy's planned move will really deal, with every modifier counted. */
export function foeHit(s, m = moveOf(s.combat)) {
  if (!m?.dmg) return 0;
  const { foe } = s.combat, e = ENEMIES[foe.id];
  let n = m.dmg * floorScale(s.floor).dmg;
  if (foe.fx.rage) n += foe.fx.rage[0];
  if (e.enrage && foe.hp < foe.maxHp / 2) n += e.enrage;
  if (foe.fx.phase === 3) n += 8;
  if (s.flags.rattled && foe.id === 'floor6_boss') n -= 4;
  n *= 1 - Math.min(0.4, (foe.el.shadow || 0) * 0.04);
  if (foe.fx.dread > 0) n *= 0.75;
  if (s.player.fx.scorch > 0) n += 3;
  return Math.max(1, Math.round(n));
}

export const foeBlock = (s, m = moveOf(s.combat)) => Math.round((m?.block || 0) * floorScale(s.floor).dmg);

function hurtFoe(s, n, o = {}) {
  const c = s.combat, foe = c.foe;
  if (foe.hp <= 0) return;
  if (foe.fx.boneShield && !o.tick) { delete foe.fx.boneShield; ev(s, 'hit', { who: 'foe', n: 0, shield: true }); return; }
  let through = n;
  if (!o.pierce && !o.tick) { through = Math.max(0, n - foe.block); foe.block = Math.max(0, foe.block - n); }
  foe.hp = Math.max(0, foe.hp - through);
  s.run.dmg += through; s.run.best = Math.max(s.run.best, through);
  ev(s, 'hit', { who: 'foe', n: through, crit: o.crit, el: o.el, blocked: through === 0 });
}
function addElement(s, el, n) {
  const foe = s.combat.foe; if (foe.hp <= 0) return;
  foe.el[el] = (foe.el[el] || 0) + n; ev(s, 'element', { el });
  if (el === 'hellfire') while (foe.el.hellfire >= 4) { foe.el.hellfire -= 4; hurtFoe(s, 20, { tick: true, el: 'burst' }); }
}
function hurtHero(s, n, o = {}) {
  const p = s.player;
  const blocked = o.pierce ? 0 : Math.min(p.block, n); p.block -= blocked;
  let hp = p.hp - (n - blocked);
  if (hp < 15 && p.hp > 15 && s.flags.locket) { hp = 15; delete s.flags.locket; ev(s, 'locket'); }
  const lost = p.hp - Math.max(0, hp); p.hp -= lost;
  ev(s, 'hit', { who: 'hero', n: lost, blocked: lost === 0, el: o.el });
}
function checkFoe(s) {
  const c = s.combat, foe = c.foe, e = ENEMIES[foe.id];
  if (foe.hp > 0) return false;
  if (e.undying && !foe.fx.undying) { foe.fx = { undying: true }; foe.el = {}; foe.hp = e.undying; ev(s, 'undying'); return false; }
  c.phase = 'dying'; ev(s, 'kill', { id: foe.id }); return true;
}
function applyShared(s, d) {   // effects cards and potions have in common
  const p = s.player, foe = s.combat.foe;
  if (d.heal) heal(s, d.heal);
  if (d.mana) p.mana = Math.min(MAX_MANA, p.mana + d.mana);
  if (d.atkBuff) p.fx.atkBuff = [Math.max(d.atkBuff[0], p.fx.atkBuff?.[0] || 0), Math.max(d.atkBuff[1], p.fx.atkBuff?.[1] || 0)];
  if (d.element) addElement(s, d.element[0], d.element[1]);
  if (d.stun) { foe.fx.stunned = true; ev(s, 'status', { who: 'foe', id: 'stunned' }); }
}

function playCard(s, id) {
  const p = s.player, c = s.combat, i = p.hand.findIndex(k => k.uid === id);
  if (i < 0) return s;
  const k = p.hand[i], d = card(k), why = blockedBy(s, k);
  if (why) { ev(s, 'denied', { why }); return s; }
  p.energy -= energyCost(s, k); p.mana -= d.manaCost; if (d.hpCost) p.hp -= d.hpCost;
  p.hand.splice(i, 1);
  ev(s, 'play', { card: k });
  const attack = isAttack(d), foe = c.foe;
  if (d.dmg) {
    for (let h = 0; h < d.hits && foe.hp > 0; h++) {
      const lucky = attack && rng() < p.stats.gri * 0.12;
      const crit = lucky || (attack && p.weapon === 'bow' && c.attacks === 0);
      let n = hitDamage(s, d, lucky);
      if (k.bless.includes('lightning') && rng() < 0.4) { n += 10; ev(s, 'element', { el: 'lightning' }); }
      hurtFoe(s, n, { crit, pierce: d.pierce || (d.id === 'heavy_atk' && p.weapon === 'greatsword') });
      if (attack && foe.fx.marked) delete foe.fx.marked;
      for (const b of k.bless) if (b !== 'lightning') addElement(s, b, 1);
    }
  }
  if (attack) { c.attacks++; delete p.fx.nextAtk; delete s.flags.burst; if (p.weapon === 'staff') p.mana = Math.min(MAX_MANA, p.mana + 1); }
  if (d.type === 'spell' && p.weapon === 'staff') heal(s, 1);
  const b = cardBlock(s, d) + (d.id === 'heavy_atk' && p.weapon === 'greatsword' ? 4 : 0);
  if (b) { p.block += b; if (d.hold) p.hold += b; ev(s, 'block', { who: 'hero', n: b }); }
  if (d.type === 'guard') c.guarded = true;
  if (foe.hp > 0) {
    if (d.mark) foe.fx.marked = true;
    if (d.expose) foe.fx.exposed = Math.max(foe.fx.exposed || 0, d.expose);
    if (d.shatter) { foe.block = 0; foe.fx.noBlock = true; }
    if (d.dread) foe.fx.dread = Math.max(foe.fx.dread || 0, d.dread);
  }
  if (d.nextAtk) p.fx.nextAtk = (p.fx.nextAtk || 0) + d.nextAtk;
  if (d.refill) p.energy = p.maxEnergy;
  applyShared(s, d);
  if (!d.exhaust) p.discard.push(k);
  if (d.draw) drawCards(s, d.draw);
  checkFoe(s);
  return s;
}
function usePotion(s, i) {
  const id = s.player.potions[i], d = POTIONS[id], p = s.player;
  if (!d) return s;
  p.potions.splice(i, 1); ev(s, 'potion');
  if (s.combat && s.screen === 'combat') {
    if (d.dmg) hurtFoe(s, d.dmg, { pierce: true });
    if (d.block) { p.block += d.block; if (d.hold) p.hold += d.block; ev(s, 'block', { who: 'hero', n: d.block }); }
    if (d.cleanse) { delete p.fx.weak; delete p.fx.scorch; delete p.fx.poison; }
    applyShared(s, d); checkFoe(s);
  } else heal(s, d.heal || 0);
  return s;
}

function foeTurn(s) {
  const c = s.combat, foe = c.foe, e = ENEMIES[foe.id], p = s.player;
  const tickDown = (o, k) => { if (o[k] > 0) { o[k]--; if (!o[k]) delete o[k]; } };
  tickDown(p.fx, 'weak');
  if (p.fx.atkBuff && --p.fx.atkBuff[1] <= 0) delete p.fx.atkBuff;
  // 1. Poison bites the enemy at the start of its turn.
  if (foe.el.poison > 0) { hurtFoe(s, foe.el.poison * 2, { tick: true, el: 'poison' }); foe.el.poison--; if (checkFoe(s)) return s; }
  // 2. Half-health and phase triggers.
  if (e.zero && !foe.fx.zero && foe.hp < foe.maxHp / 2) { foe.fx.zero = true; p.block = 0; p.hold = 0; ev(s, 'phase'); hurtHero(s, e.zero, { pierce: true }); }
  if (e.phases) { const ph = foe.hp < foe.maxHp * 0.3 ? 3 : foe.hp < foe.maxHp * 0.6 ? 2 : 1; if (ph > (foe.fx.phase || 1)) { foe.fx.phase = ph; ev(s, 'phase'); } }
  if (p.hp <= 0) return die(s);
  // 3. Block fades, passives fire, then the planned move.
  const stunned = foe.fx.stunned; delete foe.fx.stunned;
  if (!stunned) foe.block = 0;
  const gain = n => { if (n && !foe.fx.noBlock) { foe.block += n; ev(s, 'block', { who: 'foe', n }); } };
  const mend = n => { const h = Math.min(foe.maxHp - foe.hp, n); if (h > 0) { foe.hp += h; ev(s, 'heal', { who: 'foe', n: h }); } };
  if (e.regen) mend(e.regen);
  if (stunned) ev(s, 'status', { who: 'foe', id: 'stunned' });
  else {
    const m = moveOf(c), n = foeHit(s, m);
    delete foe.fx.then;
    if (m.only === 'low') foe.fx.lowDone = true;
    ev(s, 'move', { id: c.intent, attack: !!m.dmg });
    if (e.ward) gain(e.ward);
    if (m.strip && p.block) { p.block = Math.max(0, p.block - m.strip); p.hold = Math.min(p.hold, p.block); }
    for (let h = 0; h < (m.dmg ? m.hits || 1 : 0) && p.hp > 0; h++) hurtHero(s, n, { pierce: m.pierce });
    if (p.hp <= 0) return die(s);
    if (m.dmg && foe.fx.rage && --foe.fx.rage[1] <= 0) delete foe.fx.rage;
    tickDown(p.fx, 'scorch');
    if (m.scorch || (foe.fx.phase >= 2 && m.dmg)) { p.fx.scorch = Math.max(p.fx.scorch || 0, m.scorch || 2); ev(s, 'status', { who: 'hero', id: 'scorch' }); }
    if (m.weak) { p.fx.weak = Math.max(p.fx.weak || 0, m.weak); ev(s, 'status', { who: 'hero', id: 'weak' }); }
    if (m.poison) { p.fx.poison = Math.min(8, (p.fx.poison || 0) + m.poison); ev(s, 'status', { who: 'hero', id: 'poison' }); }
    if (m.drain) p.mana = Math.max(0, p.mana - m.drain);
    if (m.curse) for (let i = 0; i < m.curse; i++) p.discard.push(mk('curse'));
    if (m.heal) mend(m.heal);
    if (m.rage) foe.fx.rage = [...m.rage];
    gain(foeBlock(s, m));
    if (e.third && c.turn % 3 === 0) { gain(e.third.block); if (e.third.heal) mend(e.third.heal); if (e.third.rage) foe.fx.rage = [...e.third.rage]; if (e.third.poison) p.fx.poison = Math.min(8, (p.fx.poison || 0) + e.third.poison); }
    tickDown(foe.fx, 'exposed'); tickDown(foe.fx, 'dread'); delete foe.fx.noBlock;
    if (m.expose) foe.fx.exposed = m.expose;
    if (m.then) foe.fx.then = m.then;
    c.last = c.intent;
  }
  // 4. The player's new turn.
  c.turn++; c.phase = 'player'; c.attacks = 0; c.guarded = false;
  p.block = Math.min(p.block, p.hold); p.hold = 0;
  p.energy = p.maxEnergy; p.mana = Math.min(MAX_MANA, p.mana + 1);
  if (p.fx.poison > 0) { hurtHero(s, p.fx.poison * 2, { pierce: true, el: 'poison' }); tickDown(p.fx, 'poison'); if (p.hp <= 0) return die(s); }
  if (p.regen) heal(s, p.regen);
  // Very long fights tire everyone out, so nothing can go on for ever.
  if (c.turn > 20) hurtHero(s, (c.turn - 20) * 2, { pierce: true });
  if (p.hp <= 0) return die(s);
  drawCards(s, handSize(s));
  c.intent = chooseMove(s);
  return s;
}
function die(s) { s.combat.phase = 'lost'; ev(s, 'death'); return s; }

function afterKill(s) {
  const c = s.combat, e = ENEMIES[c.foe.id], p = s.player, gold = rand(...e.gold);
  p.gold += gold; p.xp += e.xp; c.gold += gold; c.xp += e.xp; s.run.kills++;
  if (s.pact === 'hunger') heal(s, 3);
  if (e.shards) { const n = Math.min(e.shards, p.hp - 1); if (n > 0) { p.hp -= n; ev(s, 'hit', { who: 'hero', n }); } }
  while (p.level < 10 && p.xp >= XP[p.level]) { p.level++; s.levelUps++; }
  if (c.queue.length) {
    c.foe = makeFoe(s, c.queue.shift()); c.phase = 'player'; c.turn = 1; c.attacks = 0; c.guarded = false; c.last = null;
    p.draw = shuffle([...p.draw, ...p.hand, ...p.discard]); p.hand = []; p.discard = []; p.energy = p.maxEnergy;
    c.intent = chooseMove(s); drawCards(s, handSize(s)); ev(s, 'enter');
    return s;
  }
  const boss = c.kind === 'boss', elite = c.kind === 'elite';
  s.map.rooms = s.map.rooms.map(r => (r.id === s.map.at ? { ...r, cleared: true } : r));
  Object.assign(p, { hand: [], draw: [], discard: [], block: 0, hold: 0, fx: {} });
  if (boss && s.floor === LAST_FLOOR) { s.combat = null; s.screen = 'victory'; ev(s, 'victory'); return s; }
  const potion = elite || rng() < 0.22 ? addPotion(s, randomPotion()) : null;
  const special = shuffle(SPECIALS).slice(0, 2), spell = pick(SPELLS);
  s.room = { gold: c.gold, xp: c.xp, potion, cards: [...(c.prize ? [c.prize] : []), ...special, spell].slice(0, 3).map(id => mk(id, boss || (elite && rng() < 0.5))) };
  s.next = []; s.screen = 'reward';
  for (let i = 0; i < s.levelUps; i++) s.next.push('levelup');
  if (questAt(s, boss ? 'win-boss' : 'win')) s.next.push('quest');
  if (boss) s.next.push('floorclear');
  s.combat = null; ev(s, 'win');
  return s;
}

// ── Actions ──────────────────────────────────────────────
const ACT = {
  NEW: s => Object.assign(newState(), { screen: 'intro', seq: s.seq }),
  TITLE: s => Object.assign(newState(), { seq: s.seq }),
  SCREEN: (s, a) => { s.screen = a.screen; return s; },
  CLASS: (s, a) => { const p = s.player; p.weapon = a.id; p.hp = p.maxHp = CLASSES[a.id].hp; p.deck = CLASSES[a.id].deck.map(id => mk(id)); s.screen = 'pact'; return s; },
  PACT: (s, a) => {
    s.pact = a.id && PACTS[a.id] ? a.id : null; const p = s.player;
    if (s.pact === 'void') { p.maxHp += 15; p.hp += 15; p.gold = 0; }
    if (s.pact === 'elements') { const el = pick(Object.keys(ELEMENTS)); shuffle(p.deck.filter(canBless)).slice(0, 4).forEach(c => { p.deck[p.deck.indexOf(c)] = { ...c, bless: [el] }; }); }
    s.quest = pick(Object.keys(QUESTS)); s.stage = 0; s.map = makeMap(forced(s)); s.screen = 'map'; ev(s, 'start'); return s;
  },
  ENTER: (s, a) => {
    if (s.screen !== 'map') return s;
    const way = route(s.map, a.id); if (!way) return s;
    const r = s.map.rooms[a.id], safe = !['combat', 'elite', 'boss'].includes(r.type);
    s.map = { ...s.map, at: a.id, seen: [...new Set([...s.map.seen, ...neighbours(s.map, a.id)])], rooms: s.map.rooms.map(x => (x.id === a.id && safe ? { ...x, cleared: true } : x)) };
    ev(s, 'step');
    if (r.cleared) return s;
    s.next = [];
    if (safe) {
      ev(s, 'door');
      if (questAt(s, r.type)) { s.next.push('quest'); if (r.type !== 'mystery') s.next.push(r.type); } else s.next.push(r.type);
      return go(s);
    }
    if (r.type === 'boss') { if (questAt(s, 'boss')) s.next.push('quest'); s.next.push('boss'); return go(s); }
    const f = FLOORS[s.floor];
    if (r.type === 'elite') return startCombat(s, [f.elite], 'elite');
    const n = weighted(s.floor === 1 ? [[75, 1], [25, 2]] : [[62, 1], [30, 2], [8, 3]]);
    return startCombat(s, Array.from({ length: n }, () => pick(f.foes)), 'combat');
  },
  PLAY: (s, a) => (s.combat?.phase === 'player' ? playCard(s, a.uid) : s),
  POTION: (s, a) => (!s.combat || s.combat.phase === 'player' ? usePotion(s, a.i) : s),
  END_TURN: s => {
    const c = s.combat; if (c?.phase !== 'player') return s;
    s.player.discard.push(...s.player.hand); s.player.hand = []; c.phase = 'enemy'; return s;
  },
  FOE_ACT: s => (s.combat?.phase === 'enemy' ? foeTurn(s) : s),
  RESOLVE: s => {
    if (s.combat?.phase === 'dying') return afterKill(s);
    if (s.combat?.phase === 'lost') { s.run.floor = s.floor; s.run.foe = s.combat.foe.id; s.combat = null; s.screen = 'gameover'; }
    return s;
  },
  TAKE_CARD: (s, a) => { const c = s.room?.cards?.find(k => k.uid === a.uid); if (c) { s.player.deck.push(c); ev(s, 'gain'); } return go(s); },
  STAT: (s, a) => {
    if (s.screen !== 'levelup' || !s.room.stats.includes(a.id)) return s;
    s.player.stats[a.id]++; if (a.id === 'end') { s.player.maxHp += 8; s.player.hp += 8; } return go(s);
  },
  CONTINUE: s => go(s),
  QUEST: s => {
    if (s.screen !== 'quest') return s;
    const q = QUESTS[s.room.quest][s.room.stage], got = applyFx(s, q.fx); s.stage++;
    if (got.card) { s.room = { gained: got.card }; s.screen = 'gained'; return s; }
    return go(s);
  },
  FORGE: (s, a) => { const p = s.player, i = p.deck.findIndex(c => c.uid === a.uid); if (s.screen !== 'forge' || i < 0 || !canForge(p.deck[i])) return s; p.deck[i] = { ...p.deck[i], up: true }; ev(s, 'forge'); return go(s); },
  REST: s => { if (s.screen !== 'rest') return s; heal(s, Math.ceil(s.player.maxHp * 0.35)); return go(s); },
  REMOVE: (s, a) => {
    if (s.player.deck.length <= 6) return s;
    if (s.screen === 'merchant') { if (s.room.removed || s.player.gold < s.room.remove) return s; s.player.gold -= s.room.remove; s.room = { ...s.room, removed: true }; ev(s, 'gold'); }
    else if (s.screen !== 'rest') return s;
    s.player.deck = s.player.deck.filter(c => c.uid !== a.uid); return s.screen === 'rest' ? go(s) : s;
  },
  BUY: (s, a) => {
    const it = s.room?.items?.[a.i], p = s.player;
    if (!it || it.sold || p.gold < it.price || (it.potion && p.potions.length >= BELT)) return s;
    p.gold -= it.price; if (it.card) p.deck.push(it.card); else p.potions.push(it.potion);
    s.room = { ...s.room, items: s.room.items.map((x, i) => (i === a.i ? { ...x, sold: true } : x)) }; ev(s, 'gold'); return s;
  },
  BLESS: (s, a) => {
    const p = s.player, i = p.deck.findIndex(c => c.uid === a.uid), el = s.room?.element;
    if (s.screen !== 'shrine' || i < 0 || !canBless(p.deck[i]) || p.deck[i].bless.includes(el)) return s;
    p.deck[i] = { ...p.deck[i], bless: [...p.deck[i].bless, el] }; ev(s, 'element', { el });
    s.room = { ...s.room, left: s.room.left - 1, blessed: [...s.room.blessed, a.uid] };
    if (!s.room.left) { delete s.flags.shrine; return go(s); }
    return s;
  },
  OPTION: (s, a) => {
    if (s.screen !== 'mystery' || s.room.result) return s;
    const o = MYSTERIES[s.room.event].options[a.i]; if (!o || (o.cost && s.player.gold < o.cost)) return s;
    if (o.fight) return startCombat(s, [o.fight], 'mystery', o.prize);
    if (o.cost) s.player.gold -= o.cost;
    const fx = o.roll ? weighted(o.roll) : o.fx;
    if (!Object.keys(fx).length) return go(s);
    s.room = { ...s.room, result: { fx, ...applyFx(s, fx) } }; return s;
  },
  DESCEND: s => {
    if (s.screen !== 'floorclear') return s;
    s.floor++; s.run.floor = s.floor; const p = s.player;
    p.maxHp += 6; p.hp += 6; heal(s, Math.ceil(p.maxHp * 0.35));
    questAt(s, 'floor'); s.map = makeMap(forced(s)); s.next = [];
    if (questAt(s, 'floor')) s.next.push('quest');
    ev(s, 'floor', { floor: s.floor }); return go(s);
  },
  LOAD: (s, a) => ({ ...a.state, events: [], seq: s.seq + 1 }),
  // Test shortcuts, for the test menu and test/rules.mjs. The player's build leaves them out.
  ...((typeof __DEV__ === 'undefined' || __DEV__) && {
  DEV_FIGHT: (s, a) => { s.floor = a.floor; s.map ??= makeMap(); return startCombat(s, [a.id], a.kind || 'combat'); },
  DEV_SCREEN: (s, a) => { s.floor = a.floor || s.floor; s.map ??= makeMap(); s.next = [a.screen]; return go(s); },
  DEV_SET: (s, a) => { Object.assign(s.player, a.player); return s; },
  }),
};
export const reduce = (state, action) => { const f = ACT[action.type]; return f ? f(clone(state), action) : state; };

// ── Saves from the 1.x game ──────────────────────────────
/** Turns an old save into a run at the start of the same floor, keeping class, deck, gold, health, stats and pact. */
export function migrate(old) {
  try {
    if (old?.v === 2) return old;
    const o = old.player, w = o?.weapon?.id; if (!CLASSES[w]) return null;
    const s = newState(), p = s.player;
    s.floor = Math.min(LAST_FLOOR, Math.max(1, old.floor || 1)); s.run.floor = s.floor;
    p.weapon = w; p.maxHp = Math.max(o.maxHp || 50, 50) + (s.floor - 1) * 6; p.hp = Math.min(p.maxHp, Math.max(20, o.hp || 50));
    p.gold = o.gold || 0; p.xp = o.xp || 0; p.maxEnergy = Math.min(MAX_ENERGY, Math.max(4, o.maxEnergy || 4));
    for (const k in p.stats) p.stats[k] = o.stats?.[k] || 0;
    while (p.level < 10 && p.xp >= XP[p.level]) p.level++;
    for (const c of o.deck || []) { if (POTIONS[c.id]) { if (p.potions.length < BELT) p.potions.push(c.id); } else if (CARDS[c.id] && c.id !== 'curse') p.deck.push({ ...mk(c.id, !!c.upgraded), bless: (c.blessings || []).filter(b => ELEMENTS[b] && canBless(c)) }); }
    if (p.deck.length < 6) p.deck = CLASSES[w].deck.map(id => mk(id));
    s.pact = PACTS[old.pact] ? old.pact : null; s.quest = QUESTS[old.quest] ? old.quest : pick(Object.keys(QUESTS));
    s.stage = Math.max(0, QUESTS[s.quest].findIndex(q => q.floor >= s.floor)); s.map = makeMap(forced(s)); s.screen = 'map';
    return s;
  } catch { return null; }
}
