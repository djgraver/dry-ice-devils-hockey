// The locker room: gear off, beers round, chats, goodbyes, both games. Time is stepped by hand. node locker-room.js [w h] [win|loss] [who brings: index]
const { open, OUT } = require('./open.js');
const [w = 412, h = 860, how = 'win', turn = 0] = process.argv.slice(2);
(async () => {
  const s = await open({ vp: { width: +w, height: +h }, touch: +h > +w }),
    p = s.p,
    tag = `${OUT}/room-${w}-`;
  let bad = 0;
  const check = (n, ok, x = '') => {
    if (!ok) bad++;
    console.log((ok ? 'ok    ' : 'FAIL  ') + n + ' ' + x);
  };
  const pic = (n) => p.screenshot({ path: tag + n + '.png' });
  // run the room for so many seconds, noting what gets said
  const run = (t) =>
    p.evaluate((t) => {
      const L = UI.scene;
      for (let i = 0, n = Math.round(t * 30); i < n; i++) {
        DRY(i < n - 1);
        L.frame(1 / 30);
        for (const b of L.bubs.values()) {
          const x = b.el.textContent;
          if (window.SAID[window.SAID.length - 1] !== x && !b.seen) (window.SAID.push(x), (b.seen = 1));
          if (b.seen !== x) (window.SAID.includes(x) || window.SAID.push(x), (b.seen = x));
        }
      }
    }, t);
  await p.evaluate(
    ([how, turn]) => {
      window.__STOP = 1;
      // only the frames that get photographed are drawn, the rest just run
      const real = UI.stage.r.render;
      window.DRY = (v) => (UI.stage.r.render = v ? () => {} : real);
      window.SAID = [];
      const a = UI.team('did'),
        b = UI.team('sin'),
        st = (t, i) => ({ p: a.players[i], team: 0, line: '2 goals, 0 assists' });
      META.s.shout = +turn;
      const r = {
        s: how === 'win' ? [5, 3] : [1, 6],
        t: [a, b],
        ot: false,
        shots: [20, 18],
        picks: [3, 4],
        pens: [0, 2],
        poss: [55, 45],
        stars: [st(a, 0), st(a, 2), st(a, 8)],
        goals: [
          { team: 0, who: 'Mal Moss (Bohl)', when: '1st 0:40' },
          { team: 0, who: 'Mal Moss', when: '2nd 0:40' },
        ],
      };
      UI.go('post', { r, notes: [], next: 'quick' }, { under: ['#/', '#/quick'] });
    },
    [how, turn],
  );
  await p.waitForTimeout(300);
  await p.evaluate(() => UI.scene.frame(0.03));
  await pic('0-post');
  await p.click('[data-act=go][data-id=room]');
  await p.waitForTimeout(200);
  await run(1);
  await pic('1-start');
  for (const [i, t] of [5, 6, 7, 14].entries()) {
    await run(t);
    await pic('2-' + i);
  }
  if (await p.$('[data-id=round]')) {
    await p.click('[data-id=round]');
    await p.waitForTimeout(3000);
    await run(3);
    await pic('2-yours');
  }
  await p.waitForTimeout(100);
  check('beers are round', await p.evaluate(() => UI.scene.beer === 'done' && UI.scene.mine > 0));
  if (process.argv.includes('look')) return (await s.close(), console.log(s.errs.join('\n')));

  // tape balls: throw at whoever is there, duck when a ball is close
  await p.click('[data-id=tape]');
  await p.waitForTimeout(500);
  await run(3.2);
  for (let k = 0; k < 3; k++) {
    await p.evaluate(
      ([k]) => {
        const L = UI.scene;
        for (let i = 0; i < 13.5 * 30 && L.game.phase === 'play'; i++) {
          DRY(i < 13.5 * 30 - 2);
          const inc = L.balls.some((b) => b.live && b.who !== 'you' && !b.tgt && b.z > 0);
          L.hold(inc);
          if (!inc && i % 22 === 0) {
            const m = L.here[(Math.random() * L.here.length) | 0],
              q = L.head(m, -0.3);
            L.touch(q.x, q.y);
          }
          L.frame(1 / 30);
        }
      },
      [k],
    );
    await pic('3-tape' + k);
  }
  const g = await p.evaluate(() => [UI.scene.game.phase, UI.scene.game.hits, UI.scene.game.took, META.s.room.tape]);
  check('tape balls finishes', g[0] === 'over' && g[1] > 5, JSON.stringify(g));
  await p.click('[data-id=done]');
  await p.waitForTimeout(500);
  check('back in the room', await p.evaluate(() => !UI.scene.game && location.hash === '#/room'));

  // chug-off: hold while under the middle of the green
  await p.click('[data-id=chug]');
  await p.waitForTimeout(500);
  await run(3.2);
  await p.evaluate(() => {
    const L = UI.scene;
    window.chug = (n) => {
      DRY(1);
      for (let i = 0; i < n * 30 && L.game.phase === 'play'; i++) {
        const z = parseFloat(L.game.el.zone.style.bottom) / 100 + 0.105;
        if (i % 4 === 0) L.hold(L.game.tilt < z);
        L.frame(1 / 30);
      }
      DRY(0);
      L.frame(0);
    };
    chug(3.5);
  });
  await pic('4-chug');
  await p.evaluate(() => chug(30));
  await pic('5-chugged');
  const c = await p.evaluate(() => [UI.scene.game.phase, UI.scene.game.head, UI.scene.game.sub]);
  check('chug-off finishes', c[0] === 'over', JSON.stringify(c));
  await p.goBack();
  await p.waitForTimeout(500);
  check('phone back leaves the game, not the room', await p.evaluate(() => !UI.scene.game && UI.screen === 'room'));

  // stay till the end
  const left = [];
  let shot = 0;
  for (let i = 0; i < 260; i++) {
    await run(1);
    const q = await p.evaluate(() => [
      UI.scene.here.length,
      UI.scene.here.some((m) => m.act && m.act.k === 'wave' && m.off),
    ]);
    if (q[1] && shot++ < 1) await pic('6-bye');
    left.push(q[0]);
    if (!q[0]) break;
  }
  await run(2);
  await pic('7-empty');
  check('everyone goes home', left[left.length - 1] === 0, left.length + 's');
  console.log((await p.evaluate(() => SAID)).join('\n'));
  await p.click('[data-id=home]');
  await p.waitForTimeout(300);
  check(
    'head home',
    await p.evaluate(() => UI.screen === 'quick' && document.getElementById('room').hidden),
    await p.evaluate(() => location.hash),
  );
  await p.evaluate(() => UI.scene.frame(0.03));
  await pic('8-after');
  const e = s.errs.filter((x) => !/GPU|GL Driver/.test(x));
  check('no errors', !e.length, e.slice(0, 4).join('\n'));
  await s.close();
  process.exitCode = bad ? 1 : 0;
})();
