// each celebration in a real goal, filmed: node celebrations.js w h touch styles... ; writes n_<style>0..7
const { open, OUT } = require('./open.js');
const [w, h, touch, list, team] = process.argv.slice(2);
(async () => {
  for (const st of list.split(',')) {
    const s = await open({ vp: { width: +w, height: +h }, touch: touch === '1' });
    const p = s.p;
    await p.evaluate(
      ([st, team]) => {
        window.__STOP = 1;
        UI.play({ a: UI.team('did'), b: UI.team('vdg'), venue: 'barn', mode: 'quick', len: 120, diff: 1 });
        const m = UI.scene,
          S = m.sim;
        S.rand = DATA.rng(11);
        m.state = 'play';
        for (let i = 0; i < 900 && S.phase !== 'play'; i++) m.frame(1 / 60);
        for (let i = 0; i < 40; i++) m.frame(1 / 60);
        const T = +team || 0,
          d = T ? -1 : 1,
          a = S.sk.find((q) => q.team === T);
        S.sk
          .filter((q) => q.team === T && q !== a)
          .forEach((q, i) => {
            q.x = d * (8 - i * 3);
            q.z = i ? -4 : 5;
          });
        a.x = d * 16;
        a.z = 2;
        a.h = d > 0 ? 0 : Math.PI;
        a.spd = 5;
        S.puck.owner = null;
        S.give(a);
        S.puck.x = d * 17;
        S.bag = [st];
        S.puck.owner = null;
        S.puck.shot = { s: a, x0: 0, z0: 0, id: 1 };
        S.puck.x = d * 20.8;
        S.puck.z = 0.3;
        S.goal(T, 0.4, 0.3);
        window.step = (n) => {
          for (let i = 0; i < n; i++) m.frame(1 / 60);
        };
        step(20);
      },
      [st, team],
    );
    for (let i = 0; i < 8; i++) {
      await p.evaluate(() => step(26));
      await p.screenshot({ path: `${OUT}/${st}${i}.png` });
    }
    console.log(st, s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
    await s.close();
  }
})();
