// The match itself: movement, puck, goalies, AI, rules. No drawing and no page code in here,
// so it can also be run headless (see tools/balance.js in the project folder).
// World: x runs along the rink, z across it, y up. Team 0 attacks +x, team 1 attacks -x.
(function (root) {
  'use strict';
  const { min, max, abs, sin, cos, atan2, hypot, PI, sign, floor, exp } = Math;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp = (a, b, t) => a + (b - a) * t;
  const wrap = (a) => {
    while (a > PI) a -= 2 * PI;
    while (a < -PI) a += 2 * PI;
    return a;
  };

  const R = { L: 25, W: 12.5, C: 6.5, GL: 20.6, GW: 1.25, GH: 1.45, GD: 1.15 };
  const LEAD = 0.8; // seconds a face-off ring takes to close
  const DT = 1 / 60;
  const BENCH = [-4.6, -(R.W - 0.55)]; // where changes happen: far boards, each side on its own half
  const CELE = ['pump', 'knee', 'ride', 'guitar', 'glass', 'bow', 'spin', 'row', 'disco']; // goal celebrations, dealt like cards so they don't repeat
  const DOTS = [
    [0, 0],
    [14, 6.2],
    [14, -6.2],
    [-14, 6.2],
    [-14, -6.2],
  ];

  // Keep a circle inside the rounded rink. Returns push-out position and wall normal.
  function rink(x, z, r) {
    const L = R.L - r,
      W = R.W - r,
      C = max(0.5, R.C - r);
    const ax = abs(x),
      az = abs(z),
      cx = L - C,
      cz = W - C;
    let nx = 0,
      nz = 0,
      hit = false;
    if (ax > cx && az > cz) {
      const dx = ax - cx,
        dz = az - cz,
        d = hypot(dx, dz);
      if (d > C) {
        nx = -dx / d;
        nz = -dz / d;
        x = sign(x) * (cx + (dx / d) * C);
        z = sign(z) * (cz + (dz / d) * C);
        nx *= sign(x);
        nz *= sign(z);
        hit = true;
      }
    } else {
      if (ax > L) {
        nx = -sign(x);
        x = sign(x) * L;
        hit = true;
      }
      if (az > W) {
        nz = -sign(z);
        z = sign(z) * W;
        hit = true;
      }
    }
    return { x, z, nx, nz, hit };
  }
  const nrm = (v) => clamp((v - 40) / 59, 0, 1.15);

  // Threes, in order. A short last line borrows from the top, so an eight-skater bench runs three lines.
  function lineSets(l) {
    const o = [];
    for (let i = 0; i < l.length; i += 3) {
      const c = l.slice(i, i + 3);
      for (let k = 0; c.length < 3 && k < l.length; k++) if (!c.includes(l[k])) c.push(l[k]);
      o.push(c);
    }
    return o;
  }

  // Places worth trying when a teammate has the puck, by where the puck is: [the one who goes ahead, the one who stays back].
  // x is towards their net, cx and cz are the puck, and w is the far side of the rink from it (1 or -1).
  const SPOTS = {
    // it might come back out
    shot: [
      (cx, cz, w) => [
        [17.6, w * 1.9],
        [17.2, -w * 1.9],
        [16, w * 0.8],
      ],
      (cx, cz, w) => SPOTS.attack[1](cx, cz, w),
    ],
    own: [
      (cx, cz, w) => [
        [cx + 13, w * 8],
        [cx + 9, w * 5],
        [cx + 8, w * 1.5],
        [cx + 9, -w * 6],
        [cx + 7, cz],
        [cx + 11, w * 2],
      ],
      (cx, cz, w) => [
        [cx + 1, cz + w * 6],
        [cx + 3, cz + w * 5],
        [cx + 4, w * 8],
        [cx - 2, w * 5],
        [cx + 4, w * 2],
      ],
    ],
    middle: [
      (cx, cz, w) => [
        [cx + 12, w * 7.5],
        [cx + 11, w * 4],
        [cx + 15, w * 5],
        [cx + 14, w * 1.5],
        [cx + 12, -w * 6],
      ],
      (cx, cz, w) => [
        [cx + 1, cz + w * 7.5],
        [cx + 4, cz + w * 6.5],
        [cx - 2, cz + w * 5],
        [cx + 2.5, w * 8],
        [cx - 1.5, -w * 2],
      ],
    ],
    attack: [
      (cx, cz, w) => [
        [17.4, w * 2.7],
        [16.2, w * 4],
        [14.6, w * 1.6],
        [14.2, w * 4.6],
        [12.8, w * 2.6],
        [13.4, -w * 1.2],
        [16.4, -w * 2.8],
      ],
      (cx, cz, w) => [
        [8.6, w * 3],
        [10.4, w * 5.2],
        [7.4, 0],
        [9.6, -w * 1.5],
        [11, w * 1.2],
        [8, w * 6.8],
        [7.6, -w * 5],
      ],
    ],
    // in the corner or behind the net: wait in front for it
    corner: [
      (cx, cz, w) => [
        [16.4, -w * 3],
        [15.4, -w * 1.2],
        [14.2, w * 0.8],
        [16.8, w * 3.2],
        [14.6, -w * 4.6],
      ],
      (cx, cz, w) => [
        [11, -w * 4.5],
        [11.4, w * 1.5],
        [10, w * 5],
        [12.6, w * 6.5],
        [8.6, -w * 1],
      ],
    ],
  };

  class Sim {
    constructor(o) {
      this.o = Object.assign(
        { len: 120, periods: 3, diff: 1, refs: 1, humans: [0], ot: true, seed: 1, practice: null },
        o,
      );
      this.rand = root.DATA.rng(this.o.seed);
      this.ev = [];
      this.t = 0;
      this.period = 1;
      this.clock = this.o.len;
      this.score = [0, 0];
      this.shots = [0, 0];
      this.heat = [0, 0];
      this.fire = [0, 0];
      // penN: penalties so far. pcd, pwN: power-move breather and count, for each side
      this.pen = [null, null];
      this.penN = [0, 0];
      this.off = [];
      this.subT = [0, 0];
      // swT, seen: when each side last pressed Switch, and who they have been through since
      this.swT = [-9, -9];
      this.seen = [[], []];
      // role: who is going ahead of the puck for each side. wk: which side is the far one
      this.role = [null, null];
      this.wk = [0, 0];
      this.pcd = [0, 0];
      this.pwN = [0, 0];
      this.streak = [0, 0];
      this.stats = {};
      this.shotId = 0;
      this.possT = [0, 0];
      this.teams = this.o.teams.map((t, i) => {
        const mod = t.mod || {},
          sk = t.players;
        const rate = (p) => {
          const q = {};
          for (const k of ['spd', 'sht', 'hnd', 'pas', 'def', 'phy', 'ref', 'shf', 'glv'])
            if (p[k] != null)
              q[k] = nrm(p[k] + (mod[k] || 0) + (mod.all || 0) + ((mod.slumps && mod.slumps[p.id]) || 0));
          return q;
        };
        const lines = lineSets(t.lines.filter((n) => sk[n]));
        const roster = {};
        sk.forEach((p, n) => {
          roster[n] = { p, a: rate(p), legs: 100, cap: 100, pw: 3 };
          this.stats[p.id] = {
            id: p.id,
            name: p.name,
            num: p.num,
            team: i,
            pos: p.pos,
            g: 0,
            a: 0,
            s: 0,
            k: 0,
            pim: 0,
            dk: 0,
            sv: 0,
            ga: 0,
          };
        });
        if (mod.heat) this.heat[i] = mod.heat;
        return { ...t, mod, roster, lineSets: lines, cur: 0 };
      });
      this.goalies = [0, 1].map((i) => this.mkGoalie(i));
      this.sk = [];
      [0, 1].forEach((i) => this.fieldLine(i));
      this.puck = {
        x: 0,
        y: 0.05,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        owner: null,
        last: null,
        prev: null,
        shot: null,
        passTo: null,
        cd: 0,
        idle: 0,
        spin: 0,
      };
      this.ctrl = [null, null];
      this.inp = [{}, {}];
      this.old = [{}, {}];
      this.dot = [0, 0];
      this.startFaceoff(0, 0, 1.6);
    }
    emit(type, d) {
      this.ev.push(Object.assign({ type }, d));
    }
    human(i) {
      return this.o.humans.includes(i);
    }
    dir(i) {
      return i === 0 ? 1 : -1;
    }
    diffFor(i) {
      return !this.o.humans.length ? 1 : this.human(i) ? 2 : this.o.diff;
    }

    mkGoalie(i) {
      const t = this.teams[i],
        r = t.roster[t.goalie];
      return {
        goalie: true,
        team: i,
        r,
        p: r.p,
        a: r.a,
        down: 0,
        wall: 0,
        x: -this.dir(i) * (R.GL - 0.9),
        z: 0,
        y: 0,
        h: i ? PI : 0,
        st: 'set',
        t: 0,
        step: 0,
        sdir: 0,
        sv: '',
        sdz: 0,
        react: 0,
        seen: 0,
        hold: 0,
        vx: 0,
        vz: 0,
        phase: 0,
      };
    }
    fieldLine(i) {
      const t = this.teams[i];
      let n = this.o.practice ? this.o.practice.skaters[i] : 3;
      const old = this.sk.filter((s) => s.team === i);
      const idx = t.lineSets[t.cur].slice(0, n);
      this.sk = this.sk.filter((s) => s.team !== i);
      idx.forEach((pi, slot) => {
        const o = old[slot];
        this.sk.push(this.mkSk(i, slot, pi, o ? o.x : 0, o ? o.z : 0));
      });
      if (this.ctrl) this.ctrl[i] = null;
    }
    mkSk(i, slot, pi, x, z) {
      const r = this.teams[i].roster[pi];
      return {
        team: i,
        slot,
        pi,
        r,
        p: r.p,
        a: r.a,
        x,
        z,
        y: 0,
        h: i ? PI : 0,
        spd: 0,
        vx: 0,
        vz: 0,
        px: 0,
        pz: 0,
        st: 'skate',
        t: 0,
        charge: 0,
        cdPoke: 0,
        cdDeke: 0,
        immune: 0,
        dekeN: 0,
        arm: 0,
        phase: this.rand() * 6,
        ai: { t: 0, think: this.rand() * 0.3, tx: 0, tz: 0 },
        burned: 0,
        hx: 1,
        hz: 0,
        passHold: 0,
        out: false,
        hus: false,
        ghost: 0,
        chg: false,
        hop: 0,
        bst: 0,
        cdBst: 0,
        wary: 0,
        near: 0,
        mv: null,
        glue: 0,
        cdBump: 0,
        cdBlock: 0,
        tap: 0,
        quiet: 0,
        rise: 0,
      };
    }
    active(i) {
      return this.sk.filter((s) => s.team === i && !s.out);
    }
    avail(i) {
      return this.sk.filter((s) => s.team === i && !s.out && !s.chg);
    } // on the floor and not on the way to the bench

    /* ---------------- changes ----------------
       Tired skaters go off during play. Nobody comes on until the tired one reaches the bench, so a badly timed
       change leaves the side a skater short for as long as that takes. */
    gate(i) {
      return [this.dir(i) * BENCH[0], BENCH[1]];
    }
    fresh(i, off) {
      // the best-rested skater on the bench, leaning to the top lines and to the same spot in the line
      const t = this.teams[i],
        on = new Set(this.sk.filter((s) => s.team === i).map((s) => s.pi));
      let best = null,
        bv = -1e9;
      const spot = off ? max(0, t.lines.indexOf(off.pi)) % 3 : 0;
      t.lines.forEach((pi, n) => {
        const r = t.roster[pi];
        if (!r || on.has(pi)) return;
        const v = min(88, r.legs) - n * 1.2 + (n % 3 === spot ? 9 : 0);
        if (v > bv) {
          bv = v;
          best = pi;
        }
      });
      return best;
    }
    swap(s, walk) {
      // s is at the bench: over the boards he goes, and the next one hops on
      const i = s.team,
        n = this.fresh(i, s);
      s.chg = false;
      if (n == null) return null;
      const q = this.mkSk(i, s.slot, n, s.x, s.z);
      if (!walk) {
        const [gx] = this.gate(i);
        q.x = gx + this.dir(i) * 0.9;
        q.z = BENCH[1];
        q.h = PI / 2;
        q.spd = 3;
        q.hop = 0.45;
        this.off.push({ p: s.p, team: i, x: s.x, z: s.z, h: s.h, t: 0 });
      }
      this.sk[this.sk.indexOf(s)] = q;
      if (this.ctrl && this.ctrl[i] === s) this.ctrl[i] = q;
      if (!walk) {
        this.emit('sub', { team: i, off: s, on: q });
        if (this.rand() < [0, 0.014, 0.03][this.o.refs]) this.penalty(q, 'Too many players');
      }
      return q;
    }
    tickSubs(dt) {
      for (const q of this.off) q.t += dt;
      if (this.off.length) this.off = this.off.filter((q) => q.t < 0.5);
      if (this.phase !== 'play' || this.o.practice) return;
      const P = this.puck,
        own = P.owner;
      for (const i of [0, 1]) {
        const d = this.dir(i),
          A = this.active(i),
          [gx, gz] = this.gate(i),
          roster = this.teams[i].roster,
          legsOf = (s) => {
            const n = this.fresh(i, s);
            return n == null ? -1 : roster[n].legs;
          };
        for (const s of A)
          if (s.chg) {
            if (own === s) s.chg = false;
            else if (hypot(s.x - gx, s.z - gz) < 1.15) this.swap(s);
          }
        // a person can also skate their own player to the bench
        const c = this.human(i) && !this.o.auto ? this.ctrl[i] : null;
        if (c && !c.chg && !c.out && own !== c && P.passTo !== c && c.r.legs < 65 && hypot(c.x - gx, c.z - gz) < 1.3) {
          c.near += dt;
          if (c.near > 0.22 && legsOf(c) > c.r.legs + 15) this.swap(c);
        } else if (c) c.near = 0;
        if ((this.subT[i] -= dt) > 0) continue;
        this.subT[i] = 0.35;
        const ours = own ? own.team === i : false,
          up = P.x * d,
          going = A.filter((s) => s.chg).length;
        if (A.length < 2 || going >= (ours && up > 2 ? 2 : 1)) continue;
        // how tired is tired enough: early when we have it up the floor, late when they are coming at us
        const lim = ours ? (up > 0 ? 44 : 28) : !own ? 26 : up > 5 ? 32 : 13;
        const s = A.filter(
          (q) => !q.chg && !(q.hop > 0) && q !== own && P.passTo !== q && q.st === 'skate' && q.r.legs < lim,
        ).sort((a, b) => a.r.legs - b.r.legs)[0];
        if (!s) continue;
        if (legsOf(s) < s.r.legs + 25) continue;
        if (s === c) {
          if (s.r.legs > 24 || hypot(P.x - s.x, P.z - s.z) < 5) continue;
          this.pickDefender(i, true);
          if (this.ctrl[i] === s) continue;
        }
        s.chg = true;
        this.emit('change', { s });
      }
    }

    /* ---------------- flow ---------------- */
    startFaceoff(x, z, wait) {
      this.phase = 'faceoff';
      this.pt = 0;
      this.dot = [x, z];
      this.dropAt = (wait || 0.9) + this.rand() * 0.9;
      this.fo = [null, null];
      this.dropped = false;
      const p = this.puck;
      if (p)
        Object.assign(p, {
          x,
          z,
          y: 1.1,
          vx: 0,
          vy: 0,
          vz: 0,
          owner: null,
          shot: null,
          passTo: null,
          last: null,
          prev: null,
          cd: 0,
          idle: 0,
          fly: null,
        });
      this.off = [];
      for (const q of this.sk) {
        q.chg = false;
        q.hop = 0;
        q.bst = 0;
        q.mv = null;
        q.glue = 0;
      }
      if (!this.o.practice)
        [0, 1].forEach((i) => {
          // a stoppage is a free change: tired skaters sit, rested ones line up
          const t = this.teams[i];
          let n = 0;
          for (const q of this.active(i)) {
            const f = this.fresh(i, q);
            if (q.r.legs < 70 && f != null && t.roster[f].legs > q.r.legs + 10) {
              this.swap(q, true);
              n++;
            }
          }
          if (n > 1) this.emit('line', { team: i });
          const A = this.active(i),
            at = (q) => {
              const k = t.lines.indexOf(q.pi);
              return k < 0 ? 9 : k % 3;
            },
            c = A.slice().sort((a, b) => at(a) - at(b))[0]; // whoever plays first in his line takes the draw
          if (c && c !== A[0]) {
            const x = this.sk.indexOf(A[0]),
              y = this.sk.indexOf(c),
              sl = A[0].slot;
            A[0].slot = c.slot;
            c.slot = sl;
            this.sk[x] = c;
            this.sk[y] = A[0];
          }
        });
      [0, 1].forEach((i) => {
        const d = this.dir(i),
          A = this.active(i);
        const spots =
          A.length === 1
            ? [[-1, 0]]
            : A.length === 2
              ? [
                  [-1, 0],
                  [-5.5, 0],
                ]
              : [
                  [-1, 0],
                  [-3.4, -4.6],
                  [-5.2, 3.6],
                ];
        A.forEach((s, n) => {
          let c = rink(x + d * spots[n][0], z + spots[n][1] * (z > 3 ? -1 : 1), 0.7);
          Object.assign(s, {
            x: c.x,
            z: c.z,
            h: i ? PI : 0,
            spd: 0,
            vx: 0,
            vz: 0,
            px: 0,
            pz: 0,
            st: 'skate',
            t: 0,
            y: 0,
            arm: 0,
            burned: 0,
            charge: 0,
          });
        });
        const g = this.goalies[i];
        Object.assign(g, {
          x: -d * (R.GL - 0.9),
          z: 0,
          st: 'set',
          t: 0,
          hold: 0,
          step: 0,
          react: 0,
          h: i ? PI : 0,
          down: 0,
        });
        if (this.ctrl) this.ctrl[i] = this.human(i) ? A[0] : null;
      });
    }
    whistle(why, x, z, team) {
      if (this.phase !== 'play') return;
      this.phase = 'whistle';
      this.pt = 0;
      this.next = [x, z];
      this.emit('whistle', { why, team });
      const o = this.puck.owner;
      if (o && !o.goalie) this.puck.owner = null;
    }
    nearDot(x, z) {
      let b = DOTS[0],
        bd = 1e9;
      for (const d of DOTS) {
        const e = hypot(d[0] - x, d[1] - z);
        if (e < bd) {
          bd = e;
          b = d;
        }
      }
      return b;
    }
    nextPeriod() {
      this.period++;
      this.clock = this.period > this.o.periods ? 0 : this.o.len;
      for (const t of this.teams)
        for (const k in t.roster) {
          t.roster[k].legs = t.roster[k].cap = 100;
        }
      if (!this.o.practice && !this.otDrop)
        [0, 1].forEach((i) => {
          if (!this.pen[i]) {
            this.teams[i].cur = 0;
            this.fieldLine(i);
          }
        });
      this.startFaceoff(0, 0, 1.4);
      if (this.period > this.o.periods) {
        this.otT = 0;
        this.emit('ot', {});
      }
    }
    afterGoal() {
      if (this.phase !== 'goal') return;
      if (this.over) {
        this.finish();
        return;
      }
      this.startFaceoff(0, 0, 1.1);
    }
    finish() {
      // the winners get a last dance at centre
      this.phase = 'end';
      this.pt = 0;
      const w = this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1,
        C = ['guitar', 'disco', 'row', 'spin', 'bow'];
      this.goalInfo =
        w < 0
          ? null
          : {
              end: true,
              team: w,
              star: this.active(w).sort((a, b) => hypot(a.x, a.z) - hypot(b.x, b.z))[0],
              style: C[floor(this.rand() * C.length)],
              side: 1,
              face: this.dir(w) > 0 ? 2.25 : 0.89,
            };
      for (const q of this.sk) q.cl = q.shot = false;
      this.puck.owner = null;
      this.emit('end', {});
    }

    /* ---------------- tick ---------------- */
    tick(inputs) {
      const dt = DT;
      this.t += dt;
      this.pt += dt;
      for (const q of this.pen) if (q) q.age = (q.age || 0) + dt;
      [0, 1].forEach((i) => {
        this.old[i] = this.inp[i];
        this.inp[i] = (inputs && inputs[i]) || {};
      });
      const P = this.puck;
      if (P.cd > 0) P.cd -= dt;
      if (this.phase === 'play') for (const i of [0, 1]) if (this.pcd[i] > 0) this.pcd[i] -= dt;
      for (const t of this.teams)
        for (const k in t.roster) {
          const r = t.roster[k];
          if (!this.sk.some((s) => s.r === r && !s.out)) {
            r.cap = min(100, r.cap + 3.4 * dt);
            r.legs = min(r.cap, r.legs + 6 * dt);
          }
        }
      [0, 1].forEach((i) => {
        if (this.fire[i] > 0) {
          this.fire[i] -= dt;
          if (this.fire[i] <= 0) this.emit('cool', { team: i });
        }
      });

      if (this.phase === 'faceoff') this.tickFaceoff(dt);
      else if (this.phase === 'play') {
        if (!this.o.practice) {
          if (this.period <= this.o.periods) {
            const was = this.clock;
            this.clock = max(0, this.clock - dt);
            if (was > 10 && this.clock <= 10) this.emit('ten', {});
            if (this.clock <= 0) return this.horn();
          } else {
            // sudden death: one skater a side leaves every 40 seconds
            this.clock += dt;
            this.otT += dt;
            if (this.otT > 40 && this.active(0).length > 1 && this.active(1).length > 1) {
              this.otT = 0;
              this.otDrop = true;
              [0, 1].forEach((i) => {
                const c = this.active(i).filter((s) => s !== P.owner && s !== this.ctrl[i]);
                const s = c[c.length - 1];
                if (s) s.out = true;
              });
              this.emit('otdrop', { n: this.active(0).length });
            }
          }
          [0, 1].forEach((i) => {
            const q = this.pen[i];
            if (q) {
              q.t -= dt;
              if (q.t <= 0) this.endPenalty(i);
            }
          });
        }
      } else if (this.phase === 'whistle' && this.pt > 1.5) {
        this.startFaceoff(this.next[0], this.next[1]);
        return;
      }

      this.tickSubs(dt);
      for (const i of [0, 1]) this.tickSwitch(i);
      for (const s of this.sk) this.tickSkater(s, dt);
      this.collide();
      for (const g of this.goalies) this.tickGoalie(g, dt);
      this.tickPuck(dt);
    }
    horn() {
      const reg = this.period >= this.o.periods,
        tie = this.score[0] === this.score[1];
      this.emit('horn', { period: this.period });
      if (reg && (!tie || !this.o.ot)) {
        this.finish();
        return;
      }
      this.phase = 'break';
      this.pt = 0;
      this.puck.owner = null;
    }
    pressed(i, k) {
      return !!this.inp[i][k] && !this.old[i][k];
    }
    released(i, k) {
      return !this.inp[i][k] && !!this.old[i][k];
    }

    tickFaceoff(dt) {
      const P = this.puck,
        A = [0, 1].map((i) => this.active(i)[0]);
      if (this.o.practice) {
        this.phase = 'play';
        const s = this.active(0)[0];
        P.y = 0.05;
        this.give(s);
        return;
      }
      if (!this.dropped) {
        // the puck lands at dropAt. A ring closes on the dot over the last LEAD seconds (match.js), so the moment can be seen coming
        const left = this.dropAt - this.pt,
          fall = 0.362;
        P.y = left < fall ? max(0.05, 1.1 - 8 * (fall - left) * (fall - left)) : 1.1;
        for (const at of [LEAD, LEAD / 2]) if (left <= at && left + dt > at) this.emit('steady', {});
        [0, 1].forEach((i) => {
          if (
            this.fo[i] == null &&
            this.human(i) &&
            left < LEAD &&
            ['pass', 'shoot', 'deke'].some((k) => this.pressed(i, k))
          )
            this.fo[i] = left < 0.13 ? left : 9;
        }); // a touch early is as good as a touch late; any more is jumping it
        if (left <= 0) {
          this.dropped = true;
          this.dropT = 0;
          P.y = 0.05;
          this.emit('drop', {});
          this.foAI = [0, 1].map(
            (i) => [0.24, 0.17, 0.11, 0.06][this.diffFor(i)] + this.rand() * 0.2 - 0.05 * A[i].a.hnd,
          );
        }
        return;
      }
      this.dropT += dt;
      [0, 1].forEach((i) => {
        if (this.fo[i] != null) return;
        if (this.human(i)) {
          if (['pass', 'shoot', 'deke'].some((k) => this.pressed(i, k))) this.fo[i] = this.dropT;
        } else if (this.dropT > this.foAI[i]) this.fo[i] = this.foAI[i];
      });
      const done = this.fo.map((v) => v != null && v < 9 && v <= this.dropT);
      if (done[0] || done[1] || this.dropT > 0.75) {
        const v = this.fo.map((q, i) => (q == null || (q < 9 && !done[i]) ? 5 : q));
        const w = v[0] === v[1] ? (this.rand() < 0.5 ? 0 : 1) : v[0] < v[1] ? 0 : 1;
        const s = A[w],
          mates = this.active(w).slice(1);
        this.phase = 'play';
        P.y = 0.05;
        this.emit('fowin', { team: w, clean: done[w] && v[w] < 0.08, early: this.fo[1 - w] === 9 ? 1 - w : -1 });
        P.last = s;
        if (mates.length) {
          const m = mates[floor(this.rand() * mates.length)];
          this.sendPuck(s, m.x, m.z, 9);
          P.passTo = m;
          if (this.human(w)) this.ctrl[w] = m;
        } else this.give(s);
      }
    }

    /* ---------------- skaters ---------------- */
    tickSkater(s, dt) {
      s.t += dt;
      const P = this.puck,
        own = P.owner === s,
        i = s.team;
      for (const k of [
        'cdPoke',
        'cdDeke',
        'immune',
        'arm',
        'burned',
        'ghost',
        'bst',
        'cdBst',
        'glue',
        'cdBump',
        'cdBlock',
        'tap',
      ])
        if (s[k] > 0) s[k] -= dt;
      if (s.dekeN > 0) s.dekeN = max(0, s.dekeN - dt * 0.45);
      if (s.out) {
        s.spd = 0;
        s.vx = s.vz = 0;
        return;
      }
      if (s.hop > 0) {
        s.hop -= dt;
        s.vx = 0;
        s.vz = 3;
        s.z = BENCH[1] + (1 - max(0, s.hop) / 0.45) * 0.9;
        s.phase += dt * 6;
        return;
      }
      if (s.mv) {
        if (this.phase === 'play') {
          this.tickMove(s, dt);
          return;
        }
        s.mv = null;
        if (s.st === 'windup' || s.st === 'mule') this.set(s, 'skate');
      }
      let mv = { x: 0, z: 0, hus: false };
      const live = this.phase === 'play',
        ctl = this.human(i) && this.ctrl[i] === s && !this.o.auto;
      if (live) mv = ctl ? this.humanSkater(s, dt) : this.aiSkater(s, dt);
      else if (this.phase === 'goal' || this.phase === 'end') mv = this.celebrate(s);
      s.hus = !!mv.hus;
      switch (s.st) {
        case 'windup':
          s.charge += dt / 0.72;
          if (s.charge > 1.5) {
            this.shoot(s);
          }
          break;
        case 'follow':
          if (s.t > 0.32) this.set(s, 'skate');
          break;
        case 'deke':
          this.tickDeke(s, dt);
          break;
        case 'poke':
          if (!s.done && s.t > 0.07) this.pokeHit(s);
          if (s.t > 0.3) this.set(s, 'skate');
          break;
        case 'block':
          // down on one knee for as long as the button is held, up to a point, then a moment to get back up
          mv.x = mv.z = 0;
          s.spd = max(0, s.spd - 20 * dt);
          if (s.rise > 0) {
            s.rise -= dt;
            if (s.rise <= 0) {
              s.cdBlock = 0.35;
              this.set(s, 'skate');
            }
          } else {
            s.h += clamp(wrap(atan2(P.z - s.z, P.x - s.x) - s.h), -5 * dt, 5 * dt);
            if (s.t > 1.8 || (s.t > 0.4 && !(ctl && this.inp[i].shoot))) s.rise = 0.3;
          }
          break;
        case 'mule':
          if (s.t > 1.05) this.set(s, 'skate');
          mv.x = mv.z = 0;
          break; // The Donkey: still has a leg in the air
        case 'fall':
          if (s.t > (s.fallT || 1.15)) this.set(s, 'skate');
          mv.x = mv.z = 0;
          s.spd = max(0, s.spd - 9 * dt);
          break;
      }
      this.move(s, mv.x, mv.z, mv.hus, dt);
      const spdn = s.spd / 7;
      s.phase += dt * (3.2 + spdn * 7.5) * (hypot(mv.x, mv.z) > 0.1 ? 1 : 0.35);
      if (P.owner === s) this.carry(s, dt);
    }
    set(s, st) {
      s.st = st;
      s.t = 0;
      s.done = false;
    }
    move(s, mx, mz, hus, dt) {
      const a = s.a,
        i = s.team,
        own = this.puck.owner === s,
        r = s.r;
      const fire = this.fire[i] > 0,
        diff = this.human(i) || !this.o.humans.length ? 1 : [0.86, 0.93, 0.965, 1][this.o.diff];
      let mx0 = min(1, hypot(mx, mz)),
        top =
          (5.1 + 1.35 * a.spd) * diff * (0.8 + 0.2 * min(1, r.legs / 35)) * (fire ? 1.1 : 1) * (s.burned > 0 ? 0.4 : 1);
      if (own) top *= 0.95 + 0.04 * a.hnd;
      if (s.st === 'windup') top *= 0.6;
      if (s.st === 'poke') top *= 0.85;
      const drain = this.teams[i].mod.legs || 1;
      const glue = s.glue > 0,
        bst = s.bst > 0 || glue;
      if (bst) top *= 1.45;
      if (hus && r.legs > 4 && mx0 > 0.3) {
        if (!bst) top *= 1.24;
        if (!fire && !glue) r.legs = max(0, r.legs - 13 * drain * dt);
      } else r.legs = r.legs + (mx0 > 0.3 ? 4.5 : 8) * dt;
      if (this.phase === 'play' && !this.o.practice) r.cap = max(12, r.cap - 1.35 * drain * dt); // a shift wears you down; only the bench brings it back
      r.legs = min(r.cap, r.legs);
      if (mx0 > 0.15 && s.st !== 'fall') {
        const want = atan2(mz, mx),
          d = wrap(want - s.h),
          ad = abs(d),
          tr = lerp(10.5, 4.3, min(1, s.spd / 8)) * (0.88 + 0.3 * a.hnd);
        if (ad > 2.0 && s.spd > 5.2 && !(s.brake > 0)) {
          if (this.slip(s, (r.legs < 25 ? 0.07 : 0.017) + (bst ? 0.05 : 0), 'edge')) return;
        } // caught an edge
        if (ad > 2.0 && s.spd > 2) {
          s.spd = max(0, s.spd - 19 * dt);
          s.h += sign(d) * tr * 0.55 * dt;
          s.brake = 0.12;
        } // T-stop, then go
        else {
          s.h += clamp(d, -tr * dt, tr * dt);
          const tgt = top * mx0 * (1 - 0.5 * min(1, ad / 2));
          s.spd += clamp(
            tgt - s.spd,
            -11 * dt,
            (11.5 + 2 * a.spd + (bst ? 16 : 0)) * (1 - 0.55 * min(1, s.spd / top)) * dt,
          );
        }
      } else s.spd = max(0, s.spd - 6 * dt);
      if (s.brake > 0) s.brake -= dt;
      const f = exp(-8 * dt);
      s.px *= f;
      s.pz *= f;
      s.vx = cos(s.h) * s.spd + s.px;
      s.vz = sin(s.h) * s.spd + s.pz;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      const c = rink(s.x, s.z, 0.5);
      if (c.hit) {
        const into = -(s.vx * c.nx + s.vz * c.nz);
        s.x = c.x;
        s.z = c.z;
        if (into > 5.4 && s.st !== 'fall' && !(s.cdBump > 0)) {
          s.cdBump = 1;
          if (this.slip(s, into > 7 ? 0.42 : 0.18, 'boards')) {
            s.thud = true;
            this.emit('boards', { x: s.x, z: s.z, v: into + 3 });
          }
        }
        if (into > 2) s.spd *= 1 - min(0.5, into * 5 * dt);
        s.px = s.pz = 0;
        if (into > 6.5 && s.st === 'fall' && !s.thud) {
          s.thud = true;
          this.emit('boards', { x: s.x, z: s.z, v: into });
        }
      }
      for (const q of [1, -1]) {
        // the nets are solid
        const x0 = q > 0 ? R.GL - 0.1 : -R.GL - R.GD - 0.1,
          x1 = q > 0 ? R.GL + R.GD + 0.1 : -R.GL + 0.1,
          zz = R.GW + 0.1,
          nx = clamp(s.x, x0, x1),
          nz = clamp(s.z, -zz, zz),
          dx = s.x - nx,
          dz = s.z - nz,
          d = hypot(dx, dz);
        if (d < 0.45) {
          if (d < 0.001) {
            s.z = sign(s.z || 1) * (zz + 0.45);
          } else {
            s.x = nx + (dx / d) * 0.45;
            s.z = nz + (dz / d) * 0.45;
          }
        }
      }
    }
    // After a goal: the scorer does a routine, teammates join in or pile on, the other lot drift back to centre. Poses are in gfx.js.
    nextCele() {
      if (!this.bag || !this.bag.length) {
        const last = this.lastCele;
        this.bag = CELE.map((k) => [this.rand(), k])
          .sort((a, b) => a[0] - b[0])
          .map((q) => q[1]);
        if (this.bag[this.bag.length - 1] === last) this.bag.unshift(this.bag.pop());
      }
      return (this.lastCele = this.bag.pop());
    }
    celebrate(s) {
      const g = this.goalInfo,
        t = this.pt,
        stop = { x: 0, z: 0 };
      if (!g) return stop;
      const d = this.dir(g.team);
      const go = (x, z, k, hus) => {
          const dx = x - s.x,
            dz = z - s.z,
            l = hypot(dx, dz) || 1;
          return { x: (dx / l) * k, z: (dz / l) * k, hus };
        },
        turn = (h) => {
          s.h += clamp(wrap(h - s.h), -8 * DT, 8 * DT);
        };
      if (s.team !== g.team) {
        if (s.st === 'fall') return stop;
        if (g.end) return t < 0.4 || s.x * d > 9 ? stop : go(d * 12, s.z + sign(s.z || 1) * 2, 0.5);
        return t < 0.6 || abs(s.x) < 2 ? stop : go(0, s.z * 0.6, 0.28);
      }
      if (!g.star)
        g.star =
          g.s && g.s.team === g.team && !g.s.out
            ? g.s
            : this.active(g.team).sort((a, b) => hypot(a.x - d * R.GL, a.z) - hypot(b.x - d * R.GL, b.z))[0];
      const c = g.star,
        k = g.style,
        still = k !== 'pump' && k !== 'ride',
        bowh = g.face - (PI / 2) * (c.p.hand || 1);
      if (s === c) {
        if (!still) {
          const r = k === 'pump' ? 5.5 : 4,
            a = atan2(s.z, s.x - d * 12) + g.side * 0.75;
          return go(d * 12 + cos(a) * r, sin(a) * r, k === 'pump' ? 1 : 0.62, k === 'pump');
        }
        if (k === 'glass') {
          const x = d * clamp(abs(s.x), 12, 16.5),
            z = g.side * (R.W - 0.62);
          if (!g.hit && hypot(x - s.x, z - s.z) > 0.8 && t < 3) return go(x, z, 1, true);
          if (!g.hit) {
            g.hit = t;
            s.spd = 0;
            this.emit('boards', { x: s.x, z: g.side * R.W, v: 11 });
          }
          turn(g.side * (PI / 2 - d * 0.6));
          return stop;
        }
        if (k === 'knee') return t < 0.5 ? go(d * 4, g.side * 8, 1, true) : stop;
        if (t < 0.55 || (g.end && t < 1.7 && hypot(s.x, s.z) > 1.4))
          return go(g.end ? 0 : d * 10, g.end ? 0 : g.side * 2.5, 0.9);
        turn(k === 'bow' ? bowh : g.face);
        if (k === 'row') s.spd = 0.9 + 0.8 * sin(t * 5);
        return stop;
      }
      if (s.st === 'fall') return stop;
      const n = this.active(g.team)
          .filter((q) => q !== c)
          .indexOf(s),
        side = n % 2 ? 1 : -1; // the pile-on comes round the back, so nobody stands between the scorer and the camera
      const back = still
          ? k === 'glass'
            ? (d > 0 ? PI : 0) - g.side * d * (n ? 0.25 : 1.1)
            : g.face + PI + side * 0.75
          : c.h + PI + side * 0.5,
        off = still ? 1.05 : 1.7 + n * 0.5;
      let x = c.x + cos(back) * off,
        z = c.z + sin(back) * off,
        near = 0.35,
        h = atan2(c.z - s.z, c.x - s.x);
      if (t < 0.5) return stop;
      if (k === 'row') {
        x = c.x - cos(c.h) * 1.35 * (n + 1);
        z = c.z - sin(c.h) * 1.35 * (n + 1);
        near = 0.4;
        h = c.h;
      } else if (k === 'disco' || k === 'guitar') {
        x = c.x - sin(g.face) * 1.5 * side - cos(g.face) * 0.5;
        z = c.z + cos(g.face) * 1.5 * side - sin(g.face) * 0.5;
        near = 0.4;
        h = c.h;
      } else if (k === 'bow') {
        x = c.x + cos(bowh) * (2.5 + n * 1.1);
        z = c.z + sin(bowh) * (2.5 + n * 1.1);
        near = 0.5;
        h = bowh + PI;
        if (s.cl && !s.shot && t > 1.4 + n * 1.1) {
          s.shot = true;
          s.h = h;
          this.fall(s, 1.7);
          s.fv = 1;
          return stop;
        }
      } else if (k === 'spin') {
        x = c.x + cos(back) * 1.7;
        z = c.z + sin(back) * 1.7;
      }
      const cam = k === 'glass' ? null : still ? g.face : c.h + g.side * 0.45;
      if (cam != null && k !== 'bow') {
        const fx = cos(cam),
          fz = sin(cam),
          F = (s.x - c.x) * fx + (s.z - c.z) * fz,
          L = (s.z - c.z) * fx - (s.x - c.x) * fz;
        if ((F > 0.3 && abs(L) < 2.4) || F > 2) {
          const q = L ? sign(L) : side;
          s.cl = false;
          return go(c.x - fz * q * 3.4 + fx * min(F - 1, 1.5), c.z + fx * q * 3.4 + fz * min(F - 1, 1.5), 1, true);
        }
      } // out of shot, then in from behind
      const e = hypot(x - s.x, z - s.z);
      if (e < near || (s.cl && e < near + 0.5 && still)) {
        s.cl = true;
        turn(h);
        if (k === 'row') s.spd = c.spd;
        return stop;
      }
      s.cl = false;
      return go(x, z, e < 1.5 ? 0.55 : 1, e > 3);
    }

    collide() {
      const S = this.sk.filter((s) => !s.out),
        P = this.puck;
      for (let i = 0; i < S.length; i++)
        for (let j = i + 1; j < S.length; j++) {
          const a = S[i],
            b = S[j];
          if (a.ghost > 0 || b.ghost > 0) continue;
          const dx = b.x - a.x,
            dz = b.z - a.z,
            d = hypot(dx, dz) || 0.01,
            rr = a.st === 'fall' || b.st === 'fall' ? 0.6 : 0.92;
          if (d < rr && this.phase === 'play' && !(a.cdBump > 0) && !(b.cdBump > 0)) {
            // two bodies meeting at speed: somebody usually goes down
            const rel = hypot(a.vx - b.vx, a.vz - b.vz);
            if (rel > 7.8) {
              a.cdBump = b.cdBump = 0.9;
              const soft = a.a.phy + this.rand() * 0.5 < b.a.phy + this.rand() * 0.5 ? a : b,
                w = rel > 9.8 ? 0.28 : 0.13;
              if (this.slip(soft, w, 'crash')) {
                this.emit('bump', { s: soft === a ? b : a, o: soft });
                this.slip(soft === a ? b : a, 0.2, 'crash');
                const hard = soft === a ? b : a;
                if (P.owner !== hard && this.rand() < [0, 0.07, 0.14][this.o.refs]) this.penalty(hard, 'Body contact');
              }
            }
          }
          if (d < rr) {
            const m = (rr - d) / 2,
              ux = dx / d,
              uz = dz / d;
            const wa = this.puck.owner === a ? 0.6 : 1,
              wb = this.puck.owner === b ? 0.6 : 1;
            a.x -= ux * m * wa;
            a.z -= uz * m * wa;
            b.x += ux * m * wb;
            b.z += uz * m * wb;
          }
        }
      for (const s of S)
        for (const g of this.goalies) {
          const dx = s.x - g.x,
            dz = s.z - g.z,
            d = hypot(dx, dz) || 0.01,
            room = s.glue > 0 && s.team !== g.team ? 1.9 : 0.85;
          if (d < room) {
            s.x = g.x + (dx / d) * room;
            s.z = g.z + (dz / d) * room;
            if (s.team !== g.team) s.spd *= 0.94;
          }
        }
    }

    /* ---------------- carrying, passing, shooting ---------------- */
    carry(s, dt) {
      const P = this.puck,
        sd = s.p.hand;
      let f = 0.92,
        l = 0.3 * sd + sin(s.phase * 1.15) * 0.2;
      if (s.st === 'windup') {
        f = 0.55;
        l = 0.62 * sd;
      } else if (s.st === 'deke') {
        const d = s.dk,
          u = s.t / d.dur;
        if (d.k === 'toe') {
          f = lerp(0.95, 0.35, sin(u * PI));
          l = -d.side * 0.55 * cos(u * PI) + 0;
        } else if (d.k === 'spin') {
          const a = u * 2 * PI * d.side;
          f = cos(a) * 0.8;
          l = sin(a) * 0.8;
        } else if (d.k === 'legs') {
          f = lerp(0.8, 1.9, sin(u * PI));
          l = 0;
        } else {
          f = 0.8;
          l = d.side * lerp(-0.6, 0.6, u);
        }
      }
      const c = cos(s.h),
        n = sin(s.h),
        tx = s.x + c * f - n * l,
        tz = s.z + n * f + c * l,
        k = 1 - exp(-26 * dt);
      P.x += (tx - P.x) * k + s.vx * dt * (1 - k);
      P.z += (tz - P.z) * k + s.vz * dt * (1 - k);
      P.y = 0.05;
      P.vx = s.vx;
      P.vz = s.vz;
      P.vy = 0;
      const q = rink(P.x, P.z, 0.12);
      P.x = q.x;
      P.z = q.z;
      // cannot carry the puck through the net frame
      if (abs(P.z) < R.GW + 0.05 && abs(P.x) > R.GL - 0.02 && abs(P.x) < R.GL + R.GD) {
        if (abs(s.x) < R.GL) P.x = sign(P.x) * (R.GL - 0.03);
        else if (abs(s.x) > R.GL + R.GD) P.x = sign(P.x) * (R.GL + R.GD + 0.05);
        else P.z = sign(P.z || 1) * (R.GW + 0.08);
      }
    }
    give(s) {
      const P = this.puck,
        prev = P.last;
      if (P.owner === s) return;
      const turn = prev && prev.team !== s.team;
      if (prev !== s) {
        P.prev = prev && prev.team === s.team ? prev : null;
      }
      if (turn) {
        P.prev = null;
      }
      const pass = P.passTo === s || (P.passFrom && P.passFrom.team === s.team && P.passFrom !== s);
      P.owner = s;
      P.last = s;
      P.shot = null;
      P.passTo = null;
      P.y = 0.05;
      P.idle = 0;
      if (pass && P.passFrom && P.passFrom.team === s.team) {
        this.addHeat(s.team, 3);
        this.emit('recv', { s });
      }
      P.passFrom = null;
      s.got = this.t;
      if (s.ai) s.ai.think = min(s.ai.think, 0.12);
      if (this.human(s.team) && !s.goalie) this.ctrl[s.team] = s;
      if (s.st === 'block') this.set(s, 'skate');
      if (turn) this.emit('turn', { team: s.team });
      if (turn && this.human(1 - s.team) && this.t - this.swT[1 - s.team] > 0.8) {
        this.seen[1 - s.team] = [];
        this.pickDefender(1 - s.team);
      } // unless they have just picked for themselves
      if (!s.goalie && s.arm > 0 && this.inOffence(s, -2)) {
        s.charge = 0.78;
        this.shoot(s, true);
      } else if (!s.goalie) s.arm = 0;
    }
    inOffence(s, by) {
      return s.x * this.dir(s.team) > by;
    }
    release(s) {
      const P = this.puck;
      P.owner = null;
      P.last = s;
      P.cd = 0.16;
      s.noPick = this.t + 0.32;
    }
    sendPuck(s, tx, tz, sp, lob) {
      const P = this.puck,
        dx = tx - P.x,
        dz = tz - P.z,
        d = hypot(dx, dz) || 1;
      this.release(s);
      P.vx = (dx / d) * sp;
      P.vz = (dz / d) * sp;
      P.vy = lob ? clamp((d / sp) * 7, 2.5, 6) : 0;
      P.shot = null;
      P.passFrom = s;
      if (s.st) {
        this.set(s, 'follow');
        s.fk = 'pass';
      }
    }
    // Pick the best teammate, weighted toward where the stick points.
    passTarget(s, ix, iz) {
      const im = hypot(ix, iz);
      let best = null,
        bs = -1e9;
      for (const m of this.avail(s.team)) {
        if (m === s || m.st === 'fall') continue;
        const dx = m.x - s.x,
          dz = m.z - s.z,
          d = hypot(dx, dz) || 1;
        let v = -abs(d - 8) * 0.12 + this.lane(s.x, s.z, m.x, m.z, s.team) * 2.2 + m.x * this.dir(s.team) * 0.05;
        if (im > 0.3) v += ((dx * ix + dz * iz) / (d * im)) * 7;
        if (v > bs) {
          bs = v;
          best = m;
        }
      }
      return best;
    }
    pass(s, ix, iz, lob) {
      const m = this.passTarget(s, ix, iz),
        P = this.puck;
      if (!m) return false;
      const d0 = hypot(m.x - P.x, m.z - P.z),
        sp = clamp(10.5 + d0 * 0.55 + s.a.pas * 2.5, 11, 20) * (lob ? 0.85 : 1),
        tm = d0 / (sp * 0.88),
        lead = 0.75;
      const err = (1 - s.a.pas) * 0.055 * (this.near(s, 1.6) ? 1.6 : 1),
        ang = (this.rand() - 0.5) * 2 * err;
      let tx = m.x + m.vx * tm * lead + cos(m.h) * 0.6,
        tz = m.z + m.vz * tm * lead + sin(m.h) * 0.6;
      const c = rink(tx, tz, 0.8);
      tx = c.x;
      tz = c.z;
      const dx = tx - P.x,
        dz = tz - P.z;
      tx = P.x + dx * cos(ang) - dz * sin(ang);
      tz = P.z + dx * sin(ang) + dz * cos(ang);
      this.sendPuck(s, tx, tz, sp, lob);
      P.passTo = m;
      s.go = this.t + 1.4; // give it, then go
      this.emit('pass', { s, to: m, lob });
      if (this.human(s.team)) this.ctrl[s.team] = m;
      return true;
    }
    dump(s, ix, iz) {
      const P = this.puck,
        d = this.dir(s.team),
        zz = abs(iz) > 0.3 ? sign(iz) : s.z >= 0 ? 1 : -1,
        a = atan2(zz * 0.5, 1);
      this.release(s);
      const sp = 15.5 + s.a.sht * 3;
      P.vx = d * cos(a) * sp;
      P.vz = sin(a) * sp;
      P.vy = 5.6;
      P.shot = null;
      P.passFrom = null;
      this.set(s, 'follow');
      s.fk = 'shot';
      this.emit('dump', { s });
    }
    shoot(s, one) {
      const i = s.team,
        d = this.dir(i),
        P = this.puck,
        inp = this.inp[i],
        hum = this.human(i) && this.ctrl[i] === s && !this.o.auto,
        ch = s.charge,
        a = s.a;
      const gx = d * R.GL,
        g = this.goalies[1 - i],
        dist = hypot(gx - P.x, P.z),
        ang = wrap(atan2(-P.z, gx - P.x) - s.h);
      const perfect = ch >= 0.68 && ch <= 1.0,
        over = ch > 1.18,
        whiff = over && this.rand() < 0.2 && !one,
        back = abs(ang) > 1.9 && !one;
      let az,
        ay = clamp(0.14 + ch * 0.85 + (this.rand() - 0.5) * 0.35, 0.06, 1.22);
      const open = g.z - P.z * 0.08 > 0 ? -1 : 1;
      if (hum && hypot(inp.x || 0, inp.z || 0) > 0.35 && abs(inp.z) > 0.28)
        az = sign(inp.z) * R.GW * (0.6 + 0.3 * min(1, abs(inp.z)));
      else az = open * R.GW * lerp(0.1, 0.82, Math.pow(this.rand(), 1.1 - 0.6 * a.sht));
      const press = this.near(s, 1.5) ? 1.35 : 1;
      const er =
        lerp(0.8, 0.3, a.sht) *
        clamp(dist / 10, 0.35, 2.2) *
        (perfect ? 0.5 : 1) *
        (over ? 1.8 : 1) *
        press *
        (back ? 1.7 : 1) *
        (one ? 0.9 : 1);
      const ga = () => (this.rand() + this.rand() + this.rand() - 1.5) * 1.2;
      az += ga() * er;
      ay = max(0.05, ay + ga() * er * 0.45);
      let sp =
        (14.5 + a.sht * 4 + min(1, ch) * 6.5 + (perfect ? 2 : 0) + (one ? 2 : 0)) *
        (back ? 0.7 : 1) *
        (this.fire[i] > 0 ? 1.15 : 1);
      const dx = gx - P.x,
        dz = az - P.z,
        dd = hypot(dx, dz),
        tt = dd / sp;
      P.y = 0.08;
      this.release(s);
      P.vx = (dx / dd) * sp;
      P.vz = (dz / dd) * sp;
      P.vy = clamp((ay - P.y) / tt + 0.5 * 14 * tt, 0, 9);
      P.passTo = null;
      P.passFrom = null;
      P.shot = {
        id: ++this.shotId,
        s,
        one: !!one,
        perfect,
        pow: clamp((sp - 14) / 14, 0, 1),
        fire: this.fire[i] > 0,
        t0: this.t,
        counted: false,
        x0: P.x,
        z0: P.z,
        blk: new Set(),
      };
      this.set(s, 'follow');
      s.fk = 'shot';
      s.arm = 0;
      s.charge = 0;
      s.h += clamp(ang, -1.2, 1.2) * 0.8;
      this.emit('shot', { s, one, perfect, over, sp });
      if (whiff) this.fall(s, 0.95); // swung himself off his feet
      if (!P.owner && this.human(i)) this.aiPower(1 - i, null, 0.14); // their goalie might put the wall up
    }
    near(s, r) {
      return this.sk.find((q) => q.team !== s.team && !q.out && q.st !== 'fall' && hypot(q.x - s.x, q.z - s.z) < r);
    }
    // Would a straight pass hit the back of a net on the way?
    throughNet(ax, az, bx, bz) {
      for (const q of [R.GL + 0.1, R.GL + R.GD])
        for (const g of [q, -q])
          if ((ax - g) * (bx - g) < 0 && abs(az + ((bz - az) * (g - ax)) / (bx - ax)) < R.GW + 0.15) return true;
      return false;
    }
    lane(ax, az, bx, bz, team, ahead = 0) {
      // 0 blocked .. 1 clean, with the defenders where they will be that many seconds from now
      if (this.throughNet(ax, az, bx, bz)) return 0;
      const dx = bx - ax,
        dz = bz - az,
        L = dx * dx + dz * dz || 1;
      let m = 9;
      for (const q of this.sk) {
        if (q.team === team || q.out || q.st === 'fall') continue;
        const qx = q.x + q.vx * ahead,
          qz = q.z + q.vz * ahead,
          t = ((qx - ax) * dx + (qz - az) * dz) / L;
        if (t < 0.06 || t > 1.02) continue;
        m = min(m, hypot(ax + dx * t - qx, az + dz * t - qz));
      }
      return clamp((m - 0.45) / 1.7, 0, 1);
    }
    addHeat(i, n) {
      if (this.fire[i] > 0) return;
      const was = this.heat[i];
      this.heat[i] = clamp(was + n, 0, 100);
      if (was < 100 && this.heat[i] >= 100) this.emit('heatready', { team: i });
    }
    ignite(i) {
      if (this.heat[i] < 100 || this.fire[i] > 0) return;
      this.heat[i] = 0;
      this.fire[i] = 9;
      this.emit('fire', { team: i });
    }

    burst(s) {
      // a short, sharp push that is always there; tired legs give less of one
      if (s.cdBst > 0 || s.st === 'fall' || s.hop > 0 || s.out) return false;
      const w = this.fire[s.team] > 0 ? 1 : clamp(s.r.legs / 22, 0.3, 1);
      s.bst = 0.5 * w;
      s.cdBst = 0.8;
      s.spd = min(s.spd + 2.4 * w, 9.5);
      if (this.fire[s.team] <= 0) s.r.legs = max(0, s.r.legs - 8);
      this.emit('burst', { s, w });
      return true;
    }

    /* ---------------- deke, pick ---------------- */
    deke(s, ix, iz) {
      if (s.cdDeke > 0 || !['skate', 'follow', 'windup'].includes(s.st)) return false;
      const rel = hypot(ix, iz) > 0.3 ? wrap(atan2(iz, ix) - s.h) : 0;
      let k, side;
      const f = this.nearestFront(s),
        auto = f
          ? -sign((f.x - s.x) * -sin(s.h) + (f.z - s.z) * cos(s.h) || this.rand() - 0.5)
          : this.rand() < 0.5
            ? -1
            : 1;
      if (abs(rel) > 2.0) {
        k = 'spin';
        side = sign(rel);
      } else if (abs(rel) > 0.45) {
        k = 'cut';
        side = sign(rel);
      } else if (s.hus && s.spd > 5) {
        k = 'legs';
        side = auto;
      } else {
        k = 'toe';
        side = auto;
      }
      s.dk = {
        k,
        side,
        dur: { toe: 0.42, cut: 0.36, spin: 0.55, legs: 0.45 }[k],
        want: hypot(ix, iz) > 0.3 ? atan2(iz, ix) : s.h,
        burned: new Set(),
      };
      s.dekeN += 1;
      s.cdDeke = s.dk.dur + 0.28;
      s.r.legs = max(0, s.r.legs - 6);
      this.set(s, 'deke');
      this.stats[s.p.id].dk++;
      s.immune = s.dk.dur * (0.72 + 0.3 * s.a.hnd) * (s.dekeN > 2.2 ? 0.45 : 1);
      if (k === 'legs') s.ghost = s.dk.dur;
      this.emit('deke', { s, k });
      if (s.dekeN > 2.6 && !(s.glue > 0) && this.rand() < 0.28 - 0.22 * s.a.hnd) {
        const P = this.puck;
        this.release(s);
        const a = s.h + (this.rand() - 0.5) * 2;
        P.vx = s.vx + cos(a) * 3;
        P.vz = s.vz + sin(a) * 3;
        this.set(s, 'skate');
        this.emit('fumble', { s });
      }
      return true;
    }
    nearestFront(s) {
      let b = null,
        bd = 4;
      for (const q of this.sk) {
        if (q.team === s.team || q.out) continue;
        const dx = q.x - s.x,
          dz = q.z - s.z,
          d = hypot(dx, dz);
        if (d < bd && dx * cos(s.h) + dz * sin(s.h) > 0) {
          bd = d;
          b = q;
        }
      }
      return b;
    }
    tickDeke(s, dt) {
      const d = s.dk,
        u = s.t / d.dur,
        c = cos(s.h),
        n = sin(s.h);
      if (d.k === 'toe' || d.k === 'cut') {
        const v = (d.k === 'cut' ? 6.4 : 4.6) * sin(min(1, u) * PI);
        s.px = -n * v * d.side;
        s.pz = c * v * d.side;
      } else if (d.k === 'legs') {
        s.px = c * 3.4 * (1 - u);
        s.pz = n * 3.4 * (1 - u);
      } else {
        const v = 3.4 * sin(min(1, u) * PI);
        s.px = -n * v * d.side;
        s.pz = c * v * d.side;
      }
      for (const q of this.sk) {
        if (q.team === s.team || q.out || q.st === 'fall' || d.burned.has(q)) continue;
        const D = hypot(q.x - s.x, q.z - s.z);
        if (D < 2.1) {
          d.burned.add(q);
          const knee = q.st === 'block',
            lunge = q.st === 'poke' || knee;
          if (!q.mv && this.rand() < (lunge ? 0.92 : 0.38) + 0.4 * (s.a.hnd - q.a.def)) {
            q.burned = lunge ? 1.1 : 0.8;
            q.wary = this.t + 4;
            if (lunge && !knee) this.set(q, 'skate');
            if (!knee && this.rand() < (lunge ? 0.55 : 0.14)) this.fall(q, 1);
            this.addHeat(s.team, 14);
            this.emit('burn', { s, q });
          }
        }
      }
      if (s.t >= d.dur) {
        if (d.k === 'spin') {
          s.h += clamp(wrap(d.want - s.h), -2.2, 2.2);
          s.spd *= 0.85;
        } else if (d.k === 'cut') s.h += d.side * 0.35;
        this.set(s, 'skate');
      }
    }
    poke(s) {
      if (s.cdPoke > 0 || !['skate', 'follow'].includes(s.st)) return;
      s.cdPoke = 0.62;
      const P = this.puck,
        a = atan2(P.z - s.z, P.x - s.x),
        d = wrap(a - s.h);
      if (hypot(P.x - s.x, P.z - s.z) < 3) s.h += clamp(d, -0.9, 0.9);
      this.set(s, 'poke');
      this.emit('poke', { s });
    }
    pokeHit(s) {
      s.done = true;
      const P = this.puck,
        o = P.owner,
        dx = P.x - s.x,
        dz = P.z - s.z,
        d = hypot(dx, dz),
        front = cos(wrap(atan2(dz, dx) - s.h));
      if (o && !o.goalie && o.team !== s.team) {
        if (d > 1.85 + 0.25 * s.a.def || front < 0.2) {
          if (hypot(o.x - s.x, o.z - s.z) < 1.3) this.trip(s, o);
          else this.slip(s, 0.05, 'miss');
          return;
        }
        if (o.immune > 0 || o.glue > 0) {
          if (o.glue > 0) this.slip(s, 0.35, 'miss');
          return;
        }
        const behind = cos(wrap(s.h - o.h)) > 0.55 && hypot(o.x - s.x, o.z - s.z) < d; // reaching through the carrier
        const pr = clamp(
          0.62 +
            0.45 * (s.a.def - o.a.hnd) -
            (behind ? 0.28 : 0) -
            (this.fire[o.team] > 0 ? 0.25 : 0) +
            (o.st === 'windup' ? 0.12 : 0) -
            (this.human(o.team) && this.ctrl[o.team] === o ? [0.16, 0.12, 0.08, 0.03][this.o.diff] : 0),
          0.12,
          0.92,
        );
        if (this.rand() < pr) {
          this.stats[s.p.id].k++;
          this.addHeat(s.team, 16);
          this.emit('steal', { s, o });
          this.release(o);
          o.noPick = this.t + 0.6;
          if (this.rand() < 0.45 + 0.35 * s.a.def) {
            P.last = o;
            P.cd = 0;
            this.give(s);
          } else {
            P.vx = s.vx * 0.5 + (this.rand() - 0.5) * 6 + this.dir(s.team) * 3;
            P.vz = s.vz * 0.5 + (this.rand() - 0.5) * 6;
            P.last = s;
          }
        } else if (behind) this.trip(s, o);
        else if (this.rand() < [0, 0.1, 0.2][this.o.refs]) this.penalty(s, 'Slashing');
      } else if (!o && d < 2 && front > 0 && P.cd <= 0 && P.y < 0.8) {
        if (hypot(P.vx, P.vz) < 13) this.give(s);
        else {
          P.vx *= -0.3;
          P.vz *= 0.5;
          P.shot = null;
          P.last = s;
        }
      }
    }
    // Somebody loses their feet on their own. Never in the middle of a power move, and rarely the one you are steering.
    slip(s, p, why) {
      if (
        s.mv ||
        s.glue > 0 ||
        s.hop > 0 ||
        s.st === 'fall' ||
        s.out ||
        this.o.practice ||
        this.phase !== 'play' ||
        this.rand() >= p * (this.human(s.team) && this.ctrl[s.team] === s ? 0.45 : 0.8)
      )
        return false;
      this.fall(s, 0.85 + this.rand() * 0.35);
      this.emit('slip', { s, why });
      return true;
    }
    trip(s, o) {
      if (o.mv || o.glue > 0) return;
      if (this.rand() < 0.34) {
        this.fall(o, 1.1);
        this.loose(o);
        if (this.rand() < [0, 0.55, 0.9][this.o.refs]) this.penalty(s, 'Tripping');
      } else if (this.rand() < [0, 0.16, 0.34][this.o.refs]) this.penalty(s, 'Hooking');
    }
    loose(o) {
      const P = this.puck;
      if (P.owner === o) {
        this.release(o);
        P.vx = o.vx * 0.8 + (this.rand() - 0.5) * 4;
        P.vz = o.vz * 0.8 + (this.rand() - 0.5) * 4;
        o.noPick = this.t + 1;
      }
    }
    fall(s, t) {
      if (s.st === 'fall') return;
      this.set(s, 'fall');
      s.fv = floor(this.rand() * 4);
      s.fallT = t * (1.1 - 0.25 * s.a.phy);
      s.thud = false;
      s.charge = 0;
      s.arm = 0;
      this.loose(s);
      this.emit('fall', { s });
    }
    penalty(s, why) {
      const i = s.team;
      if (
        this.o.practice ||
        this.pen[i] ||
        this.phase !== 'play' ||
        this.otDrop ||
        this.penN[i] >= 6 ||
        this.active(i).length < 3 ||
        (this.human(i) && this.ctrl[i] === s && this.rand() < 0.35)
      )
        return; // six a side is the most anyone gets in a game
      this.penN[i]++;
      this.pen[i] = { s, t: 20, why };
      this.stats[s.p.id].pim += 2;
      this.emit('penalty', { s, why });
      const d = this.dir(i);
      this.whistle('penalty', -d * 14, s.z > 0 ? 6.2 : -6.2, i);
      s.out = true;
      this.heat[1 - i] = min(99, this.heat[1 - i] + 15);
    }
    endPenalty(i) {
      const q = this.pen[i];
      this.pen[i] = null;
      if (!q) return;
      const s = this.sk.find((k) => k.r === q.s.r) || q.s;
      s.out = false;
      s.x = this.dir(i) * -0.9;
      s.z = BENCH[1];
      s.h = PI / 2;
      s.spd = 3;
      s.hop = 0.45;
      this.set(s, 'skate');
      this.emit('penend', { team: i, s });
    }

    /* ---------------- human control ---------------- */
    // The Switch button. First press: the closest to the puck. Next: whoever is on the defensive side. After that, round
    // everyone in turn, so a press always gives you somebody new. A pause starts again from the closest.
    // Runs once a tick, before the skaters move: done inside their loop, the next man would see the same press and pass it on.
    tickSwitch(i) {
      const P = this.puck,
        own = P.owner;
      if (!this.human(i) || this.o.auto || this.phase !== 'play' || !this.pressed(i, 'pass')) return;
      if (own && own.team === i) return; // that is a pass
      const me = this.ctrl[i],
        d = this.dir(i),
        T = own || P,
        x = T.x + (T.vx || 0) * 0.25,
        z = T.z + (T.vz || 0) * 0.25,
        far = (s) => hypot(x - s.x, z - s.z),
        ready = (s) => !s.chg && s.st !== 'fall' && !(s.hop > 0),
        rest = this.active(i).filter((s) => s !== me);
      if (!rest.length) return;
      if (this.t - this.swT[i] > 1.2) this.seen[i] = [];
      this.swT[i] = this.t;
      const been = (this.seen[i] = this.seen[i].filter((r) => !me || r !== me.r).concat(me ? [me.r] : [])); // newest last
      // people on their feet, or failing that one on his way to the bench, or one on the floor
      const pool = [ready, (s) => s.st !== 'fall', () => true].map((f) => rest.filter(f)).find((l) => l.length);
      pool.sort((a, b) => far(a) - far(b));
      const fresh = pool.filter((s) => !been.includes(s.r)),
        near = fresh[0] === pool[0] && !(me && ready(me) && far(me) < far(pool[0])) ? fresh[0] : null;
      const s =
        near ||
        fresh.find((s) => (x - s.x) * d > 0.5) ||
        fresh[0] ||
        pool.sort((a, b) => been.indexOf(a.r) - been.indexOf(b.r))[0];
      s.chg = false;
      this.ctrl[i] = s;
      this.emit('switch', { s, by: true });
    }
    pickDefender(i, next) {
      const P = this.puck,
        d = this.dir(i),
        T = P.owner || P;
      const A = this.avail(i).filter((s) => s.st !== 'fall' && (!next || s !== this.ctrl[i]));
      if (!A.length) return;
      const cost = (s) => {
        const dx = T.x - s.x,
          dz = T.z - s.z;
        return hypot(dx, dz) + (P.owner && (T.x - s.x) * d < -0.5 ? 4 : 0);
      };
      A.sort((a, b) => cost(a) - cost(b));
      this.ctrl[i] = A[0];
      this.emit('switch', { s: A[0] });
    }
    // Is it theirs, or on its way at us? That is when the big button drops you to a knee.
    threat(i) {
      const P = this.puck,
        o = P.owner,
        last = P.shot ? P.shot.s : P.last;
      return o ? o.team !== i && !o.goalie : !!last && last.team !== i;
    }
    block(s) {
      if (s.cdBlock > 0 || !['skate', 'follow'].includes(s.st)) return;
      this.set(s, 'block');
      s.rise = 0;
      s.bst = 0;
      s.r.legs = max(0, s.r.legs - 3);
      const P = this.puck;
      s.h += clamp(wrap(atan2(P.z - s.z, P.x - s.x) - s.h), -1.2, 1.2);
      this.emit('kneel', { s });
    }
    humanSkater(s, dt) {
      const i = s.team,
        I = this.inp[i],
        P = this.puck,
        x = I.x || 0,
        z = I.z || 0,
        own = P.owner === s;
      if (s.st === 'block' && !own) {
        const q = this.pressed(i, 'heat') && this.power(i, s); // the goalie's Wall still works from down there
        if (q) this.usePower(i, q);
        return { x: 0, z: 0, hus: false };
      }
      if (this.pressed(i, 'heat')) {
        const q = this.power(i, s);
        if (q) {
          this.usePower(i, q);
          if (s.mv) return { x: 0, z: 0, hus: false };
        } else {
          this.ignite(i);
          this.burst(s);
        }
      } // one button: power move on its spot, then the fire if it is earned, otherwise a burst
      if (own) {
        if (s.st === 'windup' && this.released(i, 'shoot')) this.shoot(s);
        else if (this.pressed(i, 'shoot') && ['skate', 'follow'].includes(s.st)) {
          if (!this.inOffence(s, -1)) this.dump(s, x, z);
          else {
            this.set(s, 'windup');
            s.charge = 0;
          }
        } else if (this.pressed(i, 'deke')) this.deke(s, x, z);
        else if (s.st !== 'deke') {
          if (this.pressed(i, 'pass')) s.passHold = 0.001;
          else if (s.passHold > 0) {
            s.passHold += dt;
            if (!I.pass || s.passHold > 0.28) {
              const lob = s.passHold > 0.28;
              s.passHold = 0;
              this.pass(s, x, z, lob);
            }
          }
        }
      } else {
        s.passHold = 0;
        const mine = P.passTo === s || (!P.owner && P.passFrom && P.passFrom.team === i);
        if (this.pressed(i, 'shoot')) {
          if (mine) {
            s.arm = 0.8;
            this.emit('arm', { s });
          } else if (this.threat(i)) this.block(s);
        } else if (this.pressed(i, 'deke')) this.poke(s);
        else if (this.pressed(i, 'pass')) {
          const g = P.owner;
          if (g && g.goalie && g.team === i) g.want = [x, z];
        }
      }
      let mx = x,
        mz = z; // help the receiver meet a pass when the stick is idle
      if (!own && P.passTo === s && hypot(x, z) < 0.25) {
        const q = this.meet(s);
        mx = q.x;
        mz = q.z;
      }
      if (s.bst > 0 && hypot(mx, mz) < 0.2) {
        mx = cos(s.h);
        mz = sin(s.h);
      }
      return { x: mx, z: mz, hus: !!I.heat };
    }
    meet(s) {
      const P = this.puck,
        sp2 = P.vx * P.vx + P.vz * P.vz;
      let t = 0;
      if (sp2 > 1) t = clamp(((s.x - P.x) * P.vx + (s.z - P.z) * P.vz) / sp2, 0, 1.2);
      const dx = P.x + P.vx * t - s.x,
        dz = P.z + P.vz * t - s.z,
        d = hypot(dx, dz);
      return d < 0.35 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d };
    }

    /* ---------------- AI ---------------- */
    aiSkater(s, dt) {
      const P = this.puck,
        i = s.team,
        d = this.dir(i),
        A = s.ai,
        own = P.owner;
      A.think -= dt;
      s.passHold = 0;
      if (s.st === 'fall') return { x: 0, z: 0 };
      if (own === s) return this.aiCarrier(s, dt);
      if (s.chg) {
        const [gx, gz] = this.gate(i);
        return this.steer(s, gx, gz, true, 0.1);
      }
      if (P.passTo === s && !own) {
        const g = this.meet(s);
        if (A.think <= 0) {
          A.think = 0.2;
          const dist = hypot(d * R.GL - s.x, s.z);
          if (!this.human(i) && dist < 11 && abs(s.z) < 7 && this.rand() < 0.3 + 0.15 * this.diffFor(i)) s.arm = 0.6;
        }
        return { ...g, hus: true };
      }
      if (!own) {
        // loose puck: nearest chases, the rest hold shape
        const eta = (q) => {
          const lt = 0.35;
          return hypot(P.x + P.vx * lt - q.x, P.z + P.vz * lt - q.z) / (4.6 + q.a.spd);
        };
        // their pass is in the air: step in only if it comes close, otherwise shape up on the receiver
        const rec = P.passTo && P.passTo.team !== i && hypot(P.vx, P.vz) > 4 ? P.passTo : null;
        if (rec) {
          const m = this.reach(s);
          if (m > 1.1 + 0.5 * s.a.def) return this.defend(s, rec, dt);
        }
        const mates = this.avail(i)
          .filter((q) => q.st !== 'fall')
          .sort((a, b) => eta(a) - eta(b));
        const me = mates.indexOf(s),
          you = this.human(i) && !this.o.auto ? this.ctrl[i] : null,
          going =
            you &&
            you !== s &&
            you.st !== 'fall' &&
            (you.vx * (P.x - you.x) + you.vz * (P.z - you.z)) / (hypot(P.x - you.x, P.z - you.z) || 1) > 1.5 &&
            eta(you) < eta(s) + 0.35; // you are on it: no need for two
        if (!going && (me === 0 || (me === 1 && mates[0] === you && !P.passTo))) {
          const foe = this.active(1 - i)
            .filter((q) => q.st !== 'fall')
            .sort((a, b) => eta(a) - eta(b))[0];
          if (foe && eta(foe) + 0.28 < eta(s)) {
            // beaten to it: usually wait goal-side instead of lunging
            this.mood(s, foe, 0.16);
            if (A.mode === 'hold') {
              const gx = -d * R.GL - P.x,
                gz = -P.z,
                gd = hypot(gx, gz) || 1,
                k = min(3, gd * 0.5);
              return this.steer(s, P.x + (gx / gd) * k, P.z + (gz / gd) * k, (P.x - s.x) * d < -1, 0.4);
            }
          }
          const l = clamp(eta(s), 0, 0.8),
            c = rink(P.x + P.vx * l, P.z + P.vz * l, 0.5);
          return this.steer(s, c.x, c.z, true, 0);
        }
        if (P.last && P.last.team === i && P.x * d > -4) return this.support(s, P, dt);
        return this.steer(s, P.x * 0.55 - d * 6, clamp(-P.z * 0.4 + (s.slot - 1) * 2.5, -7, 7), false, 0.8);
      }
      if (own.team === i) return this.support(s, own, dt);
      return this.defend(s, own, dt);
    }
    steer(s, x, z, hus, stop) {
      let dx = x - s.x,
        dz = z - s.z,
        d = hypot(dx, dz);
      if (d < (stop || 0.3)) return { x: dx * 0.1, z: dz * 0.1 };
      let mx = dx / d,
        mz = dz / d;
      // around the nets rather than through them
      for (const q of [1, -1]) {
        const cx = q * (R.GL + 0.55),
          rx = cx - s.x,
          rz = -s.z,
          f = rx * mx + rz * mz;
        if (f > 0 && f < 4.5 && f < d + 1) {
          const side = rx * -mz + rz * mx;
          if (abs(side) < 2.1) {
            const k = -sign(side || 1) * (1 - abs(side) / 2.1) * 1.3,
              ox = mx;
            mx += -mz * k;
            mz += ox * k;
          }
        }
      }
      for (const q of this.sk)
        if (q !== s && q.team === s.team && !q.out) {
          const ex = s.x - q.x,
            ez = s.z - q.z,
            e = hypot(ex, ez);
          if (e < 2.2 && e > 0.01) {
            mx += (ex / e) * (1 - e / 2.2) * 0.8;
            mz += (ez / e) * (1 - e / 2.2) * 0.8;
          }
        }
      const m = hypot(mx, mz) || 1,
        sc = min(1, d / 1.2);
      return { x: (mx / m) * sc, z: (mz / m) * sc, hus: hus && s.r.legs > 18 && d > 2.5 };
    }
    // How likely a shot from here is to be worth taking: close and not too tight an angle. x is towards their net.
    shotFrom(x, z) {
      const dist = hypot(R.GL - x, z);
      return x > R.GL - 0.7 ? 0 : clamp(1.35 - dist / 10.5, 0, 1) * clamp(1.4 - abs(atan2(z, R.GL - x)) * 0.95, 0, 1);
    }
    // Where a teammate goes when we have it. One goes ahead of the puck, the other stays behind it as the easy pass and the
    // last man back. Each looks over a handful of spots that suit the job, works out where the defenders will be by the time
    // he is there, and goes for the one he could be passed to and do something with. (Rivals just drift, below.)
    support(s, c, dt) {
      const i = s.team;
      if (!this.human(i)) return this.drift(s, c);
      const d = this.dir(i),
        A = s.ai,
        P = this.puck,
        mates = this.avail(i).filter((q) => q !== c && q.st !== 'fall' && !(q.hop > 0));
      // who goes: whoever just passed it, else whoever is furthest up already, and not the one with no legs left
      const ahead = (q) => q.x * d + (this.role[i] === q ? 2.5 : 0) + (q.go > this.t ? 6 : 0) - (q.r.legs < 22 ? 5 : 0),
        up = mates.slice().sort((a, b) => ahead(b) - ahead(a))[0];
      this.role[i] = up || null;
      const hi = s === up;
      if ((A.st || 0) < this.t || A.hi !== hi || A.sc !== c) {
        A.st = this.t + 0.28 * (0.8 + this.rand() * 0.5);
        A.hi = hi;
        A.sc = c;
        this.pickSpot(
          s,
          c,
          hi,
          mates.find((q) => q !== s),
        );
        const shut = !!this.near(s, 1.7) || this.lane(P.x, P.z, s.x, s.z, i) < 0.35,
          far = hypot(A.tx - s.x, A.tz - s.z);
        A.run = far > 2.5 && s.r.legs > 40 && (s.go > this.t || far > (hi ? 4.5 : 5.5));
        if (A.run && far > 4 && s.r.legs > 45 && this.rand() < 0.05) this.burst(s);
      }
      const q = this.steer(s, A.tx, A.tz, A.run, 0.6);
      if (hypot(A.tx - s.x, A.tz - s.z) < 0.9) this.face(s, P, dt); // there: turn round and look for it
      // open in front of their net: he taps his stick on the floor for it
      if (hi && P.owner === c && !(s.tap > 0) && !(s.quiet > this.t) && this.shotFrom(s.x * d, s.z * d) > 0.42)
        if (s.st === 'skate' && !this.near(s, 1.6) && this.lane(P.x, P.z, s.x, s.z, i) > 0.6) {
          s.tap = 0.57;
          s.quiet = this.t + 1.7;
          this.emit('tap', { s });
        }
      return q;
    }
    // Everything in here is measured with x towards their net.
    pickSpot(s, c, hi, mate) {
      const i = s.team,
        d = this.dir(i),
        A = s.ai,
        P = this.puck,
        at = P.owner === c ? P : c,
        cx = clamp(at.x * d + (c.vx || 0) * d * 0.4, -R.L + 1, R.L - 1),
        cz = at.z * d,
        sx = s.x * d,
        sz = s.z * d,
        [mx, mz] = !mate ? [-99, 0] : mate.ai.tx != null ? [mate.ai.tx * d, mate.ai.tz * d] : [mate.x * d, mate.z * d],
        w = this.weak(i, cz); // the far side of the rink from the puck
      const zone =
          P.shot && P.shot.s.team === i
            ? 'shot'
            : cx < -8
              ? 'own'
              : cx < 5
                ? 'middle'
                : cx < 17.2
                  ? 'attack'
                  : 'corner',
        spots = SPOTS[zone][hi ? 0 : 1](cx, cz, w);

      // A marker stays between his man and the net, a third of the way back. So wherever we go ours comes too, and what
      // matters is whether the pass gets there with both markers in those places. The one on the puck is read as he moves.
      const kc = 0.36,
        cover = (x, z) => [lerp(x, R.GL, kc), lerp(z, cz * 0.15, kc)],
        gapTo = (q, p) => hypot(q.x * d - p[0], q.z * d - p[1]),
        [onPuck, ...free] = this.sk
          .filter((q) => q.team !== i && !q.out && q.st !== 'fall')
          .sort((a, b) => hypot(a.x - c.x, a.z - c.z) - hypot(b.x - c.x, b.z - c.z)),
        mine = cover(sx, sz),
        his = cover(mx, mz);
      let [mark, other] = free;
      if (mate && other && gapTo(mark, his) + gapTo(other, mine) < gapTo(mark, mine) + gapTo(other, his))
        [mark, other] = [other, mark];
      if (mate && mark && !other && gapTo(mark, his) < gapTo(mark, mine)) [mark, other] = [null, mark];
      const settled = [];
      if (onPuck) settled.push([(onPuck.x + onPuck.vx * 0.3) * d, (onPuck.z + onPuck.vz * 0.3) * d]);
      if (other) settled.push(mate ? his : [other.x * d, other.z * d]);
      const read = (x, z) => {
        if (this.throughNet(cx, cz, x, z)) return [0, 0];
        const dx = x - cx,
          dz = z - cz,
          l2 = dx * dx + dz * dz || 1;
        let near = 9,
          gap = 4;
        for (const [ex, ez] of mark ? [...settled, cover(x, z)] : settled) {
          const t = ((ex - cx) * dx + (ez - cz) * dz) / l2;
          gap = min(gap, hypot(ex - x, ez - z));
          if (t > 0.06 && t < 1) near = min(near, hypot(cx + dx * t - ex, cz + dz * t - ez));
        }
        const then = clamp((near - 0.45) / 1.5, 0, 1), // once they have settled, and on the way there
          now = this.lane(cx * d, cz * d, x * d, z * d, i, 0.4);
        return [then * 0.55 + now * 0.45, gap];
      };

      // Standing there covered is no use to anyone: after a moment of it, go somewhere else and make him follow.
      const seen = this.lane(P.x, P.z, s.x, s.z, i) > 0.5 && !this.near(s, 1.4);
      A.shut = seen ? 0 : (A.shut || 0) + 1;
      const bored = A.shut > 2 ? 0.7 : 0;
      if (bored) A.shut = 0;
      // staying put, or keeping on to where he was already going, counts for something, as long as it still fits the job
      const fits = (x, z) => -0.22 * max(0, min(...spots.map((q) => hypot(q[0] - x, q[1] - z))) - 1.5),
        L = spots.map((q) => [q[0] + (this.rand() - 0.5) * 1.6, q[1] + (this.rand() - 0.5) * 1.6, 0]);
      if (A.tx != null) L.push([A.tx * d, A.tz * d, 0.2 - bored + fits(A.tx * d, A.tz * d)]);
      L.push([sx, sz, fits(sx, sz) - bored]);

      let best = -1e9;
      for (const [ax, az, extra] of L) {
        const { x, z } = rink(clamp(ax, -19, 18), az, 1.3),
          fromPuck = hypot(x - cx, z - cz),
          [open, gap] = read(x, z);
        let v =
          extra +
          open * 1.6 +
          gap * 0.26 +
          this.shotFrom(x, z) * (cx < 0 ? 0 : hi ? 1.25 : 0.5) -
          hypot(x - sx, z - sz) * 0.09 -
          max(0, 6 - hypot(x - mx, z - mz)) * 0.13 -
          max(0, 4.8 - fromPuck) * 0.3 -
          max(0, fromPuck - 16) * 0.1 -
          max(0, abs(z) - 9.5) * 0.15;
        if (hi && cx > 5 && z * w > 0.8) v += 0.2; // across from the puck, where the goalie has to move
        if (x > 18.2 && abs(z) < 1.7) v -= 0.6; // the goalie's ground
        if (cx > 2 && fromPuck > 1) {
          // not in the way of a shot
          const gx = R.GL - cx,
            gl = hypot(gx, cz) || 1,
            along = ((x - cx) * gx - (z - cz) * cz) / gl,
            off = abs((x - cx) * cz + (z - cz) * gx) / gl;
          if (along > 0 && along < gl && off < 1.3) v -= 0.55 * (1 - off / 1.3) + 0.15;
        }
        if (v > best) {
          best = v;
          A.tx = x * d;
          A.tz = z * d;
        }
      }
    }
    // Which side is the far one, without flapping about when the puck is up the middle.
    weak(i, cz) {
      if (abs(cz) > 1.6 || !this.wk[i]) this.wk[i] = cz > 0 ? -1 : 1;
      return this.wk[i];
    }
    face(s, q, dt) {
      if (s.spd < 1.4 && s.st === 'skate') s.h += clamp(wrap(atan2(q.z - s.z, q.x - s.x) - s.h), -5 * dt, 5 * dt);
    }
    // The rivals' version: try a few places in roughly the right area and take the cleanest lane as it looks now.
    drift(s, c) {
      const i = s.team,
        d = this.dir(i),
        A = s.ai,
        cx = c.x * d,
        others = this.avail(i).filter((q) => q !== c),
        me = others.indexOf(s),
        hi = me === 0;
      if ((A.st || 0) < this.t) {
        A.st = this.t + 0.45 + this.rand() * 0.4;
        let best = -1e9,
          w = -sign(c.z || this.rand() - 0.5);
        for (let k = 0; k < 7; k++) {
          let ax, az;
          if (cx < 5) {
            ax = hi ? cx + 8 + this.rand() * 4 : cx - 1 + this.rand() * 4;
            az = hi ? w * (3 + this.rand() * 6) : -w * (1 + this.rand() * 8);
          } else if (hi) {
            ax = 14.5 + this.rand() * 4;
            az = w * (1.2 + this.rand() * 4.5);
          } else {
            ax = 7 + this.rand() * 5.5;
            az = (this.rand() - 0.5) * 14;
          }
          ax = clamp(ax, -18, 18.6);
          const wx = ax * d,
            c2 = rink(wx, az, 1.2);
          let v = this.lane(c.x, c.z, c2.x, c2.z, i) * 2 - hypot(c2.x - s.x, c2.z - s.z) * 0.09;
          for (const q of this.sk) if (q.team !== i && !q.out) v += min(3.5, hypot(q.x - c2.x, q.z - c2.z)) * 0.2;
          for (const q of others)
            if (q !== s) v += min(5, hypot((q.ai.tx || q.x) - c2.x, (q.ai.tz || q.z) - c2.z)) * 0.15;
          if (v > best) {
            best = v;
            A.tx = c2.x;
            A.tz = c2.z;
          }
        }
      }
      return this.steer(s, A.tx, A.tz, cx < 6 && hi, 0.7);
    }
    // How close our reach comes to the moving puck, for judging whether a pass can be picked off.
    reach(s) {
      const P = this.puck,
        v2 = P.vx * P.vx + P.vz * P.vz || 1,
        t = clamp(((s.x - P.x) * P.vx + (s.z - P.z) * P.vz) / v2, 0, 1.4),
        d = hypot(P.x + P.vx * t - s.x, P.z + P.vz * t - s.z);
      return t < 0.06 ? 9 : d - t * 2.2;
    }
    // Press or hold off? Rolled every second or two. Defenders go in when the carrier is in trouble or close to our net,
    // and give ground when they are the last one back, tired, just beaten, or have just had a go.
    mood(s, c, more) {
      const A = s.ai,
        i = s.team,
        d = this.dir(i),
        lv = this.diffFor(i);
      if (A.mc === c && (A.mt || 0) > this.t) return;
      const lead = this.score[i] - this.score[1 - i],
        late = this.period >= this.o.periods && this.clock < 40,
        back = this.avail(i).some((q) => q !== s && q.st !== 'fall' && (c.x - q.x) * d > 1.5);
      const held = this.t - (c.got || -9),
        p =
          [0.08, 0.14, 0.21, 0.28][lv] +
          more +
          clamp((held - 2.5) * 0.1, 0, 0.5) +
          (c.h != null && cos(c.h) * d > 0.3 ? 0.2 : 0) +
          (abs(c.z) > 9 ? 0.14 : 0) +
          (held < 0.5 ? 0.1 : 0) +
          (back ? 0.06 : -0.12) +
          (late && lead < 0 ? 0.3 : lead > 1 ? -0.06 : 0) +
          (this.fire[i] > 0 ? 0.15 : 0) +
          (this.pen[i] ? -0.14 : 0) +
          (this.pen[1 - i] ? 0.1 : 0) -
          (s.r.legs < 30 ? 0.15 : 0) -
          (s.wary > this.t ? 0.3 : 0) -
          (A.mode === 'press' && A.mc === c ? 0.2 : 0);
      A.mc = c;
      A.mode = this.rand() < p ? 'press' : 'hold';
      A.mt = this.t + (A.mode === 'press' ? 0.9 + this.rand() * 0.8 : 0.9 + this.rand() * 1.2);
    }
    defend(s, c, dt) {
      const i = s.team,
        d = this.dir(i),
        A = s.ai,
        lv = this.diffFor(i),
        goal = -d * R.GL,
        D = this.avail(i).filter((q) => q.st !== 'fall' && !(q.hop > 0));
      const cost = (q) => hypot(c.x - q.x, c.z - q.z) + ((c.x - q.x) * d < -0.6 ? 3 : 0) + (q.burned > 0 ? 4 : 0),
        pr = D.slice().sort((a, b) => cost(a) - cost(b))[0];
      if (s === pr) {
        const dist = hypot(c.x - s.x, c.z - s.z),
          gx = goal - c.x,
          gz = -c.z,
          gd = hypot(gx, gz) || 1,
          behind = (c.x - s.x) * d < -0.3,
          deep = c.x * d < -4,
          danger = gd < 8.5 && abs(c.z) < 7;
        this.mood(s, c, danger ? 0.3 : 0);
        if (c.st === 'windup' && gd < 12 && dist < 4) A.mode = 'press';
        const press = A.mode === 'press',
          far = c.x * d > 7; // far: they have it in their own end
        const gap = press
          ? clamp(dist * 0.35, 0.7, deep ? 1.1 : 2.4)
          : danger
            ? 1.6
            : far
              ? max(6.5 - lv * 0.5, (c.x * d - 2.5 - lv) / max(0.3, abs(gx / gd)))
              : clamp(2.3 + gd * 0.09 - lv * 0.15, 2.2, 4.2);
        const lead = press ? 0.22 : 0.32,
          tx = c.x + c.vx * lead + (gx / gd) * gap,
          tz = (c.z + c.vz * lead) * (press || !far ? 1 : 0.55) + (gz / gd) * gap;
        if (A.think <= 0) {
          A.think = [0.62, 0.48, 0.4, 0.32][lv] * (0.7 + this.rand() * 0.6);
          const pd = hypot(this.puck.x - s.x, this.puck.z - s.z),
            was = s.st;
          if (!c.goalie && this.puck.owner === c) {
            if (this.aiPower(i, s, 0.06)) return { x: 0, z: 0 };
            if (
              pd < 1.75 &&
              !behind &&
              this.rand() < [0.2, 0.3, 0.37, 0.47][lv] * (c.immune > 0 ? 0.55 : 1) * (press ? 1 : 0.6)
            )
              this.poke(s);
            else if (press && pd < 1.5 && behind && this.rand() < 0.16) this.poke(s);
            else if (behind && dist < 5 && gd < 15 && s.r.legs > 30 && this.rand() < [0.04, 0.08, 0.13, 0.2][lv])
              this.burst(s);
            if (s.st !== was) {
              s.wary = this.t + 1.2;
              A.mt = min(A.mt, this.t + 0.5);
            } // had a go: recover before the next one
          }
        }
        return this.steer(s, tx, tz, behind || (press && dist > 4), press ? 0.15 : 0.35);
      }
      // cover the most dangerous man not already covered
      const men = this.active(c.team)
          .filter((q) => q !== c)
          .sort((a, b) => (goal - a.x) * d - (goal - b.x) * d),
        rest = D.filter((q) => q !== pr).sort((a, b) => a.slot - b.slot),
        idx = rest.indexOf(s);
      let m = men[0];
      if (men.length > 1 && rest.length > 1) {
        const st =
            hypot(rest[0].x - men[0].x, rest[0].z - men[0].z) + hypot(rest[1].x - men[1].x, rest[1].z - men[1].z),
          sw = hypot(rest[0].x - men[1].x, rest[0].z - men[1].z) + hypot(rest[1].x - men[0].x, rest[1].z - men[0].z);
        m = men[(idx + (sw < st ? 1 : 0)) % 2];
      } else if (rest.length > 1 && idx > 0) m = null;
      if (!m) return this.steer(s, goal + d * 5, c.z * 0.3, false, 0.5);
      const k = 0.3 + 0.12 * (3 - lv) * 0.5,
        mx = lerp(m.x, goal, k),
        mz = lerp(m.z, c.z * 0.15, k),
        back = (m.x - s.x) * d < -1;
      return this.steer(s, mx, mz, back, 0.5);
    }
    aiCarrier(s, dt) {
      const i = s.team,
        d = this.dir(i),
        A = s.ai,
        lv = this.diffFor(i),
        x = s.x * d,
        gx = d * R.GL,
        dist = hypot(gx - s.x, s.z),
        g = this.goalies[1 - i],
        P = this.puck;
      if (s.st === 'windup') {
        if (s.charge >= A.rel || (this.near(s, 1.1) && s.charge > 0.3)) {
          this.shoot(s);
        }
        return this.steer(s, gx, s.z * 0.6, false, 1);
      }
      if (this.heat[i] >= 100 && !this.human(i) && this.rand() < 0.01) this.ignite(i);
      if (A.think <= 0) {
        A.think = [0.5, 0.4, 0.34, 0.26][lv] * (0.7 + this.rand() * 0.6);
        const front = this.nearestFront(s),
          fd = front ? hypot(front.x - s.x, front.z - s.z) : 9,
          held = this.t - (s.got || 0),
          press = this.near(s, 1.9);
        const angle = abs(atan2(s.z, (gx - s.x) * d)),
          lane = this.lane(P.x, P.z, gx, 0, i),
          off = abs(g.z - s.z * 0.12),
          quality =
            x > R.GL - 0.6
              ? 0
              : clamp(1.25 - dist / 12.5, 0, 1) * clamp(1.35 - angle * 0.9, 0, 1) * (0.35 + 0.65 * lane) +
                off * 0.12 +
                (g.st === 'step' ? 0.05 : 0);
        let best = null,
          bv = 0;
        for (const m of this.avail(i)) {
          if (m === s || m.st === 'fall') continue;
          const ln = this.lane(P.x, P.z, m.x, m.z, i),
            md = hypot(gx - m.x, m.z),
            mx = m.x * d,
            dd = hypot(m.x - s.x, m.z - s.z);
          if (dd < 3 || dd > 20) continue;
          const open =
            min(4, ...this.sk.filter((q) => q.team !== i && !q.out).map((q) => hypot(q.x - m.x, q.z - m.z))) / 4;
          const v =
            ln *
            (0.25 +
              0.4 * open +
              clamp(1.2 - md / 13, 0, 1) * 0.55 * clamp(1.4 - abs(atan2(m.z, (gx - m.x) * d)) * 0.8, 0, 1) +
              clamp((mx - x) * 0.02, -0.15, 0.2));
          if (v > bv) {
            bv = v;
            best = m;
          }
        }
        if (this.aiPower(i, s, s.p.pow === 'moon' ? 0.05 : s.p.pow === 'run' ? 0.1 : 0.3)) return { x: d, z: 0 };
        const eager = [-0.12, -0.08, -0.04, 0.02][lv];
        if (x > 3 && quality > 0.44 - eager - min(0.2, held * 0.03) + (this.rand() - 0.5) * 0.16) {
          this.set(s, 'windup');
          s.charge = 0;
          A.rel = dist < 5 ? 0.15 + this.rand() * 0.25 : 0.4 + this.rand() * 0.5;
          return { x: d, z: 0 };
        }
        if (
          best &&
          held > 0.35 &&
          (bv > 0.64 - min(0.2, held * 0.06) + (this.rand() - 0.5) * 0.25 - (press ? 0.22 : 0) ||
            (press && bv > 0.25 && this.rand() < 0.5))
        ) {
          const l = this.lane(P.x, P.z, best.x, best.z, i);
          this.pass(s, best.x - s.x, best.z - s.z, l < 0.35);
          return { x: d, z: 0 };
        }
        if (front && fd < 2.5 && s.cdDeke <= 0 && this.rand() < (0.12 + 0.5 * s.a.hnd) * [0.3, 0.45, 0.6, 0.8][lv]) {
          this.deke(s, d * cos(s.h) > 0 ? cos(s.h) : d, (this.rand() - 0.5) * 2.4);
          return { x: d, z: 0 };
        }
        if (!front && x > -10 && x < 13 && s.r.legs > 45 && this.rand() < [0.05, 0.1, 0.16, 0.24][lv]) this.burst(s);
        if (press && x < -8 && this.rand() < 0.25) {
          this.dump(s, 0, 0);
          return { x: d, z: 0 };
        }
        if (x > R.GL - 0.8 && this.rand() < 0.3 && best) {
          this.pass(s, best.x - s.x, best.z - s.z);
        }
        A.lz = clamp(s.z + (this.rand() - 0.5) * 7, -9, 9);
        if (x > 6) A.lz = s.z * (0.2 + this.rand() * 0.7) + (this.rand() - 0.5) * 3;
      }
      // drive to the net, bending around whoever is in the way
      let tx = min(R.GL - 3, x + 7),
        tz = A.lz || 0;
      if (x > R.GL - 4) {
        tx = R.GL - 4.5;
        tz = sign(s.z || 1) * 2;
      }
      let mx = tx * d - s.x,
        mz = tz - s.z,
        m = hypot(mx, mz) || 1;
      mx /= m;
      mz /= m;
      for (const q of this.sk) {
        if (q.team === i || q.out || q.st === 'fall') continue;
        const ex = q.x - s.x,
          ez = q.z - s.z,
          e = hypot(ex, ez);
        if (e < 4.5 && ex * mx + ez * mz > 0) {
          const side = ex * -mz + ez * mx,
            k = (1 - e / 4.5) * 1.5 * -sign(side || 1),
            ox = mx;
          mx += -mz * k;
          mz += ox * k;
        }
      }
      if (abs(s.z) > 10) mz -= sign(s.z) * 0.8;
      m = hypot(mx, mz) || 1;
      return { x: mx / m, z: mz / m, hus: s.r.legs > 40 && (x < 4 || !!this.near(s, 3)) };
    }

    /* ---------------- goalies: they shuffle, they do not slide ---------------- */
    tickGoalie(g, dt) {
      const P = this.puck,
        i = g.team,
        d = this.dir(i),
        gx = -d * R.GL,
        a = g.a,
        lv = this.diffFor(i);
      g.t += dt;
      if (g.seen) g.rt = (g.rt || 0) + dt;
      const pz = g.z;
      const sk = this.human(i) || !this.o.humans.length ? 0 : [-0.12, -0.06, -0.02, 0.04][lv];
      if (g.wall > 0) g.wall -= dt;
      if (g.down > 0) {
        g.down -= dt;
        g.st = 'down';
        g.vz = 0;
        g.step = 0;
        if (g.down <= 0) {
          g.st = 'set';
          g.t = 0;
        }
        if (P.owner !== g) return;
      }
      if (P.owner === g) {
        // holding it: freeze if crowded, otherwise move it up
        P.x = g.x + d * 0.45;
        P.z = g.z;
        P.y = 0.8;
        P.vx = P.vy = P.vz = 0;
        g.hold += dt;
        g.st = 'hold';
        const foe = this.sk.find((q) => q.team !== i && !q.out && hypot(q.x - g.x, q.z - g.z) < 2.3);
        if (this.phase === 'play') {
          if (foe && g.hold > 0.45) {
            const n = this.nearDot(g.x, g.z || this.rand() - 0.5);
            this.whistle('freeze', n[0], n[1], i);
          } else if (g.hold > (this.human(i) ? 1.5 : 0.8) || g.want) {
            const w = g.want || [0, 0];
            g.want = null;
            g.vx = g.vz = 0;
            P.y = 0.1;
            g.hold = 0;
            g.st = 'set';
            const m = this.passTarget(g, w[0], w[1]);
            if (m) {
              this.sendPuck(g, m.x + m.vx * 0.5, m.z + m.vz * 0.5, 11.5);
              P.cd = 0.1;
              P.passTo = m;
              if (this.human(i)) this.ctrl[i] = m;
              this.emit('outlet', { s: g });
            }
          }
        }
        return;
      }
      if (g.st === 'save') {
        if (g.t > 0.62) {
          g.st = 'set';
          g.t = 0;
          g.seen = 0;
        }
        g.vz = 0;
        return;
      }
      if (this.phase !== 'play') {
        g.st = g.st === 'hold' ? 'hold' : 'set';
        return;
      }
      // read the shot
      const toward = P.vx * -d > 0,
        vv = hypot(P.vx, P.vz);
      let danger = false;
      if (!P.owner && !P.fly && toward && vv > 5 && (P.x - g.x) * d > -0.1) {
        const tt = (g.x - P.x) / P.vx,
          cz = P.z + P.vz * tt,
          tg = (gx - P.x) / P.vx,
          cg = P.z + P.vz * tg;
        danger = tt < 1.1 && abs(cg) < R.GW + 0.7;
        const id = P.shot ? P.shot.id : -1;
        if (danger && g.seen !== id) {
          g.seen = id;
          const scr = this.sk.filter(
            (q) =>
              !q.out &&
              (q.x - g.x) * d > 0.5 &&
              abs(P.z + ((q.x - P.x) / P.vx) * P.vz - q.z) < 0.7 &&
              (P.x - q.x) * d > 0.8,
          ).length;
          g.react = lerp(0.19, 0.08, a.ref) - sk * 0.5 + scr * 0.05 + (P.shot && P.shot.one ? 0.05 : 0);
          g.rt = 0;
        }
        if (danger) {
          if (g.rt > g.react && tt < 0.3) {
            const y = max(0.05, P.y + P.vy * tt - 7 * tt * tt),
              dz = cz - g.z;
            if (abs(dz) < 1.7) {
              g.st = 'save';
              g.t = 0;
              g.sdz = dz;
              g.sy = y;
              const right = dz * d;
              g.sv = y > 0.75 ? (right * 1 > 0 ? 'glove' : 'block') : abs(dz) < 0.3 ? 'stack' : 'kick';
            }
          }
        }
      }
      if (!danger) {
        g.seen = 0;
      }
      // cover a loose puck at the feet
      const pd = hypot(P.x - g.x, P.z - g.z);
      if (!P.owner && !P.fly && pd < 1.15 && vv < 5 && P.y < 0.6 && P.cd <= 0 && (P.x - gx) * d > 0) {
        this.give(g);
        g.hold = 0;
        this.emit('cover', { s: g });
        return;
      }
      if (g.st === 'save') return;
      // position: on the line from puck to net centre
      const ax = P.x - gx,
        az = P.z,
        ad = hypot(ax, az) || 1,
        depth = clamp(ad * 0.16, 0.6, 1.75);
      let tz = (az / ad) * depth * 1.05,
        tx = gx + d * max(0.35, abs(ax / ad) * depth);
      if ((P.x - gx) * d < 0.2) {
        tx = gx + d * 0.3;
        tz = sign(P.z) * 0.95;
      }
      tz = clamp(tz, -1.25, 1.25);
      g.x += clamp(tx - g.x, -1.1 * dt, 1.1 * dt);
      const dz = tz - g.z;
      if (g.step > 0) {
        g.step -= dt;
        const u = 1 - g.step / g.sl;
        if (g.step > 0) {
          g.z += g.sdir * g.sv0 * sin(u * PI) * dt;
          g.st = 'step';
          g.phase = u;
        } else {
          g.st = 'set';
          g.rest = lerp(0.09, 0.03, a.shf);
        }
      } else if (g.rest > 0) g.rest -= dt;
      else if (abs(dz) > 0.11) {
        const amt = min(abs(dz), lerp(0.34, 0.52, a.shf));
        g.sl = 0.2;
        g.step = g.sl;
        g.sdir = sign(dz);
        g.sv0 = (amt * PI) / 2 / g.sl;
        this.emit('shuffle', { s: g });
      }
      g.vz = (g.z - pz) / dt;
      const face = atan2(P.z - g.z, P.x - g.x),
        base = d > 0 ? 0 : PI;
      g.h += clamp(wrap(base + clamp(wrap(face - base), -1.1, 1.1) - g.h), -5 * dt, 5 * dt);
    }

    /* ---------------- puck ---------------- */
    tickPuck(dt) {
      const P = this.puck;
      P.spin += dt * hypot(P.vx, P.vz) * 1.5;
      if (P.owner) {
        P.idle = 0;
        if (!P.owner.goalie) this.possT[P.owner.team] += dt;
        return;
      }
      if (this.phase === 'faceoff') return;
      if (P.fly) {
        this.tickFly(dt);
        return;
      }
      const n = 3,
        h = dt / n;
      for (let k = 0; k < n; k++) {
        if (P.owner) return;
        this.stepPuck(h);
      }
      if (this.phase !== 'play') return;
      P.idle += dt;
      if (P.idle > 9) {
        const q = this.nearDot(P.x, P.z);
        this.whistle('stuck', q[0], q[1]);
        return;
      }
      // someone down on a knee in the lane: wider than a man standing there, and it nearly always hits something
      if (P.shot && P.shot.pw == null && P.y < 1.15)
        for (const s of this.sk)
          if (
            s.st === 'block' &&
            s.t > 0.06 &&
            !(s.rise > 0) &&
            s.team !== P.shot.s.team &&
            !P.shot.blk.has(s) &&
            hypot(P.x - s.x, P.z - s.z) < 1.25
          ) {
            P.shot.blk.add(s);
            if (this.rand() < 0.86 + 0.1 * s.a.def) {
              this.blocked(s, true);
              return;
            }
          }
      if (P.cd > 0) return;
      // pickup
      const v = hypot(P.vx, P.vz);
      let best = null,
        bd = 9;
      for (const s of this.sk) {
        if (P.shot && P.shot.pw != null) break;
        if (
          s.out ||
          s.chg ||
          s.hop > 0 ||
          (s.mv && s.mv.k === 'cut') ||
          s.st === 'fall' ||
          s.burned > 0.3 ||
          (s.noPick || 0) > this.t ||
          s.st === 'check'
        )
          continue;
        const bx = s.x + cos(s.h) * 0.6,
          bz = s.z + sin(s.h) * 0.6;
        let r = P.passTo === s ? 1.35 : 1.05,
          d = min(hypot(P.x - bx, P.z - bz), hypot(P.x - s.x, P.z - s.z) + 0.15);
        if (P.y > 1.05 || d > r) continue;
        const mine = P.last && P.last.team === s.team;
        if (P.shot) {
          if (!mine && !P.shot.blk.has(s) && hypot(P.x - s.x, P.z - s.z) < 0.72) {
            P.shot.blk.add(s);
            if (this.rand() < 0.42 + 0.3 * s.a.def) {
              this.blocked(s, false);
              return;
            }
          } else if (
            mine &&
            s !== P.shot.s &&
            !P.shot.blk.has(s) &&
            this.inOffence(s, 14) &&
            hypot(P.x - s.x, P.z - s.z) < 0.7
          ) {
            P.shot.blk.add(s);
            if (this.rand() < 0.35) {
              P.vz += (this.rand() - 0.5) * 5;
              P.vy += this.rand() * 2;
              P.shot.tip = P.shot.s;
              P.prev = P.shot.s;
              P.shot.s = s;
              P.last = s;
              P.shot.id = ++this.shotId;
              this.emit('tip', { s });
            }
          }
          if (v > 11) continue;
        }
        if (!mine && v > 12.5 && this.rand() > 0.14 + 0.22 * s.a.def) continue; // hard passes get through
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      if (best) {
        if (P.shot && !P.shot.counted) P.shot = null;
        this.emit('pickup', { s: best });
        this.give(best);
      }
    }
    blocked(s, knee) {
      const P = this.puck,
        dead = knee && this.rand() < 0.6; // drops at his skates, or comes off him
      this.emit('block', { s, knee });
      P.vx *= dead ? -0.06 : -0.25;
      P.vz = P.vz * (dead ? 0.1 : 0.4) + (this.rand() - 0.5) * (dead ? 1.5 : 6);
      P.vy = dead ? 0 : 1;
      P.shot = null;
      P.last = s;
      P.cd = 0.12;
      this.addHeat(s.team, knee ? 14 : 6);
    }
    stepPuck(h) {
      const P = this.puck,
        ox = P.x,
        oz = P.z,
        oy = P.y;
      const v = hypot(P.vx, P.vz);
      if (P.y > 0.06 || P.vy > 0) P.vy -= 14 * h;
      else if (v > 0) {
        const k = max(0, v - (1.7 + v * 0.32) * h) / v;
        P.vx *= k;
        P.vz *= k;
      } // a puck on tile gives up speed sooner than on ice
      P.x += P.vx * h;
      P.y += P.vy * h;
      P.z += P.vz * h;
      if (P.y < 0.05) {
        P.y = 0.05;
        if (P.vy < -1.5) {
          P.vy *= -0.35;
          this.emit('bounce', {});
        } else P.vy = 0;
      }
      if (this.net) {
        // resting in the mesh after a goal
        const q = this.net,
          a = abs(P.x);
        if (a > R.GL + R.GD - 0.15) {
          P.x = q * (R.GL + R.GD - 0.15);
          P.vx *= -0.12;
          P.vz *= 0.4;
        }
        if (a < R.GL + 0.1) {
          P.x = q * (R.GL + 0.1);
          P.vx = 0;
        }
        if (abs(P.z) > R.GW - 0.1) {
          P.z = sign(P.z) * (R.GW - 0.1);
          P.vz *= -0.1;
        }
        return;
      }
      for (const q of [1, -1]) {
        const a0 = ox * q,
          a1 = P.x * q,
          g = this.goalies[q > 0 ? 1 : 0],
          gp = g.x * q;
        // goalie save plane
        if (a0 < gp && a1 >= gp && this.phase === 'play' && P.vx * q > 0) {
          if (this.trySave(g, (gp - a0) / (a1 - a0), ox, oy, oz)) return;
        }
        // goal line from the front
        if (a0 < R.GL && a1 >= R.GL) {
          const t = (R.GL - a0) / (a1 - a0),
            z = oz + (P.z - oz) * t,
            y = oy + (P.y - oy) * t,
            az = abs(z);
          if (y < R.GH + 0.07) {
            if (abs(az - R.GW) < 0.075 || (az < R.GW && y > R.GH - 0.07)) {
              P.x = q * (R.GL - 0.02);
              P.vx *= -0.55;
              P.vz += (this.rand() - 0.5) * 6;
              if (P.shot) P.shot.post = true;
              P.shot = null;
              this.emit('post', { x: P.x, z });
              return;
            }
            if (az < R.GW) {
              if (this.phase === 'play') this.goal(q > 0 ? 0 : 1, y, z);
              else {
                P.x = q * (R.GL - 0.02);
                P.vx *= -0.2;
              }
              return;
            }
          }
        }
        // outside of the net
        if (a1 > R.GL && a1 < R.GL + R.GD && abs(P.z) < R.GW + 0.06 && P.y < R.GH) {
          if (a0 >= R.GL + R.GD) {
            P.x = q * (R.GL + R.GD + 0.02);
            P.vx *= -0.3;
          } else {
            P.z = sign(oz || 1) * (R.GW + 0.08);
            P.vz *= -0.3;
            P.vx *= 0.8;
          }
          P.shot = null;
        }
      }
      const c = rink(P.x, P.z, 0.1);
      if (c.hit) {
        const vn = P.vx * c.nx + P.vz * c.nz;
        P.x = c.x;
        P.z = c.z;
        if (vn < 0) {
          P.vx -= 1.68 * vn * c.nx;
          P.vz -= 1.68 * vn * c.nz;
          P.vx *= 0.93;
          P.vz *= 0.93;
          if (vn < -2.5) this.emit('boards', { x: P.x, z: P.z, v: -vn, y: P.y, puck: true });
        }
        if (P.shot) {
          if (abs(P.x) > R.GL) this.emit('wide', { s: P.shot.s });
          P.shot = null;
        }
      }
    }
    trySave(g, t, ox, oy, oz) {
      const P = this.puck,
        i = g.team,
        d = this.dir(i),
        z = oz + (P.z - oz) * t,
        y = oy + (P.y - oy) * t,
        S = P.shot;
      const gx = -d * R.GL,
        tg = (gx - P.x) / (P.vx || 1),
        cg = z + P.vz * tg,
        cy = y + P.vy * tg - 7 * tg * tg;
      if (abs(cg) > R.GW + 0.02 || cy > R.GH + 0.05) return false; // going wide anyway
      const dz = abs(z - g.z),
        a = g.a,
        el = g.seen && g.rt > g.react ? g.rt - g.react : 0,
        reach = 0.64 + min(0.72, el * lerp(3.6, 6, y > 0.75 ? a.glv : a.ref)),
        lv = !this.o.humans.length
          ? 0
          : this.human(i)
            ? [0.05, 0.035, 0.02, 0.01][this.o.diff]
            : [-0.1, -0.045, -0.005, 0.015][this.o.diff];
      let p =
        dz < reach
          ? lerp(0.95, 1.02, a.ref) -
            0.22 * Math.pow(dz / reach, 2.6) -
            (S ? S.pow * 0.08 + (S.one ? 0.08 : 0) + (S.perfect ? 0.07 : 0) + (S.fire ? 0.2 : 0) : 0) -
            (g.st === 'step' ? 0.1 : 0) -
            (y > 1.05 ? 0.05 : 0) +
            lv
          : 0;
      if (g.wall > 0) p = max(p, 0.97);
      else if (g.down > 0) p *= 0.3;
      if (S && S.pw != null) p = 1 - S.pw * (1 - 0.15 * (a.ref - 0.5)) * (g.wall > 0 ? 0.3 : 1);
      if (S && !S.counted) {
        S.counted = true;
        this.shots[1 - i]++;
        this.stats[S.s.p.id].s++;
      }
      if (this.rand() > p) return false;
      this.stats[g.p.id].sv++;
      if (g.st !== 'save') {
        g.st = 'save';
        g.sdz = z - g.z;
        g.sy = y;
        g.sv = y > 0.75 ? 'glove' : 'kick';
      }
      g.t = 0.12;
      this.addHeat(i, 7);
      P.x = g.x + d * 0.3;
      P.z = z;
      P.y = y;
      const shooter = S ? S.s : P.last,
        caught =
          (y > 0.75 && g.sv === 'glove' && this.rand() < 0.55 + 0.35 * a.glv) ||
          (g.sv === 'stack' && this.rand() < 0.5);
      this.emit('save', { s: g, by: shooter, caught, big: dz > 0.7 || (S && S.one) });
      if (S && S.kind === 'missile' && !caught) {
        g.down = 1.1;
        g.long = true;
        g.st = 'down';
        g.t = 0;
      } else if (!caught && !(g.wall > 0) && dz > 0.75 && this.rand() < 0.3) {
        g.down = 0.8;
        g.long = false;
        g.st = 'down';
        g.t = 0;
      } // stopped it, but it cost him
      if (caught) {
        P.shot = null;
        P.owner = null;
        this.give(g);
        g.hold = 0;
      } else {
        const v = hypot(P.vx, P.vz);
        P.vx = d * (2.5 + this.rand() * 0.28 * v);
        P.vz = (z - g.z >= 0 ? 1 : -1) * (1.5 + this.rand() * 5.5);
        P.vy = 1 + this.rand() * 2;
        P.shot = null;
        P.last = g;
        P.cd = 0.14;
        P.passFrom = null;
        P.passTo = null;
      }
      return true;
    }
    goal(i, y, z) {
      const P = this.puck,
        S = P.shot;
      let s = S ? S.s : P.last;
      const og = !s || s.team !== i;
      if (S && !S.counted) {
        this.shots[i]++;
        if (!og) this.stats[S.s.p.id].s++;
      }
      let as = null;
      if (og) {
        s = null;
        for (const q of [P.prev, P.last]) if (q && q.team === i && !q.goalie) s = q;
      }
      this.score[i]++;
      this.stats[this.goalies[1 - i].p.id].ga++;
      if (s && !s.goalie) {
        this.stats[s.p.id].g++;
        as = P.prev && P.prev !== s && P.prev.team === i ? P.prev : null;
        if (as) this.stats[as.p.id].a++;
      }
      this.streak[i]++;
      this.streak[1 - i] = 0;
      this.addHeat(i, 25);
      this.addHeat(1 - i, 12);
      this.phase = 'goal';
      this.pt = 0;
      this.net = this.dir(i);
      const over = this.period > this.o.periods;
      if (over) this.over = true;
      if (this.pen[1 - i]) this.endPenalty(1 - i);
      this.goalInfo = {
        team: i,
        s,
        as,
        og,
        one: S && S.one,
        pw: S && S.kind,
        perfect: S && S.perfect,
        dist: S ? hypot(this.dir(i) * R.GL - S.x0, S.z0) : 0,
        a: this.rand() * 6,
        style: S && S.kind === 'donkey' ? 'ride' : this.nextCele(), // rides off on it
        side: s && abs(s.z) > 0.3 ? sign(s.z) : this.rand() < 0.5 ? -1 : 1,
        face: this.dir(i) > 0 ? 2.25 : 0.89,
        high: y > 0.8,
      };
      for (const q of this.sk) q.cl = q.shot = false;
      if (s) this.set(s, 'skate');
      this.emit('goal', {
        ...this.goalInfo,
        score: this.score.slice(),
        period: this.period,
        clock: this.clock,
        ot: over,
      });
    }
  }
  // the net flag is per goal; clear it at the next faceoff
  const sf = Sim.prototype.startFaceoff;
  Sim.prototype.startFaceoff = function (x, z, w) {
    this.net = 0;
    this.goalInfo = null;
    sf.call(this, x, z, w);
  };

  // Quick result for games nobody is playing.
  function quick(ra, rb, rnd) {
    const pois = (l) => {
      let k = 0,
        p = exp(-l),
        s = p,
        u = rnd();
      while (u > s && k < 16) {
        k++;
        p *= l / k;
        s += p;
      }
      return k;
    };
    const e = (ra - rb) * 0.045;
    let a = pois(clamp(5 * exp(e), 1, 13)),
      b = pois(clamp(5 * exp(-e), 1, 13)),
      ot = false;
    if (a === b) {
      ot = true;
      if (rnd() < 1 / (1 + exp(-(ra - rb) * 0.08))) a++;
      else b++;
    }
    return { a, b, ot };
  }

  root.SIM = { Sim, R, DT, LEAD, BENCH, CELE, rink, wrap, clamp, lerp, quick, DOTS };
})(typeof window !== 'undefined' ? window : globalThis);
