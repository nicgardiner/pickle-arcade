// Builds the game into one offline HTML file: node build.mjs [--dev]
// First time: npm install (in this folder). Output: game.html, which ../patch.mjs ships as the root black_knight.html
// --dev (npm run dev) instead makes the test build, ../work/black-knight-dev.html: it has the test menu (Ctrl+Shift+D) and never ships.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), dev = process.argv.includes('--dev');
const b64 = f => readFileSync(join(here, f)).toString('base64');
const art = Object.fromEntries(readdirSync(join(here, 'assets')).filter(f => f.endsWith('.avif')).sort().map(f => [f.slice(0, -5), 'data:image/avif;base64,' + b64('assets/' + f)]));
const js = await build({
  entryPoints: [join(here, 'src/app.jsx')], bundle: true, write: false, minify: !dev, format: 'iife', target: 'chrome100', charset: 'utf8', legalComments: 'none',
  jsx: 'transform', define: { 'process.env.NODE_ENV': '"production"', __DEV__: String(dev) },
  plugins: [{ name: 'art', setup(b) { b.onResolve({ filter: /^art$/ }, () => ({ path: 'art', namespace: 'art' })); b.onLoad({ filter: /.*/, namespace: 'art' }, () => ({ contents: 'export default window.BK_ART', loader: 'js' })); } }],
});
const css = await build({ entryPoints: [join(here, 'src/style.css')], bundle: true, write: false, minify: !dev, loader: { '.woff2': 'dataurl' }, target: 'chrome100' });
const page = readFileSync(join(here, 'src/index.html'), 'utf8')
  .replace('/*CSS*/', () => css.outputFiles[0].text).replace('/*ART*/', () => 'window.BK_ART=' + JSON.stringify(art)).replace('/*JS*/', () => js.outputFiles[0].text.replace(/<\/script/g, '<\\/script'));
const out = join(here, dev ? '../work/black-knight-dev.html' : 'game.html'); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, page);
console.log(`${out}\n${(page.length / 1e6).toFixed(2)} MB  sha256 ${createHash('sha256').update(readFileSync(out)).digest('hex')}`);
