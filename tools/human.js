// A stand-in for a person: reacts late, holds buttons, makes simple choices. node tools/human.js games diff skill seed [a] [b]
const path = require('path');
require(path.join(__dirname, '../js/data.js'));
require(process.env.SIMJS || path.join(__dirname, '../js/sim.js'));
if (!process.env.SIMJS) require(path.join(__dirname, '../js/moves.js'));
const NEW = !!SIM.BENCH;
const [N, diff, skill, seed, A, B] = [
  +process.argv[2] || 10,
  +(process.argv[3] ?? 1),
  +(process.argv[4] ?? 0.5),
  +process.argv[5] || 1,
  process.argv[6] || 'did',
  process.argv[7] || 'sin',
];
const R = SIM.R,
  H = Math.hypot;
let w = 0,
  gf = 0,
  ga = 0,
  ot = 0,
  S0 = 0,
  S1 = 0;
const ev = {},
  M = { t: 0, d: 0, in2: 0, two4: 0, go: 0, pos: 0, short: 0, live: 0, legs: 0, low: 0, first: [], brk: 0 };
let poss = null,
  rnd = DATA.rng(seed * 991);
for (let n = 0; n < N; n++) {
  const s = new SIM.Sim({
    teams: [DATA.byId[A], DATA.byId[B]],
    humans: [0],
    diff,
    seed: n * 131 + seed * 7919,
    len: 120,
  });
  let k = 0,
    inp = { x: 0, z: 0 },
    next = 0,
    hold = 0,
    aim = 0.05,
    drawn = false,
    holdK = '';
  while (s.phase !== 'end' && k++ < 60 * 1200) {
    const c = s.ctrl[0],
      P = s.puck;
    if (hold > 0) {
      hold--;
      if (!hold) inp[holdK] = false;
    }
    if (s.phase !== 'faceoff') drawn = false;
    if (s.phase === 'faceoff' && s.dropAt - s.pt > 1) aim = 0.05 + (rnd() + rnd() - 1) * (0.3 - 0.2 * skill);
    if (s.phase === 'faceoff' && s.pt - s.dropAt > aim && !hold && !drawn) {
      drawn = true;
      inp.pass = true;
      hold = 4;
      holdK = 'pass';
    }
    if (s.phase === 'play' && c && k > next && !hold) {
      next = k + (22 - 12 * skill) * (0.7 + rnd() * 0.6);
      inp = { x: 0, z: 0 };
      const go = (x, z) => {
        const d = H(x - c.x, z - c.z) || 1;
        inp.x = (x - c.x) / d;
        inp.z = (z - c.z) / d;
      };
      if (P.owner === c) {
        const d = H(R.GL - c.x, c.z),
          f = s.nearestFront(c),
          fd = f ? H(f.x - c.x, f.z - c.z) : 9;
        go(R.GL - 3, c.z * 0.5 + (rnd() - 0.5) * 5);
        inp.hustle = c.x < 5 && c.r.legs > 40;
        if (d < 10.5 && Math.abs(c.z) < 7.5 && rnd() < 0.55 + 0.3 * skill) {
          inp.shoot = true;
          inp.x = 1;
          inp.z = (rnd() - 0.5) * 2;
          holdK = 'shoot';
          hold = Math.round(60 * 0.72 * (0.84 + (rnd() - 0.5) * (1.1 - 0.8 * skill)));
        } else if (fd < 2.6 && rnd() < 0.5) {
          inp.deke = true;
          inp.z = rnd() < 0.5 ? -1 : 1;
          holdK = 'deke';
          hold = 3;
        } else if (fd < 3.5 && rnd() < 0.6) {
          inp.pass = true;
          inp.x = 0.6;
          inp.z = rnd() - 0.5;
          holdK = 'pass';
          hold = 4;
        }
      } else if (P.owner && P.owner.team === 1) {
        const t = P.owner;
        go(t.x + t.vx * 0.2 - 1.1, t.z + t.vz * 0.2);
        inp.hustle = c.r.legs > 35;
        const d = H(P.x - c.x, P.z - c.z);
        if (d < 1.9 && rnd() < 0.55) {
          inp.deke = true;
          holdK = 'deke';
          hold = 3;
        } else if (t.st === 'windup' && d < 5 && rnd() < 0.3 + 0.5 * skill) {
          inp.shoot = true;
          holdK = 'shoot';
          hold = 40;
        } else if (d > 7 && rnd() < 0.4) {
          inp.pass = true;
          holdK = 'pass';
          hold = 3;
        }
      } else if (!P.owner) {
        go(P.x + P.vx * 0.25, P.z + P.vz * 0.25);
        if (P.passTo === c && c.x > 9 && rnd() < 0.5 * skill) {
          inp.shoot = true;
          holdK = 'shoot';
          hold = 3;
        }
        inp.hustle = true;
      }
      if (NEW) inp.heat = !!inp.hustle && !(P.owner === c && c.bst > 0 && rnd() < 0.3);
      else if (s.heat[0] >= 100) inp.heat = true;
      if (s.power) {
        const q = s.power(0, c);
        if (q && rnd() < 0.25 + 0.45 * skill) {
          inp = { x: inp.x, z: inp.z, heat: !s.inp[0].heat };
          hold = 0;
          next = k + 2;
        } else if (q) inp.heat = false;
      }
    }
    if (s.phase === 'play') {
      M.live++;
      const o = P.owner;
      for (const q of s.sk)
        if (!q.out) {
          M.legs += q.r.legs / 6;
          if (q.r.legs < 20) M.low++;
        }
      if (s.sk.some((q) => q.chg)) M.short++;
      if (o && o.team === 0 && !o.goalie) {
        const foes = s
          .active(1)
          .map((q) => H(q.x - o.x, q.z - o.z))
          .sort((a, b) => a - b);
        M.t++;
        M.d += foes[0];
        if (foes[0] < 2) M.in2++;
        if (foes[1] < 4) M.two4++;
        if (poss !== o) {
          poss = o;
          M.p0 = s.t;
          M.hit = 0;
        }
        if (!M.hit && foes[0] < 1.7) {
          M.hit = 1;
          M.first.push(s.t - M.p0);
        }
      } else poss = null;
    }
    s.tick([inp, {}]);
    if (s.phase === 'break') s.nextPeriod();
    if (s.phase === 'goal' && s.pt > 2) s.afterGoal();
    for (const e of s.ev) {
      const t = e.s && e.s.team != null ? e.s.team : e.team;
      const q = e.type + (t === 0 ? '0' : t === 1 ? '1' : '');
      ev[q] = (ev[q] || 0) + 1;
    }
    s.ev.length = 0;
  }
  if (s.score[0] > s.score[1]) w++;
  gf += s.score[0];
  ga += s.score[1];
  S0 += s.shots[0];
  S1 += s.shots[1];
  if (s.period > s.o.periods) ot++;
}
console.log(
  `${A} v ${B} diff ${diff} skill ${skill}: won ${w}/${N}, goals ${(gf / N).toFixed(1)}-${(ga / N).toFixed(1)}, shots ${(S0 / N).toFixed(0)}-${(S1 / N).toFixed(0)}, OT ${ot}` +
    (process.argv[8]
      ? ' ' +
        JSON.stringify(
          Object.fromEntries(
            Object.entries(ev)
              .filter(([k]) =>
                /shot|save|steal|poke|hit|deke|burn|penal|pass|dump|block|post|wide|whistle|line|fumble|cover|outlet/.test(
                  k,
                ),
              )
              .map(([k, v]) => [k, +(v / N).toFixed(1)]),
          ),
        )
      : ''),
);
const pw =
  process.env.PW &&
  Object.entries(ev)
    .filter(([k]) => /^(power|fall|slip|penalty|gdown)/.test(k))
    .map(([k, v]) => k + ' ' + (v / N).toFixed(1))
    .join(', ');
if (pw) console.log('   ' + pw);
const pc = (v) => (100 * v).toFixed(0) + '%';
M.first.sort((a, b) => a - b);
console.log(
  `   when you carry: nearest opponent ${(M.d / M.t).toFixed(1)} m, within 2 m ${pc(M.in2 / M.t)}, two on you ${pc(M.two4 / M.t)}; average legs ${(M.legs / M.live).toFixed(0)}, a skater under 20 ${pc(M.low / M.live / 6)}, somebody changing ${pc(M.short / M.live)}, changes ${((ev.sub0 || 0) / N).toFixed(1)} and ${((ev.sub1 || 0) / N).toFixed(1)} a game, bursts ${((ev.burst0 || 0) / N).toFixed(0)} and ${((ev.burst1 || 0) / N).toFixed(0)}`,
);
