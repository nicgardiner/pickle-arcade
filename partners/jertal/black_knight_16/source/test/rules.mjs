// Rule checks: one per mechanic that 1.x got wrong, plus random full runs watched for broken states.
import assert from 'node:assert/strict';
import { reduce, newState, mk, card, hitDamage, foeHit, moveOf, setRng, route, makeMap, migrate, neighbours, energyCost } from '../src/engine.js';
import { CARDS, CLASSES, ENEMIES, PACTS, POTIONS, STATS, FLOORS } from '../src/data.js';
import { QUESTS, MYSTERIES } from '../src/story.js';
import { cardText, moveText, potionText, fxText, tipsFor } from '../src/text.js';
import { setLang } from '../src/lang.js';
import { begin, step } from './bot.mjs';
let n = 0; const test = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL ' + name + '\n', e.message); process.exitCode = 1; } finally { setRng(); } };
/** A fight with a chosen hand and enemy move. */
const fight = (cls, foe, hand, o = {}) => {
  let s = reduce(begin(cls, o.pact || null), { type: 'DEV_FIGHT', id: foe, floor: o.floor || 1, kind: o.kind });
  s = structuredClone(s); s.player.hand = hand.map(h => (typeof h === 'string' ? mk(h) : h)); Object.assign(s.player, { block: 0, mana: 10, energy: 6 }, o.player); delete s.combat.foe.fx.boneShield; Object.assign(s.combat.foe, o.foeState);
  if (o.intent) s.combat.intent = o.intent; Object.assign(s.combat, o.combat); return s;
};
const play = (s, i = 0) => reduce(s, { type: 'PLAY', uid: s.player.hand[i].uid });
const endTurn = s => reduce(reduce(s, { type: 'END_TURN' }), { type: 'FOE_ACT' });
const lost = (a, b) => a.combat.foe.hp - b.combat.foe.hp;

