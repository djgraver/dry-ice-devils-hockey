globalThis.localStorage = { getItem() {}, setItem() {} };
const B = require('path').join(__dirname, '../../js/');
require(B + 'data.js');
require(B + 'sim.js');
require(B + 'meta.js');
let res = {};
for (const id in DATA.CUPS)
  for (const tm of ['did', 'can', 'dad'])
    for (let k = 0; k < 60; k++) {
      META.newCup(id, tm);
      let n = 0,
        g;
      const c = META.s.cup;
      while ((g = META.cupGame()) && n++ < 9) {
        const w = Math.random() < 0.7;
        META.finishCup(w ? 3 : 1, w ? 1 : 3, false);
      }
      if (!c.champ) throw Error('no champ ' + id + tm);
      if (c.teams.length !== 8 || new Set(c.teams).size !== 8) throw Error('teams');
      res[id] = (res[id] || 0) + (c.champ === tm);
    }
console.log(res, 'unlocked', META.s.unlocked);
let ups = 0;
for (let k = 0; k < 40; k++) {
  META.newLeague(k % 2 ? 'did' : 'muh');
  for (let s = 0; s < 5; s++) {
    let n = 0,
      g;
    while ((g = META.nextGame()) && n++ < 12) {
      if (META.s.league.event) {
        META.applyEvent(Math.random() < 0.5 ? 'a' : 'b');
      }
      const T = META.myTeam();
      if (T.lines.length < 5) throw Error('lines ' + T.lines);
      META.foeTeam(g.foe);
      META.train(T.players[0].id);
      META.buy('wheels');
      META.shout();
      if (n == 3) META.sign(k % 14);
      const st = {};
      T.players.forEach(
        (p) => (st[p.id] = { id: p.id, team: 0, pos: p.pos, gp: 1, g: 1, a: 1, k: 1, h: 0, sv: 9, ga: 2 }),
      );
      const w = Math.random() < 0.7;
      META.finishLeague({ us: w ? 4 : 2, them: w ? 2 : 4, ot: false, stats: st });
    }
    if (!META.s.league.over) throw Error('season not over');
    if (META.s.league.over.up) ups++;
    META.nextSeason();
  }
}
console.log('ok ups', ups, META.s.league.div, META.myRating());
