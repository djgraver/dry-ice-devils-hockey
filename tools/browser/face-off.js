// The face-off ring, the button and a switch of player, photographed as they happen. node face-off.js w h touch
const { open, OUT } = require('./open.js');
const [w, h, touch] = process.argv.slice(2);
(async () => {
  const s = await open({ vp: { width: +w || 412, height: +h || 860 }, touch: touch !== '0' });
  const p = s.p;
  await p.evaluate(() => {
    window.__STOP = 1;
    UI.play({ a: UI.team('did'), b: UI.team('sin'), venue: 'barn', mode: 'quick', len: 120, diff: 1 });
    const m = (window.M = UI.scene);
    m.sim.rand = DATA.rng(4);
    m.state = 'play';
    window.step = (n) => {
      for (let i = 0; i < n; i++) m.frame(1 / 60);
    };
    for (let i = 0; i < 300 && m.sim.dropAt - m.sim.pt > 0.75; i++) step(1);
  });
  const log = [];
  const snap = async (n) => {
    log.push(
      await p.evaluate(() => {
        const S = M.sim;
        return [
          S.phase,
          +(S.dropAt - S.pt).toFixed(2),
          +S.puck.y.toFixed(2),
          S.ctrl[0] && S.ctrl[0].p.name,
          document.getElementById('b-shoot').className,
          document.getElementById('call').textContent,
        ];
      }),
    );
    await p.screenshot({ path: `${OUT}/${n}.png` });
  };
  await snap('fo0');
  await p.evaluate(() => step(22));
  await snap('fo1');
  await p.evaluate(() => {
    while (M.sim.phase === 'faceoff' && M.sim.dropAt - M.sim.pt > 0.02) step(1);
  });
  await snap('fo2');
  await p.dispatchEvent('#b-shoot', 'pointerdown', { pointerId: 1 });
  await p.evaluate(() => step(4));
  await p.dispatchEvent('#b-shoot', 'pointerup', { pointerId: 1 });
  await p.evaluate(() => step(4));
  await snap('fo3');
  // hand it to them, then tap Switch four times
  await p.evaluate(() => {
    const S = M.sim,
      f = S.sk.find((q) => q.team === 1);
    S.puck.owner = null;
    S.puck.passTo = null;
    S.give(f);
    step(60);
  });
  for (let i = 0; i < 4; i++) {
    await p.dispatchEvent('#b-pass', 'pointerdown', { pointerId: 2 });
    await p.evaluate(() => step(5));
    await p.dispatchEvent('#b-pass', 'pointerup', { pointerId: 2 });
    await snap('sw' + i);
    await p.evaluate(() => step(12));
  }
  console.log(log.map((l) => JSON.stringify(l)).join('\n'));
  console.log(s.errs.filter((e) => !/GPU/.test(e)).join('\n'));
  await s.close();
})();
