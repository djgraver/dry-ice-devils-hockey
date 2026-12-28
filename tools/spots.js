// Hold the puck still in a few places, safe from checks, and see whether teammates get themselves open.
// node tools/spots.js [tries] [diff] [folder with another copy of js/, to compare]
const path = require('path');
const [N, diff] = [+process.argv[2] || 12, +(process.argv[3] ?? 1)],
  JS = process.argv[4] || path.join(__dirname, '../js');
for (const f of ['data', 'sim', 'moves']) require(path.join(path.resolve(JS), f + '.js'));
const R = SIM.R,
  H = Math.hypot;
const PLACES = {
  'own end': [-14, -6],
  'halfway, wide': [-1, 8],
  'their blue line': [8, 0],
  'half boards': [13, 8.5],
  corner: [18.5, -8],
  'behind the net': [22.8, 2.5],
};
for (const [name, [x, z]] of Object.entries(PLACES)) {
  const M = { n: 0, one: 0, two: 0, chance: 0, first: [], best: 0, gap: 0, move: 0 };
  for (let g = 0; g < N; g++) {
    const side = g % 2 ? 1 : -1,
      s = new SIM.Sim({
        teams: [DATA.byId.did, DATA.byId.sin],
        humans: [0],
        diff,
        seed: g * 37 + 5,
        len: 300,
        refs: 0,
      });
    while (s.phase !== 'play') s.tick([{}]);
    for (let k = 0; k < 40; k++) s.tick([{}]);
    const c = s.ctrl[0] || s.sk.find((q) => q.team === 0),
      P = s.puck;
    P.owner = P.passTo = P.shot = null;
    let first = 0;
    for (let k = 0; k < 60 * 7 && s.phase === 'play'; k++) {
      if (k === 0) {
        s.sk.forEach((q, i) => {
          q.st = 'skate';
          if (q === c) return;
          q.x = Math.max(-18, Math.min(16, x - 5 + (i % 3) * 2 + (q.team ? 2 : -2)));
          q.z = ((i * 3.7) % 14) - 7;
        });
      }
      Object.assign(c, {
        x: x,
        z: z * side,
        h: Math.atan2(-z * side, 12 - x),
        spd: 0,
        vx: 0,
        vz: 0,
        st: 'skate',
        immune: 1,
        chg: false,
      });
      if (P.owner !== c) {
        P.x = c.x;
        P.z = c.z;
        s.give(c);
      }
      s.clock = 200;
      s.sk.forEach((q) => (q.r.legs = Math.max(q.r.legs, 60)));
      s.tick([{}]);
      if (k < 45 || k % 6) continue;
      const foes = s.active(1).filter((q) => q.st !== 'fall'),
        m = s.avail(0).filter((q) => q !== c),
        room = (q) => Math.min(9, ...foes.map((f) => H(f.x - q.x, f.z - q.z))),
        lane = (q) => s.lane(P.x, P.z, q.x, q.z, 0),
        ok = (q) => lane(q) > 0.5 && room(q) > 1.5 && H(q.x - c.x, q.z - c.z) > 3,
        look = (q) => q.x < R.GL && H(R.GL - q.x, q.z) < 9.5 && Math.abs(Math.atan2(q.z, R.GL - q.x)) < 1.05;
      const O = m.filter(ok);
      M.n++;
      M.one += O.length > 0;
      M.two += O.length > 1;
      M.chance += O.some(look);
      if (!first && O.some(look)) first = k / 60;
      M.gap += m.length > 1 ? H(m[0].x - m[1].x, m[0].z - m[1].z) : 6;
      M.move += m.reduce((a, q) => a + H(q.vx, q.vz), 0) / (m.length || 1);
    }
    M.first.push(first || 9);
  }
  const p = (v) => ((100 * v) / M.n).toFixed(0).padStart(3) + '%';
  M.first.sort((a, b) => a - b);
  console.log(
    `${name.padEnd(16)} somebody open ${p(M.one)}  both ${p(M.two)}  open for a good shot ${p(M.chance)}, first after ${M.first[N >> 1].toFixed(1)} s   ${(M.gap / M.n).toFixed(1)} m apart, moving at ${(M.move / M.n).toFixed(1)}`,
  );
}
