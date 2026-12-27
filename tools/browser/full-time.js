const { open, OUT } = require('./open.js');
(async () => {
  const s = await open({ vp: { width: 412, height: 860 }, touch: true });
  const p = s.p;
  await p.evaluate(() => {
    window.__STOP = 1;
    UI.play({ a: UI.team('did'), b: UI.team('vdg'), venue: 'barn', mode: 'quick', len: 120, diff: 1 });
    const m = UI.scene,
      S = m.sim;
    m.state = 'play';
    for (let i = 0; i < 900 && S.phase !== 'play'; i++) m.frame(1 / 60);
    S.score = [3, 1];
    m.o.onEnd = () => {};
    S.finish();
    window.step = (n) => {
      for (let i = 0; i < n; i++) m.frame(1 / 60);
    };
  });
  for (let i = 0; i < 8; i++) {
    await p.evaluate(() => step(24));
    await p.screenshot({ path: `${OUT}/end${i}.png` });
  }
  console.log(s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
