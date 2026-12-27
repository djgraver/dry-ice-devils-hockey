// What blocking does: a rival shoots from the slot with a person in the lane. node tools/blocks.js [tries]
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(path.join(__dirname, '../js/sim.js'));
require(path.join(__dirname, '../js/moves.js'));
const N = +process.argv[2] || 300;
// when: seconds before the puck leaves the stick (negative: after). off: metres to the side of the straight line to the net
for (const off of [0, 0.7, 1.2, 1.8])
  for (const when of [null, 0.5, 0.2, 0, -0.1]) {
    let goals = 0,
      blocks = 0,
      ours = 0,
      n = 0;
    for (let k = 0; k < N; k++) {
      const s = new SIM.Sim({
        teams: [DATA.byId.did, DATA.byId.sin],
        humans: [0],
        diff: 1,
        seed: k * 31 + 3,
        len: 120,
        refs: 0,
      });
      let g = 0;
      while (s.phase !== 'play' && g++ < 900) s.tick([{}]);
      const f = s.sk.find((q) => q.team === 1),
        me = s.sk.find((q) => q.team === 0),
        P = s.puck;
      s.sk.forEach((q, i) => Object.assign(q, { x: 12, z: i * 2 - 6, st: 'skate', hop: 0, spd: 0 }));
      P.owner = null;
      P.shot = P.passTo = null;
      const z = (k % 5) - 2;
      Object.assign(f, { x: -11, z, h: Math.PI, spd: 1 });
      P.x = -11.8;
      P.z = z;
      s.give(f);
      s.ctrl[0] = me;
      Object.assign(me, { x: -14, h: 0 });
      s.set(f, 'windup');
      f.charge = 0.05;
      f.ai.rel = 9;
      let t = 0,
        shot = 0,
        done = false;
      for (; t < 200 && !done; t++) {
        const left = 0.5 - t / 60;
        if (!shot) me.z = (P.z * (-14 + SIM.R.GL)) / (P.x + SIM.R.GL) + off; // kept that far off the straight line until it goes
        if (left <= 0 && !shot) {
          f.charge = 0.95;
          s.shoot(f);
          shot = 1;
        }
        s.ev.length = 0;
        s.tick([{ shoot: when != null && left <= when && left > when - 0.8 }]);
        for (const e of s.ev) {
          if (e.type === 'block' && e.s === me) blocks++;
          if (e.type === 'goal' && e.team === 1) goals++;
        }
        if (s.phase !== 'play' || (shot && P.owner)) done = true;
      }
      n++;
      if (P.owner && P.owner.team === 0 && !P.owner.goalie) ours++;
    }
    const p = (v) => (Math.round((100 * v) / n) + '%').padStart(4);
    console.log(
      `${off} m off line, ${when == null ? 'standing still   ' : `down ${when.toFixed(1)} s before `}  blocked ${p(blocks)}  goals ${p(goals)}  our puck after ${p(ours)}`,
    );
  }
