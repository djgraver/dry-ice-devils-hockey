// One match on screen: runs the sim, feeds it input, draws it, and handles everything around the play
// (camera, sound, calls, replays, coach tips). Also the attract mode and the team line-up shots.
(function (root) {
  'use strict';
  const { sin, cos, abs, min, max, hypot, PI, exp, floor, random, sign } = Math,
    R = SIM.R,
    lerp = SIM.lerp,
    clamp = SIM.clamp;
  const $ = (id) => document.getElementById(id),
    pick = (a) => a[floor(random() * a.length)],
    last = (s) => DATA.surname(s.p.name);

  function capSk(s, sim) {
    const P = sim.puck,
      own = P.owner === s;
    let st = s.st,
      cv = 0,
      t = s.t;
    let cs = -1;
    if ((sim.phase === 'goal' || (sim.phase === 'end' && sim.goalInfo)) && st !== 'fall') {
      const g = sim.goalInfo;
      if (g && g.team === s.team) {
        st = 'cele';
        cv = g.star === s ? g.style : !s.cl ? 'chase' : ['row', 'disco', 'guitar'].includes(g.style) ? g.style : 'hug';
        cs = g.hit ? sim.pt - g.hit : -1;
      } else if (sim.pt > 0.35) st = 'sad';
      t = sim.pt;
    }
    return {
      p: s.p,
      team: s.team,
      x: s.x,
      z: s.z,
      h: s.h,
      spd: s.spd,
      phase: s.phase,
      st,
      t,
      ch: s.charge,
      hand: s.p.hand,
      own,
      px: P.x,
      pz: P.z,
      dk: s.dk && s.st === 'deke' ? { k: s.dk.k, side: s.dk.side, dur: s.dk.dur } : null,
      fk: s.fk,
      rise: s.rise > 0,
      tap: max(0, s.tap),
      ft: s.fallT,
      fv: s.fv,
      fd: 1,
      burn: s.burned > 0,
      hus: s.hus,
      brake: s.brake > 0,
      out: s.out,
      fire: sim.fire[s.team] > 0 || (!!s.mv && s.mv.k !== 'cut') || s.glue > 0,
      cv,
      cs,
      ears:
        s.st === 'mule' ||
        (!!s.mv && s.mv.k === 'donkey') ||
        (st === 'cele' && sim.goalInfo.pw === 'donkey' && sim.goalInfo.star === s),
    };
  }
  function capGo(g, sim) {
    const k = cos(g.h) >= 0 ? 1 : -1;
    let st = g.st,
      t = g.t;
    if (sim.phase === 'goal') {
      st = sim.goalInfo && sim.goalInfo.team === g.team ? 'cele' : g.st === 'save' && sim.pt < 0.6 ? 'save' : 'sad';
      t = sim.pt;
    }
    if (sim.phase === 'end' && sim.score[0] !== sim.score[1]) {
      st = (sim.score[0] > sim.score[1] ? 0 : 1) === g.team ? 'cele' : 'sad';
      t = sim.pt;
    }
    return {
      p: g.p,
      team: g.team,
      x: g.x,
      z: g.z,
      h: g.h,
      spd: 0,
      st,
      t,
      phase: g.phase,
      sdir: g.sdir,
      loc: g.st === 'save' ? g.sdz * k : k,
      sv: g.sv,
      sy: g.sy,
      down: g.down,
      long: g.long,
      fire: g.wall > 0,
      px: 0,
      pz: 0,
    };
  }
  // Changes: the one coming off climbs over the boards, the one coming on hops down from the bench.
  function capOn(s, sim) {
    const o = capSk(s, sim);
    if (s.hop > 0) {
      const u = 1 - s.hop / 0.45;
      o.z = lerp(-R.W - 1.3, s.z, u);
      o.y = 1.35 * sin(PI * (0.27 + 0.73 * u));
    }
    return o;
  }
  function capOff(q) {
    const u = min(1, q.t / 0.5);
    return {
      p: q.p,
      team: q.team,
      x: q.x,
      z: lerp(q.z, -R.W - 1.4, u),
      y: 1.35 * sin(PI * 0.73 * u),
      h: -PI / 2,
      spd: 2,
      phase: q.t * 6,
      st: 'skate',
      t: q.t,
      ch: 0,
      hand: q.p.hand,
      own: false,
      px: q.x,
      pz: q.z,
      dk: null,
      out: false,
      fire: false,
      cv: 0,
    };
  }
  // Whoever is in the box: walks round for a second, then sits and thinks about it.
  function capBox(q, sim) {
    const s = q.s,
      d = sim.dir(s.team),
      a = q.age || 0,
      x = d * -0.9;
    return {
      ...capSk(s, sim),
      out: false,
      x: lerp(x - d * 2.4, x, min(1, a / 0.8)),
      z: -R.W - 1.5,
      y: a < 0.8 ? 0 : 0.02,
      h: a < 0.8 ? (d > 0 ? 0 : PI) : PI / 2,
      spd: a < 0.8 ? 3 : 0,
      phase: a * 7,
      st: a < 0.8 ? 'skate' : 'sit',
      t: a,
      own: false,
      px: sim.puck.x,
      pz: sim.puck.z,
      fire: false,
      burn: false,
      brake: false,
    };
  }
  function capture(sim) {
    const P = sim.puck;
    return {
      sk: sim.sk
        .map((s) => capOn(s, sim))
        .concat(
          sim.off.map(capOff),
          sim.pen.filter(Boolean).map((q) => capBox(q, sim)),
        ),
      go: sim.goalies.map((g) => capGo(g, sim)),
      puck: { x: P.x, y: P.y, z: P.z, spin: P.spin, owned: !!P.owner },
    };
  }

  let tapAt = -1e9;
  $('stage').addEventListener('pointerdown', () => {
    tapAt = performance.now();
  });

  class Match {
    // o: {stage, teams:[a,b], venue, opts (sim options), attract, coach, two, onEnd, onBreak, title}
    constructor(o) {
      this.o = o;
      this.stage = o.stage;
      this.teams = o.teams;
      this.sim = new SIM.Sim({ ...o.opts, teams: o.teams });
      this.acc = 0;
      this.rec = [];
      this.rt = 0;
      this.state = o.attract ? 'play' : 'intro';
      this.st = 0;
      this.slow = 0;
      this.freeze = 0;
      this.crowd = 0.15;
      this.done = false;
      this.calls = 0;
      this.paused = false;
      this.zoom = 0;
      this.hl = [];
      this.pop = [0, 0]; // how far out the ring under each controlled player still is after a switch
      this.settings = o.settings || {};
      this.stage.clear();
      this.stage.setBenches(o.teams);
      if (this.stage.vkey !== o.venue || this.vhome !== o.teams[0].id)
        this.stage.setVenue(o.venue, o.home || o.teams[0]);
      this.cut = true;
      this.hudKey = {};
      if (o.coach) {
        this.coach = new Coach(this);
        this.state = 'play';
      }
      if (!o.attract) this.hudInit();
    }
    get human() {
      return this.sim.human(0);
    }
    hudInit() {
      const T = this.teams;
      $('hud').hidden = false;
      [0, 1].forEach((i) => {
        $('ab' + i).textContent = T[i].ab;
        $('lg' + i).src = ART.logoURL(T[i]);
        $('sc' + i).textContent = '0';
        $('tm' + i).style.setProperty('--c', T[i].col[0]);
        $('tm' + i).style.setProperty('--d', ART.readable(T[i].col[0], T[i].col[1], T[i].col[2]));
      });
      $('call').textContent = '';
      $('big').className = '';
      $('pen').textContent = '';
      this.radar = $('radar').getContext('2d');
      $('board').hidden = !!this.o.coach;
      $('coach').hidden = !this.o.coach;
      $('radar').hidden = !!this.o.coach;
      $('heatwrap').hidden = false;
      $('repl').hidden = true;
    }
    set(id, k, v) {
      const q = id + k;
      if (this.hudKey[q] === v) return;
      this.hudKey[q] = v;
      const e = $(id);
      if (k === 'text') e.textContent = v;
      else if (k === 'w') e.style.width = v;
      else if (k === 'hidden') e.hidden = v;
      else if (k === 'cls') e.className = v;
      else e.style.setProperty(k, v);
    }

    frame(dt) {
      const S = this.sim,
        st = this.stage;
      if (this.paused) {
        this.draw(0);
        return;
      }
      this.st += dt;
      if (this.freeze > 0) {
        this.freeze -= dt;
        this.draw(dt * 0.05);
        return;
      }
      let k = 1;
      if (this.slow > 0) {
        this.slow -= dt;
        k = 0.35;
      }
      if (this.state === 'intro') {
        if (this.st > 3.4 || (this.st > 0.5 && this.anyBtn())) {
          this.state = 'play';
          this.cut = true;
          this.st = 0;
        } else {
          this.draw(dt);
          return;
        }
      }
      if (this.state === 'replay') {
        this.replay(dt);
        return;
      }
      this.acc += dt * k;
      let n = 0;
      while (this.acc >= SIM.DT && n++ < 5) {
        this.acc -= SIM.DT;
        this.inputs();
        if (this.coach) this.coach.tick();
        S.tick(this.inp);
        this.events();
        if (++this.rt % 2 === 0) {
          this.rec.push(capture(S));
          if (this.rec.length > 330) {
            this.rec.shift();
            if (this.goalAt != null) this.goalAt--;
          }
        }
        if (this.state !== 'play') break;
      }
      if (n >= 5) this.acc = 0;
      if (S.phase === 'goal' && this.state === 'play') {
        const wait = this.o.attract ? 2.4 : 4.1;
        if (S.pt > wait || (S.pt > 1.5 && !this.o.attract && this.anyBtn())) {
          if (!this.o.attract && !this.coach && this.settings.replays !== false) this.startReplay();
          else {
            S.afterGoal();
            this.cut = true;
          }
        }
      }
      if (S.phase === 'break' && !this.resting) {
        if (this.o.attract) S.nextPeriod();
        else if (S.pt > 1.6) {
          this.resting = true;
          if (this.o.onBreak)
            this.o.onBreak(this, () => {
              this.resting = false;
              S.nextPeriod();
              this.cut = true;
            });
          else {
            this.resting = false;
            S.nextPeriod();
          }
        } else S.pt += dt;
      }
      if (
        S.phase === 'end' &&
        !this.done &&
        (S.pt > (this.o.attract ? 1 : 5.6) || (S.pt > 2 && !this.o.attract && this.anyBtn()))
      ) {
        this.done = true;
        if (this.o.onEnd) this.o.onEnd(this);
      }
      this.draw(dt * k);
    }
    anyBtn() {
      const i = INPUT.read(0, false, true),
        d = i.pass || i.shoot || i.deke || i.heat,
        e = (d && !this.bd) || tapAt > performance.now() - 120;
      this.bd = d;
      return e;
    } // a tap on the picture counts too
    inputs() {
      const S = this.sim;
      this.inp = [null, null];
      for (const i of S.o.humans) {
        const r = INPUT.read(i, this.o.two),
          w = this.stage.stick(r.sx, r.sy);
        this.inp[i] = { x: w[0], z: w[1], pass: r.pass, shoot: r.shoot, deke: r.deke, heat: r.heat };
      }
    }
    // Two looks at it: the build-up from the side, slowing down for the finish, then the finish again from behind the net.
    startReplay() {
      const n = this.rec.length,
        gi = this.goalAt ?? n - 80;
      this.state = 'replay';
      this.rg = gi;
      this.rp = max(0, gi - (this.back || 62));
      this.re = min(n - 1, gi + 14);
      this.leg = 0;
      this.cut = true;
      this.st = 0;
      this.bd = true;
      this.bigT = this.callT = 0;
      $('big').className = '';
      this.set('call', 'cls', '');
      this.stage.fx.a = [];
      this.stage.aura.concat(this.stage.ring, this.stage.draw2).forEach((r) => (r.visible = false));
      this.stage.zones(null);
      this.set('repl', 'hidden', false);
      this.set('tag', 'hidden', true);
    }
    endReplay() {
      this.state = 'play';
      this.set('repl', 'hidden', true);
      this.sim.afterGoal();
      this.cut = true;
      this.rec = [];
      this.goalAt = null;
      this.stage.fx.a = [];
    }
    replay(dt) {
      const near = this.rp > this.rg - 14;
      this.rp += dt * 30 * (this.leg ? 0.42 : near ? 0.38 : this.rspd || 0.85);
      if (this.st > 0.7 && this.anyBtn()) {
        this.endReplay();
        return;
      }
      if (this.rp >= this.re) {
        if (this.leg || this.sim.over || !this.sim.human(this.sim.goalInfo ? this.sim.goalInfo.team : 0)) {
          this.endReplay();
          return;
        }
        this.leg = 1;
        this.rp = max(0, this.rg - 22);
        this.re = min(this.rec.length - 1, this.rg + 9);
        this.cut = true;
      }
      const i = floor(this.rp),
        a = this.rec[i],
        b = this.rec[min(i + 1, this.rec.length - 1)],
        u = this.rp - i;
      if (!a) {
        this.endReplay();
        return;
      }
      const mix = (p, q) => {
        const o = { ...p };
        if (abs(p.x - q.x) < 1.5) {
          o.x = lerp(p.x, q.x, u);
          o.z = lerp(p.z, q.z, u);
          o.h = p.h + SIM.wrap(q.h - p.h) * u;
          o.phase = lerp(p.phase, q.phase, u);
          if (p.px != null) {
            o.px = lerp(p.px, q.px, u);
            o.pz = lerp(p.pz, q.pz, u);
          }
          if (q.st === p.st) o.t = lerp(p.t, q.t, u);
        }
        return o;
      };
      const f = {
        sk: a.sk.map((s, k) => (b.sk[k] && b.sk[k].p === s.p ? mix(s, b.sk[k]) : s)),
        go: a.go.map((s, k) => mix(s, b.go[k])),
        puck: {
          ...a.puck,
          x: lerp(a.puck.x, b.puck.x, u),
          y: lerp(a.puck.y, b.puck.y, u),
          z: lerp(a.puck.z, b.puck.z, u),
        },
      };
      const g = this.sim.goalInfo,
        d = g && g.team ? -1 : 1,
        P = f.puck,
        tall = this.stage.tall,
        sd = this.rcam ? 1 : -1;
      if (!a.puck.owned && hypot(b.puck.x - a.puck.x, b.puck.z - a.puck.z) > 0.3 && abs(P.x) < R.GL + 0.4)
        this.stage.fx.burst(2, () => ({
          x: P.x,
          y: P.y + 0.05,
          z: P.z,
          vy: 0.2,
          g: 0,
          l: 0.35,
          s: 0.13,
          c: [1, 0.95, 0.8],
          c2: [1, 0.5, 0.1],
        }));
      const gx = d * R.GL,
        near2 = clamp((abs(P.x - gx) - 2) / 14, 0, 1),
        sz = sd * (P.z * sd > 5 ? -1 : 1);
      this.stage.camera(
        dt,
        P,
        this.leg
          ? {
              mode: 'x',
              eye: [gx + d * 3.1, 3.7, sz * 2.3],
              at: [lerp(gx - d * 2, P.x, 0.45), 0.55, P.z * 0.55],
              fov: tall ? 66 : 44,
              k: 8,
              cut: this.cut,
            }
          : {
              mode: 'x',
              eye: [
                clamp(lerp(P.x, gx, 0.3) - d * 3.4, -23.5, 23.5),
                lerp(2.5, 4.4, near2),
                clamp(P.z + sz * lerp(6.2, 8.6, near2), -11.6, 11.6),
              ],
              at: [lerp(P.x, gx, lerp(0.42, 0.22, near2)), 0.8, P.z * 0.85],
              fov: tall ? 64 : 44,
              k: 6,
              cut: this.cut,
            },
      );
      this.cut = false;
      this.stage.draw(f, this.teams, dt * (near || this.leg ? 0.4 : 0.85));
    }

    /* ---------- drawing and camera ---------- */
    draw(dt) {
      const S = this.sim,
        st = this.stage,
        f = capture(S),
        P = S.puck,
        me = S.ctrl[0];
      let foc = { x: P.x, z: P.z };
      if (P.owner && !P.owner.goalie) {
        foc = { x: P.x + P.owner.vx * 0.28, z: P.z + P.owner.vz * 0.15 };
      }
      if (me && !this.o.attract && !this.o.two) {
        const w = P.owner === me ? 0 : 0.22;
        foc.x = lerp(foc.x, me.x, w);
        foc.z = lerp(foc.z, me.z, w * 1.2);
      }
      const mode = this.o.two
        ? 'dolly'
        : this.settings.cam === 'auto' || !this.settings.cam
          ? st.tall
            ? 'end'
            : 'dolly'
          : this.settings.cam;
      if (this.o.attract) {
        const a = (st.uT = (st.uT || 0) + dt * 0.06);
        st.camera(dt, foc, {
          mode: 'x',
          eye: [foc.x * 0.8 + sin(a) * 13, 7.5, cos(a) * 10 + 9],
          at: [foc.x, 0.4, foc.z * 0.7],
          fov: st.tall ? 60 : 44,
          k: 1.6,
          cut: this.cut,
        });
      } else if (this.state === 'intro') {
        const u = min(1, this.st / 3.4),
          i = this.st < 1.7 ? 0 : 1,
          uu = (this.st % 1.7) / 1.7,
          d = i ? 1 : -1;
        if (this.introI !== i) {
          this.introI = i;
          this.cut = true;
          this.big(this.teams[i].name, this.teams[i].tag, 'intro', i);
        }
        st.camera(dt, foc, {
          mode: 'x',
          eye: [
            d * (1.2 - uu * 0.5) + d * -0.0 - d * 6.3 * (i ? 1 : 1) * 0 + d * -2.6,
            1.7 + uu * 0.25,
            7.5 - uu * 1.6,
          ],
          at: [d * 3.2, 1.05, -1],
          fov: st.tall ? 66 : 48,
          cut: this.cut,
        });
      } else if (
        (S.phase === 'goal' || S.phase === 'end') &&
        S.goalInfo &&
        S.goalInfo.star &&
        S.pt > (S.goalInfo.end ? 0.8 : 0.45)
      ) {
        const g = S.goalInfo,
          c = g.star,
          a =
            (g.style === 'glass'
              ? Math.atan2(-g.side * 0.62, S.dir(g.team) * 0.78)
              : g.style === 'pump' || g.style === 'ride'
                ? c.h + g.side * 0.45
                : g.face) +
            (S.pt - 2) * 0.16,
          r = (g.style === 'row' || g.style === 'bow' ? 6.6 : 5.2) + (st.tall ? 0 : 0.8) + (g.end ? 1.2 : 0),
          at =
            g.style === 'bow'
              ? [c.x + cos(c.h) * 1.3, c.z + sin(c.h) * 1.3]
              : g.style === 'row'
                ? [c.x - cos(c.h) * 1.2, c.z - sin(c.h) * 1.2]
                : [c.x, c.z];
        st.camera(dt, foc, {
          mode: 'x',
          eye: [clamp(c.x + cos(a) * r, -23, 23), 2.3, clamp(c.z + sin(a) * r, -11.3, 13.5)],
          at: [at[0], 1.15, at[1]],
          fov: st.tall ? 58 : 42,
          k: 4.5,
        });
      } else if (S.phase === 'end') {
        const a = S.pt * 0.4 + 1;
        st.camera(dt, foc, {
          mode: 'x',
          eye: [cos(a) * 11, 5, sin(a) * 9 + 3],
          at: [0, 1, 0],
          fov: st.tall ? 62 : 44,
          k: 2.4,
        });
      } else st.camera(dt, foc, { mode, cut: this.cut });
      this.cut = false;
      [0, 1].forEach((i) => {
        const c = S.ctrl[i],
          r = st.ring[i],
          on = S.human(i) && c && S.phase !== 'goal' && this.state === 'play' && S.phase !== 'end';
        r.visible = !!on;
        if (on) {
          this.pop[i] = max(0, this.pop[i] - dt * 3.2); // a new man: the ring lands on him from outside
          const p = 1 + 0.05 * sin(this.st * 8) + 1.5 * this.pop[i] * this.pop[i];
          r.position.set(c.x, 0.04, c.z);
          r.rotation.y = -c.h;
          r.scale.set(0.95 * p, 1, 0.95 * p);
        }
      });
      // face-off: a ring closes on the dot and gets there as the puck does. Green means now.
      const left = S.dropAt - S.pt,
        fo = S.phase === 'faceoff' && this.human && !this.coach && !this.o.attract && left < SIM.LEAD,
        now = fo && left < 0.07;
      st.draw2.forEach((r, i) => {
        r.visible = fo;
        if (!fo) return;
        const k = 2 + (i ? 0 : 3.4 * max(0, left / SIM.LEAD));
        r.position.set(S.dot[0], 0.045, S.dot[1]);
        r.scale.set(k, 1, k);
        r.material.uniforms.uTint.value.set(now ? '#4dff5e' : i ? '#ffd9a8' : '#ff8a1f');
      });
      this.now = now;
      // your bench lights up when the player you control is running on empty
      const gate = st.gate,
        tired =
          me &&
          this.human &&
          !this.o.two &&
          !this.o.attract &&
          !this.coach &&
          S.phase === 'play' &&
          this.state === 'play' &&
          P.owner !== me &&
          me.r.legs < 34;
      gate.visible = !!tired;
      if (tired) {
        const g = S.gate(0),
          p = 1 + 0.16 * sin(this.st * 7);
        gate.position.set(g[0], 0.04, g[1] + 0.5);
        gate.scale.set(1.25 * p, 1, 1.25 * p);
        gate.rotation.y += dt * 2;
      }
      // power moves: the purple patch shows where yours goes off, and a purple ring follows anyone in the middle of one
      const own = P.owner,
        who = this.o.two && own && !own.goalie ? own : me,
        pm = who && DATA.MOVES[who.p.pow],
        zon =
          pm &&
          pm.spots &&
          this.human &&
          !this.o.attract &&
          S.phase === 'play' &&
          this.state === 'play' &&
          who.r.pw > 0 &&
          S.pcd[who.team] <= 0 &&
          !who.mv &&
          !(who.glue > 0) &&
          (pm.need === 'puck' ? own === who : !this.o.two && own && own.team === 1 && !own.goalie);
      this.pq = this.human && !this.o.attract && this.state === 'play' ? S.power(0, me) : null;
      const lit = who && (who === me ? this.pq : S.power(who.team, who));
      st.zones(
        zon ? pm.spots : null,
        who ? S.dir(who.team) : 1,
        lit && lit.s === who ? 0.75 + 0.25 * sin(this.st * 12) : 0.55,
        this.st * 0.5,
      );
      const hot = S.sk
        .filter((s) => !s.out && ((s.mv && s.mv.k !== 'cut') || s.glue > 0))
        .concat(S.goalies.filter((g) => g.wall > 0));
      st.aura.forEach((r, i) => {
        const s = hot[i];
        r.visible = !!s;
        if (s) {
          const p = 1.35 + 0.15 * sin(this.st * 16);
          r.position.set(s.x, 0.05, s.z);
          r.scale.set(p, 1, p);
          r.rotation.y += dt * 9;
        }
      });
      if (!this.paused && S.phase === 'play') {
        for (const s of hot)
          st.fx.burst(2, () => ({
            x: s.x + (random() - 0.5) * 0.7,
            y: 0.1 + random() * 1.6,
            z: s.z + (random() - 0.5) * 0.7,
            vx: -(s.vx || 0) * 0.2,
            vy: 1 + random(),
            vz: -(s.vz || 0) * 0.2,
            g: -1,
            l: 0.4,
            s: 0.12,
            c: [0.86, 0.7, 1],
            c2: [0.35, 0.1, 0.8],
          }));
        if (P.fly || (P.shot && P.shot.pw != null))
          st.fx.burst(4, () => ({
            x: P.x + (random() - 0.5) * 0.2,
            y: P.y + 0.05 + random() * 0.1,
            z: P.z + (random() - 0.5) * 0.2,
            vx: 0,
            vy: random() * 0.4,
            vz: 0,
            g: 0,
            l: 0.45,
            s: 0.2,
            c: [1, 0.92, 1],
            c2: [0.45, 0.15, 1],
          }));
      }
      // white marker: who the pass is going to, or, while you carry it, who it would go to
      let m = P.owner || !this.human || this.o.attract || !P.passTo || P.passTo.team !== 0 ? null : P.passTo,
        sc = 1;
      if (!m && me && P.owner === me && S.phase === 'play' && this.state === 'play' && !this.o.two && !this.o.attract) {
        if ((this.ptk = (this.ptk || 0) + 1) % 7 === 1 || !this.ptm || this.ptm.out) {
          const i = S.inp && S.inp[0];
          this.ptm = S.passTarget(me, i ? i.x : 0, i ? i.z : 0);
        }
        m = this.ptm;
        sc = 0.72;
      } else this.ptm = null;
      st.dash.visible = !!m;
      if (m) {
        st.dash.position.set(m.x, 0.045, m.z);
        st.dash.rotation.y += dt * 3;
        st.dash.scale.set(sc, 1, sc);
      }
      const c = S.ctrl[0];
      let aim = false;
      if (c && c.st === 'windup' && !c.mv && this.human && !this.o.two) {
        const i = S.inp[0];
        if (i && abs(i.z) > 0.28) {
          aim = true;
          const d = S.dir(0);
          st.aim.position.set(
            d * (R.GL + 0.02),
            clamp(0.14 + c.charge * 0.85, 0.1, 1.2),
            sign(i.z) * R.GW * (0.6 + 0.3 * min(1, abs(i.z))),
          );
          st.aim.scale.setScalar(0.34 + 0.04 * sin(this.st * 14));
        }
      }
      st.aim.visible = aim;
      if (P.shot && !this.paused && (P.shot.fire || P.shot.perfect))
        st.fx.burst(2, () => ({
          x: P.x,
          y: P.y + 0.08,
          z: P.z,
          vx: random() - 0.5,
          vy: random() * 0.8,
          vz: random() - 0.5,
          g: -1,
          l: 0.28,
          s: 0.16,
          c: P.shot.fire ? [1, 0.85, 0.3] : [0.8, 0.95, 1],
          c2: P.shot.fire ? [0.9, 0.2, 0.05] : [0.3, 0.6, 1],
        }));
      if (!this.paused)
        for (const s of S.sk) {
          if (s.out) continue;
          if (S.fire[s.team] > 0 && random() < 0.3)
            st.fx.add({
              x: s.x - cos(s.h) * 0.3,
              y: 0.15,
              z: s.z - sin(s.h) * 0.3,
              vy: 1.4,
              g: -1,
              l: 0.4,
              s: 0.15,
              c: [1, 0.7, 0.2],
              c2: [0.7, 0.1, 0.05],
            });
          if (s.brake > 0 && random() < 0.5)
            st.fx.add({
              x: s.x + cos(s.h) * 0.4,
              y: 0.06,
              z: s.z + sin(s.h) * 0.4,
              vx: cos(s.h) * 1.5,
              vz: sin(s.h) * 1.5,
              vy: 0.5,
              g: 0,
              l: 0.3,
              s: 0.06,
              grow: 1.2,
              c: [0.75, 0.75, 0.72],
            });
          else if (s.bst > 0)
            st.fx.add({
              x: s.x - cos(s.h) * 0.5,
              y: 0.1 + random() * 0.5,
              z: s.z - sin(s.h) * 0.5,
              vx: -cos(s.h) * 3,
              vz: -sin(s.h) * 3,
              vy: 0.3,
              g: 0,
              l: 0.28,
              s: 0.09,
              grow: 0.6,
              c: [1, 0.95, 0.7],
              c2: [0.75, 0.75, 0.72],
            });
          else if (s.hus && s.spd > 6 && random() < 0.12)
            st.fx.add({ x: s.x, y: 0.06, z: s.z, vy: 0.4, g: 0, l: 0.25, s: 0.045, grow: 1, c: [0.7, 0.7, 0.68] });
        }
      this.crowd +=
        ((S.phase === 'goal' ? 1 : 0.16 + 0.25 * max(0, (abs(P.x) - 9) / 12)) - this.crowd) * min(1, dt * 1.6);
      st.excite(0.03 + 0.5 * max(0, this.crowd - 0.2));
      st.cheer(S.phase === 'goal' && S.goalInfo ? S.goalInfo.team : -1, dt);
      if (!this.o.attract) {
        const me2 = c ? c.spd / 8 : 0;
        AUDIO.bed(
          this.paused ? 0 : (this.stage.vkey === 'arena' ? 0.13 : 0.06) + 0.12 * max(0, this.crowd - 0.15),
          this.paused || S.phase !== 'play' ? 0 : me2,
        );
        this.hud(dt);
      }
      st.draw(f, this.teams, this.paused ? 0 : dt, { play: S.phase === 'play' });
    }

    /* ---------- heads-up display ---------- */
    hud(dt) {
      const S = this.sim,
        t = max(0, S.clock),
        ot = S.period > S.o.periods;
      this.set(
        'clock',
        'text',
        this.coach ? '' : t < 10 && !ot ? t.toFixed(1) : floor(t / 60) + ':' + String(floor(t % 60)).padStart(2, '0'),
      );
      this.set('clock', 'cls', t < 10 && !ot ? 'hot' : '');
      this.set('per', 'text', ot ? 'OT' : DATA.nth(S.period) + ' period');
      [0, 1].forEach((i) => {
        this.set('sc' + i, 'text', String(S.score[i]));
        this.set('ht' + i, 'w', (S.fire[i] > 0 ? (S.fire[i] / 9) * 100 : S.heat[i]).toFixed(0) + '%');
        this.set('ht' + i, 'cls', S.fire[i] > 0 ? 'fire' : S.heat[i] >= 100 ? 'full' : '');
      });
      const pn =
        S.pen[0] && S.pen[1]
          ? 'Two on two, ' + Math.ceil(min(S.pen[0].t, S.pen[1].t))
          : [0, 1]
              .filter((i) => S.pen[i])
              .map((i) => this.teams[1 - i].ab + ' power play ' + Math.ceil(S.pen[i].t))
              .join('  ');
      this.set('pen', 'text', pn);
      this.set('pen', 'hidden', !pn);
      const c = S.ctrl[0],
        show = this.human && c && this.state === 'play' && ['play', 'faceoff'].includes(S.phase);
      this.set('tag', 'hidden', !show);
      if (show) {
        const q = this.stage.project(c.x, 2.55, c.z),
          W = $('stage').clientWidth,
          H = $('stage').clientHeight;
        const tg = $('tag');
        const x = clamp(q.x * W, 44, W - 44),
          y = clamp(q.y * H, 64, H - 30);
        tg.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
        this.set('tagn', 'text', c.p.num + ' ' + DATA.surname(c.p.name));
        this.set('legs', 'w', c.r.legs.toFixed(0) + '%');
        this.set('legs', 'cls', c.r.legs < 25 ? 'low' : '');
        const w = c.st === 'windup' && !c.mv;
        {
          const n = DATA.MOVES[c.p.pow] ? c.r.pw : 0,
            q = this.pq;
          this.set('pips', '--n', n);
          this.set('pips', 'cls', S.pcd[0] > 0 ? 'off' : '');
          this.set('tagp', 'hidden', !q);
          if (q) this.set('tagp', 'text', DATA.MOVES[q.k].name);
        }
        this.set('meter', 'hidden', !w);
        if (w) this.set('mfill', 'w', min(100, (c.charge / 1.5) * 100).toFixed(0) + '%');
      }
      const own = S.puck.owner,
        mine = own && own.team === 0 && !own.goalie,
        off = c && S.inOffence(c, -1);
      const coming = !own && S.puck.passFrom && S.puck.passFrom.team === 0;
      const L = mine
        ? [off ? 'Shoot' : 'Dump', 'Pass', 'Deke']
        : own && own.goalie && own.team === 0
          ? ['', 'Pass', 'Pick']
          : coming
            ? ['One-T', 'Switch', 'Pick']
            : [S.threat(0) ? 'Block' : '', 'Switch', 'Pick'];
      if (S.phase === 'faceoff' && !this.coach) L.splice(0, 3, 'Draw', 'Draw', 'Draw');
      ['shoot', 'pass', 'deke'].forEach((k, i) => this.set('l-' + k, 'text', L[i]));
      this.set(
        'b-shoot',
        'cls',
        'tb shoot' + (L[0] ? '' : ' rest') + (this.now ? ' now' : '') + (INPUT.touch.shoot ? ' dn' : ''),
      );
      document.body.dataset.puck = mine ? '1' : '0';
      const hr = this.human && S.heat[0] >= 100 && S.fire[0] <= 0;
      const pq = this.pq;
      this.set('l-heat', 'text', pq ? DATA.MOVES[pq.k].btn : hr ? 'Fire' : 'Burst');
      this.set(
        'b-heat',
        'cls',
        'tb heat' +
          (pq ? ' pow' : hr ? ' rdy' : '') +
          (!pq && !hr && c && c.cdBst > 0 ? ' cd' : '') +
          (!pq && !hr && c && c.r.legs < 10 ? ' low' : '') +
          (INPUT.touch.heat ? ' dn' : ''),
      );
      if ((this.rk = (this.rk || 0) + 1) % 2 === 0 && !this.coach) this.drawRadar();
      if (this.callT > 0) {
        this.callT -= dt;
        if (this.callT <= 0) this.set('call', 'cls', '');
      }
      if (this.bigT > 0) {
        this.bigT -= dt;
        if (this.bigT <= 0) $('big').className = '';
      }
    }
    drawRadar() {
      const g = this.radar,
        W = 96,
        H = 50,
        S = this.sim,
        up = this.stage.tall && this.stage.fw && abs(this.stage.fw[0]) > 0.7;
      const c = $('radar');
      if (c.width !== (up ? H : W)) {
        c.width = up ? H : W;
        c.height = up ? W : H;
      }
      const X = (x, z) => (up ? ((z + R.W) / (2 * R.W)) * H : ((x + R.L) / (2 * R.L)) * W),
        Y = (x, z) => (up ? (1 - (x + R.L) / (2 * R.L)) * W : ((z + R.W) / (2 * R.W)) * H);
      const w = up ? H : W,
        h = up ? W : H;
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(12,14,20,.62)';
      g.beginPath();
      const r = 12;
      g.moveTo(r, 0);
      g.arcTo(w, 0, w, h, r);
      g.arcTo(w, h, 0, h, r);
      g.arcTo(0, h, 0, 0, r);
      g.arcTo(0, 0, w, 0, r);
      g.fill();
      g.fillStyle = 'rgba(215,38,61,.8)';
      up ? g.fillRect(0, h / 2, w, 1) : g.fillRect(w / 2, 0, 1, h);
      g.fillStyle = '#ffe04a';
      {
        const q = S.gate(0);
        up ? g.fillRect(0, Y(q[0] - 1.5, 0) - 6, 2, 6) : g.fillRect(X(q[0] - 1.5, 0), 0, 6, 2);
      }
      g.fillStyle = '#fff';
      for (const q of [-1, 1])
        up ? g.fillRect(w / 2 - 4, Y(q * R.GL, 0), 8, 1) : g.fillRect(X(q * R.GL, 0), h / 2 - 4, 1, 8);
      for (const s of S.sk) {
        if (s.out) continue;
        g.fillStyle = s === S.ctrl[0] ? '#ffe04a' : s.team ? '#ff5a4a' : '#6fd0ff';
        const z = s === S.ctrl[0] ? 5 : 4;
        g.fillRect(X(s.x, s.z) - z / 2, Y(s.x, s.z) - z / 2, z, z);
      }
      g.fillStyle = '#ff9a3a';
      g.fillRect(X(S.puck.x, S.puck.z) - 1.5, Y(S.puck.x, S.puck.z) - 1.5, 3, 3);
    }
    call(t, k) {
      if (this.o.attract) return;
      $('call').textContent = t;
      $('call').className = 'on ' + (k || '');
      this.hudKey.callcls = 'on';
      this.callT = 1.5;
    }
    big(t, s, k, team) {
      if (this.o.attract) return;
      const b = $('big');
      $('bigt').textContent = t;
      $('bigs').textContent = s || '';
      const T = this.teams[team ?? 0];
      $('bigl').src = ART.logoURL(T);
      b.style.setProperty('--c', T.col[0]);
      b.style.setProperty('--d', ART.readable(T.col[0], T.col[1], T.col[2]));
      b.className = '';
      void b.offsetWidth;
      b.className = 'on ' + (k || '');
      this.bigT = k === 'intro' ? 1.65 : k === 'pow' ? 1.25 : k === 'goal' ? 1.9 : 2.4;
    }

    /* ---------- reacting to the sim ---------- */
    events() {
      const S = this.sim,
        F = this.stage.fx,
        L = DATA.LINES,
        A = this.o.attract ? { play() {} } : AUDIO,
        pl = (k, v) => A.play(k, v),
        us = (i) => S.human(i);
      for (const e of S.ev) {
        if (this.coach) this.coach.on(e);
        if (this.o.onEvent) this.o.onEvent(e, this);
        switch (e.type) {
          case 'pass':
          case 'outlet':
            pl('pass');
            break;
          case 'recv':
            pl('recv');
            break;
          case 'tap':
            if (!this.o.attract) pl('tap');
            break;
          case 'steady':
            if (!this.o.attract) pl('steady');
            break;
          case 'drop':
            pl('drop');
            break;
          case 'bounce':
            pl('bounce');
            break;
          case 'poke':
            pl('poke');
            break;
          case 'switch':
            this.pop[e.s.team] = 1;
            if (e.by) pl('switch');
            break;
          case 'bray':
            pl('bray');
            if (us(e.s.team)) this.call('Hee-haw!', 'good');
            break;
          case 'shuffle':
            if (abs(S.puck.x - e.s.x) < 14) pl('shuffle');
            break;
          case 'shot':
            if (e.one || e.sp > 23) {
              pl('slap');
              this.stage.shake = max(this.stage.shake, 0.14);
            } else pl('shot', (e.sp - 14) / 14);
            if (us(e.s.team)) {
              if (e.one) this.call(pick(L.oneT), 'good');
              else if (e.perfect) {
                this.call(pick(L.perfect), 'good');
                pl('perfect');
              } else if (e.over) this.call('Overcooked it', 'bad');
            }
            F.burst(5, () => ({
              x: S.puck.x,
              y: 0.1,
              z: S.puck.z,
              vx: (random() - 0.5) * 3,
              vy: random() * 2,
              vz: (random() - 0.5) * 3,
              l: 0.25,
              s: 0.06,
              c: [1, 1, 0.9],
            }));
            break;
          case 'dump':
            pl('shot', 0.6);
            if (us(e.s.team)) this.call(pick(L.dump));
            break;
          case 'boards':
            pl('boards', e.v);
            if (e.v > 9) {
              this.stage.shake = max(this.stage.shake, 0.1);
              F.burst(4, () => ({
                x: e.x,
                y: 0.4 + random() * 0.5,
                z: e.z,
                vx: -sign(e.x) * random() * 2 * (abs(e.x) > 20),
                vy: 1 + random(),
                vz: -sign(e.z) * random() * 2 * (abs(e.z) > 9),
                l: 0.4,
                s: 0.06,
                c: [0.95, 0.93, 0.85],
              }));
            }
            break;
          case 'post':
            pl('post');
            pl('ooh');
            this.call(pick(L.post), 'bad');
            this.stage.shake = 0.25;
            F.burst(14, () => ({
              x: e.x,
              y: 0.7,
              z: e.z,
              vx: (random() - 0.5) * 6,
              vy: random() * 4,
              vz: (random() - 0.5) * 6,
              l: 0.4,
              s: 0.06,
              c: [1, 0.95, 0.5],
              c2: [1, 0.4, 0.1],
            }));
            break;
          case 'save':
            pl(e.caught ? 'glove' : 'pad');
            if (e.big) {
              pl('ooh');
              this.call(pick(e.caught ? L.glove : L.save), us(e.s.team) ? 'good' : 'bad');
              this.stage.shake = 0.12;
            }
            F.burst(6, () => ({
              x: S.puck.x,
              y: S.puck.y,
              z: S.puck.z,
              vx: S.dir(e.s.team) * random() * 3,
              vy: random() * 2,
              vz: (random() - 0.5) * 4,
              l: 0.3,
              s: 0.07,
              c: [1, 1, 1],
            }));
            break;
          case 'steal':
            pl('steal');
            if (us(e.s.team)) this.call(pick(L.steal), 'good');
            break;
          case 'kneel':
            pl('stop');
            break;
          case 'block':
            pl('pad');
            if (e.knee) {
              this.slow = max(this.slow, 0.22);
              this.stage.shake = max(this.stage.shake, 0.18);
              F.burst(10, () => ({
                x: S.puck.x,
                y: 0.2 + random() * 0.4,
                z: S.puck.z,
                vx: (random() - 0.5) * 5,
                vy: random() * 3,
                vz: (random() - 0.5) * 5,
                l: 0.35,
                s: 0.08,
                c: [1, 1, 0.9],
              }));
            }
            if (us(e.s.team)) this.call(pick(L.block), 'good');
            break;
          case 'wide':
            if (random() < 0.4) this.call(pick(L.wide));
            break;
          case 'tip':
            this.call('Tipped!');
            break;
          case 'deke':
            pl('deke');
            break;
          case 'burn':
            pl('burn');
            this.slow = max(this.slow, 0.22);
            if (us(e.s.team)) this.call(pick(L.deke), 'good');
            break;
          case 'fumble':
            if (us(e.s.team)) this.call('Too fancy', 'bad');
            break;
          case 'hit':
            pl('hit');
            this.stage.shake = e.big ? 0.5 : 0.3;
            this.freeze = 0.07;
            if (e.big) this.slow = 0.3;
            if (us(e.s.team)) this.call(pick(L.hit), 'good');
            F.burst(e.big ? 22 : 12, () => ({
              x: e.o.x,
              y: 1.1,
              z: e.o.z,
              vx: (random() - 0.5) * 7,
              vy: random() * 4,
              vz: (random() - 0.5) * 7,
              l: 0.5,
              s: 0.09,
              c: [1, 1, 0.8],
              c2: [1, 0.5, 0.2],
            }));
            break;
          case 'bump':
            pl('boards', 6);
            break;
          case 'whistle':
            pl('whistle');
            if (e.why === 'freeze') this.call('Frozen by the goalie');
            break;
          case 'penalty':
            this.big('Penalty', e.s.p.num + ' ' + e.s.p.name + ', ' + e.why.toLowerCase(), 'pen', e.s.team);
            break;
          case 'penend':
            this.call(this.teams[e.team].ab + ' back to full strength');
            break;
          case 'fowin':
            if (e.early >= 0 && us(e.early)) this.call('Jumped the draw', 'bad');
            else if (us(e.team) && e.clean) this.call('Clean draw!', 'good');
            else if (!us(e.team)) this.call('Beaten to the draw', 'bad');
            break;
          case 'heatready':
            if (us(e.team)) {
              this.call('Fire ready!', 'good');
              pl('ok');
            }
            break;
          case 'fire':
            pl('fire');
            this.big('On fire', this.teams[e.team].name, 'fire', e.team);
            this.stage.shake = 0.2;
            break;
          case 'power': {
            const mv = DATA.MOVES[e.k];
            pl('power');
            this.big(mv.name, e.s.p.num + ' ' + e.s.p.name, 'pow', e.team);
            this.slow = max(this.slow, 0.4);
            this.stage.shake = max(this.stage.shake, 0.16);
            F.burst(26, () => ({
              x: e.s.x,
              y: 0.3 + random() * 1.4,
              z: e.s.z,
              vx: (random() - 0.5) * 8,
              vy: random() * 4,
              vz: (random() - 0.5) * 8,
              l: 0.55,
              s: 0.13,
              c: [0.95, 0.85, 1],
              c2: [0.4, 0.1, 0.9],
            }));
            break;
          }
          case 'bank':
            pl('pad');
            this.stage.shake = 0.15;
            break;
          case 'gdown':
            pl('ooh');
            pl('boards', 6);
            this.slow = max(this.slow, 0.4);
            break;
          case 'slip':
            pl('stop');
            if (us(e.s.team) && e.s === S.ctrl[e.s.team] && this.callT <= 0.3)
              this.call(pick(L.slip[e.why] || L.slip.edge), 'bad');
            F.burst(6, () => ({
              x: e.s.x,
              y: 0.1,
              z: e.s.z,
              vx: e.s.vx * 0.4 + (random() - 0.5) * 2,
              vy: 0.6 + random(),
              vz: e.s.vz * 0.4 + (random() - 0.5) * 2,
              l: 0.35,
              s: 0.08,
              grow: 1,
              c: [0.9, 0.88, 0.8],
            }));
            break;
          case 'fall':
            if (abs(S.puck.x - e.s.x) < 14) pl('boards', 5);
            break;
          case 'line':
            if (us(e.team)) this.call('Fresh legs on');
            break;
          case 'burst':
            pl(us(e.s.team) && e.s === S.ctrl[e.s.team] ? 'burst' : 'stop');
            F.burst(us(e.s.team) ? 8 : 4, () => ({
              x: e.s.x - cos(e.s.h) * 0.4,
              y: 0.08,
              z: e.s.z - sin(e.s.h) * 0.4,
              vx: -cos(e.s.h) * 3 + (random() - 0.5) * 2,
              vy: 0.5 + random(),
              vz: -sin(e.s.h) * 3 + (random() - 0.5) * 2,
              l: 0.35,
              s: 0.07,
              grow: 1,
              c: [0.9, 0.88, 0.8],
            }));
            break;
          case 'change':
            if (us(e.s.team) && this.callT <= 0.3) this.call(last(e.s) + ' is changing');
            break;
          case 'sub':
            pl('door');
            if (us(e.team) && (this.callT <= 0.3 || /changing$/.test($('call').textContent)))
              this.call(last(e.on) + ' on for ' + last(e.off));
            break;
          case 'ten':
            pl('tick');
            this.call('Ten seconds!');
            break;
          case 'horn':
            pl('buzz');
            break;
          case 'ot':
            this.big('Overtime', 'Next goal wins. A skater drops off every 40 seconds.', 'ot', 0);
            break;
          case 'otdrop':
            pl('whistle');
            this.call(e.n + ' on ' + e.n + '!');
            break;
          case 'goal':
            this.onGoal(e);
            break;
          case 'end':
            pl('buzz');
            if (!this.o.attract) {
              const w = S.score[0] === S.score[1] ? -1 : S.score[0] > S.score[1] ? 0 : 1;
              if (w >= 0) {
                if (!us(1) || this.o.two) pl(w === 0 || this.o.two ? 'cheer' : 'boo');
                this.big(this.teams[w].name + ' win', S.score[w] + ' to ' + S.score[1 - w], 'goal', w);
                this.confetti(this.teams[w], 90, 0, 0);
              }
              S.pt = 0;
            }
            break;
        }
      }
      S.ev.length = 0;
    }
    confetti(t, n, x, z) {
      this.stage.fx.burst(n, (i) => ({
        x: x + (random() - 0.5) * 12,
        y: 4 + random() * 4,
        z: z + (random() - 0.5) * 9,
        vx: (random() - 0.5) * 2,
        vy: random() * 2,
        vz: (random() - 0.5) * 2,
        g: 1.6,
        dr: 1.5,
        l: 2.6 + random(),
        s: 0.09,
        fl: 1,
        c: ART.hex(t.col[i % 3]).map((v) => v / 255),
      }));
    }
    onGoal(e) {
      const T = this.teams[e.team],
        S = this.sim,
        L = DATA.LINES;
      this.set('call', 'cls', '');
      this.callT = 0;
      this.goalAt = this.rec.length - 1;
      const lg = {
        run: [125, 1.15],
        moon: [92, 1.05],
        thread: [70, 0.85],
        bank: [58, 0.8],
        dangle: [80, 0.9],
        missile: [48, 0.7],
        donkey: [88, 0.85],
      }[e.pw];
      this.back = lg ? lg[0] : 62;
      this.rspd = lg ? lg[1] : 0.85; // long moves get a longer, quicker replay
      this.rcam = random() < 0.5;
      this.stage.shake = 0.45;
      const mine = S.human(e.team);
      this.hl.push(e);
      if (!this.o.attract) {
        AUDIO.play('horn');
        AUDIO.play(mine || this.o.two ? 'cheer' : 'cheer', mine || this.o.two ? 1 : 0.45);
        setTimeout(() => {
          if (!this.dead) AUDIO.play('organ');
        }, 1500);
      }
      const sc = e.s ? e.s.p.num + ' ' + e.s.p.name : 'Own goal',
        as = e.as ? ' from ' + DATA.surname(e.as.p.name) : '';
      this.big(
        e.og
          ? pick(L.og)
          : e.ot
            ? pick(L.gwg)
            : DATA.MOVES[e.pw]
              ? DATA.MOVES[e.pw].name + '!'
              : e.one
                ? pick(L.oneT)
                : pick(L.goal),
        sc + as,
        'goal',
        e.team,
      );
      if (navigator.vibrate && !this.o.attract)
        try {
          navigator.vibrate([40, 40, 90]);
        } catch (x) {}
      const d = S.dir(e.team);
      this.stage.fx.burst(40, () => ({
        x: d * R.GL,
        y: 0.8,
        z: (random() - 0.5) * 2,
        vx: -d * (2 + random() * 7),
        vy: 2 + random() * 5,
        vz: (random() - 0.5) * 7,
        l: 0.8,
        s: 0.11,
        c: [1, 0.9, 0.4],
        c2: ART.hex(T.col[0]).map((v) => v / 255),
      }));
      if (mine || this.o.two) this.confetti(T, 60, d * 14, 0);
      if (this.o.say)
        this.o.say(`${T.name} score! ${e.s ? e.s.p.name + '!' : 'Own goal.'} ${S.score[0]}, ${S.score[1]}.`);
    }
    destroy() {
      this.dead = true;
      $('hud').hidden = true;
      AUDIO.bed(0, 0);
      this.stage.clear();
    }
  }

  /* ---------- learn-to-play drills ---------- */
  const DRILLS = [
    {
      t: 'Push the stick to skate. You turn where you point, so carve early.',
      k: 'Arrow keys or WASD to skate. You turn where you point, so carve early.',
      n: 14,
      on: (c, e) => 0,
      tk: (c) => (c.me ? c.me.spd * SIM.DT : 0),
      unit: 'm',
    },
    {
      t: 'Tap Burst for a jump of speed. Hold it to keep sprinting. It burns your legs bar.',
      k: 'Tap Space for a jump of speed. Hold it to keep sprinting. It burns your legs bar.',
      n: 3,
      on: (c, e) => (e.type === 'burst' && e.s.team === 0 ? 1 : 0),
    },
    {
      t: 'Tap Pass to a teammate. Point the stick to pick who gets it. Hold for a saucer.',
      k: 'J to pass. Point to pick who gets it. Hold for a saucer.',
      n: 3,
      on: (c, e) => (e.type === 'recv' && e.s.team === 0 ? 1 : 0),
    },
    {
      t: 'Past halfway, hold Shoot and let go in the green. Aim with the stick.',
      k: 'Past halfway, hold K and let go in the green. Aim with the stick.',
      n: 2,
      on: (c, e) => (e.type === 'shot' && e.perfect && e.s.team === 0 ? 1 : 0),
    },
    {
      t: 'One-timer: pass, then hit Shoot before the puck arrives.',
      k: 'One-timer: J to pass, then K before the puck arrives.',
      n: 1,
      on: (c, e) => (e.type === 'shot' && e.one && e.s.team === 0 ? 1 : 0),
    },
    {
      t: 'Deke with a direction. Forward drags it, sideways cuts, back spins.',
      k: 'L plus a direction dekes. Forward drags it, sideways cuts, back spins.',
      n: 3,
      on: (c, e) => (e.type === 'deke' && e.s.team === 0 ? 1 : 0),
    },
    {
      t: 'Without the puck, Deke becomes Pick. Face the carrier and pinch it.',
      k: 'Without the puck, L is Pick. Face the carrier and pinch it.',
      n: 1,
      give: 1,
      on: (c, e) => (e.type === 'steal' && e.s.team === 0 ? 1 : 0),
    },
    {
      t: 'Pass becomes Switch. Tap for the closest player, tap again for the one nearer your net.',
      k: 'J is Switch. Tap for the closest player, tap again for the one nearer your net.',
      n: 3,
      give: 1,
      on: (c, e) => (e.type === 'switch' && e.by ? 1 : 0),
    },
    {
      t: 'In your own half, Shoot dumps it off the glass and out.',
      k: 'In your own half, K dumps it off the glass and out.',
      n: 1,
      back: 1,
      on: (c, e) => (e.type === 'dump' && e.s.team === 0 ? 1 : 0),
    },
    {
      t: 'Big plays fill the heat bar. When it is full, Burst turns into Fire. Tap it, then score.',
      k: 'Big plays fill the heat bar. When it is full, Space lights the fire. Use it, then score.',
      n: 1,
      heat: 1,
      on: (c, e) => (e.type === 'goal' && e.team === 0 ? 1 : 0),
    },
    {
      t: 'Every player has a power move. Skate to the purple patch and tap Burst. Three each per game.',
      k: 'Every player has a power move. Skate to the purple patch and tap Space. Three each per game.',
      n: 2,
      pow: 1,
      on: (c, e) => (e.type === 'power' && e.team === 0 ? 1 : 0),
    },
  ];
  class Coach {
    constructor(m) {
      this.m = m;
      this.i = -1;
      this.wait = 0.3;
    }
    get me() {
      return this.m.sim.ctrl[0];
    }
    next() {
      this.i++;
      this.p = 0;
      const d = DRILLS[this.i];
      if (!d) {
        $('coacht').textContent = 'That is everything. Go and win something.';
        $('coachp').style.width = '100%';
        this.over = 1.6;
        return;
      }
      $('coacht').textContent = INPUT.lastKind === 'touch' ? d.t : d.k;
      $('coachn').textContent = this.i + 1 + ' of ' + DRILLS.length;
      $('coachp').style.width = '0%';
      this.setup(d);
    }
    setup(d) {
      const S = this.m.sim,
        f = S.active(1)[0];
      if (d.give && f) {
        f.x = 6;
        f.z = 0;
        S.puck.owner = null;
        S.give(f);
      }
      if (d.back) {
        const s = S.active(0)[0];
        S.puck.owner = null;
        s.x = -12;
        S.give(s);
      }
      if (d.heat) S.heat[0] = 100;
      if (d.pow) S.heat[0] = S.fire[0] = 0;
    }
    on(e) {
      const d = DRILLS[this.i];
      if (d && d.on && !this.wait) this.bump(d, d.on(this, e));
    }
    bump(d, v) {
      if (!v) return;
      this.p += v;
      $('coachp').style.width = min(100, (this.p / d.n) * 100) + '%';
      if (this.p >= d.n - 0.001) {
        AUDIO.play('ok');
        this.m.call('Got it!', 'good');
        this.wait = d.pow ? 3.5 : 0.9;
      }
    }
    tick() {
      if (this.over) {
        this.over -= SIM.DT;
        if (this.over <= 0 && !this.m.done) {
          this.m.done = true;
          this.m.o.onEnd(this.m);
        }
        return;
      }
      if (this.wait > 0) {
        this.wait -= SIM.DT;
        if (this.wait <= 0) {
          this.wait = 0;
          this.next();
        }
        return;
      }
      const d = DRILLS[this.i],
        S = this.m.sim;
      if (d && d.pow) {
        S.pcd[0] = 0;
        S.heat[0] = 0;
        S.sk.forEach((s) => (s.r.pw = 3));
      }
      if (d && d.tk) this.bump(d, d.tk(this));
      if (
        d &&
        d.give &&
        S.phase === 'play' &&
        S.puck.owner &&
        S.puck.owner.team === 0 &&
        (this.gt = (this.gt || 0) + SIM.DT) > 1.2
      ) {
        this.gt = 0;
        this.setup(d);
      } else if (
        d &&
        !d.give &&
        S.puck.owner &&
        S.puck.owner.team === 1 &&
        !S.puck.owner.goalie &&
        (this.gt = (this.gt || 0) + SIM.DT) > 1.5
      ) {
        this.gt = 0;
        S.puck.owner = null;
        const s = S.active(0)[0];
        S.give(s);
      }
      if (d && d.heat && S.heat[0] < 100 && S.fire[0] <= 0) S.heat[0] = 100;
    }
  }

  /* ---------- line-up shot for menus ---------- */
  class Show {
    constructor(stage, venue) {
      this.stage = stage;
      this.v = venue;
      this.t = 0;
      this.x = 0;
    }
    team(t, sel) {
      this.tm = t;
      this.sel = sel;
      this.kick = 1;
    }
    frame(dt) {
      this.t += dt;
      if (!this.tm) return;
      const st = this.stage,
        T = this.tm;
      if (st.vkey !== this.v) st.setVenue(this.v, T);
      const ln = T.lines.slice(0, 3).map((i) => T.players[i]),
        g = T.players[T.goalie];
      const spots = this.sel
        ? [[0, 0]]
        : st.tall
          ? [
              [0, 0],
              [-1.25, -0.9],
              [1.25, -0.9],
            ]
          : [
              [0, 0],
              [-1.5, -0.7],
              [1.5, -0.7],
            ];
      const who = this.sel ? [this.sel] : ln;
      this.kick = max(0, this.kick - dt * 2.4);
      const mk = (p, x, z, i) => ({
        p,
        team: 0,
        x,
        z,
        h: PI / 2 + x * -0.12,
        spd: 0,
        phase: i * 1.7,
        st: 'idle',
        t: this.t + i,
        hand: p.hand,
        px: x,
        pz: z + 6,
        sdir: 1,
        loc: 1,
      });
      const sk = who.filter((p) => p.pos !== 'G').map((p, i) => mk(p, spots[i][0], spots[i][1], i)),
        go = this.sel
          ? this.sel.pos === 'G'
            ? [{ ...mk(g, 0, 0, 0), p: this.sel, st: 'set' }]
            : []
          : [{ ...mk(g, 0, -2.3, 3), st: 'set' }];
      const a = sin(this.t * 0.35) * 0.35,
        dz = this.sel ? 5.2 : st.tall ? 5.0 : 4.9;
      st.camera(
        dt,
        { x: 0, z: 0 },
        {
          mode: 'x',
          eye: [sin(a) * dz, 1.5 + this.kick * 0.5, cos(a) * dz],
          at: [0, this.sel ? 1.28 : 1.12, -0.6],
          fov: this.sel ? 40 : st.tall ? 48 : 42,
          k: 6,
          cut: this.fresh !== T.id + !!this.sel,
        },
      );
      this.fresh = T.id + !!this.sel;
      st.ring.forEach((r) => (r.visible = false));
      st.dash.visible = st.aim.visible = st.pglow.visible = false;
      st.excite(0.05);
      st.draw({ sk, go, puck: null }, [T, T], dt);
    }
    destroy() {
      this.stage.clear();
    }
  }
  root.MATCH = { Match, Show, capture, DRILLS };
})(window);
