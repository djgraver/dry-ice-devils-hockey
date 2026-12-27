// full-length games through the real page with key events, clock stepped by hand. node full-game.js tag w h touch mode seed
const { open, OUT } = require('./open.js');
const [tag, w, h, touch, mode, seed] = process.argv.slice(2);
(async () => {
  const s = await open({ vp: { width: +w, height: +h }, touch: touch === '1' });
  const p = s.p;
  const T0 = Date.now();
  await p.evaluate(() => {
    window.__STOP = 1;
  });
  if (mode === 'league') {
    await p.evaluate(() => {
      META.newLeague('did');
      UI.go('hub');
    });
    await p.waitForTimeout(200);
    await p.evaluate(() => UI.go('pregame', { r: Object.values(DATA.RITUALS)[0].id }));
    await p.waitForTimeout(200);
    await p.click('[data-act=playleague]');
  } else
    await p.evaluate(() => {
      UI.play({ a: UI.team('did'), b: UI.team('vdg'), venue: 'lot', mode: 'quick', len: 120, diff: 1 });
    });
  await p.waitForTimeout(300);
  await p.evaluate((seed) => {
    const m = UI.scene;
    window.M0 = m;
    m.sim.rand = DATA.rng(+seed);
    let r = DATA.rng(+seed + 5);
    const R = SIM.R,
      H = Math.hypot;
    const held = new Set();
    const key = (c, on) => {
      if (on === held.has(c)) return;
      on ? held.add(c) : held.delete(c);
      window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c, bubbles: true }));
    };
    let k = 0,
      next = 0,
      hold = 0,
      hk = '';
    const mv = (x, z) => {
      const a = m.stage.stick(1, 0),
        b = m.stage.stick(0, 1),
        d = H(x, z) || 1;
      x /= d;
      z /= d;
      const sx = a[0] * x + a[1] * z,
        sy = b[0] * x + b[1] * z;
      key('KeyD', sx > 0.38);
      key('KeyA', sx < -0.38);
      key('KeyW', sy > 0.38);
      key('KeyS', sy < -0.38);
    };
    const btn = (c, n) => {
      key(c, true);
      hold = n;
      hk = c;
    };
    window.bot = () => {
      k++;
      const S = m.sim,
        c = S.ctrl[0],
        P = S.puck;
      if (hold > 0 && --hold === 0) key(hk, false);
      if (m.state === 'replay' || S.phase === 'goal') return;
      if (S.phase === 'faceoff' && S.dropAt - S.pt < 0.04 && !hold) btn('KeyJ', 4);
      if (S.phase !== 'play' || !c || k < next || hold) return;
      next = k + 16 * (0.7 + r() * 0.6);
      if (m.pq && r() < 0.5) {
        window.PW = (window.PW || 0) + 1;
        if (held.has('Space')) key('Space', false);
        else btn('Space', 4);
        next = k + 3;
        return;
      }
      const go = (x, z) => mv(x - c.x, z - c.z);
      if (P.owner === c) {
        const d = H(R.GL - c.x, c.z),
          f = S.nearestFront(c),
          fd = f ? H(f.x - c.x, f.z - c.z) : 9;
        go(R.GL - 3, c.z * 0.5 + (r() - 0.5) * 5);
        key('Space', c.x < 5 && c.r.legs > 40);
        if (d < 10.5 && r() < 0.7) {
          mv(1, (r() - 0.5) * 2);
          btn('KeyK', Math.round(43 * (0.84 + (r() - 0.5) * 0.6)));
        } else if (fd < 2.6 && r() < 0.5) {
          mv(1, r() < 0.5 ? -1 : 1);
          btn('KeyL', 3);
        } else if (fd < 3.5 && r() < 0.6) btn('KeyJ', 4);
      } else if (P.owner && P.owner.team === 1) {
        const t = P.owner;
        go(t.x + t.vx * 0.2 - 1.1, t.z + t.vz * 0.2);
        key('Space', c.r.legs > 35);
        const d = H(P.x - c.x, P.z - c.z);
        if (d < 1.9 && r() < 0.55) btn('KeyL', 3);
        else if (t.st === 'windup' && d < 5) btn('KeyK', 40);
        else if (d > 7 && r() < 0.4) btn('KeyJ', 3);
      } else if (!P.owner) {
        go(P.x + P.vx * 0.25, P.z + P.vz * 0.25);
      }
    };
    window.run = (f, max) => {
      const d = m.draw;
      m.draw = () => {};
      let n = 0;
      while (!f(m) && n++ < max) {
        bot();
        m.frame(1 / 60);
      }
      m.draw = d;
      for (let i = 0; i < 3; i++) m.draw(1 / 60);
      return n;
    };
  }, +seed || 3);
  let half = 0,
    i = 0,
    log = [];
  const st = () =>
    p.evaluate(() => ({
      ph: M0.sim.phase,
      per: M0.sim.period,
      sc: M0.sim.score.join('-'),
      done: M0.done,
      modal: !document.getElementById('modal').hidden,
      screen: UI.screen,
      state: M0.state,
      clk: M0.sim.clock,
    }));
  while (Date.now() - T0 < 52000) {
    await p.evaluate(() => run((m) => m.done || !document.getElementById('modal').hidden, 1500));
    const q = await st();
    if (q.modal) {
      log.push(
        'modal ' +
          JSON.stringify(q) +
          ' ' +
          (await p.evaluate(() => document.getElementById('modal').innerText.replace(/\n+/g, ' | ').slice(0, 400))),
      );
      await p.screenshot({ path: `${OUT}/${tag}_${i++}.png` });
      await p.evaluate(() => {
        const b = document.querySelector('#modal .btn');
        b.click();
      });
      if (i > 8) break;
      continue;
    }
    if (q.done) break;
  }
  await p.waitForTimeout(700);
  log.push(JSON.stringify(await st()));
  await p.screenshot({ path: `${OUT}/${tag}_post.png` });
  log.push(await p.evaluate(() => document.getElementById('panel').innerText.replace(/\n+/g, ' | ').slice(0, 900)));
  const rec = await p.evaluate(
    () =>
      JSON.stringify(META.s.rec) +
      ' lg ' +
      (META.s.league ? JSON.stringify(META.s.league.tab || Object.keys(META.s.league)).slice(0, 300) : '-'),
  );
  log.push(rec);
  await p.reload();
  await p.waitForFunction(() => window.UI && UI.screen === 'title', null, { timeout: 20000 });
  log.push(
    'after reload same: ' +
      (rec ===
        (await p.evaluate(
          () =>
            JSON.stringify(META.s.rec) +
            ' lg ' +
            (META.s.league ? JSON.stringify(META.s.league.tab || Object.keys(META.s.league)).slice(0, 300) : '-'),
        ))),
  );
  console.log(tag + '\n' + log.join('\n'));
  console.log(
    s.errs
      .filter((e) => !/GPU/.test(e))
      .slice(0, 5)
      .join('\n'),
  );
  console.log(((Date.now() - T0) / 1000).toFixed(0) + 's');
  await s.close();
})();
