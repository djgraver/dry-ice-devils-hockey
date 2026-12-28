// The same moments from each rink, for comparing pictures before and after a graphics change.
// node looks.js name [barn,lot,beach,arena] [w] [h] [play,wide,face,goalie,back,bench]
const { open, OUT } = require('./open.js');
const [name, venues, w, h, shots] = process.argv.slice(2);
(async () => {
  const s = await open({ vp: { width: +w || 412, height: +h || 860 }, touch: true, dpr: +process.env.DPR || 2 });
  const p = s.p;
  for (const v of (venues || 'barn,lot,beach,arena').split(',')) {
    await p.evaluate((venue) => {
      window.__STOP = 1;
      UI.play({ a: UI.team('did'), b: UI.team('sin'), venue, mode: 'quick', len: 120, diff: 1 });
      const m = (window.M = UI.scene),
        S = m.sim;
      S.rand = DATA.rng(8);
      m.state = 'play';
      window.step = (n) => {
        for (let i = 0; i < n; i++) m.frame(1 / 60);
      };
      for (let i = 0; i < 900 && S.phase !== 'play'; i++) step(1);
      const c = S.ctrl[0],
        P = S.puck;
      P.owner = P.passTo = P.shot = null;
      Object.assign(c, { x: 8, z: 2, h: 0.5, spd: 3, st: 'skate', immune: 1 });
      P.x = 8.6;
      P.z = 2.4;
      S.give(c);
      step(30);
      window.cam0 = window.cam0 || m.stage.camera.bind(m.stage);
      m.stage.camera = cam0;
      window.view = (eye, at, fov) => {
        m.stage.camera = eye ? (dt, q) => cam0(dt, q, { mode: 'x', eye, at, fov, k: 999 }) : cam0;
        m.cut = true;
        step(1);
      };
      window.me = c;
    }, v);
    for (const k of (shots || 'play,wide,face,goalie').split(',')) {
      const info = await p.evaluate((k) => {
        const g = M.sim.go ? M.sim.go[1] : M.sim.sk.find((q) => q.goalie && q.team === 1),
          f = [Math.cos(me.h), Math.sin(me.h)];
        const at = (d, y, side) => [me.x + f[0] * d - f[1] * side, y, me.z + f[1] * d + f[0] * side];
        if (k === 'play') view(null);
        if (k === 'wide') view([-6, 7, 11], [8, 1, -6], 60);
        if (k === 'face') view(at(2.6, 1.7, 1.3), at(0, 1.05, 0), 42);
        if (k === 'back') view(at(-2.6, 2, -1.2), at(0, 1.05, 0), 42);
        if (k === 'goalie') view([15.6, 1.7, 2.6], [20.4, 0.85, 0], 42);
        if (k === 'bench') view([4, 2.4, -5], [8, 1.2, -14], 50);
        const i = M.stage.r.info.render;
        return `${i.calls} calls ${i.triangles} triangles`;
      }, k);
      await p.screenshot({ path: `${OUT}/${name}-${v}-${k}.png` });
      console.log(v, k, info);
    }
  }
  console.log(s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
