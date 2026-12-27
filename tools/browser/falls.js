// close-ups: four falls, goalie down two ways, the box; then drill 11 and the menu pages
const { open, OUT } = require('./open.js');
(async () => {
  const s = await open({ vp: { width: 412, height: 700 }, touch: true });
  const p = s.p;
  await p.evaluate(() => {
    window.__STOP = 1;
    UI.play({ a: UI.team('did'), b: UI.team('sin'), venue: 'barn', mode: 'quick', len: 120, diff: 1 });
    const m = UI.scene,
      S = m.sim;
    m.state = 'play';
    for (let i = 0; i < 700 && S.phase !== 'play'; i++) m.frame(1 / 60);
    document.getElementById('hud').style.visibility = 'hidden';
  });
  for (const v of [0, 1, 2, 3]) {
    await p.evaluate((v) => {
      const m = UI.scene,
        S = m.sim;
      const a = S.sk[0],
        b = S.sk[3];
      [a, b].forEach((q, i) => {
        q.x = i * 2 - 1;
        q.z = 0;
        q.h = i ? Math.PI * 0.6 : -0.4;
        q.st = 'fall';
        q.fv = v;
        q.t = i ? 0.12 : 0.45;
        q.fallT = 1.1;
        q.hop = 0;
        q.mv = null;
      });
      S.sk.forEach((q) => {
        if (q !== a && q !== b) q.x = -20;
      });
      const f = MATCH.capture(S);
      m.stage.clear();
      for (let i = 0; i < 14; i++) {
        m.stage.camera(
          0.1,
          { x: 0, z: 0 },
          { mode: 'x', eye: [1, 2.6, 5.2], at: [0, 0.6, 0], fov: 52, k: 9, cut: true },
        );
        m.stage.draw(f, m.teams, 1 / 60);
      }
    }, v);
    await p.screenshot({ path: `${OUT}/f${v}.png`, clip: { x: 0, y: 0, width: 412, height: 440 } });
  }
  for (const v of [0, 1, 2]) {
    await p.evaluate((v) => {
      const m = UI.scene,
        S = m.sim,
        g = S.goalies[0];
      S.sk.forEach((q) => {
        q.st = 'skate';
        q.x = 12;
      });
      if (v < 2) {
        g.st = 'down';
        g.down = 1;
        g.long = !!v;
        g.t = 0.5;
      } else {
        const q = S.sk[0];
        S.pen[0] = { s: q, t: 12, why: 'Hooking', age: 4 };
        q.out = true;
        const r = S.sk[3];
        S.pen[1] = { s: r, t: 12, why: 'Hooking', age: 0.4 };
        r.out = true;
      }
      const f = MATCH.capture(S);
      m.stage.clear();
      for (let i = 0; i < 14; i++) {
        m.stage.camera(
          0.1,
          { x: 0, z: 0 },
          v < 2
            ? { mode: 'x', eye: [-15, 2.4, 2.5], at: [-19.8, 0.7, 0], fov: 44, cut: true }
            : { mode: 'x', eye: [1, 3.2, -7], at: [0, 1, -13.9], fov: 46, cut: true },
        );
        m.stage.draw(f, m.teams, 1 / 60);
      }
    }, v);
    await p.screenshot({ path: `${OUT}/g${v}.png`, clip: { x: 0, y: 0, width: 412, height: 440 } });
  }
  console.log(s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