test('draw cards add to the hand instead of replacing it', () => { const s = play(fight('sword', 'giant_rat', ['mana_harvest', 'light_atk', 'light_blk'])); assert.equal(s.player.hand.length, 4); });
test('cards are never lost or duplicated between enemies', () => { let s = fight('sword', 'giant_rat', ['light_atk']); s.player.draw = s.player.deck.slice(1); s.player.hand = [s.player.deck[0]]; s.combat.queue = ['giant_rat']; s.combat.foe.hp = 1; s = reduce(play(s), { type: 'RESOLVE' }); const all = [...s.player.hand, ...s.player.draw, ...s.player.discard].map(c => c.uid); assert.equal(new Set(all).size, s.player.deck.length); assert.equal(all.length, s.player.deck.length); });
test('multi-hit moves hit every time', () => { const s = fight('sword', 'giant_rat', [], { intent: 'scratch' }), e = endTurn(s); assert.equal(s.player.hp - e.player.hp, 2 * foeHit(s, ENEMIES.giant_rat.moves.scratch)); });
test('War Cry only opens the fight', () => { let s = fight('sword', 'hobgoblin_warchief', [], { floor: 2, player: { hp: 900, maxHp: 900 } }); assert.equal(s.combat.intent, 'war_cry'); for (let i = 0; i < 8; i++) { s = endTurn(s); assert.notEqual(s.combat.intent, 'war_cry'); } });
test('War Cry raises the next three attacks', () => { let s = fight('sword', 'hobgoblin_warchief', [], { floor: 2 }); s = endTurn(s); assert.deepEqual(s.combat.foe.fx.rage, [5, 3]); });
test('Exposed adds damage and Scorched hurts you', () => { let s = fight('greatsword', 'zombie_crawler', ['rending_strike', 'light_atk']); s = play(s); assert.equal(hitDamage(s, card(mk('light_atk'))), 11); const a = foeHit(s, ENEMIES.zombie_crawler.moves.claw_drag); s.player.fx.scorch = 2; assert.equal(foeHit(s, ENEMIES.zombie_crawler.moves.claw_drag), a + 3); });
test('Weakened lowers your attacks and wears off', () => { let s = fight('greatsword', 'giant_rat', [], { player: { hp: 500, maxHp: 500 } }); s.player.fx.weak = 2; assert.equal(hitDamage(s, card(mk('med_atk'))), 12); s = endTurn(endTurn(s)); assert.equal(s.player.fx.weak, undefined); });
test('Skull Crusher stops the next block', () => { const s = endTurn(play(fight('sword', 'skeleton_sentry', ['skull_crusher'], { intent: 'raise_guard', foeState: { block: 30, hp: 200, maxHp: 200 } }))); assert.equal(s.combat.foe.block, 0); });
test('your Poison ticks once a turn, 2 per stack', () => { const s = fight('sword', 'zombie_crawler', [], { intent: 'shamble' }); s.player.fx.poison = 3; const e = endTurn(s); assert.equal(s.player.hp - e.player.hp, 6); assert.equal(e.player.fx.poison, 2); });
test('regeneration heals once', () => { const s = fight('sword', 'zombie_crawler', [], { intent: 'shamble', foeState: { hp: 20 } }); assert.equal(endTurn(s).combat.foe.hp, 23); });
test('block is stripped before the hit', () => { const s = fight('sword', 'hellbound', [], { floor: 6, intent: 'chain_strike', player: { hp: 200, maxHp: 200, block: 8 } }); assert.equal(200 - endTurn(s).player.hp, foeHit(s)); });
test('Fungal Dominion heals, Demonic Howl poisons', () => { let s = fight('sword', 'floor4_boss', [], { floor: 4, intent: 'fungal_dominion', foeState: { hp: 100 } }); assert.equal(endTurn(s).combat.foe.hp, 115); s = fight('sword', 'hellbound', [], { floor: 6, intent: 'demonic_howl', player: { hp: 200, maxHp: 200 } }); assert.ok(endTurn(s).player.fx.poison > 0); });
test('Hollow King grows stronger at 30% HP', () => { const s = fight('sword', 'floor6_boss', [], { floor: 6, kind: 'boss' }), a = foeHit(s, ENEMIES.floor6_boss.moves.void_smash); s.combat.foe.fx.phase = 3; assert.equal(foeHit(s, ENEMIES.floor6_boss.moves.void_smash), a + 8); });
test('Cataclysm lands on every 5th turn', () => { let s = fight('sword', 'floor3_boss', [], { floor: 3, player: { hp: 9000, maxHp: 9000 } }); for (let i = 1; i < 10; i++) { s = endTurn(s); assert.equal(s.combat.intent === 'cataclysm', s.combat.turn % 5 === 0); } });
test('Backstab always follows Vanish', () => { const s = endTurn(fight('sword', 'goblin_assassin', [], { floor: 2, intent: 'vanish' })); assert.equal(s.combat.intent, 'backstab'); });
test('Undying revives once', () => { let s = fight('sword', 'floor4_boss', ['light_atk', 'light_atk'], { floor: 4, foeState: { hp: 1 } }); s = play(s); assert.ok(s.combat.foe.hp > 1); s.combat.foe.hp = 1; s = play(s); assert.equal(s.combat.phase, 'dying'); });
test('Bone Shield eats exactly one hit', () => { let s = fight('sword', 'bonewitch', ['light_atk', 'light_atk']); s.combat.foe.fx.boneShield = true; const a = play(s); assert.equal(lost(s, a), 0); assert.equal(lost(a, play(a)), 7); });
test('Hellfire bursts on the 4th stack', () => { const s = fight('staff', 'tomb_guardian', ['ember_curse']); s.combat.foe.el.hellfire = 3; const e = play(s); assert.equal(lost(s, e), 32); assert.equal(e.combat.foe.el.hellfire, 0); });
test('Shadow is capped at 40%', () => { const s = fight('sword', 'floor6_boss', [], { floor: 6 }); const a = foeHit(s, { dmg: 100 }); s.combat.foe.el.shadow = 50; assert.equal(foeHit(s, { dmg: 100 }), Math.round(a * 0.6)); });
test('class abilities', () => {
  let s = fight('sword', 'tomb_guardian', ['light_blk', 'light_atk']); assert.equal(lost(s, play(play(s))), 15);
  s = fight('bow', 'tomb_guardian', ['light_atk', 'light_atk']); const a = play(s); assert.equal(lost(s, a), 10); assert.equal(lost(a, play(a)), 7);
  s = play(play(fight('gauntlets', 'tomb_guardian', ['light_atk', 'light_atk', 'heavy_atk', 'heavy_atk']))); assert.equal(energyCost(s, s.player.hand[0]), 0); s = play(s); assert.equal(energyCost(s, s.player.hand[0]), 3);
  s = fight('greatsword', 'tomb_guardian', ['heavy_atk'], { foeState: { block: 50 } }); const g = play(s); assert.equal(lost(s, g), 27); assert.equal(g.player.energy, 4); assert.equal(g.player.block, 4);
  s = fight('staff', 'tomb_guardian', ['light_atk', 'ember_curse'], { player: { mana: 1, hp: 20 } }); s = play(s); assert.equal(s.player.mana, 2); assert.equal(play(s).player.hp, 21);
});
test('Smoke Bomb block lasts through the next turn', () => { let s = fight('sword', 'zombie_crawler', [], { intent: 'shamble' }); s.player.potions = ['smoke_bomb']; s = reduce(s, { type: 'POTION', i: 0 }); assert.equal(s.player.potions.length, 0); assert.equal(endTurn(s).player.block, 22); });
test('levels go up once per threshold and never skip the card reward', () => { let s = fight('sword', 'giant_rat', ['light_atk'], { foeState: { hp: 1 } }); s.player.xp = 85; s = reduce(play(s), { type: 'RESOLVE' }); assert.equal(s.screen, 'reward'); assert.equal(s.player.level, 2); s = reduce(s, { type: 'TAKE_CARD', uid: s.room.cards[0].uid }); assert.equal(s.player.deck.length, 18); assert.equal(s.screen, 'levelup'); s = reduce(s, { type: 'STAT', id: s.room.stats[0] }); assert.notEqual(s.screen, 'levelup'); });
test('taking a card twice does nothing', () => { let s = fight('sword', 'giant_rat', ['light_atk'], { foeState: { hp: 1 } }); s = reduce(play(s), { type: 'RESOLVE' }); const id = s.room.cards[0].uid, a = reduce(s, { type: 'TAKE_CARD', uid: id }); assert.equal(a.player.deck.length, 18); });
test('shops sell each thing once', () => { let s = reduce(begin('sword', null), { type: 'DEV_SCREEN', screen: 'merchant' }); s = structuredClone(s); s.player.gold = 999; const d = s.player.deck.length; s = reduce(reduce(s, { type: 'BUY', i: 0 }), { type: 'BUY', i: 0 }); assert.equal(s.player.deck.length, d + 1); s = reduce(s, { type: 'REMOVE', uid: s.player.deck[0].uid }); assert.equal(s.player.deck.length, d); assert.equal(s.screen, 'merchant'); });
test('mystery text always matches what happened', () => { for (const [id, m] of Object.entries(MYSTERIES)) m.options.forEach((o, i) => { if (o.fight) return; for (let k = 0; k < 20; k++) { let s = structuredClone(reduce(begin('sword', null), { type: 'DEV_SCREEN', screen: 'mystery' })); s.room = { event: id, result: null }; s.player.gold = 100; s.player.hp = 30; const e = reduce(s, { type: 'OPTION', i }), fx = e.room?.result?.fx || {}; assert.equal(e.player.gold - 100 + (o.cost || 0), fx.gold || (e.room?.result?.potion === 'gold' ? 10 : 0)); if (fx.hp) assert.equal(e.player.hp, 30 + fx.hp); } }); });
test('every map can be finished and holds what quests need', () => { for (let i = 0; i < 400; i++) { const need = ['mystery', 'rest', 'merchant', 'shrine', undefined][i % 5], m = makeMap(need); assert.equal(m.rooms.filter(r => r.type === 'boss').length, 1); assert.equal(m.rooms.filter(r => r.type === 'elite').length, 2); if (need) assert.ok(m.rooms.some(r => r.type === need)); assert.ok(neighbours(m, 0).every(x => m.rooms[x].type !== 'elite')); const seen = new Set([0]), q = [0]; while (q.length) for (const x of neighbours(m, q.pop())) if (!seen.has(x)) { seen.add(x); q.push(x); } assert.equal(seen.size, m.rooms.length); } });
test('old saves become a run on the same floor', () => { const old = { screen: 'questEvent', floor: 4, pact: 'scales', quest: 'the_archivist', questEvent: { title: 'x' }, player: { hp: 33, maxHp: 60, gold: 70, xp: 800, maxEnergy: 5, stats: { str: 2 }, weapon: { id: 'bow' }, deck: [...Array(8)].map(() => ({ id: 'light_atk', upgraded: true, blessings: ['poison'] })).concat({ id: 'poison_flask' }, { id: 'hollow_pact' }) } }; const s = migrate(old); assert.equal(s.floor, 4); assert.equal(s.player.deck.length, 8); assert.ok(s.player.deck[0].up); assert.deepEqual(s.player.potions, ['poison_flask']); assert.equal(s.player.stats.str, 2); assert.equal(s.quest, 'the_archivist'); assert.equal(migrate({}), null); assert.equal(migrate(null), null); });
test('every text exists in both languages', () => {
  const pair = (p, w) => { assert.ok(Array.isArray(p) && p.length === 2 && p[0] && p[1], w); };
  for (const [k, c] of Object.entries(CARDS)) pair(c.name, k); for (const [k, c] of Object.entries(POTIONS)) pair(c.name, k); for (const c of Object.values(CLASSES)) [c.title, c.weapon, c.ability].forEach(p => pair(p, 'class'));
  for (const [k, e] of Object.entries(ENEMIES)) { pair(e.name, k); if (e.trait) pair(e.trait, k); for (const m of Object.values(e.moves)) pair(m.name, k); } for (const o of [PACTS, STATS]) for (const x of Object.values(o)) { pair(x.name, 'x'); pair(x.desc, 'x'); }
  for (const q of Object.values(QUESTS)) for (const st of q) { pair(st.title, 'q'); st.lines.forEach(l => pair(l, st.title[0])); if (st.note) pair(st.note, 'n'); } for (const m of Object.values(MYSTERIES)) { pair(m.title, 'm'); pair(m.desc, 'm'); m.options.forEach(o => pair(o.text, 'o')); } FLOORS.slice(1).forEach(f => pair(f.name, 'f'));
  for (const l of ['en', 'pt']) { setLang(l); for (const id in CARDS) for (const up of [false, true]) { if (up && !CARDS[id].up) continue; const t = cardText(mk(id, up)).join(' '); assert.ok(t && !/undefined|NaN|object/.test(t), id + ': ' + t); assert.ok(!/undefined/.test(tipsFor(mk(id, up)).flat().join())); } for (const id in POTIONS) assert.ok(!/undefined|NaN/.test(potionText(id))); for (const e of Object.values(ENEMIES)) for (const m of Object.values(e.moves)) assert.ok(!/undefined|NaN/.test(moveText(m).join())); for (const m of Object.values(MYSTERIES)) for (const o of m.options) for (const fx of [o.fx, ...(o.roll || []).map(r => r[1])]) if (fx) assert.ok(!/undefined|NaN/.test(fxText(fx).flat().join())); } setLang('en');
});
test('random full runs never reach a broken state', () => {
  const ends = { victory: 0, gameover: 0 };
  for (let r = 0; r < 60; r++) {
    let s = begin(Object.keys(CLASSES)[r % 5], [...Object.keys(PACTS), null][r % 7]), g = 0;
    if (r % 2) { s = structuredClone(s); s.player.maxHp = s.player.hp = 400; }                       // sturdy runs reach every floor
    while (!['gameover', 'victory'].includes(s.screen)) {
      s = step(s); assert.ok(++g < 20000, 'endless'); const p = s.player;
      if (g % 5 === 0) s = JSON.parse(JSON.stringify(s));                                             // must survive saving at any moment
      for (const k of ['hp', 'maxHp', 'energy', 'mana', 'gold', 'block', 'hold', 'xp']) assert.ok(Number.isInteger(p[k]) && p[k] >= 0, k + '=' + p[k] + ' on ' + s.screen);
      assert.ok(p.hp <= p.maxHp && p.potions.length <= 3 && p.hand.length <= 10); if (s.combat) { assert.ok(Number.isInteger(s.combat.foe.hp) && Number.isInteger(s.combat.foe.block)); assert.ok(moveOf(s.combat)); }
    }
    ends[s.screen]++;
  }
  assert.ok(ends.victory > 5 && ends.gameover > 5, JSON.stringify(ends));
});
console.log(n + ' rule checks passed');
