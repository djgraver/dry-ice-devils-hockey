// Headless balance check: node tools/balance.js [games] [diff]. AI plays AI.
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(path.join(__dirname, '../js/sim.js'));
require(path.join(__dirname, '../js/moves.js'));
const N = +process.argv[2] || 40,
  tot = { g: 0, s: 0, ot: 0 },
  ev = {};
const pairs = [
  ['dad', 'pyl'],
  ['muh', 'keg'],
  ['brg', 'cch'],
  ['can', 'cze'],
  ['ven', 'bkn'],
  ['dad', 'can'],
  ['blk', 'ref'],
];
const by = {};
for (let n = 0; n < N; n++) {
  const [a, b] = pairs[n % pairs.length],
    T = [DATA.byId[a], DATA.byId[b]],
    s = new SIM.Sim({ teams: T, humans: [], seed: n * 77 + 5 + (+process.argv[4] || 0) * 9999, len: 120 });
  let k = 0,
    th = 0;
  while (s.phase !== 'end' && k < 60 * 1200) {
    s.tick([]);
    k++;
    if (s.phase === 'break') s.nextPeriod();
    if (s.phase === 'goal' && s.pt > 2) s.afterGoal();
    for (const e of s.ev) ev[e.type] = (ev[e.type] || 0) + 1;
    s.ev.length = 0;
    for (const q of s.sk) if (!isFinite(q.x + q.z + q.h)) throw Error('NaN ' + n);
    if (!isFinite(s.puck.x + s.puck.y + s.puck.z)) throw Error('NaN puck');
  }
  if (s.phase !== 'end') console.log('no end', a, b, s.phase);
  tot.g += s.score[0] + s.score[1];
  tot.s += s.shots[0] + s.shots[1];
  if (s.period > s.o.periods) tot.ot++;
  const key = a + '-' + b;
  (by[key] = by[key] || []).push(s.score.join(':'));
}
console.log(
  'goals/game',
  (tot.g / N).toFixed(2),
  'shots/game',
  (tot.s / N).toFixed(1),
  'sv%',
  (1 - tot.g / tot.s).toFixed(3),
  'OT',
  tot.ot,
);
console.log(Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, +(v / N).toFixed(1)])));
console.log(by);
