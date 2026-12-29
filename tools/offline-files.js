// Checks the offline list in sw.js before a push: every file is there, nothing the page uses is left out,
// nothing comes from another site, and the version matches the game's.
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..'),
  read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sw = read('sw.js'),
  html = read('index.html'),
  css = read('style.css'),
  bad = [];
const list = [...sw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
for (const f of list) if (f !== './' && !fs.existsSync(path.join(ROOT, f))) bad.push('listed but missing: ' + f);
const used = [
  ...[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]),
  ...[...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1].replace(/['"]/g, '')),
  ...JSON.parse(read('manifest.webmanifest')).icons.map((i) => i.src),
  ...fs.readdirSync(path.join(ROOT, 'js')).map((f) => 'js/' + f),
  './',
  'index.html',
];
for (const f of new Set(used)) {
  if (/^(https?:)?\/\//.test(f)) bad.push('from another site: ' + f);
  else if (!list.includes(f)) bad.push('used but not listed: ' + f);
}
if (/@import/.test(css)) bad.push('style.css imports another sheet');
const v = [sw.match(/const V = (\d+)/)[1], read('js/data.js').match(/VERSION = (\d+)/)[1]];
if (v[0] !== v[1]) bad.push(`sw.js is version ${v[0]} but the game is version ${v[1]}`);
console.log(bad.length ? bad.join('\n') : `${list.length} files, version ${v[0]}, all good`);
process.exitCode = bad.length ? 1 : 0;
