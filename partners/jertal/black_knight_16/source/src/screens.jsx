// Every screen except the map and the fights.
import React, { useState } from 'react';
import { T, L } from './lang.js';
import { CLASSES, ELEMENTS, ENEMIES, FLOORS, PACTS, POTIONS, STATS, BELT } from './data.js';
import { INTRO, MYSTERIES, QUESTS } from './story.js';
import { canBless, canForge, LAST_FLOOR } from './engine.js';
import { moveText, potionText } from './text.js';
import { Art, Btn, Card, CardGrid, Chips, Icon, Money, PotionIcon, Rich, Sheet, upgraded } from './ui.jsx';
import { foeArt } from './combat.jsx';

export function Title({ go, saved, onContinue, onSettings, onExit }) {
  return <div className="title">
    <div className="titletext">
      <h1><span>{T('Black', 'Cavaleiro')}</span><span>{T('Knight', 'Negro')}</span></h1>
      <nav>
        {saved && <Btn big onClick={onContinue}>{T('Continue', 'Continuar')}<small>{L(CLASSES[saved.player.weapon].title)}, {T('floor', 'andar')} {saved.floor}</small></Btn>}
        <Btn big quiet={!!saved} onClick={() => go('NEW')}>{T('New run', 'Nova jornada')}</Btn>
        <Btn quiet onClick={() => go('SCREEN', { screen: 'bestiary' })}>{T('Bestiary', 'Bestiário')}</Btn>
        <Btn quiet onClick={onSettings}>{T('Settings', 'Configurações')}</Btn>
        <button type="button" className="btn quiet" id="gl-exit-btn" onClick={onExit}>{T('Exit Game', 'Sair do Jogo')}</button>
      </nav>
    </div>
    <Art n="hero_greatsword" className="titleknight" />
  </div>;
}
export const Intro = ({ go }) => <div className="intro"><Art n="demon_lord" /><div className="speech">{INTRO.map((l, i) => <p key={i} style={{ animationDelay: 0.3 + i * 0.9 + 's' }}>{L(l)}</p>)}</div><Btn big onClick={() => go('SCREEN', { screen: 'class' })}>{T('Descend', 'Descer')}</Btn></div>;

export const ClassSelect = ({ go }) => <div className="page"><h1>{T('Choose your weapon', 'Escolha sua arma')}</h1>
  <div className="classes">{Object.entries(CLASSES).map(([id, c]) => <button type="button" key={id} data-class={id} className="class sheet" onClick={() => go('CLASS', { id })}>
    <span className="stagebox"><Art n={c.sprite} /></span><span className="cname">{L(c.title)}</span><span className="chp"><Icon i="heart" />{c.hp}</span><span className="cwhat">{L(c.ability)}</span></button>)}</div></div>;

export const PactSelect = ({ go }) => <div className="page"><h1>{T('Sign a pact', 'Assine um pacto')}</h1>
  <div className="pacts">{Object.entries(PACTS).map(([id, p]) => <button type="button" key={id} data-pact={id} className="pact sheet" style={{ '--c': p.color }} onClick={() => go('PACT', { id })}>
    <span className="wax"><Icon i={p.icon} /></span><span className="cname">{L(p.name)}</span><span className="cwhat"><Rich t={L(p.desc)} /></span></button>)}</div></div>;

export function Reward({ s, go }) {
  const r = s.room;
  return <div className="page"><h1>{T('Victory', 'Vitória')}</h1>
    <div className="spoils"><span className="chip good"><Icon i="coin" />+{r.gold} {T('gold', 'de ouro')}</span><span className="chip good"><Icon i="star" />+{r.xp} XP</span>{r.potion && <span className="chip good">{r.potion === 'gold' ? <><Icon i="coin" />{T('Belt full: +10 gold', 'Cinto cheio: +10 de ouro')}</> : <><PotionIcon id={r.potion} />{L(POTIONS[r.potion].name)}</>}</span>}</div>
    <h2 className="onscene">{T('Take one card', 'Pegue uma carta')}</h2>
    <div className="cardrow">{r.cards.map(c => <Card key={c.uid} c={c} onClick={() => go('TAKE_CARD', { uid: c.uid })} />)}</div>
    <Btn quiet onClick={() => go('CONTINUE')}>{T('Skip', 'Pular')}</Btn></div>;
}
export const Treasure = ({ s, go }) => <div className="page"><h1>{T('Treasure', 'Tesouro')}</h1><h2 className="onscene">{T('Take one forged card', 'Pegue uma carta forjada')}</h2>
  <div className="cardrow">{s.room.cards.map(c => <Card key={c.uid} c={c} onClick={() => go('TAKE_CARD', { uid: c.uid })} />)}</div><Btn quiet onClick={() => go('CONTINUE')}>{T('Skip', 'Pular')}</Btn></div>;
