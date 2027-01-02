/* dub-import.js — Dub Club's main-process half: getting a video off the web, and saving a finished dub.
 *
 * WHY yt-dlp: YouTube stopped handing out plain stream URLs, and yt-dlp is the only thing that keeps up. It is
 * never bundled (a frozen copy rots); it is fetched on first use, checked against the release's SHA2-256SUMS,
 * and refreshed by itself.
 *
 * HOW IT SURVIVES A FORMAT CHANGE — every import walks this ladder and stops at the first rung that works; the
 * rung that worked is remembered and tried first next time:
 *   1. one ready-made file with picture and sound together (format 18)
 *   2. picture and sound as two files, joined here (joinMp4, no ffmpeg)
 *   3. a newer yt-dlp, then its nightly build — fixes land there within a day of YouTube breaking something
 *   4. the clients that need no JavaScript engine
 * A link does not have to be YouTube: any public site yt-dlp can read works, and so does a direct video file.
 *
 *   const dub = require('./dub-import.js')({ app, net, shell, ipcMain, channel: 'dub-' })
 */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');

const MAX_BYTES = 250 * 1024 * 1024, MAX_SECONDS = 3 * 60 * 60;
const ASSET = process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp_linux';
const REPO = { stable: 'yt-dlp/yt-dlp', nightly: 'yt-dlp/yt-dlp-nightly-builds' };
const STALE_MS = 7 * 24 * 3600e3;        // look for a newer stable build weekly…
const FORCE_MS = 6 * 3600e3;             // …and, when imports are failing, at most this often
const TOOL_MAX_BYTES = 60 * 1024 * 1024;

const FORMATS = {
  whole: '18/best[protocol^=http][vcodec^=avc1][acodec^=mp4a][ext=mp4]/best[protocol^=http][height<=720][acodec!=none][vcodec!=none]/best[protocol^=http][acodec!=none][vcodec!=none]' +
         '/best[protocol^=http][ext=mp4]/best[protocol^=http][ext=webm]',       // direct files don't say what is inside
  split: ['avc1', 'av01'].map((c) => `bv[protocol^=http][ext=mp4][vcodec^=${c}][height<=480]`).join('/') +
         '/bv[protocol^=http][ext=mp4][height<=1080],140/ba[protocol^=http][ext=m4a]',
};
const CLIENTS = 'default,mweb', CLIENTS_NOJS = 'android,android_vr';

// ── links ────────────────────────────────────────────────────────────────────
/** What a player may paste → { id, url } (YouTube) or { url } (any other public site), else null. */
function parseLink(input) {
  const raw = String(input || '').trim(), okId = (s) => (/^[A-Za-z0-9_-]{11}$/.test(s || '') ? s : null);
  const yt = (id) => (okId(id) ? { id, url: 'https://www.youtube.com/watch?v=' + id } : null);
  if (!raw || raw.length > 2000 || /\s/.test(raw)) return null;
  if (!/[:/.]/.test(raw)) return yt(raw);
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/]+\.[^/]+:\d/.test(raw) ? raw : 'https://' + raw); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') return yt(u.pathname.slice(1).split('/')[0]);
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') return yt(u.searchParams.get('v'));
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
    return m ? yt(m[1]) : null;
  }
  // Names only, public only: nothing on this computer or the home network.
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host) || /\.(local|localhost|internal|lan|home|test|arpa)$/.test(host)) return null;
  if (u.username || u.password) return null;
  return { url: u.href };
}

/** yt-dlp says why it failed in prose. Name the cases a player can act on; the rest is "couldn't read it". */
function errorOf(r) {
  const t = String((r.err || '') + ' ' + (r.out || ''));
  if (/Sign in to confirm|not a bot|confirm your age|age.?restricted|inappropriate for some users/i.test(t)) return 'yt-blocked';
  if (/Private video|members[- ]only|video is unavailable|has been removed|no longer available|account associated .* terminated|Video unavailable/i.test(t)) return 'yt-unavailable';
  if (/logged-in|login required|--cookies/i.test(t)) return 'link-login';
  if (/Unsupported URL|no video|DRM/i.test(t)) return 'link-unsupported';
  if (/live event will begin|is currently live|premieres in/i.test(t)) return 'yt-live';
  if (/larger than max-filesize/i.test(t)) return 'too-big';
  if (/Requested format is not available/i.test(t)) return 'yt-no-progressive';
  if (/HTTP Error 403|\bForbidden\b/i.test(t)) return 'yt-403';                   // before the network line: it is worded as a failed download
  if (/HTTP Error 404/i.test(t)) return 'yt-unavailable';
  if (/Unable to download|Temporary failure|getaddrinfo|timed out|Connection (reset|refused|aborted)|Network is unreachable/i.test(t)) return 'yt-network';
  return 'yt-failed';
}
// These mean the video or the connection, not the format: no other way in would help.
const FINAL = new Set(['yt-unavailable', 'yt-live', 'too-big', 'too-long', 'yt-network', 'link-unsupported', 'link-login', 'cancelled']);

