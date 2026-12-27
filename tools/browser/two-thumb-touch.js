// native two-thumb touch through Chromium's own touch pipeline (not synthetic DOM events)
const { open } = require('./open.js');
(async () => {
  const s = await open({ vp: { width: 412, height: 860 } });
  const p = s.p;
  const c = await p.context().newCDPSession(p);
  await p.evaluate(() => {
    UI.play({ a: UI.team('did'), b: UI.team('vdg'), venue: 'lot', mode: 'quick', len: 120, diff: 1 });
    UI.scene.state = 'play';
  });
  await p.waitForTimeout(600);
  const box = async (id) => {
    const b = await (await p.$('#' + id)).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const Z = await box('base'),
    B = await box('b-shoot'),
    D = await box('b-deke');
  await p.evaluate(() => {
    window.LOG = [];
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture'])
      document.addEventListener(
        t,
        (e) => LOG.push(t.slice(7) + ':' + (e.target.id || e.target.tagName) + ':' + e.pointerId),
        true,
      );
  });
  const T = (type, pts) =>
    c.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map(([q, id]) => ({ x: q.x, y: q.y, id, radiusX: 8, radiusY: 8, force: 1 })),
    });
  const st = () =>
    p.evaluate(() => {
      const t = INPUT.touch;
      return `m ${t.m.toFixed(2)} x ${t.x.toFixed(2)} y ${t.y.toFixed(2)} shoot ${t.shoot} deke ${t.deke}`;
    });
  await T('touchStart', [[Z, 1]]);
  const Z2 = { x: Z.x + 40, y: Z.y - 30 };
  await T('touchMove', [[Z2, 1]]);
  console.log('stick only      ', await st());
  await T('touchStart', [
    [Z2, 1],
    [B, 2],
  ]);
  await p.waitForTimeout(80);
  console.log('stick + shoot   ', await st());
  const Z3 = { x: Z.x - 45, y: Z.y };
  await T('touchMove', [
    [Z3, 1],
    [B, 2],
  ]);
  await p.waitForTimeout(50);
  console.log('stick moved     ', await st());
  await T('touchEnd', [[B, 2]]).catch((e) => console.log(e.message));
  await p.waitForTimeout(80);
  console.log('shoot released  ', await st());
  await T('touchStart', [
    [Z3, 1],
    [D, 3],
  ]);
  await p.waitForTimeout(50);
  console.log('deke down       ', await st());
  await T('touchEnd', [[Z3, 1]]).catch((e) => console.log(e.message));
  await p.waitForTimeout(60);
  console.log('stick released  ', await st());
  await T('touchEnd', []);
  await p.waitForTimeout(60);
  console.log('all released    ', await st());
  console.log(await p.evaluate(() => LOG.join(' ')));
  console.log(await p.evaluate(() => `scrollY ${scrollY} scale ${visualViewport.scale}`));
  console.log(
    s.errs
      .filter((e) => !/GPU/.test(e))
      .slice(0, 4)
      .join('\n'),
  );
  await s.close();
})();
