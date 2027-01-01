import React, { useEffect, useRef, useState } from 'react';
import { T, L } from './lang.js';
import { CLASSES, ENEMIES, ELEMENTS, FLOORS, PACTS } from './data.js';
import { foeHit, foeBlock, moveOf, blockedBy, card, isAttack } from './engine.js';
import { moveText, term, elementTip } from './text.js';
import { Art, Bar, Belt, Card, CardGrid, Icon, Modal, Rich, Tip, calm } from './ui.jsx';
import { SFX } from './audio.js';

export const foeArt = id => ENEMIES[id].sprite || id;
const WHY = { energy: ['Not enough Energy', 'Energia insuficiente'], mana: ['Not enough Mana', 'Mana insuficiente'], guard: ['Play a Guard first', 'Jogue uma Defesa antes'], hp: ['Not enough HP', 'Vida insuficiente'], curse: ['Curses can’t be played', 'Maldições não podem ser jogadas'] };
const STATUS = { exposed: ['eye', '#c2571f'], marked: ['target', '#b3262e'], dread: ['moon', '#7440b5'], stunned: ['star', '#a87a14'], noBlock: ['shield', '#5b5046'], boneShield: ['shield', '#6d7788'], rage: ['up', '#b3262e'], enraged: ['flame', '#b3262e'], scorch: ['flame', '#d4531c'], weak: ['fist', '#5b5046'], poisoned: ['poison', '#4a9e2f'], atkBuff: ['up', '#b3262e'], nextAtk: ['sword', '#a87a14'], hold: ['ward', '#2d6aa8'] };
const Status = ({ k, n }) => <Tip tip={term(k === 'marked' ? 'mark' : k)}><span className="status" style={{ '--c': STATUS[k][1] }}><Icon i={STATUS[k][0]} />{n}</span></Tip>;
const Element = ({ k, n }) => <Tip tip={elementTip(k)}><span className="status" style={{ '--c': ELEMENTS[k].color }}><Icon i={ELEMENTS[k].icon} />{n}</span></Tip>;

function Intent({ s }) {
  const c = s.combat, m = moveOf(c), n = foeHit(s, m);
  if (c.phase === 'dying') return null;
  if (c.foe.fx.stunned) return <div className="intent"><b className="mv">{term('stunned')[0]}</b></div>;
  const kind = m.dmg ? 'hurts' : 'calm';
  return <div className={'intent ' + kind} key={c.turn + c.intent}>
    <b className="mv">{L(m.name)}</b>
    <span className="nums">{m.dmg ? <span className="atk"><Icon i="sword" />{n}{m.hits > 1 && <small>×{m.hits}</small>}</span> : null}{m.block ? <span className="blk"><Icon i="shield" />{foeBlock(s, m)}</span> : null}</span>
    {moveText(m).map(t => <span className="fx" key={t}>{t}</span>)}
  </div>;
}