// ── MP4 joiner ───────────────────────────────────────────────────────────────
/** Picture-only MP4 + sound-only MP4 (fragmented, as sites serve them, or plain) → one ordinary MP4. */
function joinMp4(video, audio) {
  const v = readTrack(video, 'vide'), a = readTrack(audio, 'soun');
  const TS = 1000, durOf = (t) => t.samples.reduce((n, s) => n + s.dur, 0) / t.timescale;
  const dur = Math.max(durOf(v), durOf(a));
  // about one second of picture, then the same second of sound, and so on
  const chunks = (t) => { const out = []; let at = 0, cur = null;
    for (const s of t.samples) { if (!cur || at / t.timescale - cur.t >= 1) out.push(cur = { t: at / t.timescale, track: t, samples: [] }); cur.samples.push(s); at += s.dur; } return (t.chunks = out); };
  const order = [...chunks(v), ...chunks(a)].sort((x, y) => x.t - y.t || (x.track === v ? -1 : 1));
  const ftyp = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomiso2avc1mp41'));
  const moov = () => box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(TS), u32(Math.round(dur * TS)), u32(0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(3)),
    trak(v, 1, TS), trak(a, 2, TS));
  let at = ftyp.length + moov().length + 8;                                       // offsets don't change the size of moov
  for (const c of order) { c.offset = at; for (const s of c.samples) at += s.size; }
  const data = []; for (const c of order) for (const s of c.samples) data.push(c.track.buf.subarray(s.at, s.at + s.size));
  const body = Buffer.concat(data);
  return Buffer.concat([ftyp, moov(), u32(body.length + 8), Buffer.from('mdat'), body]);
}
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n & 0xffff); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const box = (type, ...parts) => { const b = Buffer.concat(parts); return Buffer.concat([u32(b.length + 8), Buffer.from(type, 'latin1'), b]); };
const full = (type, ver, flags, ...parts) => box(type, u32((ver << 24) | flags), ...parts);
const MATRIX = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));
function* boxes(b, from, to) {
  for (let p = from; p + 8 <= to;) {
    let size = b.readUInt32BE(p), head = 8; const type = b.toString('latin1', p + 4, p + 8);
    if (size === 1) { size = Number(b.readBigUInt64BE(p + 8)); head = 16; } else if (size === 0) size = to - p;
    if (size < head || p + size > to) throw new Error('mp4-bad-box');
    yield { type, start: p, body: p + head, end: p + size }; p += size;
  }
}
const find = (b, from, to, ...names) => { let r = null; for (const n of names) { r = null; for (const x of boxes(b, from, to)) if (x.type === n) { r = x; break; } if (!r) return null; from = r.body; to = r.end; } return r; };
const raw = (b, x) => b.subarray(x.start, x.end);
function readTrack(buf, kind) {
  const moov = find(buf, 0, buf.length, 'moov'); if (!moov) throw new Error('mp4-no-moov');
  for (const t of boxes(buf, moov.body, moov.end)) {
    if (t.type !== 'trak') continue;
    const mdia = find(buf, t.body, t.end, 'mdia'), hdlr = find(buf, mdia.body, mdia.end, 'hdlr');
    if (buf.toString('latin1', hdlr.body + 8, hdlr.body + 12) !== kind) continue;
    const mdhd = find(buf, mdia.body, mdia.end, 'mdhd'), minf = find(buf, mdia.body, mdia.end, 'minf'), stbl = find(buf, minf.body, minf.end, 'stbl');
    const tkhd = find(buf, t.body, t.end, 'tkhd'), id = buf.readUInt32BE(tkhd.body + (buf[tkhd.body] ? 20 : 12));
    const elst = find(buf, t.body, t.end, 'edts', 'elst');
    const track = { buf, kind, timescale: buf.readUInt32BE(mdhd.body + (buf[mdhd.body] ? 20 : 12)), size: buf.subarray(tkhd.end - 8, tkhd.end),
      hdlr: raw(buf, hdlr), stsd: raw(buf, find(buf, stbl.body, stbl.end, 'stsd')), head: raw(buf, find(buf, minf.body, minf.end, kind === 'vide' ? 'vmhd' : 'smhd')),
      dinf: raw(buf, find(buf, minf.body, minf.end, 'dinf')), samples: [], mediaTime: 0 };
    if (elst) for (let i = 0, n = buf.readUInt32BE(elst.body + 4), v1 = buf[elst.body]; i < n; i++) {
      const p = elst.body + 8 + i * (v1 ? 20 : 12), m = v1 ? Number(buf.readBigInt64BE(p + 8)) : buf.readInt32BE(p + 4); if (m > 0) { track.mediaTime = m; break; } }
    plainSamples(track, stbl); fragmentSamples(track, moov, id);
    if (!track.samples.length) throw new Error('mp4-no-samples');
    const last = track.samples[track.samples.length - 1]; if (last.at + last.size > buf.length) throw new Error('mp4-cut-short');
    return track;
  }
  throw new Error('mp4-no-' + kind);
}
function plainSamples(t, stbl) {
  const b = t.buf, get = (n) => find(b, stbl.body, stbl.end, n), sz = get('stsz'); if (!sz) return;
  const n = b.readUInt32BE(sz.body + 8), same = b.readUInt32BE(sz.body + 4); if (!n) return;
  const runs = (x, w, f) => { if (x) for (let i = 0, c = b.readUInt32BE(x.body + 4); i < c; i++) f(x.body + 8 + i * w, i); };
  const s = Array.from({ length: n }, (_, i) => ({ size: same || b.readUInt32BE(sz.body + 12 + i * 4), dur: 0, cts: 0, key: true, at: 0 }));
  let k = 0; runs(get('stts'), 8, (p) => { for (let c = b.readUInt32BE(p); c-- && k < n;) s[k++].dur = b.readUInt32BE(p + 4); });
  k = 0; runs(get('ctts'), 8, (p) => { for (let c = b.readUInt32BE(p); c-- && k < n;) s[k++].cts = b.readInt32BE(p + 4); });
  const ss = get('stss'); if (ss) { s.forEach((x) => { x.key = false; }); runs(ss, 4, (p) => { const x = s[b.readUInt32BE(p) - 1]; if (x) x.key = true; }); }
  const off = [], sc = []; runs(get('stco'), 4, (p) => off.push(b.readUInt32BE(p))); runs(get('co64'), 8, (p) => off.push(Number(b.readBigUInt64BE(p))));
  runs(get('stsc'), 12, (p) => sc.push([b.readUInt32BE(p), b.readUInt32BE(p + 4)]));
  k = 0; off.forEach((o, i) => { let per = 0; for (const [first, c] of sc) if (first <= i + 1) per = c; for (; per-- && k < n;) { s[k].at = o; o += s[k++].size; } });
  t.samples.push(...s);
}
function fragmentSamples(t, moov, id) {
  const b = t.buf; let D = { dur: 0, size: 0, flags: 0 };
  const mvex = find(b, moov.body, moov.end, 'mvex');
  if (mvex) for (const x of boxes(b, mvex.body, mvex.end)) if (x.type === 'trex' && b.readUInt32BE(x.body + 4) === id) D = { dur: b.readUInt32BE(x.body + 12), size: b.readUInt32BE(x.body + 16), flags: b.readUInt32BE(x.body + 20) };
  for (const m of boxes(b, 0, b.length)) if (m.type === 'moof') for (const f of boxes(b, m.body, m.end)) {
    if (f.type !== 'traf') continue;
    const h = find(b, f.body, f.end, 'tfhd'), fl = b.readUInt32BE(h.body) & 0xffffff; if (b.readUInt32BE(h.body + 4) !== id) continue;
    let p = h.body + 8, base = m.start; const d = { ...D };
    if (fl & 1) { base = Number(b.readBigUInt64BE(p)); p += 8; } if (fl & 2) p += 4;
    if (fl & 8) { d.dur = b.readUInt32BE(p); p += 4; } if (fl & 0x10) { d.size = b.readUInt32BE(p); p += 4; } if (fl & 0x20) d.flags = b.readUInt32BE(p);
    let at = base;
    for (const r of boxes(b, f.body, f.end)) {
      if (r.type !== 'trun') continue;
      const rf = b.readUInt32BE(r.body) & 0xffffff, n = b.readUInt32BE(r.body + 4); let q = r.body + 8, first = null;
      if (rf & 1) { at = base + b.readInt32BE(q); q += 4; } if (rf & 4) { first = b.readUInt32BE(q); q += 4; }
      for (let i = 0; i < n; i++) {
        const s = { dur: d.dur, size: d.size, cts: 0, at }; let g = i === 0 && first != null ? first : d.flags;
        if (rf & 0x100) { s.dur = b.readUInt32BE(q); q += 4; } if (rf & 0x200) { s.size = b.readUInt32BE(q); q += 4; }
        if (rf & 0x400) { g = b.readUInt32BE(q); q += 4; } if (rf & 0x800) { s.cts = b.readInt32BE(q); q += 4; }
        s.key = !(g & 0x10000); at += s.size; t.samples.push(s);
      }
    }
  }
}
function trak(t, id, TS) {
  const s = t.samples, total = s.reduce((n, x) => n + x.dur, 0), dur = Math.round(total / t.timescale * TS);
  const rle = (vals) => { const out = []; for (const v of vals) { const l = out[out.length - 1]; if (l && l[1] === v) l[0]++; else out.push([1, v]); } return out; };
  const table = (type, rows, ver) => full(type, ver || 0, 0, u32(rows.length), ...rows.map((r) => Buffer.concat(r.map(u32))));
  const lens = t.chunks.map((c) => c.samples.length), stsc = lens.map((n, i) => [i + 1, n, 1]).filter((r, i) => !i || lens[i - 1] !== r[1]);
  const stbl = [t.stsd, table('stts', rle(s.map((x) => x.dur)))];
  if (s.some((x) => x.cts)) stbl.push(table('ctts', rle(s.map((x) => x.cts)), 1));
  if (!s.every((x) => x.key)) stbl.push(table('stss', s.flatMap((x, i) => (x.key ? [[i + 1]] : []))));
  stbl.push(table('stsc', stsc), full('stsz', 0, 0, u32(0), u32(s.length), ...s.map((x) => u32(x.size))), table('stco', t.chunks.map((c) => [c.offset || 0])));
  const vid = t.kind === 'vide';
  return box('trak',
    full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(dur), Buffer.alloc(8), u16(0), u16(0), u16(vid ? 0 : 0x100), u16(0), MATRIX, t.size),
    box('edts', full('elst', 0, 0, u32(1), u32(Math.round((total - t.mediaTime) / t.timescale * TS)), u32(t.mediaTime), u32(0x10000))),
    box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(t.timescale), u32(total), u16(0x55c4), u16(0)), t.hdlr, box('minf', t.head, t.dinf, box('stbl', ...stbl))));
}