export const Gained = ({ s, go }) => <div className="page"><h1>{T('New card', 'Nova carta')}</h1><div className="cardrow"><Card c={s.room.gained} /></div><Btn big onClick={() => go('CONTINUE')}>{T('Continue', 'Continuar')}</Btn></div>;

export const LevelUp = ({ s, go }) => <div className="page"><h1>{T('Level', 'Nível')} {s.player.level - s.levelUps}</h1>
  <div className="pacts three">{s.room.stats.map(k => <button type="button" key={k} data-stat={k} className="pact sheet" style={{ '--c': '#a87a14' }} onClick={() => go('STAT', { id: k })}>
    <span className="wax"><Icon i={STATS[k].icon} /></span><span className="cname">{L(STATS[k].name)}</span><span className="cwhat"><Rich t={L(STATS[k].desc)} /></span></button>)}</div></div>;

export const FloorClear = ({ s, go }) => <div className="page"><h1>{L(ENEMIES[FLOORS[s.floor].boss].name)}<br />{T('has fallen', 'caiu')}</h1><Chips fx={{ healPct: 35, maxHp: 6 }} />
  <Btn big onClick={() => go('DESCEND')}>{T('Descend to ', 'Descer para ')}{L(FLOORS[s.floor + 1].name)}</Btn></div>;

