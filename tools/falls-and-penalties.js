// Falls, penalties and power moves over a batch of games. node tools/falls-and-penalties.js [games] [refs] [humans 0|1]
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(path.join(__dirname, '../js/sim.js'));
require(path.join(__dirname, '../js/moves.js'));
const N = +process.argv[2] || 40,
  refs = +(process.argv[3] ?? 1),
  why = {},
  pen = {},
  per = [],
  pw = {},
  ids = DATA.TEAMS.map((t) => t.id);
let falls = 0,
  max = 0;
for (let n = 0; n < N; n++) {
  const s = new SIM.Sim({
      teams: [DATA.byId.did, DATA.byId[ids[(n * 7) % ids.length]] || DATA.byId.sin],
      humans: [],
      seed: n * 91 + 7,
      len: 120,
      refs,
    }),
    c = [0, 0];
  let k = 0,
    live = null;
  while (s.phase !== 'end' && k++ < 72000) {
    s.tick([]);
    if (s.phase === 'break') s.nextPeriod();
    if (s.phase === 'goal' && s.pt > 2) s.afterGoal();
    for (const e of s.ev) {
      if (e.type === 'fall') falls++;
      if (e.type === 'slip') why[e.why] = (why[e.why] || 0) + 1;
      if (e.type === 'penalty') {
        c[e.s.team]++;
        pen[e.why] = (pen[e.why] || 0) + 1;
      }
      if (e.type === 'power') {
        const q = (pw[e.k] = pw[e.k] || { used: 0, goals: 0 });
        q.used++;
        live = { k: e.k, t: s.t, team: e.team };
      }
      if (e.type === 'goal' && live && s.t - live.t < 6 && e.team === live.team) {
        pw[live.k].goals++;
        live = null;
      }
    }
    s.ev.length = 0;
  }
  per.push(...c);
  max = Math.max(max, ...c);
}
const f = (o) =>
  Object.entries(o)
    .map(([k, v]) => `${k} ${(v / N).toFixed(1)}`)
    .join(', ');
per.sort((a, b) => a - b);
console.log(
  `falls ${(falls / N).toFixed(1)} a game (on their own: ${f(why)})\npenalties per team: average ${(per.reduce((a, b) => a + b, 0) / per.length).toFixed(1)}, none in ${((100 * per.filter((v) => !v).length) / per.length).toFixed(0)}%, most ${max}; ${f(pen)}`,
);
console.log(
  'power moves: ' +
    Object.entries(pw)
      .map(([k, v]) => `${k} ${v.goals}/${v.used}`)
      .join(', '),
);
