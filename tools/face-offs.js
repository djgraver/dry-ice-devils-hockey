// How often a person wins the draw, by how late (or early) they press. node tools/face-offs.js [draws]
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(path.join(__dirname, '../js/sim.js'));
require(path.join(__dirname, '../js/moves.js'));
const N = +process.argv[2] || 300;
for (const diff of [0, 1, 2, 3]) {
  const row = [];
  for (const ms of [-200, -100, 0, 50, 100, 150, 200, 300, 400]) {
    let won = 0;
    const s = new SIM.Sim({ teams: [DATA.byId.did, DATA.byId.sin], humans: [0], diff, seed: 11 + ms, len: 120 });
    for (let n = 0; n < N; n++) {
      s.startFaceoff(0, 0);
      let hit = null;
      for (let k = 0; k < 300 && !hit; k++) {
        const on = (s.pt + 1 / 60 - s.dropAt) * 1000 >= ms;
        s.ev.length = 0;
        s.tick([{ pass: on }]);
        hit = s.ev.find((e) => e.type === 'fowin');
      }
      if (hit && hit.team === 0) won++;
    }
    row.push(`${ms} ms ${Math.round((100 * won) / N)}%`);
  }
  console.log(['Easy', 'Fair', 'Tough', 'Brutal'][diff].padEnd(7) + row.join('  '));
}
