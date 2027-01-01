import React, { useEffect } from 'react';
import { T, L } from './lang.js';
import { CLASSES, FLOORS, PACTS, STATS, XP } from './data.js';
import { route } from './engine.js';
import { Art, art, Bar, Belt, Btn, Icon, Money, Rich, Tip } from './ui.jsx';

export const ROOM = {
  start: ['Entrance', 'Entrada', 'door'], combat: ['Fight', 'Luta', 'swords'], elite: ['Elite', 'Elite', 'skull'], boss: ['Boss', 'Chefe', 'crown'], rest: ['Rest', 'Descanso', 'camp'],
  forge: ['Forge', 'Forja', 'anvil'], merchant: ['Merchant', 'Mercador', 'bag'], mystery: ['Mystery', 'Mistério', 'question'], treasure: ['Treasure', 'Tesouro', 'chest'], shrine: ['Shrine', 'Santuário', 'shrine'],
};
export function MapScreen({ s, go }) {
  const { map, player: p } = s, seen = new Set(map.seen), cs = map.rooms.map(r => r.col), rs = map.rooms.map(r => r.row), c0 = Math.min(...cs), r0 = Math.min(...rs), cols = Math.max(6, Math.max(...cs) - c0 + 1), rows = Math.max(4, Math.max(...rs) - r0 + 1);
  const x = r => r.col - c0 + 0.5, y = r => r.row - r0 + 0.5;   // the page is cropped to the part of the grid this floor uses
  // Arrow keys walk to the neighbouring room.
  useEffect(() => {
    const k = e => { const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key]; if (!d || document.querySelector('.modal')) return; const a = map.rooms[map.at], n = map.rooms.find(r => r.col === a.col + d[0] && r.row === a.row + d[1]); if (n) { e.preventDefault(); go('ENTER', { id: n.id }); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  const here = map.rooms[map.at], next = XP[p.level], from = XP[p.level - 1];
  return (
    <div className="mapscreen">
      <section className="sheet mapsheet" style={{ '--art': `url(${art(FLOORS[s.floor].bg)})` }}>
        <h2>{L(FLOORS[s.floor].name)}</h2>
        <div className="map" style={{ '--cols': cols, '--rows': rows }}>
          <svg viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="none" aria-hidden="true">
            {map.edges.map(([a, b]) => { const A = map.rooms[a], B = map.rooms[b]; return <line key={a + '-' + b} className={A.cleared && B.cleared ? 'walked' : A.cleared || B.cleared ? '' : 'unknown'} x1={x(A)} y1={y(A)} x2={x(B)} y2={y(B)} />; })}
          </svg>
          {map.rooms.filter(r => !seen.has(r.id)).map(r => <span key={r.id} className="fog" style={{ gridColumn: r.col - c0 + 1, gridRow: r.row - r0 + 1 }} />)}
          {map.rooms.filter(r => seen.has(r.id)).map(r => { const [en, pt, ic] = ROOM[r.type], can = !!route(map, r.id), at = r.id === map.at;
            return <button type="button" key={r.id} data-room={r.type} className={`room t-${r.type} ${r.cleared ? 'done' : ''} ${can && !r.cleared ? 'can' : ''}`} disabled={!can || at} style={{ gridColumn: r.col - c0 + 1, gridRow: r.row - r0 + 1 }} onClick={() => go('ENTER', { id: r.id })} aria-label={T(en, pt)}>
              <span className="seal"><Icon i={ic} /></span><span className="label">{r.cleared ? '' : T(en, pt)}</span></button>; })}
          <span className="pawn" style={{ left: `${x(here) / cols * 100}%`, top: `${y(here) / rows * 100}%` }}><Icon i="helm" /></span>
        </div>
      </section>
      <aside className="sheet hero">
        <div className="who"><span className="portrait"><Art n={CLASSES[p.weapon].sprite} /></span><div><h3>{L(CLASSES[p.weapon].title)}</h3><p>{T('Level', 'Nível')} {p.level}</p></div></div>
        <Bar v={p.hp} max={p.maxHp} kind="hp" />
        <Bar v={next ? p.xp - from : 1} max={next ? next - from : 1} kind="xp">{next ? `${p.xp - from} / ${next - from} XP` : T('Max level', 'Nível máximo')}</Bar>
        <div className="row purse"><Money n={p.gold} /><Belt s={s} onUse={i => go('POTION', { i })} side="left" /></div>
        <div className="traits">
          {s.pact && <Tip side="left" tip={[T('Pact: ', 'Pacto: ') + L(PACTS[s.pact].name), L(PACTS[s.pact].desc)]}><span className="trait" style={{ '--c': PACTS[s.pact].color }}><Icon i={PACTS[s.pact].icon} /></span></Tip>}
          {Object.keys(STATS).filter(k => p.stats[k]).map(k => <Tip side="left" key={k} tip={[L(STATS[k].name), L(STATS[k].desc)]}><span className="trait"><Icon i={STATS[k].icon} />{p.stats[k]}</span></Tip>)}
        </div>
      </aside>
    </div>
  );
}
