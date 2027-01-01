// Turns card, move and effect data into short sentences, in either language. *stars* mark bold numbers.
import { T, L } from './lang.js';
import { CARDS, POTIONS, ELEMENTS, STATS } from './data.js';
import { card, cardBlock, hitDamage, isAttack, energyCost } from './engine.js';

const turns = n => T(n === 1 ? '1 turn' : `${n} turns`, n === 1 ? '1 turno' : `${n} turnos`);
/** Lines of rules text. With s (a fight in progress) the numbers include every current bonus. */
export function cardText(c, s) {
  const d = card(c), live = s?.combat?.foe, out = [];
  if (d.type === 'curse') return [T(`Lose *${d.curse}* HP when drawn.`, `Perca *${d.curse}* de Vida ao comprar.`)];
  const dmg = d.dmg && (live ? hitDamage(s, d) : d.dmg), block = d.block && (live ? cardBlock(s, d) : d.block);
  if (d.needsGuard) out.push(T('Guard first.', 'Defenda-se antes.'));
  if (d.hpCost) out.push(T(`Lose *${d.hpCost}* HP.`, `Perca *${d.hpCost}* de Vida.`));
  if (d.dmg) out.push(T(`Deal *${dmg}*${d.hits > 1 ? ` ×*${d.hits}*` : ''}${d.pierce ? ', ignoring block' : ''}.`, `Cause *${dmg}*${d.hits > 1 ? ` ×*${d.hits}*` : ''}${d.pierce ? ', ignorando bloqueio' : ''}.`));
  if (d.execute) out.push(T(`*${d.execute}* if below 30% HP.`, `*${d.execute}* se abaixo de 30% de Vida.`));
  if (d.combo) out.push(T(`*+${d.combo}* per attack played this turn.`, `*+${d.combo}* por ataque jogado no turno.`));
  if (d.block) out.push(T(`Gain *${block}* block${d.hold ? ' for 2 turns' : ''}.`, `Ganhe *${block}* de bloqueio${d.hold ? ' por 2 turnos' : ''}.`));
  if (d.heal) out.push(T(`Heal *${d.heal}*.`, `Cure *${d.heal}*.`));
  if (d.mana) out.push(T(`Gain *${d.mana}* Mana.`, `Ganhe *${d.mana}* de Mana.`));
  if (d.refill) out.push(T('Refill your Energy.', 'Recupere toda a Energia.'));
  if (d.draw) out.push(T(`Draw *${d.draw}*.`, `Compre *${d.draw}*.`));
  if (d.mark) out.push(T('Mark the enemy.', 'Marque o inimigo.'));
  if (d.expose) out.push(T(`Expose for ${turns(d.expose)}.`, `Exponha por ${turns(d.expose)}.`));
  if (d.shatter) out.push(T('Break all block. It can’t block next turn.', 'Quebre todo o bloqueio. Ele não bloqueia no próximo turno.'));
  if (d.dread) out.push(T(`Enemy deals *25%* less for ${turns(d.dread)}.`, `Inimigo causa *25%* a menos por ${turns(d.dread)}.`));
  if (d.atkBuff) out.push(T(`Attacks deal *+${d.atkBuff[0]}* for ${turns(d.atkBuff[1])}.`, `Ataques causam *+${d.atkBuff[0]}* por ${turns(d.atkBuff[1])}.`));
  if (d.nextAtk) out.push(T(`Next attack *+${d.nextAtk}*.`, `Próximo ataque *+${d.nextAtk}*.`));
  if (d.element) out.push(T(`Apply *${d.element[1]}* ${L(ELEMENTS[d.element[0]].name)}.`, `Aplique *${d.element[1]}* de ${L(ELEMENTS[d.element[0]].name)}.`));
  if (d.exhaust) out.push(T('Once per fight.', 'Uma vez por luta.'));
  return out;
}
export function potionText(id) {
  const d = POTIONS[id], out = [];
  if (d.dmg) out.push(T(`Deal *${d.dmg}*, ignoring block.`, `Cause *${d.dmg}*, ignorando bloqueio.`));
  if (d.cleanse) out.push(T('Cure every ailment.', 'Cure todos os males.'));
  if (d.heal) out.push(T(`Heal *${d.heal}*.`, `Cure *${d.heal}*.`));
  if (d.mana) out.push(T(`Gain *${d.mana}* Mana.`, `Ganhe *${d.mana}* de Mana.`));
  if (d.block) out.push(T(`Gain *${d.block}* block for 2 turns.`, `Ganhe *${d.block}* de bloqueio por 2 turnos.`));
  if (d.stun) out.push(T('Enemy skips its turn.', 'O inimigo perde o turno.'));
  if (d.atkBuff) out.push(T(`Attacks deal *+${d.atkBuff[0]}* for ${turns(d.atkBuff[1])}.`, `Ataques causam *+${d.atkBuff[0]}* por ${turns(d.atkBuff[1])}.`));
  if (d.element) out.push(T(`Apply *${d.element[1]}* ${L(ELEMENTS[d.element[0]].name)}.`, `Aplique *${d.element[1]}* de ${L(ELEMENTS[d.element[0]].name)}.`));
  return out.join(' ');
}
/** Side effects of an enemy move, as short tags (damage and block are drawn as numbers instead). */
export function moveText(m) {
  const out = [];
  if (m.pierce) out.push(T('Ignores block', 'Ignora bloqueio'));
  if (m.strip) out.push(T(`Breaks ${m.strip} block first`, `Quebra ${m.strip} de bloqueio antes`));
  if (m.scorch) out.push(T('Scorches you', 'Chamusca você')); if (m.weak) out.push(T('Weakens you', 'Enfraquece você'));
  if (m.poison) out.push(T(`Poisons you ×${m.poison}`, `Envenena você ×${m.poison}`)); if (m.drain) out.push(T(`Drains ${m.drain} Mana`, `Drena ${m.drain} de Mana`));
  if (m.curse) out.push(T('Adds a Curse', 'Adiciona uma Maldição')); if (m.heal) out.push(T(`Heals ${m.heal}`, `Cura ${m.heal}`));
  if (m.rage) out.push(T('Powers up', 'Fica mais forte')); if (m.then) out.push(T('Backstab next', 'Ataque pelas costas a seguir')); if (m.expose) out.push(T('Leaves itself Exposed', 'Fica Exposto'));
  if (!m.dmg && !m.block && !out.length) out.push(T('Does nothing', 'Não faz nada'));
  return out;
}
/** Quest and mystery effects as [icon, text, good?] chips. */
export function fxText(fx) {
  const out = [], sg = n => (n > 0 ? '+' : '−') + Math.abs(n), add = (i, t, good = true) => out.push([i, t, good]);
  if (fx.gold) add('coin', `${sg(fx.gold)} ${T('gold', 'de ouro')}`, fx.gold > 0); if (fx.hp) add('heart', `${sg(fx.hp)} ${T('HP', 'de Vida')}`, fx.hp > 0);
  if (fx.heal) add('heart', T(`Heal ${fx.heal}`, `Cura ${fx.heal}`)); if (fx.healPct) add('heart', fx.healPct >= 100 ? T('Full heal', 'Cura total') : T(`Heal ${fx.healPct}%`, `Cura ${fx.healPct}%`));
  if (fx.maxHp) add('heart', `${sg(fx.maxHp)} ${T('max HP', 'de Vida máx.')}`, fx.maxHp > 0); if (fx.energy) add('bolt', T('+1 max Energy', '+1 de Energia máx.'));
  if (fx.startMana) add('drop', T(`+${fx.startMana} Mana at the start of fights`, `+${fx.startMana} de Mana no início das lutas`)); if (fx.regen) add('heart', T('Heal 1 each turn', 'Cura 1 por turno'));
  if (fx.stat) add(STATS[fx.stat].icon, '+1 ' + L(STATS[fx.stat].name));
  if (fx.potion) add('potion', fx.potion === 'random' ? T('A random potion', 'Uma poção aleatória') : L(POTIONS[fx.potion].name));
  if (fx.card) add('cards', { copy: T('A copied attack', 'Um ataque copiado'), spell: T('A random spell', 'Um feitiço aleatório'), special: T('A random special attack', 'Um ataque especial aleatório') }[fx.card] || L(CARDS[fx.card].name));
  return out;
}
export const TERMS = {
  mark: ['Mark', 'Marca', 'Your next attack on it deals +50%.', 'Seu próximo ataque nele causa +50%.'],
  exposed: ['Exposed', 'Exposto', 'Takes +4 damage from every hit.', 'Sofre +4 de dano de cada golpe.'],
  dread: ['Dread', 'Pavor', 'Deals 25% less damage.', 'Causa 25% menos dano.'],
  stunned: ['Stunned', 'Atordoado', 'Skips its next turn.', 'Perde o próximo turno.'],
  noBlock: ['Broken', 'Quebrado', 'Can’t block next turn.', 'Não pode bloquear no próximo turno.'],
  boneShield: ['Bone Shield', 'Escudo de Osso', 'The next hit does nothing.', 'O próximo golpe não causa dano.'],
  rage: ['Rage', 'Fúria', 'Its attacks deal more damage.', 'Seus ataques causam mais dano.'],
  scorch: ['Scorched', 'Chamuscado', 'Every hit on you deals +3.', 'Cada golpe em você causa +3.'],
  weak: ['Weakened', 'Enfraquecido', 'Your attacks deal 25% less.', 'Seus ataques causam 25% a menos.'],
  poisoned: ['Poisoned', 'Envenenado', '2 damage per stack each turn. Loses 1 stack a turn.', '2 de dano por acúmulo a cada turno. Perde 1 por turno.'],
  atkBuff: ['Empowered', 'Fortalecido', 'Your attacks deal more damage.', 'Seus ataques causam mais dano.'],
  nextAtk: ['Poised', 'Preparado', 'Your next attack deals more damage.', 'Seu próximo ataque causa mais dano.'],
  hold: ['Lasting block', 'Bloqueio duradouro', 'This block also lasts through the next turn.', 'Este bloqueio dura também o próximo turno.'],
  block: ['Block', 'Bloqueio', 'Absorbs damage, then fades at the start of the next turn.', 'Absorve dano e some no início do próximo turno.'],
  enraged: ['Enraged', 'Enfurecido', 'Its attacks deal more damage.', 'Seus ataques causam mais dano.'],
};
export const term = k => [T(TERMS[k][0], TERMS[k][1]), T(TERMS[k][2], TERMS[k][3])];
export const elementTip = k => [L(ELEMENTS[k].name), L(ELEMENTS[k].desc).replace(/\*/g, '')];
/** Explanations for the special words on a card, shown when it is pointed at. */
export function tipsFor(c) {
  const d = card(c), out = [];
  if (d.mark) out.push(term('mark')); if (d.expose) out.push(term('exposed')); if (d.element) out.push(elementTip(d.element[0]));
  for (const b of c.bless) if (b !== d.element?.[0]) out.push(elementTip(b));
  return out;
}
export { energyCost, isAttack };
