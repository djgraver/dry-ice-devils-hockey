// How often each power move comes off for a person, from its own spot. node tools/power-odds.js [tries]
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(path.join(__dirname, '../js/sim.js'));
require(path.join(__dirname, '../js/moves.js'));
const N = +process.argv[2] || 100,
  out = [];
for (const diff of [0, 1, 2, 3]) {
  const row = [];
  for (const k of Object.keys(DATA.MOVES)) {
    let goals = 0,
      kept = 0,
      tm = 0,
      stuck = 0;
    for (let n = 0; n < N; n++) {
      const s = new SIM.Sim({
        teams: [DATA.byId.did, DATA.byId.sin],
        humans: [0],
        diff,
        seed: n * 37 + 5,
        len: 120,
        refs: 0,
      });
      let g = 0;
      while (s.phase !== 'play' && g++ < 900) s.tick([{}]);
      for (let i = 0; i < 40; i++) s.tick([{}]);
      if (s.phase !== 'play') continue;
      s.ev.length = 0;
      const r = Object.values(s.teams[0].roster).find((r) => r.p.pow === k),
        P = s.puck,
        foe = s.sk.find((q) => q.team === 1),
        m = DATA.MOVES[k];
      let me = s.sk.find((q) => q.team === 0);
      P.owner = null;
      P.shot = null;
      const at = (q, x, z) => Object.assign(q, { x, z, spd: 2, st: 'skate', hop: 0, chg: false });
      if (k === 'wall') {
        at(foe, -14.5, 1);
        P.x = -15;
        P.z = 1;
        s.give(foe);
      } else {
        if (r && r !== me.r) {
          me.r = r;
          me.p = r.p;
          me.a = r.a;
        }
        if (!r) me.p = { ...me.p, pow: k }; // a move none of the Devils has
        s.ctrl[0] = me;
        if (m.need === 'nopuck') {
          at(me, -8, 1 + (n % 5));
          at(foe, -2, -2);
          s.give(foe);
        } else {
          const q = m.spots[n % m.spots.length];
          at(me, q.r ? q.x : (q.x0 + q.x1) / 2, q.r ? q.z : q.zin ? (n % 2 ? 9 : -9) : (n % 7) - 3);
          s.give(me);
        }
      }
      s.pcd[0] = 0;
      s.tick([{}]);
      s.tick([{ heat: true }]);
      if (!s.pwN[0]) {
        stuck++;
        continue;
      }
      let t = 0,
        won = 0;
      const sc = s.score.slice();
      while (t++ < 60 * 7 && s.phase === 'play') {
        s.tick([{ x: k === 'glue' ? 1 : 0, shoot: k === 'glue' && t > 150 && t < 190 }]);
        if (P.owner && P.owner.team === 0 && k === 'wreck') won = 1;
        if (k === 'glue' && t < 260 && P.owner !== me && t < 150) won = -1;
      }
      if (s.score[0] > sc[0]) goals++;
      if (won > 0 || (k === 'glue' && won === 0) || (k === 'wall' && s.score[1] === sc[1])) kept++;
      tm += t / 60;
    }
    row.push(
      `${k} ${Math.round((100 * goals) / N)}%` +
        (['glue', 'wreck', 'wall'].includes(k) ? ` (did its job ${Math.round((100 * kept) / N)}%)` : '') +
        (stuck ? ` [not lit ${stuck}]` : ''),
    );
  }
  console.log(['Easy', 'Fair', 'Tough', 'Brutal'][diff] + ': ' + row.join(', '));
}
