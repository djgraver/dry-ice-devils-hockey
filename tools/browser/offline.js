// Offline play, updates and the back button, in the real page, served from a subfolder as GitHub Pages does.
// Parts can run side by side: offline.js offline | menus | match | update. With none named it runs them all.
// "Offline" means the server is switched off. Give a web address to test that copy instead (its offline is the browser's).
const { chromium } = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '../..'),
  LIVE = process.argv.slice(2).find((a) => /^http/.test(a)),
  PARTS = process.argv.slice(2).filter((a) => !/^http/.test(a)),
  part = (n) => !PARTS.length || PARTS.includes(n),
  SUB = '/some/folder/';
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
let bump = 0, // pretend a newer version was pushed
  bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log((ok ? 'ok    ' : 'FAIL  ') + name + (ok ? '' : '  ' + JSON.stringify(more)));
};
const serve = (port = 0) =>
  new Promise((done) => {
    const s = http.createServer((q, r) => {
      const u = q.url.split('?')[0],
        f = u.startsWith(SUB) && path.join(ROOT, u.slice(SUB.length) || 'index.html');
      if (!f || !fs.existsSync(f)) return r.writeHead(404).end();
      let d = fs.readFileSync(f);
      if (bump && /sw\.js$/.test(f)) d = String(d).replace(/const V = \d+/, 'const V = 99');
      if (bump && /data\.js$/.test(f)) d = String(d).replace(/VERSION = \d+/, 'VERSION = 99');
      r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain', 'cache-control': 'max-age=600' }).end(
        d,
      );
    });
    s.listen(port, () => done(s));
  });
