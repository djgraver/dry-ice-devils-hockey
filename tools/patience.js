// How hard do they come at you? A person takes the puck and stands still at three spots; time how long before the first
// stick or body check, and how close they sit. node tools/patience.js [tries] [diff]
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(process.env.SIMJS || path.join(__dirname, '../js/sim.js'));
if (!process.env.SIMJS) require(path.join(__dirname, '../js/moves.js'));
const N = +process.argv[2] || 40,
  D = process.argv[3] == null ? [0, 1, 2, 3] : [+process.argv[3]],
  H = Math.hypot;
for (const diff of D)
  for (const [name, x, z] of [
    ['own end', -13, 4],
    ['centre', 0, 0],
    ['their end', 11, -5],
  ]) {
    const first = [];
    let near = 0,
      n = 0,
      in2 = 0;
    for (let k = 0; k < N; k++) {
      const s = new SIM.Sim({ teams: [DATA.byId.did, DATA.byId.sin], humans: [0], diff, seed: k * 77 + 3, len: 300 });
      let g = 0;
      while (s.phase !== 'play' && g++ < 600) s.tick([{}, {}]);
      s.puck.owner = null;
      const c = s.ctrl[0] || s.active(0)[0];
      c.x = x;
      c.z = z;
      c.h = 0;
      c.spd = 0;
      s.give(c);
      s.active(1).forEach((q, i) => {
        q.x = x + 7 + i * 2;
        q.z = z * 0.5 + (i - 1) * 4;
        q.h = Math.PI;
      });
      s.ev.length = 0;
      let hit = 8;
      for (let t = 0; t < 480; t++) {
        s.tick([{ x: 0, z: 0 }, {}]);
        if (s.phase !== 'play') break;
        const o = s.puck.owner;
        if (o === c) {
          const d = Math.min(...s.active(1).map((q) => H(q.x - c.x, q.z - c.z)));
          if (t > 90) {
            near += d;
            n++;
            if (d < 2) in2++;
          }
        }
        if (s.ev.some((e) => (e.type === 'poke' || e.type === 'checktry') && e.s.team === 1)) {
          hit = t / 60;
          break;
        }
        s.ev.length = 0;
        if (o !== c) {
          hit = t / 60;
          break;
        }
      }
      first.push(hit);
    }
    first.sort((a, b) => a - b);
    console.log(
      `diff ${diff} ${name.padEnd(9)} first go at you: half within ${first[N >> 1].toFixed(1)} s, quickest tenth ${first[(N / 10) | 0].toFixed(1)} s, never in 8 s ${((100 * first.filter((v) => v >= 8).length) / N).toFixed(0)}%; sits ${(near / n).toFixed(1)} m off`,
    );
  }
