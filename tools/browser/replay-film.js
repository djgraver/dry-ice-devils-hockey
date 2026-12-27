// film the replay of a real goal: node replay-film.js tag w h touch seed skipgoals team
const { open, OUT } = require('./open.js');
const [tag, w, h, touch, seed, skip, team] = process.argv.slice(2);
(async () => {
  const s = await open({ vp: { width: +w, height: +h }, touch: touch === '1' });
  const p = s.p;
  const info = await p.evaluate(
    ([seed, skip, team]) => {
      window.__STOP = 1;
      UI.play({ a: UI.team('did'), b: UI.team('sin'), venue: 'arena', mode: 'quick', len: 180, diff: 1 });
      const m = UI.scene,
        S = m.sim;
      S.rand = DATA.rng(+seed);
      S.o.auto = true;
      m.state = 'play';
      m.o.onBreak = (q, go) => go();
      const d = m.draw;
      m.draw = () => {};
      let n = 0,
        k = 0,
        was = '';
      while (k++ < 30000) {
        m.frame(1 / 60);
        if (m.state === 'replay' && was !== 'replay') {
          if (S.goalInfo.team === +team && n++ >= +skip) break;
        }
        was = m.state;
      }
      m.draw = d;
      window.step = (n) => {
        for (let i = 0; i < n; i++) m.frame(1 / 60);
      };
      const g = S.goalInfo;
      return [S.score.join(':'), g.pw, g.style, g.s && g.s.p.name, m.state, m.rp | 0, m.rg, m.re];
    },
    [seed, skip, team || 0],
  );
  const out = [];
  for (let i = 0; i < 16; i++) {
    await p.evaluate(() => step(25));
    out.push(
      await p.evaluate(() => {
        const m = UI.scene;
        return m.state[0] + m.leg + ':' + (m.rp - m.rg).toFixed(0);
      }),
    );
    await p.screenshot({ path: `${OUT}/${tag}${String(i).padStart(2, '0')}.png` });
  }
  console.log(tag, JSON.stringify(info), out.join(' '), s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
