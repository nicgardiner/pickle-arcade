'use strict';
// Cover SVG → cached WebP bitmap, drawn in a hidden helper window.
//
// Covers are big SVGs (up to 660 KB, many with embedded images). Drawing one costs the
// page that shows it 50-500 ms, so a wall-wide style switch froze the launcher for ~7 s.
// Only a page can draw an SVG, so a hidden window (its own process) does it once per
// cover + size; the launcher just loads the finished bitmap.
//
// Files: <userData>/cover-thumbs/<sha1 of the SVG>-<width>.webp. Keyed by CONTENT, so the
// active `<id>.svg` and the `<id>.<variant>.svg` it was copied from share one bitmap, and
// an edited cover can never show a stale one.
const { BrowserWindow } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IDLE_MS = 30000;      // close the helper after this long without work
const JOB_TIMEOUT_MS = 15000;

const PAGE = `<!doctype html><script>
async function bake(svg, w) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas');
    c.width = w; c.height = Math.round(w * img.naturalHeight / img.naturalWidth);
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);  // CPU canvas: leaves the GPU to the launcher
    return c.toDataURL('image/webp', 0.9);
  } finally { URL.revokeObjectURL(url); }
}
</script>`;

const roundWidth = w => Math.min(1024, Math.max(128, Math.ceil(Number(w) / 128) * 128)) || 256;

function createCoverThumbs(dir) {
  fs.mkdirSync(dir, { recursive: true });
  let win = null, loaded = null, idleTimer = null, pumping = false;
  const jobs = new Map();   // file name → { svg, w, urgent, promise, resolve }

  function closeHelper() {
    if (win && !win.isDestroyed()) win.destroy();
    win = loaded = null;
  }
  function helper() {
    if (win && !win.isDestroyed()) return loaded;
    win = new BrowserWindow({ show: false, width: 200, height: 200, skipTaskbar: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    win.webContents.on('render-process-gone', closeHelper);
    loaded = win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE)).then(() => {
      try { os.setPriority(win.webContents.getOSProcessId(), os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
    });
    return loaded;
  }
  async function bake(job) {
    await helper();
    const url = await win.webContents.executeJavaScript(`bake(${JSON.stringify(job.svg.toString('utf8'))},${job.w})`);
    if (!/^data:image\/webp;base64,/.test(url)) throw new Error('no bitmap');
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  }
  async function pump() {
    if (pumping) return;
    pumping = true;
    clearTimeout(idleTimer);
    while (jobs.size) {
      // Covers someone is waiting to see go first, in the order they were asked for.
      const [name, job] = [...jobs].find(([, j]) => j.urgent) || jobs.entries().next().value;
      let out = null, timer;
      try {
        out = await Promise.race([bake(job),
          new Promise((_, no) => { timer = setTimeout(() => no(new Error('timed out')), JOB_TIMEOUT_MS); })]);
        const file = path.join(dir, name);
        await fs.promises.writeFile(file + '.tmp', out);
        await fs.promises.rename(file + '.tmp', file);
      } catch (e) {
        console.warn('[cover-thumbs]', name, e.message);
        if (!out) closeHelper();   // wedged or crashed: the next job gets a fresh one
      }
      clearTimeout(timer);
      jobs.delete(name);
      job.resolve(out);
    }
    pumping = false;
    idleTimer = setTimeout(closeHelper, IDLE_MS);
  }

  const nameFor = (svg, w) => `${crypto.createHash('sha1').update(svg).digest('hex')}-${w}.webp`;

  // SVG bytes → WebP bytes at least `w` px wide, or null (caller falls back to the SVG).
  async function get(svg, w, { urgent = true } = {}) {
    w = roundWidth(w);
    const name = nameFor(svg, w);
    try { return await fs.promises.readFile(path.join(dir, name)); } catch {}
    let job = jobs.get(name);
    if (!job) {
      job = { svg, w, urgent };
      job.promise = new Promise(r => { job.resolve = r; });
      jobs.set(name, job);
    }
    job.urgent = job.urgent || urgent;
    pump();
    return job.promise;
  }

  // Draw every cover in the folders ahead of time, so switching styles finds them ready,
  // then drop bitmaps whose cover no longer exists. `hold()` true = wait (a game is running).
  async function prewarm(coverDirs, w, hold) {
    const live = new Set();
    for (const d of coverDirs) {
      for (const f of (await fs.promises.readdir(d).catch(() => [])).filter(n => n.endsWith('.svg'))) {
        while (hold()) await new Promise(r => setTimeout(r, 3000));
        const svg = await fs.promises.readFile(path.join(d, f)).catch(() => null);
        if (!svg) return;      // folder changing under us: don't prune on a partial list
        const name = nameFor(svg, roundWidth(w));
        live.add(name.slice(0, 40));
        if (!fs.existsSync(path.join(dir, name))) await get(svg, w, { urgent: false });
      }
    }
    if (!live.size) return;
    for (const f of await fs.promises.readdir(dir)) {
      if (/^[0-9a-f]{40}-\d+\.webp$/.test(f) && !live.has(f.slice(0, 40))) await fs.promises.rm(path.join(dir, f), { force: true });
    }
  }

  return { get, prewarm };
}

module.exports = { createCoverThumbs };