const time = ms => { const m = Math.floor(ms / 60000), h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m ${Math.floor(ms / 1000) % 60}s`; };
function Summary({ s, elapsed }) {
  const rows = [[T('Class', 'Classe'), L(CLASSES[s.player.weapon].title)], [T('Floor', 'Andar'), s.floor], [T('Level', 'Nível'), s.player.level], [T('Kills', 'Abates'), s.run.kills], [T('Biggest hit', 'Maior golpe'), s.run.best], [T('Time', 'Tempo'), time(elapsed)]];
  return <dl className="summary">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
export const GameOver = ({ s, go, elapsed }) => <div className="ending"><Art n={foeArt(s.run.foe)} className="endart" /><Sheet title={T('You have fallen', 'Você tombou')} sub={T('Slain by ', 'Morto por ') + L(ENEMIES[s.run.foe].name)}><Summary s={s} elapsed={elapsed} /><div className="row"><Btn quiet onClick={() => go('TITLE')}>{T('Title', 'Título')}</Btn><Btn onClick={() => go('NEW')}>{T('Rise again', 'Erguer-se de novo')}</Btn></div></Sheet></div>;
export const Victory = ({ s, go, elapsed }) => <div className="ending"><Art n={CLASSES[s.player.weapon].sprite} className="endart" /><Sheet title={T('The crown is yours', 'A coroa é sua')} sub={T('The Hollow King has fallen. The Demon Lord is waiting.', 'O Rei Oco caiu. O Senhor Demônio espera.')}><Summary s={s} elapsed={elapsed} /><div className="row"><Btn onClick={() => go('TITLE')}>{T('Return to title', 'Voltar ao título')}</Btn></div></Sheet></div>;

export function Forge({ s, go }) {
  const [c, pick] = useState(null);
  return <div className="page wide"><Sheet className="picker" title={T('The Forge', 'A Forja')} sub={T('Improve one card.', 'Melhore uma carta.')}>
    {s.player.deck.some(canForge) ? <CardGrid deck={s.player.deck} filter={canForge} onPick={pick} picked={c?.uid} /> : <p>{T('Every card is already forged.', 'Todas as cartas já foram forjadas.')}</p>}
    {c && <div className="compare"><Card c={c} tips={false} /><Icon i="back" className="arrow" /><Card c={upgraded(c)} tips={false} /></div>}
    <div className="row foot"><Btn quiet onClick={() => (c ? pick(null) : go('CONTINUE'))}>{c ? T('Cancel', 'Cancelar') : T('Leave', 'Sair')}</Btn>{c && <Btn icon="anvil" onClick={() => go('FORGE', { uid: c.uid })}>{T('Forge', 'Forjar')}</Btn>}</div></Sheet></div>;
}
function RemovePicker({ s, go, onBack, label }) {
  const [c, pick] = useState(null);
  return <Sheet className="picker" title={T('Remove a card', 'Remover uma carta')}><CardGrid deck={s.player.deck} onPick={pick} picked={c?.uid} />
    <div className="row foot"><Btn quiet onClick={onBack}>{T('Cancel', 'Cancelar')}</Btn><Btn disabled={!c} onClick={() => { go('REMOVE', { uid: c.uid }); onBack(); }}>{label || T('Remove', 'Remover')}</Btn></div></Sheet>;
}
export function Rest({ s, go }) {
  const [rm, setRm] = useState(false), p = s.player, h = Math.min(p.maxHp - p.hp, Math.ceil(p.maxHp * 0.35));
  if (rm) return <div className="page wide"><RemovePicker s={s} go={go} onBack={() => setRm(false)} /></div>;
  return <div className="page"><h1>{T('Rest', 'Descanso')}</h1><div className="pacts two">
    <button type="button" className="pact sheet" data-act="rest" style={{ '--c': '#b3262e' }} onClick={() => go('REST')}><span className="wax"><Icon i="camp" /></span><span className="cname">{T('Sleep', 'Dormir')}</span><span className="cwhat"><Rich t={T(`Heal *${h}* HP`, `Cure *${h}* de Vida`)} /></span></button>
    <button type="button" className="pact sheet" data-act="remove" style={{ '--c': '#4d5570' }} onClick={() => setRm(true)}><span className="wax"><Icon i="cards" /></span><span className="cname">{T('Reflect', 'Refletir')}</span><span className="cwhat">{T('Remove a card from your deck', 'Remova uma carta do baralho')}</span></button></div></div>;
}
export function Shrine({ s, go }) {
  const { element, left } = s.room, e = ELEMENTS[element], ok = c => canBless(c) && !c.bless.includes(element);
  return <div className="page wide"><Sheet className="picker shrine"><header><Art n={'shrine_' + element} /><div><h2>{T(`Shrine of ${L(e.name)}`, `Santuário: ${L(e.name)}`)}</h2><p className="sub"><Rich t={L(e.desc)} /></p>
    <p className="counter">{T(`Bless ${left} more`, `Abençoe mais ${left}`)}</p></div></header>
    <CardGrid deck={s.player.deck} filter={ok} onPick={c => go('BLESS', { uid: c.uid })} /><div className="row foot"><Btn quiet onClick={() => go('CONTINUE')}>{T('Leave', 'Sair')}</Btn></div></Sheet></div>;
}
export function Merchant({ s, go }) {
  const [rm, setRm] = useState(false), p = s.player, r = s.room;
  if (rm) return <div className="page wide"><RemovePicker s={s} go={go} onBack={() => setRm(false)} label={T(`Remove (${r.remove} gold)`, `Remover (${r.remove} de ouro)`)} /></div>;
  const tag = (it, full) => <span className={'price ' + (it.sold ? 'sold' : p.gold < it.price ? 'poor' : '')}>{it.sold ? T('Sold', 'Vendido') : full ? T('Belt full', 'Cinto cheio') : <><Icon i="coin" />{it.price}</>}</span>;
  return <div className="shop"><Art n="merchant" className="keeper" /><Sheet className="wares" title={T('The Merchant', 'O Mercador')}>
    <p className="wallet"><Money n={p.gold} /></p>
    <div className="cardrow">{r.items.map((it, i) => it.card && <Card key={i} c={it.card} dim={it.sold || p.gold < it.price} onClick={() => go('BUY', { i })} price={tag(it)} />)}</div>
    <div className="shelf">{r.items.map((it, i) => it.potion && <button type="button" key={i} className="ware" disabled={it.sold || p.gold < it.price || p.potions.length >= BELT} onClick={() => go('BUY', { i })}><PotionIcon id={it.potion} /><span><b>{L(POTIONS[it.potion].name)}</b><span><Rich t={potionText(it.potion)} /></span></span>{tag(it, !it.sold && p.potions.length >= BELT)}</button>)}
      <button type="button" className="ware" disabled={r.removed || p.gold < r.remove || p.deck.length <= 6} onClick={() => setRm(true)}><Icon i="cards" className="lead" /><span><b>{T('Remove a card', 'Remover uma carta')}</b></span>{tag({ sold: r.removed, price: r.remove })}</button></div>
    <div className="row foot"><Btn onClick={() => go('CONTINUE')}>{T('Leave', 'Sair')}</Btn></div></Sheet></div>;
}
export function Mystery({ s, go }) {
  const m = MYSTERIES[s.room.event], r = s.room.result;
  return <div className="page"><Sheet className="tale" title={L(m.title)}><Art n={'m_' + s.room.event} className="vignette" />
    {r ? <><Chips fx={r.fx} />{r.card && <div className="cardrow"><Card c={r.card} /></div>}{r.potion && <p className="got">{r.potion === 'gold' ? T('Your belt is full, so you sell it for 10 gold.', 'Seu cinto está cheio, então você a vende por 10 de ouro.') : <><PotionIcon id={r.potion} /><span><b>{L(POTIONS[r.potion].name)}.</b> <Rich t={potionText(r.potion)} /></span></>}</p>}<div className="row"><Btn big onClick={() => go('CONTINUE')}>{T('Continue', 'Continuar')}</Btn></div></>
      : <><p className="flavour">{L(m.desc)}</p><div className="options">{m.options.map((o, i) => <button type="button" key={i} className="option" disabled={o.cost > s.player.gold} onClick={() => go('OPTION', { i })}><b>{L(o.text)}</b>
        {o.cost && <span className="chip bad"><Icon i="coin" />−{o.cost}</span>}{o.fight && <span className="chip bad"><Icon i="swords" />{L(ENEMIES[o.fight].name)}</span>}{o.fight && ENEMIES[o.fight].gold[1] >= 40 && <span className="chip good"><Icon i="coin" />+{ENEMIES[o.fight].gold[1]}</span>}{o.prize && <span className="chip good"><Icon i="cards" />{T('Rare spell', 'Feitiço raro')}</span>}
        {o.fx && <Chips fx={o.fx} />}{o.roll && <span className="odds">{o.roll.map(([w, fx], k) => <span key={k}><em>{w}%</em><Chips fx={fx} /></span>)}</span>}</button>)}</div></>}
  </Sheet></div>;
}
export function Quest({ s, go }) {
  const q = QUESTS[s.room.quest][s.room.stage];
  return <div className="page"><Sheet className="tale letter" title={L(q.title)}>{q.lines.map((l, i) => <p className="flavour" key={i}>{L(l)}</p>)}<Chips fx={q.fx} note={q.note && L(q.note)} /><div className="row"><Btn big onClick={() => go('QUEST')}>{T('Continue', 'Continuar')}</Btn></div></Sheet></div>;
}
const EXTRA = ['living_tome', 'unchained_beast', 'cloaked_stranger'];
export function Bestiary({ go, seen }) {
  const [f, setF] = useState(1), list = f === 7 ? EXTRA : [...FLOORS[f].foes, FLOORS[f].elite, FLOORS[f].boss], [id, setId] = useState(null);
  const cur = id && list.includes(id) ? id : list.find(k => seen.has(k)) || list[0], e = ENEMIES[cur], known = seen.has(cur), hp = Math.round(e.hp * (FLOORS[f]?.hp || 1));
  return <div className="page wide"><Sheet className="bestiary" title={T('Bestiary', 'Bestiário')}>
    <div className="tabs" role="tablist">{[1, 2, 3, 4, 5, 6, 7].map(k => <button type="button" role="tab" aria-selected={k === f} key={k} className={k === f ? 'on' : ''} onClick={() => { setF(k); setId(null); }}>{k === 7 ? T('Mysteries', 'Mistérios') : L(FLOORS[k].name).replace(/^(The|As|Os|A|O) /, '')}</button>)}</div>
    <div className="beasts">{list.map(k => <button type="button" key={k} className={`beast ${k === cur ? 'on' : ''} ${seen.has(k) ? '' : 'unknown'}`} onClick={() => setId(k)} aria-label={seen.has(k) ? L(ENEMIES[k].name) : T('Not met yet', 'Ainda não encontrado')}><Art n={foeArt(k)} /></button>)}</div>
    <div className="entry">{known ? <><h3>{L(e.name)} <span className="chip"><Icon i="heart" />{f === 7 ? T(`${e.hp}+`, `${e.hp}+`) : hp}</span></h3>{e.trait && <p><Rich t={L(e.trait)} /></p>}
      <div className="moves">{Object.entries(e.moves).map(([k, m]) => { const x = f === 7 ? 1 : FLOORS[f].dmg; return <span className="move" key={k}><b>{L(m.name)}</b>{m.dmg && <span className="atk"><Icon i="sword" />{Math.round(m.dmg * x)}{m.hits > 1 && '×' + m.hits}</span>}{m.block && <span className="blk"><Icon i="shield" />{Math.round(m.block * x)}</span>}<small>{moveText(m).join(' · ')}</small></span>; })}</div></>
      : <p>{T('You have not met this one yet.', 'Você ainda não encontrou este.')}</p>}</div>
    <div className="row foot"><Btn onClick={() => go('TITLE')}>{T('Back', 'Voltar')}</Btn></div></Sheet></div>;
}
export { LAST_FLOOR };
