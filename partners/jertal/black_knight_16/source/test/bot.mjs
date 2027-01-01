// A simple player used to measure balance: it tries every card, keeps the best-looking one, repeats.
import { reduce, newState, route, card, isAttack, canForge, canBless, foeHit, moveOf, blockedBy } from '../src/engine.js';
import { MYSTERIES } from '../src/story.js';
import { POTIONS, ENEMIES } from '../src/data.js';
export function value(s) {
  const c = s.combat, p = s.player; if (!c || c.phase === 'dying') return 1e5 + p.hp * 3; if (c.phase === 'lost') return -1e6;
  const m = moveOf(c), f = c.foe, inc = f.fx.stunned ? 0 : foeHit(s, m) * (m.hits || 1), through = m.pierce ? inc : Math.max(0, inc - Math.max(0, p.block - (m.strip || 0)));
  const extra = (f.fx.boneShield ? 9 : 0) + (ENEMIES[f.id].undying && !f.fx.undying ? 70 : 0);
  return -extra - f.hp - f.block * 0.5 - through * 1.5 * (2 - p.hp / p.maxHp) - (through >= p.hp ? 400 : 0) + p.hp * 1.1 + p.mana * 0.8
    + (f.el.poison || 0) * 3.5 + (f.el.hellfire || 0) * 4 + Math.min(10, f.el.shadow || 0) * 1.5 + (p.fx.atkBuff ? p.fx.atkBuff[0] * p.fx.atkBuff[1] * 1.2 : 0)
    + (p.fx.nextAtk || 0) * 0.8 + (f.fx.marked ? 5 : 0) + (f.fx.dread || 0) * 3 + (f.fx.exposed || 0) * 4 + p.hold * 0.2;
}
export function turn(s) {   // one decision in a fight
  const c = s.combat;
  if (c.phase === 'enemy') return reduce(s, { type: 'FOE_ACT' });
  if (c.phase !== 'player') return reduce(s, { type: 'RESOLVE' });
  // Look through whole turns (a small beam search), then play the first card of the best one found.
  let best = null, bv = value(s) + 0.2, beam = [{ s, first: null }];
  for (let depth = 0; depth < 7 && beam.length; depth++) {
    const nextBeam = [], seen = new Set();
    for (const b of beam) {
      const tried = new Set();
      for (const k of b.s.player.hand) {
        const key = k.id + k.up + k.bless; if (tried.has(key) || blockedBy(b.s, k)) continue; tried.add(key);
        const n = reduce(b.s, { type: 'PLAY', uid: k.uid }), v = value(n), first = b.first || n;
        if (v > bv) { bv = v; best = first; }
        if (n.combat.phase !== 'player') continue;
        const sig = n.combat.foe.hp + '|' + n.player.block + '|' + n.player.energy + '|' + n.player.mana + '|' + n.player.hand.length + '|' + n.combat.guarded; if (seen.has(sig)) continue; seen.add(sig);
        nextBeam.push({ s: n, first, v: v + n.player.energy * 5 });
      }
    }
    beam = nextBeam.sort((x, y) => y.v - x.v).slice(0, 5);
  }
  if (best) return best;
  if (c.kind !== 'combat' || s.player.hp < s.player.maxHp * 0.45) for (let i = 0; i < s.player.potions.length; i++) { const n = reduce(s, { type: 'POTION', i }), v = value(n); if (v > bv + 6) { bv = v; best = n; } }
  return best || reduce(s, { type: 'END_TURN' });
}
const WANT = { twin_strike: 5, momentum_c: 5, riposte: 5, iron_blow: 6, void_pierce: 5, lifedrain: 5, execute: 5, rending_strike: 5, mana_siphon: 4, skull_crusher: 4, ember_curse: 6, shadow_step: 7, poison_strike: 7, mana_harvest: 4, dread_curse: 5, hellfire_brand: 5, voidward: 5, manarend: 5, ethereal_binding: 5 };
export function step(s, log) {   // one decision anywhere
  const p = s.player, act = (type, o) => reduce(s, { type, ...o });
  switch (s.screen) {
    case 'combat': return turn(s);
    case 'reward': case 'treasure': { const k = [...s.room.cards].sort((a, b) => WANT[b.id] - WANT[a.id])[0]; if (p.deck.length < 27) { log?.(k.id); return act('TAKE_CARD', { uid: k.uid }); } return act('CONTINUE'); }
    case 'levelup': return act('STAT', { id: ['str', 'ins', 'shd', 'end', 'gri', 'vow'].find(k => s.room.stats.includes(k)) });
    case 'quest': return act('QUEST');
    case 'gained': return act('CONTINUE');
    case 'floorclear': return act('DESCEND');
    case 'rest': return p.hp < p.maxHp * 0.75 ? act('REST') : act('REMOVE', { uid: (p.deck.find(c => ['light_blk', 'light_atk'].includes(c.id) && !c.up) || p.deck[0]).uid });
    case 'forge': { const k = p.deck.filter(canForge).sort((a, b) => (card(b).cost - card(a).cost) || (isAttack(card(b)) - isAttack(card(a))))[0]; return k ? act('FORGE', { uid: k.uid }) : act('CONTINUE'); }
    case 'merchant': { const i = s.room.items.findIndex(x => !x.sold && x.price <= p.gold && (x.card ? WANT[x.card.id] >= 5 : p.potions.length < 3)); return i >= 0 ? act('BUY', { i }) : act('CONTINUE'); }
    case 'shrine': { const k = p.deck.filter(c => canBless(c) && !c.bless.includes(s.room.element)).sort((a, b) => card(a).cost / card(a).hits - card(b).cost / card(b).hits)[0]; return k ? act('BLESS', { uid: k.uid }) : act('CONTINUE'); }
    case 'mystery': { if (s.room.result) return act('CONTINUE'); const o = MYSTERIES[s.room.event].options; let i = o.findIndex(x => (!x.fight || p.hp > p.maxHp * 0.8) && !(x.cost > p.gold)); return act('OPTION', { i }); }
    case 'map': {
      const low = p.hp < p.maxHp * 0.55, pr = r => ({ boss: 99, rest: low ? 0 : 50, elite: low ? 60 : 30, combat: low ? 20 : 10 }[r.type] ?? 5);
      const i = p.potions.findIndex(x => POTIONS[x].heal >= 15); if (low && i >= 0) return act('POTION', { i });
      const r = s.map.rooms.filter(x => !x.cleared && route(s.map, x.id)).sort((a, b) => pr(a) - pr(b))[0]; return act('ENTER', { id: r.id });
    }
  }
  throw new Error('bot is stuck on ' + s.screen);
}
export const begin = (cls, pact) => reduce(reduce(reduce(newState(), { type: 'NEW' }), { type: 'CLASS', id: cls }), { type: 'PACT', id: pact });
