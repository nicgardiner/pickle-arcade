// Shared pieces: art, cards, buttons, bars, tips and the scene behind every screen.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ART from 'art';
import { T, L } from './lang.js';
import { CARDS, ELEMENTS, FLOORS, POTIONS } from './data.js';
import { card, energyCost, blockedBy, canForge } from './engine.js';
import { cardText, tipsFor, fxText, potionText } from './text.js';
import { Icon } from './icons.jsx';
import { SFX } from './audio.js';
export { Icon };

export const art = n => ART[n];
export const Art = ({ n, className = '', ...p }) => <img className={'art ' + className} src={ART[n]} alt="" draggable="false" {...p} />;
export const calm = () => document.body.classList.contains('calm');
/** "Deal *7*" → bold 7 */
export const Rich = ({ t }) => String(t).split('*').map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

export function Btn({ onClick, quiet, big, icon, className = '', children, ...p }) {
  return <button type="button" className={`btn ${quiet ? 'quiet' : ''} ${big ? 'big' : ''} ${className}`} onClick={e => { SFX.card(); onClick?.(e); }} {...p}>{icon && <Icon i={icon} />}{children}</button>;
}
export const Sheet = ({ title, sub, className = '', children }) => (
  <section className={'sheet ' + className}>{title && <h2>{title}</h2>}{sub && <p className="sub">{sub}</p>}{children}</section>
);
export const Money = ({ n }) => <span className="money"><Icon i="coin" />{n}</span>;

/** Anything with a short explanation: shows on hover, keyboard focus or tap. */
export function Tip({ tip, children, className = '', side = 'up' }) {
  const [t, d] = tip;
  return <span className={`tip ${side} ${className}`} tabIndex={0}>{children}<span className="tipbox" role="tooltip"><b>{t}</b>{d && <span><Rich t={d} /></span>}</span></span>;
}

/** Floats beside the card (outside the page flow), so windows never cut it off. */
function CardTips({ at, words }) {
  const w = parseFloat(getComputedStyle(document.documentElement).fontSize) * 18, up = at.bottom > innerHeight * 0.8, left = Math.max(8, Math.min(innerWidth - w - 8, (at.left + at.right - w) / 2));
  return createPortal(<span className="cardtips" style={up ? { left, bottom: innerHeight - at.top + 34 } : { left, top: at.bottom + 12 }}>{words.map(([t, x]) => <span key={t}><b>{t}</b> {x}</span>)}</span>, document.body);
}
// ── Cards ────────────────────────────────────────────────
const KIND = { attack: ['Attack', 'Ataque'], special: ['Special', 'Especial'], guard: ['Guard', 'Defesa'], spell: ['Spell', 'Feitiço'], curse: ['Curse', 'Maldição'] };
export function Card({ c, s, onClick, count, picked, dim, tips = true, price, className = '', style, hotkey }) {
  const d = card(c), live = !!s?.combat, cost = live ? energyCost(s, c) : d.cost, why = live ? blockedBy(s, c) : null;
  const [at, setAt] = useState(null), words = tips ? tipsFor(c) : [], text = cardText(c, s), Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} data-card={c.id} data-uid={c.uid} className={`card k-${d.type} ${c.up ? 'up' : ''} ${why || dim ? 'dim' : ''} ${picked ? 'picked' : ''} ${onClick ? 'can' : ''} ${className}`} style={style} onClick={onClick && (e => { if (e.detail) e.currentTarget.blur(); onClick(e); })}
      onMouseEnter={e => words.length && setAt(e.currentTarget.getBoundingClientRect())} onMouseLeave={() => setAt(null)}
      aria-label={`${L(d.name)}${c.up ? '+' : ''}. ${text.join(' ').replace(/\*/g, '')}`}>
      <span className="face">
        {d.type !== 'curse' && <span className={`gem energy ${cost < d.cost ? 'cheap' : ''} ${why === 'energy' ? 'short' : ''}`}>{cost}</span>}
        {d.manaCost > 0 && <span className={`gem mana ${why === 'mana' ? 'short' : ''}`}>{d.manaCost}</span>}
        <span className="pic"><Icon i={d.icon} />{c.bless.length > 0 && <span className="bless">{c.bless.map(b => <i key={b} style={{ background: ELEMENTS[b].color }}><Icon i={ELEMENTS[b].icon} /></i>)}</span>}</span>
        <span className={'name' + (L(d.name).length > 16 ? ' long' : '')}>{L(d.name)}{c.up && '+'}</span>
        <span className={'txt' + (text.join('').length > 58 ? ' tight' : text.join('').length < 24 ? ' roomy' : '')}>{text.map((t, i) => <span key={i}><Rich t={t} /></span>)}</span>
        <span className="kind">{L(KIND[d.type])}</span>
      </span>
      {count > 1 && <span className="count">×{count}</span>}
      {price}
      {at && words.length > 0 && <CardTips at={at} words={words} />}
    </Tag>
  );
}
const ORDER = { attack: 0, special: 1, spell: 2, guard: 3, curse: 4 };
/** Identical cards are shown once with a count. */
export function groupCards(deck) {
  const g = new Map();
  for (const c of deck) { const k = c.id + c.up + [...c.bless].sort(); if (g.has(k)) g.get(k).n++; else g.set(k, { c, n: 1 }); }
  return [...g.values()].sort((a, b) => { const x = card(a.c), y = card(b.c); return ORDER[x.type] - ORDER[y.type] || x.cost - y.cost || a.c.id.localeCompare(b.c.id); });
}
export function CardGrid({ deck, onPick, picked, filter }) {
  return <div className="grid">{groupCards(filter ? deck.filter(filter) : deck).map(({ c, n }) => <Card key={c.uid} c={c} count={n} picked={picked === c.uid} tips={picked !== c.uid} onClick={onPick && (() => onPick(c))} />)}</div>;
}
export const upgraded = c => (canForge(c) ? { ...c, up: true } : c);

