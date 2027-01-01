// Card report: rewards are picked at random, then runs with and without each card are compared.
import { isMainThread, Worker, workerData, parentPort } from 'node:worker_threads';
import { reduce } from '../src/engine.js'; import { CLASSES, SPECIALS, SPELLS } from '../src/data.js'; import { begin, step } from './bot.mjs';
if (isMainThread) {
  const N = +process.argv[2] || 400, all = (await Promise.all(Object.keys(CLASSES).map(w => new Promise((r, j) => { const k = new Worker(new URL(import.meta.url), { workerData: { w, N } }); k.on('message', r); k.on('error', j); })))).flat();
  const avg = a => a.reduce((x, r) => x + r.score, 0) / (a.length || 1);
  console.log('floors cleared with the card taken on floor 1, minus the average of', avg(all).toFixed(2));
  console.log([...SPECIALS, ...SPELLS].map(c => { const a = all.filter(r => r.early.includes(c)); return [avg(a) - avg(all), c, a.length]; }).sort((a, b) => b[0] - a[0]).map(([d, c, n]) => (d >= 0 ? '+' : '') + d.toFixed(2) + ' ' + c + ' (' + n + ')').join('\n'));
} else {
  const { w, N } = workerData, out = [];
  for (let i = 0; i < N; i++) {
    let s = begin(w, null); const early = [];
    while (!['gameover', 'victory'].includes(s.screen)) {
      if ((s.screen === 'reward' || s.screen === 'treasure') && s.player.deck.length < 27) { const c = s.room.cards[Math.floor(Math.random() * s.room.cards.length)]; if (s.floor === 1) early.push(c.id); s = reduce(s, { type: 'TAKE_CARD', uid: c.uid }); } else s = step(s);
      if (s.floor === 5) break;   // floors 1-4 are enough to separate cards, and much quicker
    }
    out.push({ early, score: s.floor - 1 });
  }
  parentPort.postMessage(out);
}
