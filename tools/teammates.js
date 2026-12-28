// How useful your teammates are while you have the puck, with a scripted person who looks to pass.
// node tools/teammates.js [games] [diff] [seed] [folder with another copy of js/, to compare]
const path = require('path');
const [N, diff, seed] = [+process.argv[2] || 12, +(process.argv[3] ?? 1), +process.argv[4] || 1],
  JS = process.argv[5] || path.join(__dirname, '../js');
for (const f of ['data', 'sim', 'moves']) require(path.join(path.resolve(JS), f + '.js'));
const R = SIM.R,
  H = Math.hypot,
  pc = (a, b) => ((100 * a) / (b || 1)).toFixed(0) + '%';
const M = {
  n: 0,
  one: 0,
  two: 0,
  off: 0,
  chance: 0,
  stuck: 0,
  mates: 0,
  crowd: 0,
  block: 0,
  safe: 0,
  deep: 0,
  def: 0,
  free: 0,
};
let won = 0,
  gf = 0,
  ga = 0,
  shots = 0,
  sent = 0,
  got = 0,
  oneT = 0,
  rnd = DATA.rng(seed * 77);
for (let g = 0; g < N; g++) {
  const s = new SIM.Sim({
    teams: [DATA.byId.did, DATA.byId.sin],
    humans: [0],
    diff,
    seed: g * 131 + seed * 7919,
    len: 120,
  });
  let inp = {},
    next = 0,
    rel = 0,
    since = 0,
    key = '';
  for (let k = 0; s.phase !== 'end' && k < 60 * 1500; k++) {
    const c = s.ctrl[0],
      P = s.puck,
      foes = s.active(1).filter((q) => q.st !== 'fall');
    const room = (q) => Math.min(9, ...foes.map((f) => H(f.x - q.x, f.z - q.z)));
    const open = (q) => {
      const d = H(q.x - c.x, q.z - c.z);
      return d > 3.5 && d < 17 && room(q) > 2.2 && s.lane(P.x, P.z, q.x, q.z, 0) > 0.55;
    };
    const look = (q) => H(R.GL - q.x, q.z) < 9.5 && Math.abs(Math.atan2(q.z, R.GL - q.x)) < 1.05;
    const ready = (q) => look(q) && H(q.x - c.x, q.z - c.z) > 3 && room(q) > 1.3 && s.lane(P.x, P.z, q.x, q.z, 0) > 0.5;
    if (key && k >= rel) {
      inp[key] = false;
      key = '';
    }
    const press = (b, n) => {
      inp[b] = true;
      key = b;
      rel = k + n;
    };
    if (s.phase === 'faceoff' && s.pt - s.dropAt > 0.03 && !key) press('pass', 3);
    if (s.phase === 'play' && c && !key && k >= next) {
      next = k + 14 + rnd() * 8;
      inp = {};
      const go = (x, z) => {
        const d = H(x - c.x, z - c.z) || 1;
        inp.x = (x - c.x) / d;
        inp.z = (z - c.z) / d;
      };
      if (P.owner === c) {
        const m = s.avail(0).filter((q) => q !== c && q.st !== 'fall'),
          held = s.t - c.got,
          hot = m.filter(ready)[0],
          up = m.filter((q) => open(q) && q.x > c.x - 2)[0];
        // in their end, unless he is through on his own, he holds it up out wide and gives people a few seconds to get there
        since = c.x > 5 ? since || s.t : 0;
        const wait = since && s.t - since < 3.5 && !(room(c) > 4 && look(c));
        if (wait) go(c.x > 13 ? 9 : 14, (c.z >= 0 ? 1 : -1) * 7);
        else go(R.GL - 3, c.z * 0.6 + (rnd() - 0.5) * 6);
        const to = hot && !(look(c) && room(c) > 3) ? hot : room(c) < 2.4 || (held > 1.6 && c.x < 8) ? up : null;
        if (to && held > 0.3) {
          go(to.x, to.z);
          press('pass', 4);
        } else if (!wait && look(c) && (room(c) > 1.6 || held > 2)) {
          inp.x = 1;
          inp.z = rnd() * 2 - 1;
          press('shoot', 34 + rnd() * 14);
        } else if (room(c) < 2 && rnd() < 0.4) press('deke', 3);
      } else if (P.owner && P.owner.team === 1) {
        const t = P.owner;
        go(t.x + t.vx * 0.2 - 1.2, t.z * 0.95 + t.vz * 0.2);
        if (H(P.x - c.x, P.z - c.z) < 1.9 && rnd() < 0.55) press('deke', 3);
        else if (H(P.x - c.x, P.z - c.z) > 6 && rnd() < 0.4) press('pass', 3);
      } else {
        go(P.x + P.vx * 0.25, P.z + P.vz * 0.25);
        if (P.passTo === c && look(c) && rnd() < 0.6) press('shoot', 3);
      }
    }
    if (s.phase === 'play' && k % 12 === 0) {
      const o = P.owner;
      if (!o || o.team !== 0) since = 0;
      if (o && o === c && s.avail(0).length === 3) {
        const m = s.avail(0).filter((q) => q !== c),
          O = m.filter(open);
        M.n++;
        M.one += O.length > 0;
        M.two += O.length > 1;
        for (const q of m) {
          M.mates++;
          if (H(q.vx, q.vz) < 0.8 && !open(q)) M.stuck++;
          if (H(q.x - c.x, q.z - c.z) < 3) M.crowd++;
        }
        if (c.x > 5) {
          M.off++;
          M.chance += m.some(ready);
          const L = H(R.GL - P.x, P.z) || 1;
          M.block += m.some((q) => {
            const t = ((q.x - P.x) * (R.GL - P.x) - (q.z - P.z) * P.z) / L / L;
            return t > 0.05 && t < 0.9 && H(P.x + (R.GL - P.x) * t - q.x, P.z * (1 - t) - q.z) < 0.8;
          });
        }
        if (c.x > 9) {
          M.deep++;
          M.safe += m.some((q) => q.x < 11);
        }
      }
      if (o && o.team === 1 && !o.goalie && o.x < 0) {
        M.def++;
        M.free += s
          .active(1)
          .some((q) => q !== o && look({ x: -q.x, z: q.z }) && !s.active(0).some((m) => H(m.x - q.x, m.z - q.z) < 2.6));
      }
    }
    s.tick([inp, {}]);
    if (s.phase === 'break') s.nextPeriod();
    if (s.phase === 'goal' && s.pt > 1) s.afterGoal();
    for (const e of s.ev) {
      if (e.type === 'pass' && e.s.team === 0) sent++;
      if (e.type === 'recv' && e.s.team === 0) got++;
      if (e.type === 'goal' && e.team === 0 && e.one) oneT++;
    }
    s.ev.length = 0;
  }
  won += s.score[0] > s.score[1];
  gf += s.score[0];
  ga += s.score[1];
  shots += s.shots[0];
}
console.log(
  `won ${won} of ${N}, goals ${(gf / N).toFixed(1)} to ${(ga / N).toFixed(1)}, one-timer goals ${(oneT / N).toFixed(1)}, shots ${(shots / N).toFixed(0)}, passes ${(sent / N).toFixed(0)} a game, ${pc(got, sent)} reach`,
);
console.log(
  `with the puck: somebody open ${pc(M.one, M.n)}, both open ${pc(M.two, M.n)}; a mate covered and standing still ${pc(M.stuck, M.mates)}, on top of you ${pc(M.crowd, M.mates)}`,
);
console.log(
  `in their end: a mate open for a good shot ${pc(M.chance, M.off)}, a mate in your shooting line ${pc(M.block, M.off)}, somebody staying back ${pc(M.safe, M.deep)}`,
);
console.log(`defending your end: a rival left alone in front ${pc(M.free, M.def)}`);
