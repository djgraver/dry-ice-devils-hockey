// does the replay contain the goal? plays AI games in the real page and logs what each replay shows
const { open } = require('./open.js');
(async () => {
  const s = await open({ vp: { width: 412, height: 860 }, touch: true });
  const p = s.p;
  console.log(
    await p.evaluate(() => {
      window.__STOP = 1;
      const out = [];
      UI.play({ a: UI.team('did'), b: UI.team('vdg'), venue: 'barn', mode: 'quick', len: 120, diff: 1 });
      const m = UI.scene,
        S = m.sim;
      S.rand = DATA.rng(7);
      S.o.auto = true;
      m.state = 'play';
      m.o.onBreak = (q, go) => go();
      m.o.onEnd = () => {};
      const d = m.draw;
      m.draw = () => {};
      let k = 0,
        was = 'play',
        minX = 0,
        cross = false,
        n = 0,
        t0 = 0;
      const R = SIM.R;
      const sd = m.stage.draw.bind(m.stage);
      m.stage.draw = (f, ...a) => {
        if (m.state === 'replay') {
          n++;
          if (Math.abs(f.puck.x) >= R.GL) cross = n;
          else if (!cross) minX = Math.max(minX, Math.abs(f.puck.x));
        }
      };
      while (!m.done && k++ < 40000) {
        m.frame(1 / 60);
        if (m.state === 'replay' && was !== 'replay') {
          n = 0;
          cross = false;
          minX = 0;
          t0 = m.rec.length;
          out.push('start: rec ' + m.rec.length + ' goalAt ' + m.goalAt + ' rp ' + m.rp.toFixed(0) + ' re ' + m.re);
        }
        if (m.state !== 'replay' && was === 'replay')
          out.push(
            '   frames shown ' +
              n +
              ', puck over the line at frame ' +
              cross +
              ', furthest before that ' +
              minX.toFixed(1),
          );
        was = m.state;
      }
      return out.join('\n');
    }),
  );
  console.log(s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
