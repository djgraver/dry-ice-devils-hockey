// pages and the power move drill
const { open, OUT } = require('./open.js');
(async () => {
  const s = await open({ vp: { width: 412, height: 860 }, touch: true });
  const p = s.p;
  const wait = (t) => p.waitForTimeout(t);
  const go = (sc, pr) => p.evaluate(([sc, pr]) => UI.go(sc, pr), [sc, pr]);
  const did = await p.evaluate(() => DATA.byId.did.players.map((p) => [p.id, p.name, p.pow]));
  console.log(JSON.stringify(did));
  await go('player', { tid: 'did', id: did.find((d) => d[1] === 'Josh Bohl')[0] });
  await wait(900);
  await p.screenshot({ path: `${OUT}/p1.png` });
  await go('roster', { id: 'did' });
  await wait(500);
  await p.screenshot({ path: `${OUT}/p2.png` });
  await go('edit', { tid: 'did', id: did.find((d) => d[1] === 'Xander Hobson')[0] });
  await wait(500);
  await p.screenshot({ path: `${OUT}/p3.png` });
  await p.selectOption('#ew', 'missile');
  await p.click('[data-act=saveedit]');
  await wait(300);
  console.log('edit ->', await p.evaluate(() => UI.team('did').players.find((p) => /Hobson/.test(p.name)).pow));
  await go('controls', {});
  await wait(300);
  await p.evaluate(() => {
    const b = [...document.querySelectorAll('.bd')].pop();
    b.scrollTop = 900;
  });
  await wait(200);
  await p.screenshot({ path: `${OUT}/p4.png` });
  await go('title', {});
  await wait(300);
  await p.evaluate(() => document.querySelector('[data-act=learn]').click());
  await wait(600);
  const tap = () =>
    p.evaluate(async () => {
      const b = document.getElementById('b-heat'),
        e = (t) =>
          b.dispatchEvent(new PointerEvent(t, { pointerId: 5, bubbles: true, cancelable: true, pointerType: 'touch' }));
      e('pointerdown');
      await new Promise((r) => setTimeout(r, 60));
      e('pointerup');
    });
  await p.evaluate(() => {
    const c = UI.scene.coach;
    c.i = 9;
    c.wait = 0.1;
  });
  await wait(700);
  const st = () =>
    p.evaluate(() => {
      const c = UI.scene.coach,
        S = UI.scene.sim,
        m = S.ctrl[0];
      return [
        c.i,
        document.getElementById('coacht').textContent,
        document.getElementById('l-heat').textContent,
        m.p.name,
        m.x.toFixed(1),
        m.z.toFixed(1),
        S.puck.owner === m,
        c.p,
      ].join(' | ');
    });
  console.log(await st());
  await p.screenshot({ path: `${OUT}/d1.png` });
  for (let k = 0; k < 3; k++) {
    await p.evaluate(() => {
      const S = UI.scene.sim,
        m = S.ctrl[0],
        q = DATA.MOVES[m.p.pow].spots[0];
      if (q && S.phase === 'play') {
        m.x = q.r ? q.x : (q.x0 + q.x1) / 2;
        m.z = q.zin ? -9 : 0;
        if (S.puck.owner !== m) {
          S.puck.owner = null;
          S.puck.shot = null;
          S.give(m);
        }
        S.puck.x = m.x;
        S.puck.z = m.z;
      }
    });
    await wait(200);
    console.log(await st());
    await p.screenshot({ path: `${OUT}/d${2 + k}.png` });
    await tap();
    await wait(3600);
    console.log('after', await st());
  }
  console.log(s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
