// Minimalist cover template ("Style B", Nic 2026-12-10) — used by both onboarders:
//   partners/onboarder/SKILL.md step 5b and the game-onboarder skill step 3a.
//   import { minimalistCover } from '<repo>/partners/onboarder/minimalist-cover.mjs';
//   fs.writeFileSync('covers/<id>.minimalist.svg', minimalistCover({ ... }));
//
// gameId      — used for the gradient id
// title       — the games.json title; drawn UPPER-CASE. Two markers:
//                 '|' = the accent colour starts here (only at a natural split: 'Hedge|rows', 'Kick|back')
//                 '/' = line break (multi-word titles that won't fit one line: 'Windward/|Isles')
//               One word stays on ONE line even when that makes it smaller ('Vector|drome').
//               No '|' = one colour ('Chess', 'Serpent').
// stops       — [top, bottom]: the game's OWN rich colour, top a little lighter than bottom. Mid-tone,
//               saturated (HSL S 45–85 %, L ~45–75 %; moody games down to ~25 %). Never pastel, never black.
// ink, accent — title colours; contrast ≥ 3:1 against both stops. Dark ink on a light/mid bg,
//               cream/white + a bright accent on a deep one.
// symbolSvg   — the drawn symbol (PREFERRED): ~440–540 wide, centred on (340, 640), inside y 330–960.
// symbolDefs  — <defs> content the symbol needs; prefix every id with a short game tag
// icon        — emoji fallback, only when it passes the specific/unique/solid tests
// size        — optional title font size override (auto-fits otherwise)
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = `font-family="'Arial Black','Segoe UI Black',Arial,sans-serif" font-weight="900"`;
const EM = 0.8;          // rough Arial Black caps advance per letter, in em
const MAX_W = 590;       // keeps ≥ 45 units of margin each side

export function minimalistCover({ gameId, title, stops, ink, accent = ink, symbolSvg, symbolDefs = '', icon, size }) {
  if (!Array.isArray(stops) || stops.length !== 2) throw new Error('minimalistCover: stops must be [top, bottom]');
  const lines = title.toUpperCase().split('/');
  const longest = Math.max(...lines.map(l => [...l.replace('|', '')].length));
  const cap = [112, 100, 86][Math.min(lines.length, 3) - 1];
  const ls = 3;
  const fs = size ?? Math.min(cap, Math.floor((MAX_W - (longest - 1) * ls) / (EM * longest)));
  const gap = Math.round(fs * 1.05);
  const y0 = Math.round(190 - (lines.length - 1) * (gap / 2 - 8)); // 1 line: 190 · 2: ~150/245 · 3: ~116/206/296

  let inAccent = false;    // '|' switches to the accent for the rest of the title, across lines
  const tspans = lines.map((line, i) => {
    const parts = line.split('|');
    const segs = parts.map((p, j) => {
      if (j > 0) inAccent = true;
      return p ? `<tspan fill="${inAccent ? accent : ink}">${esc(p)}</tspan>` : '';
    }).join('');
    return `  <tspan x="340" y="${y0 + i * gap}">${segs}</tspan>`;
  }).join('\n');

  if (!symbolSvg) {
    if (!icon) throw new Error('minimalistCover needs a drawn symbolSvg or an emoji icon');
    symbolSvg = `<text x="340" y="640" text-anchor="middle" dominant-baseline="central" font-size="340">${icon}</text>`;
  }
  const gid = 'bg' + gameId.replace(/[^A-Za-z0-9]/g, '');
  return `<svg width="400" height="600" viewBox="0 0 680 1020" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${stops[0]}"/><stop offset="1" stop-color="${stops[1]}"/></linearGradient>
${symbolDefs}</defs>
<rect width="680" height="1020" fill="url(#${gid})"/>
<text text-anchor="middle" ${FONT} font-size="${fs}" letter-spacing="${ls}">
${tspans}
</text>
${symbolSvg}
</svg>
`;
}