let key = 0;
export function CombatScreen({ s, go }) {
  const c = s.combat, p = s.player, foe = c.foe, e = ENEMIES[foe.id], my = c.phase === 'player';
  const heroRef = useRef(null), foeRef = useRef(null), stage = useRef(null);
  const [floats, setFloats] = useState([]), [msg, setMsg] = useState(null), [pile, setPile] = useState(null), [banner, setBanner] = useState(c.kind === 'boss' && c.turn === 1);

  // Show what the last action did: numbers, shakes and lunges.
  useEffect(() => {
    const add = [], move = (ref, frames, ms, delay = 0) => { if (!calm()) ref.current?.animate(frames, { duration: ms, delay, easing: 'ease-out' }); };
    let t = 0;
    for (const v of s.events) {
      if (v.k === 'play') { const d = card(v.card); if (d.dmg) move(heroRef, isAttack(d) ? [{ transform: 'none' }, { transform: 'translateX(9%) rotate(2deg)' }, { transform: 'none' }] : [{ filter: 'brightness(1)' }, { filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], 260); }
      if (v.k === 'move' && v.attack) { move(foeRef, [{ transform: 'none' }, { transform: 'translateX(-14%) scale(1.05)' }, { transform: 'none' }], 360); t += 90; }
      if (v.k === 'hit') {
        const txt = v.shield ? T('Shielded', 'Protegido') : v.blocked ? T('Blocked', 'Bloqueado') : v.n;
        add.push({ id: ++key, who: v.who, txt, t, cls: v.blocked || v.shield ? 'soft' : v.crit ? 'crit' : v.el === 'burst' ? 'fire' : v.el === 'poison' ? 'poison' : 'hit' });
        if (!v.blocked && !v.shield) move(v.who === 'foe' ? foeRef : heroRef, [{ transform: 'none', filter: 'none' }, { transform: `translateX(${v.who === 'foe' ? 3 : -3}%)`, filter: 'brightness(2.2) saturate(.4)' }, { transform: 'none', filter: 'none' }], 240, t);
        if (v.who === 'hero' && v.n >= p.maxHp * 0.2) move(stage, [{ transform: 'translate(0,0)' }, { transform: 'translate(-8px,5px)' }, { transform: 'translate(7px,-4px)' }, { transform: 'translate(-3px,2px)' }, { transform: 'none' }], 320, t);
        t += 130;
      }
      if (v.k === 'heal') add.push({ id: ++key, who: v.who, txt: '+' + v.n, t, cls: 'heal' });
      if (v.k === 'block') add.push({ id: ++key, who: v.who, txt: '+' + v.n, t, cls: 'shield' });
      if (v.k === 'locket') add.push({ id: ++key, who: 'hero', txt: T('Sera’s Locket!', 'Medalhão de Sera!'), t, cls: 'word' });
      if (v.k === 'undying') add.push({ id: ++key, who: 'foe', txt: T('Undying!', 'Imortal!'), t, cls: 'word' });
      if (v.k === 'phase') add.push({ id: ++key, who: 'foe', txt: e.zero ? T('Absolute Zero!', 'Zero Absoluto!') : foe.fx.phase === 3 ? T('Hollow Fury!', 'Fúria Oca!') : T('Hollow Void!', 'Vazio Oco!'), t, cls: 'word' });
      if (v.k === 'denied') { setMsg(L(WHY[v.why])); SFX.deny(); }
    }
    if (add.length) setFloats(f => [...f, ...add]);
  }, [s.seq]);
  useEffect(() => { if (!floats.length) return; const t = setTimeout(() => setFloats([]), 2200); return () => clearTimeout(t); }, [floats]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 1300); return () => clearTimeout(t); }, [msg, s.seq]);
  useEffect(() => { if (!banner) return; const t = setTimeout(() => setBanner(false), 2000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const k = ev => {
      if (document.querySelector('.modal') || !my || ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (/^[0-9]$/.test(ev.key)) { const h = p.hand[(+ev.key + 9) % 10]; if (h) go('PLAY', { uid: h.uid }); }
      else if (ev.key === 'e' || ev.key === 'E') go('END_TURN');
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });

  const fx = foe.fx, n = p.hand.length, canPlay = my && p.hand.some(h => !blockedBy(s, h));
  const Floats = ({ who }) => floats.filter(f => f.who === who).map((f, i) => <span key={f.id} className={'float ' + f.cls} style={{ animationDelay: f.t + 'ms', '--dx': ((i % 3) - 1) * 2.4 + 'rem' }}>{f.txt}</span>);
  return (
    <div className={'combat ' + c.kind} ref={stage}>
      <div className="arena">
        <div className="side me">
          <div className="figure" ref={heroRef}><Art n={CLASSES[p.weapon].sprite} className="body" /></div><Floats who="hero" />
          <div className="plate"><Bar v={p.hp} max={p.maxHp} kind="hp" />{p.block > 0 && <Tip className="blockbadge" tip={term(p.hold ? 'hold' : 'block')}><Icon i="shield" /><b>{p.block}</b></Tip>}
            <div className="statuses"><Tip tip={[L(CLASSES[p.weapon].title), L(CLASSES[p.weapon].ability)]}><span className="status traitmark"><Icon i="star" /></span></Tip>{s.pact && <Tip tip={[L(PACTS[s.pact].name), L(PACTS[s.pact].desc)]}><span className="status" style={{ '--c': PACTS[s.pact].color }}><Icon i={PACTS[s.pact].icon} /></span></Tip>}{p.fx.poison && <Status k="poisoned" n={p.fx.poison} />}{p.fx.scorch && <Status k="scorch" n={p.fx.scorch} />}{p.fx.weak && <Status k="weak" n={p.fx.weak} />}{p.fx.atkBuff && <Status k="atkBuff" n={'+' + p.fx.atkBuff[0]} />}{p.fx.nextAtk && <Status k="nextAtk" n={'+' + p.fx.nextAtk} />}</div></div>
        </div>
        <div className={'side them ' + (c.phase === 'dying' ? 'dying' : '')} key={foe.id + c.queue.length}>
          <Intent s={s} />
          <div className="figure" ref={foeRef}><Art n={foeArt(foe.id)} className={'body f-' + foe.id} /></div><Floats who="foe" />
          <div className="plate"><h3>{L(e.name)}{c.queue.length > 0 && <small>{T(`+${c.queue.length} more`, `+${c.queue.length} à espera`)}</small>}</h3><Bar v={foe.hp} max={foe.maxHp} kind="hp foe" />{foe.block > 0 && <Tip className="blockbadge" tip={term('block')}><Icon i="shield" /><b>{foe.block}</b></Tip>}
            <div className="statuses">
              {e.trait && <Tip tip={[L(e.trait).split('*')[1].replace(':', ''), L(e.trait).split('*').slice(2).join('*').trim().replace(/^./, x => x.toUpperCase())]}><span className="status traitmark"><Icon i="star" /></span></Tip>}
              {fx.boneShield && <Status k="boneShield" />}{fx.marked && <Status k="marked" />}{fx.exposed && <Status k="exposed" n={fx.exposed} />}{fx.dread && <Status k="dread" n={fx.dread} />}{fx.noBlock && <Status k="noBlock" />}{fx.rage && <Status k="rage" n={'+' + fx.rage[0]} />}{e.enrage && foe.hp < foe.maxHp / 2 && <Status k="enraged" n={'+' + e.enrage} />}
              {Object.keys(foe.el).filter(k => foe.el[k]).map(k => <Element key={k} k={k} n={foe.el[k]} />)}</div></div>
        </div>
      </div>
      <div className="deckzone">
        <div className="left">
          <Tip tip={[T('Energy', 'Energia'), T('Spent to play cards. Refills every turn.', 'Gasta para jogar cartas. Recarrega a cada turno.')]}><span className={'orb ' + (p.energy ? '' : 'out')}><b>{p.energy}</b><small>/{p.maxEnergy}</small></span></Tip>
          <Tip tip={['Mana', T('Pays for spells. You gain 1 each turn, up to 10.', 'Paga feitiços. Você ganha 1 por turno, até 10.')]}><span className="manaorb"><Icon i="drop" /><b>{p.mana}</b></span></Tip>
          <Belt s={s} onUse={my ? i => go('POTION', { i }) : null} />
        </div>
        <div className={'hand n' + n} style={{ '--n': Math.max(n, 1) }}>
          {p.hand.map((h, i) => <Card key={h.uid} c={h} s={s} style={{ '--i': i - (n - 1) / 2 }} onClick={() => go('PLAY', { uid: h.uid })} />)}
        </div>
        <div className="right">
          <button type="button" className={'endturn ' + (my && !canPlay ? 'glow' : '')} disabled={!my} onClick={() => go('END_TURN')}>{my ? T('End turn', 'Encerrar turno') : T('Enemy turn', 'Turno inimigo')}</button>
          <div className="piles"><button type="button" onClick={() => setPile('draw')}><Icon i="cards" /><b>{p.draw.length}</b><span>{T('Draw', 'Compra')}</span></button><button type="button" onClick={() => setPile('discard')}><Icon i="cards" /><b>{p.discard.length}</b><span>{T('Discard', 'Descarte')}</span></button></div>
        </div>
      </div>
      {msg && <div className="toast" key={s.seq}>{msg}</div>}
      {banner && <div className="bossbanner"><small>{L(FLOORS[s.floor].name)}</small><span>{L(e.name)}</span></div>}
      {pile && <Modal wide title={pile === 'draw' ? T('Draw pile', 'Pilha de compra') : T('Discard pile', 'Descarte')} onClose={() => setPile(null)}><CardGrid deck={p[pile]} /></Modal>}
    </div>
  );
}