// ── the importer ─────────────────────────────────────────────────────────────
module.exports = function dubImport({ app, net, shell, ipcMain, channel }) {
  const dir = () => path.join(app.getPath('userData'), 'tools'), exePath = () => path.join(dir(), ASSET), metaPath = () => path.join(dir(), 'yt-dlp.json');
  const meta = () => { try { return JSON.parse(fs.readFileSync(metaPath(), 'utf8')) || {}; } catch { return {}; } };
  const saveMeta = (m) => { try { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(metaPath(), JSON.stringify({ ...meta(), ...m }, null, 2)); } catch {} };

  async function get(url) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await net.fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'PickleArcade', accept: 'application/octet-stream, application/json, text/plain' } });
      if (!r.ok) throw new Error('HTTP ' + r.status); return r;
    } finally { clearTimeout(timer); }
  }
  /** Install one release. No published checksum, no install. */
  async function install(repo, tag, notify) {
    const base = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/`;
    const row = (await (await get(base + 'SHA2-256SUMS')).text()).split('\n').map((l) => l.trim()).find((l) => l.endsWith(' ' + ASSET) || l.endsWith('*' + ASSET));
    const want = row ? row.split(/\s+/)[0].toLowerCase() : ''; if (!/^[a-f0-9]{64}$/.test(want)) throw new Error('ytdlp-nochecksum');
    const res = await get(base + ASSET), total = Number(res.headers.get('content-length')) || 0, reader = res.body.getReader(), parts = [];
    let got = 0, last = -1;
    for (;;) {
      let c; try { c = await Promise.race([reader.read(), new Promise((_, no) => setTimeout(() => no(new Error('ytdlp-stalled')), 30000))]); }
      catch (e) { reader.cancel().catch(() => {}); throw e; }
      if (c.done) break;
      got += c.value.length; if (got > TOOL_MAX_BYTES) { reader.cancel().catch(() => {}); throw new Error('ytdlp-toobig'); }
      parts.push(Buffer.from(c.value));
      const pct = total ? Math.min(99, Math.round(got / total * 100)) : 0; if (pct !== last) { last = pct; notify({ stage: 'setup', pct, bytes: got, total }); }
    }
    const buf = Buffer.concat(parts, got);
    if (crypto.createHash('sha256').update(buf).digest('hex') !== want) throw new Error('ytdlp-badchecksum');
    fs.mkdirSync(dir(), { recursive: true });
    const dest = exePath(), tmp = dest + '.new'; fs.writeFileSync(tmp, buf); try { fs.chmodSync(tmp, 0o755); } catch {}
    try { fs.rmSync(dest, { force: true }); fs.renameSync(tmp, dest); }
    catch (e) { fs.rmSync(tmp, { force: true }); if (!fs.existsSync(dest)) throw e; return false; }       // Windows won't replace a running exe
    saveMeta({ version: tag, installedAt: Date.now() }); return true;
  }
  /** Make sure there is a downloader. `want`: 'fresh' = weekly check · 'stable' / 'nightly' = look now. → true if it changed. */
  async function provision(want, notify) {
    const have = fs.existsSync(exePath()), m = meta();
    if (have && want === 'fresh' && m.checkedAt && Date.now() - m.checkedAt < STALE_MS) return false;
    const repo = REPO[want === 'nightly' ? 'nightly' : 'stable'];
    let tag; try { tag = String((await (await get(`https://api.github.com/repos/${repo}/releases/latest`)).json()).tag_name || ''); } catch {}
    if (!tag) { if (have) return false; throw new Error('ytdlp-offline'); }
    saveMeta({ checkedAt: Date.now() });
    if (have && m.version && tag <= m.version) return false;                      // tags are dates, so a newer nightly is never undone
    notify({ stage: 'setup', pct: 0 });
    try { return await install(repo, tag, notify); } catch (e) { if (have) return false; throw e; }
  }
  let pending = null;
  const ensure = (want, notify) => pending || (pending = provision(want, notify).finally(() => { pending = null; }));

  let child = null, cancelled = false;
  function run(args, { stallMs = 45000, onLine } = {}) {
    // Arguments go as an array, no shell. YouTube needs a JS engine for its player script; our own executable is one.
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '' };
    return new Promise((resolve) => {
      let out = '', err = '', rest = '', timer, c;
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => { err += ' timed out'; c.kill(); }, stallMs); };
      const done = (code) => { clearTimeout(timer); if (child === c) child = null; if (rest && onLine) onLine(rest); resolve({ code, out, err }); };
      try { c = child = spawn(exePath(), args, { windowsHide: true, env }); } catch (e) { resolve({ code: -1, out, err: String(e) }); return; }
      arm(); c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8');
      c.stdout.on('data', (d) => { arm(); if (out.length < 262144) out += d; if (onLine) { const l = (rest + d).split(/\r?\n/); rest = l.pop(); l.forEach(onLine); } });
      c.stderr.on('data', (d) => { arm(); if (err.length < 16384) err += d; });
      c.on('error', (e) => { err += ' ' + e.message; done(-1); }); c.on('close', done);
    });
  }
  const common = (clients) => ['--ignore-config', '--no-playlist', '--no-warnings', '--no-color', '--fixup', 'never', '--socket-timeout', '15', '--retries', '3',
    '--js-runtimes', 'node:' + process.execPath, '--extractor-args', 'youtube:player_client=' + clients, '--cache-dir', path.join(dir(), 'cache')];

  /** Walk the ladder. `job(route, clients)` → the yt-dlp arguments. → { ok, r, route } or { error, tried }. */
  async function climb(job, notify, opts = {}) {
    cancelled = false;
    try { await ensure('fresh', notify); } catch (e) { return { error: (/ytdlp-(offline|nochecksum|badchecksum|toobig)/.exec(e.message) || ['ytdlp-setup'])[0] }; }
    let first = null, tried = 0;
    const attempt = async (route, clients) => {
      if (cancelled) return { error: 'cancelled' };
      if (tried++) notify({ stage: 'retry', n: tried });
      const args = job(route, clients); let r = await run(args, opts);
      if (r.code && errorOf(r) === 'yt-403' && !cancelled) r = await run(args, opts);                        // often just a hiccup
      if (cancelled) return { error: 'cancelled' };
      if (!r.code) { if (opts.route !== route) saveMeta({ route }); return { ok: true, r, route }; }
      const error = errorOf(r); first = first || error; return FINAL.has(error) ? { error } : null;
    };
    const routes = opts.routes || (meta().route === 'split' ? ['split', 'whole'] : ['whole', 'split']);
    const both = async () => { for (const x of routes) { const a = await attempt(x, CLIENTS); if (a) return a; } return null; };
    let a = await both(); if (a) return a;
    for (const want of ['stable', 'nightly']) {
      if (Date.now() - (meta()[want + 'ForcedAt'] || 0) < FORCE_MS) continue;
      saveMeta({ [want + 'ForcedAt']: Date.now() });
      if (await ensure(want, notify).catch(() => false)) { a = await both(); if (a) return a; }
    }
    a = await attempt('whole', CLIENTS_NOJS);
    return a && a.ok ? a : { error: first, tried };                                                          // the first error is the true one
  }

  async function probe(input, notify = () => {}, opts) {
    const link = parseLink(input); if (!link) return { ok: false, error: 'not-a-link' };
    const F = ['title', 'duration', 'filesize,filesize_approx', 'is_live', 'uploader', 'thumbnail'];
    const a = await climb((route, clients) => [...common(clients), '--simulate', '-f', FORMATS[route], ...F.flatMap((f) => ['--print', `%(${f})j`]), link.url], notify, opts);
    if (!a.ok) return { ok: false, error: a.error };
    const rows = a.r.out.split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } });
    const files = []; for (let i = 0; i < rows.length; i += F.length) files.push(rows.slice(i, i + F.length));   // the split route prints one block per file
    const [title, duration, , live, uploader, thumb] = files[0] || [], size = files.reduce((n, f) => n + (Number(f[2]) || 0), 0);
    if (live === true) return { ok: false, error: 'yt-live' };
    if (duration > MAX_SECONDS) return { ok: false, error: 'too-long' };
    if (size > MAX_BYTES) return { ok: false, error: 'too-big' };
    return { ok: true, id: link.id || null, title: String(title || link.id || new URL(link.url).hostname).slice(0, 200), lengthSeconds: Math.round(Number(duration) || 0), sizeBytes: size,
      uploader: String(uploader || '').slice(0, 120), thumbnail: link.id ? `https://i.ytimg.com/vi/${link.id}/mqdefault.jpg` : /^https:/.test(thumb || '') ? String(thumb) : '' };
  }

  async function fetchVideo(input, notify = () => {}, opts) {
    const link = parseLink(input); if (!link) return { ok: false, error: 'not-a-link' };
    const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'dubclub-'));
    let last = -1, before = 0, prev = 0;
    const onLine = (line) => {
      const w = /Sleeping (\d+)[\d.]* seconds as required/.exec(line); if (w) return notify({ stage: 'wait', seconds: Number(w[1]) });
      const m = /^DUBPROG\s+(\d+|NA)\s+(\d+|NA)/.exec(line); if (!m) return;
      const bytes = Number(m[1]) || 0, total = Number(m[2]) || 0; if (bytes < prev) before += prev; prev = bytes;   // a second file started
      const pct = total ? Math.min(99, Math.round((before + bytes) / (before + total) * 100)) : Math.min(95, Math.round(bytes / (40 << 20) * 100));
      if (pct > last) { last = pct; notify({ pct, bytes: before + bytes, total: before + total }); }
    };
    try {
      const a = await climb((route, clients) => {
        for (const f of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, f), { force: true }); last = -1; before = prev = 0;
        return [...common(clients), '-f', FORMATS[route], '--max-filesize', String(MAX_BYTES), '--no-part', '--no-mtime', '--newline',
          '--progress-template', 'DUBPROG %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s',
          '-o', path.join(tmp, route === 'split' ? 'part%(autonumber)s.%(ext)s' : 'scene.%(ext)s'), link.url];
      }, notify, { stallMs: 60000, onLine, ...opts });
      if (!a.ok) return { ok: false, error: a.error };
      const files = fs.readdirSync(tmp).filter((f) => /\.(mp4|m4v|m4a|webm|mkv|mov)$/i.test(f)).sort().map((f) => path.join(tmp, f));
      if (!files.length) return { ok: false, error: /max-filesize/.test(a.r.out + a.r.err) ? 'too-big' : 'yt-failed' };
      if (files.reduce((n, f) => n + fs.statSync(f).size, 0) > MAX_BYTES) return { ok: false, error: 'too-big' };
      const buffer = a.route === 'split' && files.length > 1 ? joinMp4(fs.readFileSync(files[0]), fs.readFileSync(files[1])) : fs.readFileSync(files[0]);
      notify({ pct: 100, bytes: buffer.length, total: buffer.length });
      return { ok: true, buffer, id: link.id || null, route: a.route };
    } catch (e) { return { ok: false, error: /^mp4-/.test(e.message) ? 'yt-no-progressive' : String(e.message || e).slice(0, 200) }; }
    finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }
  }

  async function search(o = {}, notify = () => {}) {
    const terms = String(o.query || '').replace(/[\x00-\x1f"]/g, ' ').trim().slice(0, 80); if (!terms) return { ok: false, error: 'empty-query' };
    const rows = Math.min(24, Math.max(1, Number(o.rows) || 12));
    const a = await climb((_, clients) => [...common(clients), '--flat-playlist', '--skip-download', ...['id', 'title', 'duration', 'channel,uploader'].flatMap((f) => ['--print', `%(${f})j`]), `ytsearch${rows}:${terms}`],
      notify, { routes: ['whole'] });
    if (!a.ok) return { ok: false, error: a.error };
    const v = a.r.out.split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }), items = [];
    for (let i = 0; i + 3 < v.length; i += 4) if (/^[A-Za-z0-9_-]{11}$/.test(v[i] || '')) items.push({ id: v[i], title: String(v[i + 1] || v[i]).slice(0, 200), seconds: Math.round(Number(v[i + 2]) || 0), note: String(v[i + 3] || '').slice(0, 60), thumb: `https://i.ytimg.com/vi/${v[i]}/mqdefault.jpg` });
    return { ok: true, items };
  }

  /** Save a finished dub to Downloads and show it. */
  async function exportClip(hint, data) {
    try {
      if (!data) return { ok: false, error: 'no data' };
      const stem = String(hint == null ? '' : hint).replace(/\.webm$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').replace(/^\.+/, '').trim().slice(0, 48) || 'dub';
      const to = app.getPath('downloads'); let dest = path.join(to, stem + '.webm'), i = 2;
      while (fs.existsSync(dest)) dest = path.join(to, `${stem} (${i++}).webm`);
      fs.writeFileSync(dest, Buffer.from(data)); try { shell.showItemInFolder(dest); } catch {}
      return { ok: true, path: dest };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }
  const cancel = () => { cancelled = true; if (child) child.kill(); return { ok: true }; };

  if (ipcMain) {
    const tell = (e) => (p) => { try { if (!e.sender.isDestroyed()) e.sender.send(channel + 'scene-progress', p); } catch {} };
    ipcMain.handle(channel + 'yt-probe', (e, url) => probe(url, tell(e)));
    ipcMain.handle(channel + 'yt-import', (e, url) => fetchVideo(url, tell(e)));
    ipcMain.handle(channel + 'yt-search', (e, o) => search(o, tell(e)));
    ipcMain.handle(channel + 'yt-cancel', cancel);
    ipcMain.handle(channel + 'export-clip', (_, hint, data) => exportClip(hint, data));
  }
  return { probe, fetchVideo, search, exportClip, cancel, provision, meta };
};
Object.assign(module.exports, { parseLink, errorOf, joinMp4 });
