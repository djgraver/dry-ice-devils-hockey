// Power moves. Every player has one: stand in its spot on the rink, press Burst, and it goes off.
// Three each per game, with a short breather for the whole side in between. The list itself (names, spots) is in data.js.
// Adds to the match in sim.js, so load it after that file. No drawing in here.
(function (root) {
  'use strict';
  const { min, max, abs, sin, cos, atan2, hypot, PI, sign } = Math,
    { Sim, R, rink, wrap, clamp, lerp } = root.SIM,
    MOVES = root.DATA.MOVES,
    G = Sim.prototype;
  const USES = 3,
    REST = 20; // per player per game; seconds between moves for one side

  // Spots are written as if attacking to the right, so the other side sees them turned half round.
  const inSpot = (m, x, z) =>
    (m.spots || []).some((q) =>
      q.r ? hypot(x - q.x, z - q.z) < q.r : x >= q.x0 && x <= q.x1 && abs(z) >= (q.zin || 0) && abs(z) <= q.z,
    );

  // What the Burst button would set off right now for side i, with s the skater being controlled: {s, k} or null.
  G.power = function (i, s) {
    if (this.phase !== 'play' || this.pcd[i] > 0) return null;
    const P = this.puck,
      o = P.owner,
      d = this.dir(i),
      theirs = o && o.team !== i && !o.goalie;
    const m = s && MOVES[s.p.pow];
    if (
      m &&
      s.r.pw > 0 &&
      !s.mv &&
      !(s.glue > 0) &&
      !s.chg &&
      !(s.hop > 0) &&
      !s.out &&
      ['skate', 'follow'].includes(s.st) &&
      (m.need === 'puck' ? o === s : theirs) &&
      inSpot(m, s.x * d, s.z * d)
    )
      return { s, k: s.p.pow };
    const g = this.goalies[i],
      gx = -d * R.GL;
    if (
      MOVES[g.p.pow] &&
      g.r.pw > 0 &&
      !(g.wall > 0) &&
      !(g.down > 0) &&
      ((theirs && (P.x - gx) * d > 0 && hypot(P.x - gx, P.z) < 8) ||
        (P.shot && P.shot.s.team !== i && P.shot.pw == null && P.vx * -d > 0 && hypot(P.x - gx, P.z) < 14))
    )
      return { s: g, k: g.p.pow };
    return null;
  };
  G.usePower = function (i, q) {
    const s = q.s,
      k = q.k;
    s.r.pw--;
    this.pcd[i] = REST;
    this.pwN[i]++;
    this.emit('power', { s, k, team: i });
    if (k === 'wall') {
      s.wall = 4;
      return;
    }
    s.passHold = 0;
    s.charge = 0;
    s.arm = 0;
    this.set(s, 'skate');
    if (k === 'glue') {
      s.glue = 4.5;
      return;
    }
    s.mv = { k, t: 0, n: 0, hit: new Set(), z0: s.z };
  };
  // How likely the finish is, before the goalie's own quality. People get the better of it; rivals improve with difficulty.
  G.odds = function (i, base) {
    const D = this.o.diff,
      H = this.o.humans.length;
    return clamp(
      base * (!H ? 0.85 : this.human(i) ? [1.03, 0.95, 0.88, 0.8][D] : [0.55, 0.7, 0.82, 0.92][D]),
      0.1,
      0.94,
    );
  };

  /* ---------- pieces the moves share ---------- */
  G.drive = function (s, x, z, sp, dt) {
    // skate a set line at a set speed, whatever is in the way
    const dx = x - s.x,
      dz = z - s.z;
    s.h += clamp(wrap(atan2(dz, dx) - s.h), -9 * dt, 9 * dt);
    s.spd += clamp(sp - s.spd, -24 * dt, 28 * dt);
    s.vx = cos(s.h) * s.spd;
    s.vz = sin(s.h) * s.spd;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    const c = rink(s.x, s.z, 0.5);
    s.x = c.x;
    s.z = c.z;
    s.phase += dt * 11;
    s.hus = true;
    s.bst = 0.1;
    return hypot(x - s.x, z - s.z);
  };
  G.flatten = function (s, r, p, hard) {
    // defenders who reach for him end up on the floor
    for (const q of this.sk) {
      if (
        q.team === s.team ||
        q.out ||
        q.hop > 0 ||
        q.st === 'fall' ||
        s.mv.hit.has(q) ||
        hypot(q.x - s.x, q.z - s.z) > r
      )
        continue;
      s.mv.hit.add(q);
      if (hard) {
        q.px = s.vx * 0.8;
        q.pz = s.vz * 0.8;
        this.emit('hit', { s, o: q, big: true });
      }
      if (this.rand() < p) this.fall(q, hard ? 1.6 : 1.1);
      else {
        q.burned = 0.9;
        q.wary = this.t + 4;
      }
    }
  };
  G.fire1 = function (s, p, o) {
    // a power shot: straight at a corner, and only the goalie can stop it
    const P = this.puck,
      i = s.team,
      d = this.dir(i),
      gx = d * R.GL,
      dx = gx - P.x,
      dz = o.az - P.z,
      dd = hypot(dx, dz),
      tt = dd / o.sp;
    P.y = 0.1;
    this.release(s);
    s.h = atan2(dz, dx);
    P.vx = (dx / dd) * o.sp;
    P.vz = (dz / dd) * o.sp;
    P.vy = (o.ay - 0.1) / tt + 7 * tt;
    P.passTo = null;
    P.passFrom = null;
    P.shot = {
      id: ++this.shotId,
      s,
      one: !!o.one,
      perfect: true,
      pow: 1,
      fire: false,
      pw: this.odds(i, p),
      kind: o.k,
      t0: this.t,
      counted: false,
      x0: P.x,
      z0: P.z,
      blk: new Set(),
    };
    this.set(s, 'follow');
    s.fk = 'shot';
    this.emit('shot', { s, one: !!o.one, pw: o.k, sp: o.sp });
  };
  G.loft = function (s, p, k, legs) {
    // a puck on a set path: legs are [x, y, z, seconds, height]
    const P = this.puck,
      i = s.team;
    this.release(s);
    P.passTo = null;
    P.passFrom = null;
    P.shot = {
      id: ++this.shotId,
      s,
      one: false,
      perfect: true,
      pow: 0.5,
      fire: false,
      pw: 0,
      kind: k,
      t0: this.t,
      counted: false,
      x0: P.x,
      z0: P.z,
      blk: new Set(),
    };
    P.fly = {
      k,
      s,
      i,
      legs,
      n: 0,
      t: 0,
      a: [P.x, P.y, P.z],
      win:
        this.rand() < this.odds(i, p) * (1 - 0.15 * (this.goalies[1 - i].a.ref - 0.5)) &&
        !(this.goalies[1 - i].wall > 0),
    };
    this.set(s, 'follow');
    s.fk = 'shot';
    this.emit('shot', { s, pw: k, sp: 15 });
  };
  G.tickFly = function (dt) {
    const P = this.puck,
      F = P.fly;
    if (this.phase !== 'play') {
      P.fly = null;
      return;
    }
    const L = F.legs[F.n],
      a = F.a;
    F.t += dt;
    const u = min(1, F.t / L[3]);
    const x = lerp(a[0], L[0], u),
      y = lerp(a[1], L[1], u) + 4 * L[4] * u * (1 - u),
      z = lerp(a[2], L[2], u);
    P.vx = (x - P.x) / dt;
    P.vz = (z - P.z) / dt;
    P.vy = 0;
    P.x = x;
    P.y = y;
    P.z = z;
    P.spin += dt * 14;
    P.idle = 0;
    if (u < 1) return;
    F.n++;
    F.t = 0;
    F.a = [L[0], L[1], L[2]];
    if (F.n < F.legs.length) {
      this.emit('bank', { x, z });
      return;
    }
    P.fly = null;
    const d = this.dir(F.i),
      g = this.goalies[1 - F.i],
      S = P.shot;
    if (F.pass) {
      P.shot = null;
      F.done();
      return;
    }
    if (F.win) {
      P.vx = d * 5;
      P.vz = 0;
      this.goal(F.i, y, z);
      return;
    }
    S.counted = true;
    this.shots[F.i]++;
    this.stats[F.s.p.id].s++; // kept out: into the glove, or off the bar and loose in front
    if (F.k === 'moon' && (g.wall > 0 || this.rand() < 0.6)) {
      this.stats[g.p.id].sv++;
      P.shot = null;
      P.x = g.x - d * 0.3;
      P.z = g.z;
      this.emit('save', { s: g, by: F.s, caught: true, big: true });
      this.give(g);
      g.hold = 0;
    } else {
      P.shot = null;
      P.x = d * (R.GL - 0.5);
      P.y = 1.2;
      P.vx = -d * (3 + this.rand() * 3);
      P.vz = (this.rand() - 0.5) * 7;
      P.vy = 1.5;
      P.cd = 0.15;
      P.last = F.s;
      this.emit('post', { x: P.x, z: P.z });
    }
  };

  /* ---------- the moves ---------- */
  G.tickMove = function (s, dt) {
    const m = s.mv,
      i = s.team,
      d = this.dir(i),
      P = this.puck,
      own = P.owner === s,
      go = (x, z, sp) => this.drive(s, x * d, z * d, sp, dt),
      gz = this.goalies[1 - i].z * d;
    m.t += dt;
    s.immune = 0.25;
    s.ghost = 0.25;
    s.burned = 0;
    if (m.k !== 'wreck' && m.k !== 'cut' && !own) {
      s.mv = null;
      return;
    }
    const stand = (k, ch) => {
      s.st = 'windup';
      s.charge = ch;
      s.spd = max(0, s.spd - 14 * dt);
      s.vx = cos(s.h) * s.spd;
      s.vz = sin(s.h) * s.spd;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      const c = rink(s.x, s.z, 0.5);
      s.x = c.x;
      s.z = c.z;
      s.h += clamp(wrap(atan2(k[1] * d - s.z, k[0] * d - s.x) - s.h), -9 * dt, 9 * dt);
    };
    if (m.k === 'run') {
      // out of our end, up the left boards, across the front, far side
      const W = [
          [-9, -9],
          [8, -9.4],
          [13, -7.4],
          [16.2, -1],
        ],
        w = W[m.n];
      this.flatten(s, 1.5, 0.55);
      if (go(w[0], w[1], m.n > 1 ? 9.4 : 11) < 1.5) m.n++;
      this.carry(s, dt);
      if (m.n >= W.length || m.t > 5.5) {
        s.mv = null;
        this.fire1(s, 0.84, {
          k: 'run',
          az: d * R.GW * (0.55 + this.rand() * 0.25),
          ay: 0.3 + this.rand() * 0.7,
          sp: 24,
        });
      }
    } else if (m.k === 'bank') {
      // from behind the line: over the net, off the goalie's back and in
      stand([19, 0], min(0.6, m.t * 1.6));
      this.carry(s, dt);
      if (m.t > 0.4) {
        s.mv = null;
        const g = this.goalies[1 - i];
        this.loft(s, 0.84, 'bank', [
          [g.x + d * 0.25, 1.0, g.z, 0.5, 1.6],
          [d * (R.GL + 0.3), 0.25, clamp(g.z * 0.7, -0.9, 0.9), 0.2, 0.05],
        ]);
        this.puck.fly.g = g;
      }
    } else if (m.k === 'moon') {
      // a big slow lob from the wrong side of halfway
      stand([R.GL, 0], min(1, m.t * 1.7));
      this.carry(s, dt);
      if (m.t > 0.55) {
        s.mv = null;
        const az = (this.rand() - 0.5) * 1.7;
        this.loft(s, 0.84, 'moon', [[d * (R.GL + 0.15), 0.4, az, 1.5 + hypot(R.GL - s.x * d, s.z) * 0.032, 6.8]]);
      }
    } else if (m.k === 'missile') {
      stand([R.GL, 0], min(1, m.t * 2));
      this.carry(s, dt);
      if (m.t > 0.45) {
        s.mv = null;
        this.fire1(s, 0.82, {
          k: 'missile',
          az: (this.rand() < 0.5 ? -1 : 1) * R.GW * (0.35 + this.rand() * 0.45),
          ay: 0.4 + this.rand() * 0.75,
          sp: 38,
        });
      }
    } else if (m.k === 'dangle') {
      // left, right, goalie on his backside, tuck it
      const W = [
          [14.6, -2.3],
          [16, 2.2],
          [17.4, -1.3],
        ],
        w = W[min(m.n, 2)];
      this.flatten(s, 1.6, 0.5);
      const far = go(w[0], w[1], 8.6);
      if (far < 0.9 && m.n < 3) {
        m.n++;
        m.u = 0;
        if (m.n === 2) {
          const g = this.goalies[1 - i];
          g.down = 2.4;
          g.long = true;
          g.st = 'down';
          g.t = 0;
          this.emit('gdown', { s: g });
        }
      }
      m.u = (m.u || 0) + dt;
      s.dk = { k: 'cut', side: (m.n % 2 ? 1 : -1) * d, dur: 0.34, want: s.h, burned: new Set() };
      s.st = 'deke';
      s.t = min(0.33, m.u);
      this.carry(s, dt);
      if (m.n >= 3 || m.t > 2.4) {
        s.mv = null;
        this.fire1(s, 0.92, { k: 'dangle', az: -sign(gz || 1) * d * R.GW * 0.5, ay: 0.25, sp: 15 });
      }
    } else if (m.k === 'donkey') {
      // backs all the way to the front of the net with the puck in front of him, brays, and kicks it out behind
      const g = this.goalies[1 - i],
        KICK = 0.62;
      if (!m.side) m.side = sign(s.z * d || 1);
      const dx = 17 * d - s.x,
        dz = m.side * 0.7 * d - s.z,
        l = hypot(dx, dz) || 0.01;
      const want = !m.n && l > 2.2 ? atan2(-dz, -dx) : atan2(s.z, s.x - d * R.GL);
      s.h += clamp(wrap(want - s.h), -8 * dt, 8 * dt);
      if (!m.n) {
        s.spd = 4;
        s.vx = (dx / l) * 6.2;
        s.vz = (dz / l) * 6.2;
        s.x += s.vx * dt;
        s.z += s.vz * dt;
        s.phase -= dt * 10;
        this.flatten(s, 1.5, 0.3);
        this.carry(s, dt);
        if (l < 0.3 || m.t > 1.7) {
          m.n = 1;
          this.set(s, 'mule');
          this.emit('bray', { s });
        }
        return;
      }
      s.spd = s.vx = s.vz = 0;
      const f = lerp(0.8, 0.05, clamp((s.t - 0.32) / 0.28, 0, 1)); // drags it back between his skates
      P.x = s.x + cos(s.h) * f;
      P.z = s.z + sin(s.h) * f;
      P.y = 0.05;
      P.vx = P.vz = P.vy = 0;
      if (s.t < KICK) return;
      const h = s.h;
      s.mv = null;
      this.fire1(s, 0.84, {
        k: 'donkey',
        az: (g.z > 0 ? -1 : 1) * R.GW * (0.35 + this.rand() * 0.4),
        ay: 0.25 + this.rand() * 0.6,
        sp: 17,
      });
      this.set(s, 'mule');
      s.t = KICK;
      s.h = h; // still facing the wrong way
    } else if (m.k === 'thread') {
      // through everybody to whoever can get to the slot, who hits it first time
      const side = -sign(s.z * d || 1),
        sx = 15.4,
        sz = side * 1.6;
      if (!m.to) {
        m.to = this.avail(i)
          .filter((q) => q !== s && q.st !== 'fall' && !q.mv)
          .sort((a, b) => hypot(a.x - sx * d, a.z - sz * d) - hypot(b.x - sx * d, b.z - sz * d))[0];
        if (m.to) m.to.mv = { k: 'cut', t: 0, n: 0, x: sx, z: sz, hit: new Set(), by: s };
      }
      stand([sx, sz], min(0.5, m.t));
      this.carry(s, dt);
      const q = m.to;
      if (!q || q.out || m.t > 2) {
        if (q) q.mv = null;
        s.mv = null;
        this.fire1(s, 0.6, { k: 'thread', az: (this.rand() - 0.5) * 1.6, ay: 0.5, sp: 26 });
        return;
      }
      if (m.t > 0.4 && (hypot(q.x - sx * d, q.z - sz * d) < 1.7 || m.t > 1.5)) {
        s.mv = null;
        this.release(s);
        P.shot = null;
        P.fly = {
          k: 'thread',
          s,
          i,
          legs: [[q.x + cos(q.h) * 0.7, 0.06, q.z + sin(q.h) * 0.7, 0.24, 0]],
          n: 0,
          t: 0,
          a: [P.x, P.y, P.z],
          pass: true,
          done: () => {
            q.mv = null;
            if (q.st === 'fall' || q.out) return;
            P.owner = q;
            P.prev = s;
            P.last = q;
            if (this.human(i)) this.ctrl[i] = q;
            this.fire1(q, 0.86, {
              k: 'thread',
              one: true,
              az: (this.goalies[1 - i].z > 0 ? -1 : 1) * R.GW * (0.4 + this.rand() * 0.4),
              ay: 0.3 + this.rand() * 0.7,
              sp: 27,
            });
          },
        };
        this.set(s, 'follow');
        s.fk = 'pass';
        this.emit('pass', { s, to: q });
      }
    } else if (m.k === 'cut') {
      if (go(m.x, m.z, 11) < 0.6) {
        s.spd = min(s.spd, 1);
        m.n = 1;
      }
      if (m.t > 2.6 || (!P.fly && (!m.by.mv || P.owner !== m.by))) s.mv = null;
    } else if (m.k === 'wreck') {
      // through the lot of them, then off with the puck
      const T = P.owner && P.owner.team !== i && !P.owner.goalie ? P.owner : P,
        l = 0.12;
      s.st = 'check';
      s.t = 0.1;
      s.done = true;
      this.drive(s, T.x + (T.vx || 0) * l, T.z + (T.vz || 0) * l, 12, dt);
      this.flatten(s, 1.35, 1, true);
      const near = !P.owner && P.y < 0.9 && hypot(P.x - s.x, P.z - s.z) < 1.6;
      if (near) {
        this.set(s, 'skate');
        s.mv = null;
        this.stats[s.p.id].k++;
        P.cd = 0;
        this.give(s);
      } else if (m.t > 1.9 || (P.owner && P.owner.goalie)) {
        this.set(s, 'skate');
        s.mv = null;
      }
    } else s.mv = null;
  };
  G.aiPower = function (i, s, chance) {
    // rivals pick their moment, a few times a game at most
    if (
      this.o.practice ||
      this.human(i) ||
      this.pwN[i] >= (this.o.humans.length ? [1, 2, 3, 4][this.o.diff] : 3) ||
      this.rand() > chance
    )
      return false;
    const q = this.power(i, s);
    if (!q || (s && !s.goalie && q.s !== s)) return false;
    this.usePower(i, q);
    return true;
  };
  root.SIM.USES = USES;
  root.SIM.inSpot = inSpot;
})(typeof window !== 'undefined' ? window : globalThis);
