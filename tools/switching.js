// What the Switch button does on defence: how often a press moves you, and to whom. node tools/switching.js [presses] [diff]
// Four quick presses in a row, a third of a second apart, each time the other side has had the puck for a second.
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(path.join(__dirname, '../js/sim.js'));
require(path.join(__dirname, '../js/moves.js'));
const WANT = +process.argv[2] || 400,
  diff = +(process.argv[3] ?? 1),
  H = Math.hypot;
let runs = 0,
  seed = 1;
const T = [0, 1, 2, 3].map(() => ({ n: 0, moved: 0, near: 0, side: 0 }));
let all = 0;
while (runs < WANT) {
  const s = new SIM.Sim({ teams: [DATA.byId.did, DATA.byId.sin], humans: [0], diff, seed: seed++ * 97, len: 120 });
  let theirs = 0;
  for (let k = 0; k < 60 * 400 && s.phase !== 'end' && runs < WANT; k++) {
    const o = s.puck.owner;
    theirs = s.phase === 'play' && o && o.team === 1 && !o.goalie ? theirs + 1 : 0;
    if (theirs < 60) {
      s.tick([{ x: s.dir(0) * -0.3, z: 0 }]);
      continue;
    }
    theirs = 0;
    const seen = new Set([s.ctrl[0]]);
    let ok = true;
    for (let j = 0; j < 4 && ok; j++) {
      const P = s.puck,
        d = s.dir(0),
        me = s.ctrl[0],
        up = s.avail(0).filter((q) => q.st !== 'fall' && !(q.hop > 0)),
        by = up.slice().sort((a, b) => H(a.x - P.x, a.z - P.z) - H(b.x - P.x, b.z - P.z)),
        goalSide = by.filter((q) => (P.x - q.x) * d > 0.5);
      if (up.length < 3 || !P.owner || P.owner.team !== 1) break;
      s.tick([{ x: 0, z: 0, pass: true }]);
      const now = s.ctrl[0],
        t = T[j];
      t.n++;
      if (now !== me) t.moved++;
      if (now === by[0]) t.near++;
      if (goalSide.includes(now)) t.side++;
      seen.add(now);
      for (let i = 0; i < 20; i++) {
        s.tick([{ x: 0, z: 0 }]);
        if (s.phase !== 'play' || !s.puck.owner || s.puck.owner.team !== 1) ok = false;
      }
      if (j === 3) all += seen.size === 3;
      if (j === 3) runs++;
    }
  }
}
T.forEach((t, j) => {
  const p = (v) => Math.round((100 * v) / t.n) + '%';
  console.log(
    `press ${j + 1}: changed player ${p(t.moved)}, ended on the closest ${p(t.near)}, on a defensive side ${p(t.side)} (${t.n})`,
  );
});
console.log(`four presses reached all three skaters ${Math.round((100 * all) / runs)}% of the time`);
