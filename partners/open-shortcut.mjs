// _dev/<project>/_open/ — the shortcuts behind a Dev Shelf card's ▶ Play and 🧰 Tools buttons.
//   node partners/open-shortcut.mjs <project> "Play" <target.html>          the game itself
//   node partners/open-shortcut.mjs <project> "Level Editor" <target.html>  a tool; the name is its label
//   node partners/open-shortcut.mjs                                         check every project
// <target> is relative to _dev/<project>/; ../other-project/x.html and ../../game.html are fine.
// Lives here, not in _dev/, so partners get it. _dev/tools/open-shortcut.mjs runs this file.
// The .vbs text mirrors dsShortcutText in main.js.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEV = path.join(ROOT, '_dev');
const text = target => `' Double-click to open. Also listed on the launcher's Dev Shelf.
target = "${target}"
Set fso = CreateObject("Scripting.FileSystemObject")
root = WScript.ScriptFullName
For i = 1 To 4: root = fso.GetParentFolderName(root): Next
CreateObject("WScript.Shell").Run """" & root & "\\node_modules\\electron\\dist\\electron.exe"" """ & root & """ ""--dev-open=" & target & """", 1, False
`.replace(/\n/g, '\r\n');

export function addShortcut(project, label, target) {
  if (!label || !target) throw new Error('usage: open-shortcut.mjs <project> "Play"|"<Tool Name>" <page.html>');
  const file = path.resolve(DEV, project, target);
  if (!fs.existsSync(path.join(DEV, project))) throw new Error(`no folder _dev/${project}`);
  if (!file.startsWith(ROOT + path.sep) || !/\.html?$/i.test(file) || !fs.existsSync(file)) throw new Error(`${project}: not a page in the library: ${target}`);
  if (!/^[\w ().,&'+-]+$/.test(label)) throw new Error(`bad name: ${label}`);
  fs.mkdirSync(path.join(DEV, project, '_open'), { recursive: true });
  fs.writeFileSync(path.join(DEV, project, '_open', label + '.vbs'), text(path.relative(ROOT, file).replace(/\\/g, '/')));
}

export function check() {
  const bad = [];
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(DEV, 'devshelf.json'), 'utf8')); } catch {}
  for (const p of fs.readdirSync(DEV)) {
    const dir = path.join(DEV, p, '_open');
    if (!fs.existsSync(dir)) {
      if (!meta[p]?.buried && fs.existsSync(path.join(DEV, p, 'DEVLOG.md')) && fs.readdirSync(path.join(DEV, p)).some(f => /\.html$/.test(f))) bad.push(`${p}: has pages but no _open/`);
      continue;
    }
    const files = fs.readdirSync(dir);
    if (!files.includes('Play.vbs')) bad.push(`${p}: no _open/Play.vbs`);
    for (const f of files) {
      const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/^target = "([^"]+)"/m);
      if (!m || !fs.existsSync(path.join(ROOT, m[1]))) bad.push(`${p}/_open/${f}: target missing${m ? ' (' + m[1] + ')' : ''}`);
    }
  }
  return bad;
}

// By name, so running it through _dev/tools/open-shortcut.mjs counts too.
if (path.basename(process.argv[1] || '') === 'open-shortcut.mjs') {
  const [project, label, target] = process.argv.slice(2);
  if (project) { addShortcut(project, label, target); console.log(`✓ _dev/${project}/_open/${label}.vbs`); }
  else { const bad = check(); console.log(bad.length ? bad.map(b => '✗ ' + b).join('\n') : '✓ every _open/ shortcut works'); process.exit(bad.length ? 1 : 0); }
}
