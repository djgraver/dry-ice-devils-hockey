// A rival winds up, the big button goes down through a real touch, filmed from the side. node shot-block.js w h [far]
const { open, OUT } = require('./open.js');
const [w, h, far] = process.argv.slice(2);
(async () => {
  const s = await open({ vp: { width: +w || 412, height: +h || 860 }, touch: true });
  const p = s.p;
  await p.evaluate((far) => {
    window.__STOP = 1;
    UI.play({ a: UI.team('did'), b: UI.team('sin'), venue: 'barn', mode: 'quick', len: 120, diff: 1 });
    const m = (window.M = UI.scene),
      S = m.sim;
    S.rand = DATA.rng(8);
    m.state = 'play';
    window.step = (n) => {
      for (let i = 0; i < n; i++) m.frame(1 / 60);
    };
    for (let i = 0; i < 900 && S.phase !== 'play'; i++) step(1);
    const f = S.sk.find((q) => q.team === 1),
      me = (window.me = S.sk.find((q) => q.team === 0)),
      P = S.puck;
    P.owner = P.passTo = P.shot = null;
    Object.assign(f, { x: -10, z: 1, h: Math.PI, spd: 1, st: 'skate' });
    P.x = -10.8;
    P.z = 1;
    S.give(f);
    S.ctrl[0] = me;
    Object.assign(me, { x: -13.4, z: 0.6, h: 0, spd: 2, st: 'skate' });
    window.f = f;
    if (!far) {
      const c = m.stage.camera.bind(m.stage);
      m.stage.camera = (dt, q) =>
        c(dt, q, { mode: 'x', eye: [me.x + 3.4, 2, me.z + 3.6], at: [me.x + 0.6, 0.8, me.z], fov: 46, k: 999 });
    }
    m.cut = true;
    step(3);
    S.set(f, 'windup');
    f.charge = 0.1;
    f.ai.rel = 0.75;
    f.ai.think = 9;
  }, !!far);
  const log = [];
  for (let i = 0; i < 9; i++) {
    log.push(
      await p.evaluate(() =>
        [
          document.getElementById('l-shoot').textContent,
          me.st,
          +me.t.toFixed(2),
          !!M.sim.puck.shot,
          document.getElementById('call').textContent,
          M.sim.puck.owner && M.sim.puck.owner.p.name,
        ].join(' '),
      ),
    );
    await p.screenshot({ path: `${OUT}/bl${i}.png` });
    if (i === 1) await p.dispatchEvent('#b-shoot', 'pointerdown', { pointerId: 3 });
    if (i === 6) await p.dispatchEvent('#b-shoot', 'pointerup', { pointerId: 3 });
    await p.evaluate(() => step(7));
  }
  console.log(log.join('\n'));
  console.log(s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