(async () => {
  let srv = LIVE ? null : await serve();
  const port = srv && srv.address().port,
    url = LIVE || `http://localhost:${port}${SUB}`;
  const b = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const c = await b.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
  const p = await c.newPage(),
    errs = [],
    foreign = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
  if (process.env.LOG) p.on('console', (m) => console.log('   >', m.text()));
  if (process.env.LOG) p.on('framenavigated', (f) => console.log('   nav', f.url()));
  p.on('request', (r) => /^(data|blob):/.test(r.url()) || r.url().startsWith(url) || foreign.push(r.url()));
  const title = () =>
    p.waitForFunction(() => window.UI && UI.screen !== 'load' && !document.querySelector('.load'), null, {
      timeout: 60000,
    });
  const offline = async (on) => {
    await c.setOffline(on);
    if (LIVE) return;
    if (on) {
      srv.closeAllConnections();
      await new Promise((r) => srv.close(r));
    } else srv = await serve(port);
  };
  const at = () =>
    p.evaluate(() => {
      const m = document.getElementById('modal');
      return {
        screen: document.body.dataset.view === 'play' ? 'play' : UI.screen,
        dialog: m.hidden ? '' : m.querySelector('h2').textContent,
        hash: location.hash,
        n: history.length,
      };
    });
  const settle = () => p.waitForTimeout(250);
  const act = async (a, id) => {
    await p.evaluate(
      ([a, id]) => {
        const q = [...document.querySelectorAll(`[data-act=${a}]`)].filter((e) => !id || e.dataset.id === id);
        const m = document.getElementById('modal');
        const t = q.find((e) => m.contains(e)) || q[0];
        if (!t) throw new Error('no button: ' + a + ' ' + (id || '') + ' on ' + location.hash + ' / ' + UI.screen);
        t.click();
      },
      [a, id],
    );
    await settle();
  };
  const back = async () => {
    await p.evaluate(() => history.back());
    await settle();
  };
  const is = async (name, screen, dialog = '', hash) => {
    const s = await at();
    check(
      name,
      s.screen === screen && (dialog === '*' ? s.dialog : s.dialog === dialog) && (!hash || s.hash === hash),
      s,
    );
  };

  console.log('\nInstall');
  await p.goto(url);
  await title();
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 });
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForTimeout(500);
  const sw = await p.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration(),
      k = await caches.keys(),
      c = await caches.open(k[0]);
    return { state: r.active.state, scope: r.scope, k, files: (await c.keys()).map((q) => q.url), v: DATA.VERSION };
  });
  const list = [
    ...fs
      .readFileSync(path.join(ROOT, 'sw.js'), 'utf8')
      .match(/FILES = \[([\s\S]*?)\]/)[1]
      .matchAll(/'([^']+)'/g),
  ].map((m) => new URL(m[1], url).href);
  check('service worker activated and in charge on the first visit', sw.state === 'activated' && sw.scope === url, sw);
  check(`one cache holding all ${list.length} files`, sw.k.length === 1 && list.every((f) => sw.files.includes(f)), sw);
  check('start address is in the cache', sw.files.includes(url));
  check('no update prompt on a first visit', await p.evaluate(() => document.getElementById('update').hidden));

  if (part('offline')) {
    console.log('\nOffline');
    await offline(true);
    await p.reload();
    await title();
    await is('reload offline', 'title');
    check(
      'own fonts, offline',
      await p.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length >= 2),
    );
    await p.goto('about:blank');
    await p.goto(url);
    await title();
    await is('cold start offline', 'title');
    await act('go', 'teams');
    await act('roster', 'did');
    await p.click('.pl >> nth=1');
    await settle();
    const deep = (await at()).hash;
    await p.reload();
    await title();
    await is('reload on a player, offline', 'player', '', deep);
    await back();
    await is('  back after that reload', 'roster');
    await back();
    await is('  and again', 'teams');
    await back();
    await is('  and again', 'title');
    await p.goto('about:blank');
    await p.goto(url + deep);
    await title();
    await is('opened straight at a player, offline', 'player', '', deep);
    await act('back');
    await is('  on-screen back goes to the team', 'roster');
    await back();
    await back();
    await is('  then the list, then the title', 'title');
    await p.goto('about:blank');
    await p.goto(url + '#/player?id=nobody&tid=did');
    await title();
    await is('an address that does not exist opens the title', 'title');
    // hard reload skips the service worker by design, so only the browser's own cache could answer it
    await offline(false);

    console.log('\nSlow 3G');
    const cdp = await c.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 2000,
      downloadThroughput: 50000,
      uploadThroughput: 50000,
    });
    await p.goto('about:blank');
    const t0 = Date.now();
    await p.goto(url, { waitUntil: 'commit' });
    await p.waitForSelector('.load h1');
    const shell = Date.now() - t0;
    await title();
    const full = Date.now() - t0;
    check(`first screen in ${shell} ms, game ready in ${full} ms`, shell < 1000 && full < 6000);
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  }
  if (part('menus')) {
    console.log('\nBack from every screen');
    const walk = async (name, steps, ends) => {
      await p.evaluate(() => UI.go('title'));
      await settle();
      const seen = [await at()];
      for (const s of steps) {
        await act(...s);
        seen.push(await at());
      }
      check(
        name + ': ' + seen.map((s) => s.screen).join(' > '),
        new Set(seen.map((s) => s.hash)).size === seen.length,
        seen.map((s) => s.hash),
      );
      if (ends) check('  reaches ' + ends, seen.at(-1).screen === ends, seen.at(-1));
      for (const how of [back, () => act('back')]) {
        for (let i = seen.length - 2; i >= 0; i--) {
          await how();
          const s = await at();
          if (s.hash !== seen[i].hash || s.screen !== seen[i].screen || s.dialog)
            check(`  back to ${seen[i].hash}`, false, s);
        }
        if (how === back) for (const s of steps) await act(...s);
      }
    };
    await walk(
      'quick',
      [
        ['go', 'quick'],
        ['pickteam', 'b'],
      ],
      'pick',
    );
    await walk('lines', [['go', 'quick'], ['lineup']], 'roster');
    await walk('edit', [['go', 'teams'], ['roster', 'did'], ['rosterp'], ['edit']], 'edit');
    await walk(
      'cups',
      [
        ['go', 'cups'],
        ['cup', 'lot'],
      ],
      'cupstart',
    );
    await walk('league start', [['go', 'lstart']], 'lstart');
    for (const s of ['trophies', 'controls', 'options']) await walk(s, [['go', s]], s);
    await p.evaluate(() => UI.go('title'));
    await act('go', 'lstart');
    await act('lgo');
    await is('new season', 'hub');
    await act('back');
    await is('  back skips the sign-up page', 'title');
    await walk('league', [['go', 'hub'], ['pregame']], 'pregame');
    await act('go', 'hub');
    await act('tab', 'squad');
    const n0 = (await at()).n;
    await act('tab', 'shop');
    await act('shout');
    await act('tab', 'squad');
    await p.click('.pl >> nth=0');
    await settle();
    check('tabs and redraws add no history', (await at()).n === n0 + 1, [n0, (await at()).n]);
    await back();
    await is('  back from a player returns to the tab', 'hub', '', '#/hub?tab=squad');
    await p.reload();
    await title();
    await is('  and reload stays there', 'hub', '', '#/hub?tab=squad');

    console.log('\nDialogs');
    await p.evaluate(() => {
      META.s.league.event = { e: 0, p: META.myTeam().players[0].id };
      UI.go('hub', {}, { same: true });
    });
    await settle();
    for (const how of [back, () => act('back')]) {
      await act('event');
      await is('league event opens', 'hub', '*', '#/hub/event');
      await how();
      await is('  back closes it', 'hub', '');
    }
    await p.evaluate(() => history.forward());
    await settle();
    await is('  forward opens it again', 'hub', '*');
    await act('ev', 'a');
    await is('  answering closes it', 'hub', '', '#/hub?tab=next');
    await p.evaluate(() => UI.go('title'));
    await settle();
    await act('go', 'options');
    await act('wipe');
    await p.reload();
    await title();
    await is('reload with a dialog open shows the screen under it', 'options');
    await act('wipe');
    await back();
    await is('erase: back closes it', 'options');
    check('  and erases nothing', await p.evaluate(() => !!META.s.league));
  }
  if (part('match')) {
    console.log('\nIn a match');
    await p.evaluate(() => {
      if (!META.s.league) META.newLeague('did');
      UI.go('title');
    });
    await settle();
    await act('go', 'quick');
    await act('playquick');
    await is('match on', 'play', '', '#/play');
    for (let i = 0; i < 3; i++) {
      await back();
      await is('back pauses', 'play', 'Paused', '#/play/pause');
      await back();
      await is('  back again plays on', 'play', '', '#/play');
    }
    // Chrome's own back button can jump over entries made without a tap
    await act('pause');
    await p.evaluate(() => history.go(-2));
    await settle();
    await is('a back that skips an entry still only closes pause', 'play', '', '#/play');
    await p.evaluate(() => history.go(-2));
    await settle();
    await is('  and still only pauses', 'play', 'Paused', '#/play/pause');
    await back();
    await act('pause');
    await act('phelp');
    await is('controls over pause', 'play', 'Controls', '#/play/help');
    await back();
    await is('  back to pause', 'play', 'Paused');
    await act('phelp');
    await act('back');
    await is('  on-screen back to pause', 'play', 'Paused');
    await act('back');
    await is('  on-screen back plays on', 'play', '');
    await p.evaluate(() => {
      const m = UI.scene;
      m.state = 'play';
      m.sim.phase = 'break';
      m.sim.pt = 9;
    });
    await p.waitForFunction(() => !document.getElementById('modal').hidden);
    await settle();
    await is('period break', 'play', '*', '#/play/break');
    await back();
    await is('  back starts the next period', 'play', '');
    check('  it is the second', await p.evaluate(() => UI.scene.sim.period === 2));
    await act('pause');
    await act('quit');
    await is('quit', 'quick');
    await back();
    await is('  back goes to the title, not the match', 'title');
    const end = () =>
      p.evaluate(() => {
        const m = UI.scene;
        m.state = 'play';
        m.sim.score = [3, 1];
        m.done = true;
        m.o.onEnd(m);
      });
    await act('go', 'quick');
    await act('playquick');
    await end();
    await settle();
    await is('full time', 'post');
    await p.reload();
    await title();
    await is('  reload keeps the result', 'post');
    await act('go', 'room');
    await is('locker room', 'room');
    await p.reload();
    await title();
    await is('  reload stays in there', 'room');
    await act('rm', 'tape');
    await is('  a game in there is one step deeper', 'room', '', '#/room/game');
    await back();
    await is('  back stops the game', 'room', '', '#/room');
    await back();
    await is('  back again, to the result', 'post');
    await act('playquick');
    await is('  rematch', 'play');
    await end();
    await settle();
    await back();
    await is('  back from the result', 'quick');
    await back();
    await is('  then the title', 'title');
    await act('go', 'hub');
    await act('pregame');
    await act('rit');
    await act('playleague');
    await is('league match', 'play');
    await end();
    await settle();
    await act('postdone');
    await is('  carry on', 'hub');
    await back();
    await is('  back', 'title');
    await act('go', 'cups');
    await act('cup', 'lot');
    await act('cupgo');
    await act('playcup');
    await back();
    await is('cup match, back pauses', 'play', 'Paused');
    await act('quit');
    await is('  forfeit', 'cup');
    await back();
    await is('  back', 'cups');
    await back();
    await is('  back', 'title');
    await act('learn');
    await p.reload();
    await title();
    await is('reload in the middle of a match', 'title');
  }
  if (!LIVE && part('update')) {
    console.log('\nUpdate');
    await act('go', 'teams');
    await act('roster', 'did');
    bump = 1;
    await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await p.waitForSelector('#update:not([hidden])', { timeout: 20000 });
    check('prompt shows, old version still running', (await p.evaluate(() => DATA.VERSION)) === sw.v);
    await p.screenshot({ path: path.join(__dirname, 'out/update.png') });
    await Promise.all([p.waitForNavigation(), p.click('#update')]);
    await title();
    const u = await p.evaluate(async () => ({ v: DATA.VERSION, k: await caches.keys() }));
    check('tap loads the new one and drops the old cache', u.v === 99 && u.k.length === 1 && /99$/.test(u.k[0]), u);
    await is('  on the same screen', 'roster');
  }
  check('nothing asked of any other site', !foreign.length, foreign);
  check('no page errors', !errs.length, errs);
  console.log(bad ? `\n${bad} FAILED` : '\nAll passed');
  await b.close();
  if (srv) srv.close();
  process.exitCode = bad ? 1 : 0;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