export const Chips = ({ fx, note }) => {
  const list = fxText(fx || {}); if (!list.length && !note) return null;
  return <div className="chips">{list.map(([i, t, good]) => <span key={t} className={'chip ' + (good ? 'good' : 'bad')}><Icon i={i} />{t}</span>)}{note && <p className="note">{note}</p>}</div>;
};
export const PotionIcon = ({ id }) => <span className="flask" style={{ '--c': POTIONS[id].color }}><Icon i="potion" /></span>;
export function Belt({ s, onUse, side }) {
  const usable = id => !!s.combat || POTIONS[id].heal >= 15;
  return <div className="belt">{[0, 1, 2].map(i => { const id = s.player.potions[i];
    return id ? <Tip key={i} side={side} tip={[L(POTIONS[id].name), potionText(id)]}><button type="button" className="slot" disabled={!onUse || !usable(id)} onClick={() => onUse(i)} aria-label={L(POTIONS[id].name)}><PotionIcon id={id} /></button></Tip> : <span key={i} className="slot empty" />; })}</div>;
}
export function Bar({ v, max, kind, children }) {
  const w = Math.max(0, Math.min(100, (v / max) * 100));
  return <div className={'bar ' + kind}><i className="trail" style={{ width: w + '%' }} /><i style={{ width: w + '%' }} /><span>{children ?? `${v} / ${max}`}</span></div>;
}

// ── The scene behind every screen ────────────────────────
const DUST = { 1: ['#d9d4ff', 0], 2: ['#b9f29a', 0], 3: ['#ffb35c', 1], 4: ['#dcf07a', 1], 5: ['#d7a8ff', 1], 6: ['#ff8a5c', 1] };
function Dust({ floor }) {
  const ref = useRef(null);
  useEffect(() => {
    if (calm()) return;
    const cv = ref.current, g = cv.getContext('2d'), [col, rise] = DUST[floor] || DUST[1]; let raf, last = performance.now();
    const fit = () => { cv.width = innerWidth / 2; cv.height = innerHeight / 2; }; fit(); addEventListener('resize', fit);
    const ps = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 1.8, v: 0.3 + Math.random(), p: Math.random() * 6 }));
    const tick = t => {
      const dt = Math.min(50, t - last) / 1000; last = t; g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = col;
      for (const p of ps) { p.p += dt; p.y -= dt * p.v * (rise ? 0.05 : 0.012); p.x += Math.sin(p.p) * dt * 0.012; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); } g.globalAlpha = 0.35 + 0.35 * Math.sin(p.p * 1.7); g.fillRect(p.x * cv.width, p.y * cv.height, p.r, p.r); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => { cancelAnimationFrame(raf); removeEventListener('resize', fit); };
  }, [floor]);
  return <canvas className="dust" ref={ref} />;
}
export const Scene = ({ bg, floor, soft, fight }) => (
  <div className={'scene ' + (soft ? 'soft' : fight ? 'fight' : '')} style={{ '--accent': FLOORS[floor]?.accent }}><div className="bg" style={{ backgroundImage: `url(${art(bg)})` }} /><Dust floor={floor} /></div>
);

/** A window over the current screen. Closes on Escape or a click outside. */
export function Modal({ onClose, title, wide, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onClose(); } };
    addEventListener('keydown', k, true); ref.current?.querySelector('button')?.focus({ preventScroll: true }); return () => removeEventListener('keydown', k, true);
  }, []);
  return <div className="modal" ref={ref} onMouseDown={e => e.target === e.currentTarget && onClose()}><section className={'sheet ' + (wide ? 'wide' : 'small')} role="dialog" aria-modal="true"><button type="button" className="x" onClick={onClose} aria-label={T('Close', 'Fechar')}><Icon i="close" /></button><h2>{title}</h2>{children}</section></div>;
}
