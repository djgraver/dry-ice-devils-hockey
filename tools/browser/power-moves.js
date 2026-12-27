// set each Devil up on his spot, press the button, photograph it. node power-moves.js move[,move] w h touch
const { open, OUT } = require('./open.js');
const [mv, w, h, touch, seed] = process.argv.slice(2);
const T = {
  run: [0, 55, 140, 215],
  bank: [0, 25, 50, 75],
  glue: [0, 20, 90, 200],
  moon: [0, 50, 100, 150],
  missile: [0, 20, 45, 60],
  wreck: [0, 15, 35, 60],
  thread: [0, 30, 55, 75],
  dangle: [0, 35, 75, 100],
  donkey: [0, 40, 85, 105, 125, 137, 143, 149, 156, 170, 210, 260],
  wall: [0, 15, 40, 90],
};
(async () => {
  for (const k of mv.split(',')) {
    const s = await open({ vp: { width: +w, height: +h }, touch: touch === '1' });
    const p = s.p;
    const info = await p.evaluate(
      ([k, seed]) => {
        window.__STOP = 1;
        UI.play({ a: UI.team('did'), b: UI.team('sin'), venue: 'barn', mode: 'quick', len: 120, diff: 1 });
        const m = UI.scene,
          S = m.sim;
        S.rand = DATA.rng(+seed || 5);
        m.state = 'play';
        window.step = (n) => {
          for (let i = 0; i < n; i++) m.frame(1 / 60);
        };
        let q = 0;
        while (S.phase !== 'play' && q++ < 900) m.frame(1 / 60);
        step(30);
        const T = S.teams[0],
          r = Object.values(T.roster).find((r) => r.p.pow === k) || Object.values(T.roster)[0];
        if (r.p.pow !== k) r.p = { ...r.p, pow: k };
        let me = S.sk.find((s) => s.r === r);
        if (me) me.p = r.p;
        if (k !== 'wall' && !me) {
          const o = S.sk.find((s) => s.team === 0);
          me = S.swap ? null : null;
          o.r = r;
          o.p = r.p;
          o.a = r.a;
          me = o;
        }
        const P = S.puck,
          f = S.sk.filter((s) => s.team === 1),
          at = (s, x, z) => {
            s.x = x;
            s.z = z;
            s.spd = 2;
            s.st = 'skate';
            s.hop = 0;
            s.chg = false;
            P.x = x;
            P.z = z;
          };
        P.owner = null;
        P.shot = null;
        if (k === 'wreck' || k === 'wall') {
          at(f[0], k === 'wall' ? -15 : -3, 1);
          S.give(f[0]);
          const c = me || S.sk.find((s) => s.team === 0);
          at(c, -9, 2);
          S.ctrl[0] = c;
        } else {
          const q = DATA.MOVES[k].spots[0];
          at(me, q.r ? q.x : (q.x0 + q.x1) / 2, q.r ? q.z : q.zin ? -9 : k === 'bank' ? 3 : -2);
          me.h = 0;
          S.give(me);
          S.ctrl[0] = me;
        }
        INPUT.active = true;
        step(4);
        m.cut = true;
        m.camK = 1;
        m.frame(1 / 60);
        return [
          S.phase,
          (S.power(0, S.ctrl[0]) || {}).k,
          document.getElementById('l-heat').textContent,
          document.getElementById('tagp').textContent,
        ];
      },
      [k, seed],
    );
    let last = 0,
      n = 0,
      log = [];
    const press = () =>
      p.evaluate(() => {
        const m = UI.scene,
          o = m.inputs.bind(m);
        let c = 0;
        m.inputs = () => {
          o();
          if (c++ < 3) m.inp[0].heat = true;
        };
      });
    for (const t of T[k]) {
      await p.evaluate((n) => step(n), t - last);
      last = t;
      if (t === 0) await p.screenshot({ path: `${OUT}/${k}0.png` });
      else await p.screenshot({ path: `${OUT}/${k}${n}.png` });
      n++;
      if (t === 0) await press();
      log.push(
        await p.evaluate(() => {
          const S = UI.scene.sim;
          return (
            S.phase +
            (S.puck.fly ? ' fly' : '') +
            (S.puck.shot ? ' shot ' + S.puck.shot.kind : '') +
            ' ' +
            S.score.join(':')
          );
        }),
      );
    }
    console.log(
      k,
      JSON.stringify(info),
      log.join(' | '),
      s.errs
        .filter((e) => !/GPU/.test(e))
        .slice(0, 3)
        .join('\n'),
    );
    await s.close();
  }
})();
