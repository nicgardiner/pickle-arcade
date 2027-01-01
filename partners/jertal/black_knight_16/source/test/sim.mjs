// Balance report: the bot plays many full runs per class. node test/sim.mjs [runs per class]
import { isMainThread, Worker, workerData, parentPort } from 'node:worker_threads';
import { CLASSES, PACTS } from '../src/data.js';
import { begin, step } from './bot.mjs';
const N = +process.argv[2] || 150;
if (isMainThread) {
  const t = Date.now(), out = await Promise.all(Object.keys(CLASSES).map(w => new Promise((r, j) => { const k = new Worker(new URL(import.meta.url), { workerData: { w, N } }); k.on('message', r); k.on('error', j); })));
  const pc = x => (x * 100).toFixed(0).padStart(4);
  console.log('class       win%  reaches floor 2-6 %      turns/fight  level  max HP');
  for (const o of out) console.log(o.w.padEnd(11), pc(o.win), '', o.reach.map(pc).join(''), '   ', o.turns.toFixed(1).padStart(6), o.level.toFixed(1).padStart(10), o.maxHp.toFixed(0).padStart(6));
  const all = out.flatMap(o => o.res); console.log('ALL        ', pc(all.filter(r => r.win).length / all.length));
  console.log('win% by pact: ', Object.keys(PACTS).map(p => { const a = all.filter(r => r.pact === p); return p + pc(a.filter(r => r.win).length / a.length); }).join('  '));
  console.log('win% by quest:', [...new Set(all.map(r => r.quest))].map(p => { const a = all.filter(r => r.quest === p); return p + pc(a.filter(r => r.win).length / a.length); }).join('  '));
  const foes = {}; all.filter(r => !r.win).forEach(r => { foes[r.foe] = (foes[r.foe] || 0) + 1; }); console.log('deaths to:', Object.entries(foes).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x.join(' ')).join(', '));
  const lost = {}; out.forEach(o => Object.entries(o.lost).forEach(([k, [n, h, tt]]) => { (lost[k] ??= [0, 0, 0])[0] += n; lost[k][1] += h; lost[k][2] += tt; }));
  console.log('avg % of max HP lost / turns, per fight:', Object.entries(lost).map(([k, [n, h, tt]]) => k + ' ' + (h / n * 100).toFixed(0) + '/' + (tt / n).toFixed(1) + 't').join(', '));
  console.log((Date.now() - t) / 1000 + 's');
} else {
  const { w, N } = workerData, res = [], pacts = Object.keys(PACTS), lost = {}; let turns = 0, fights = 0;
  for (let i = 0; i < N; i++) {
    let s = begin(w, pacts[i % 6]), g = 0, hp0 = 0, key = null;
    while (s.screen !== 'gameover' && s.screen !== 'victory') {
      if (++g > 20000) throw new Error('endless run on ' + s.screen);
      const was = s.screen, c = s.combat; s = step(s);
      if (was !== 'combat' && s.screen === 'combat') { hp0 = s.player.hp; key = s.floor + s.combat.kind[0]; fights++; }
      if (was === 'combat' && c.phase === 'enemy') turns++;
      if (was === 'combat' && s.screen !== 'combat') { (lost[key] ??= [0, 0, 0])[0]++; lost[key][2] += c.turn; lost[key][1] += (hp0 - (s.screen === 'gameover' ? 0 : s.player.hp)) / s.player.maxHp; }
    }
    res.push({ win: s.screen === 'victory', floor: s.floor, pact: s.pact, quest: s.quest, foe: s.run.foe, level: s.player.level, maxHp: s.player.maxHp });
  }
  const avg = k => res.reduce((a, r) => a + r[k], 0) / N;
  parentPort.postMessage({ w, res, win: res.filter(r => r.win).length / N, reach: [2, 3, 4, 5, 6].map(f => res.filter(r => r.floor >= f).length / N), turns: turns / fights, level: avg('level'), maxHp: avg('maxHp'), lost });
}
