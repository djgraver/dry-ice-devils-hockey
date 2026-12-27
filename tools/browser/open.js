// Opens the real page in Chromium for the other scripts here. Needs `npm i playwright`. Pictures go to tools/browser/out.
const { chromium } = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '../..'),
  OUT = (exports.OUT = path.join(__dirname, 'out'));
fs.mkdirSync(OUT, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
exports.open = async (o = {}) => {
  const srv = http
    .createServer((q, r) => {
      const f = path.join(ROOT, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
      fs.readFile(f, (e, d) => {
        if (e) {
          r.writeHead(404);
          r.end();
          return;
        }
        r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
        r.end(d);
      });
    })
    .listen(0);
  const port = srv.address().port;
  const b = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const c = await b.newContext({
    viewport: o.vp || { width: 412, height: 860 },
    deviceScaleFactor: o.dpr || 1,
    hasTouch: o.touch !== false,
    isMobile: o.touch !== false,
    ignoreHTTPSErrors: false,
  });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) =>
    errs.push('PAGEERR ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')),
  );
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text());
  });
  await p.addInitScript(() => {
    window.__TEST = 1;
  });
  await p.goto('http://localhost:' + port + '/');
  await p
    .waitForFunction(() => window.UI && UI.screen === 'title', null, { timeout: 60000 })
    .catch(() => errs.push('no title'));
  return {
    p,
    errs,
    close: async () => {
      await b.close();
      srv.close();
    },
  };
};
