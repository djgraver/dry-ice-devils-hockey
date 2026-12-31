// The locker room after a game. You sit at the near end and look down the room at the rest of the team: they get
// changed, drink what somebody brought, talk, and head home one by one. Two games in here: tape balls and a chug-off.
(function (root) {
  'use strict';
  const T = root.THREE,
    A = root.ART,
    D = root.DATA,
    B = root.BANTER,
    { Geo, mat, tex, U, Puppet } = root.GFX,
    { sin, cos, PI, abs, min, max, hypot, floor, random, atan2, exp } = Math;
  const lerp = (a, b, k) => a + (b - a) * k,
    clamp = (v, a, b) => max(a, min(b, v)),
    pick = (a) => a[floor(random() * a.length)],
    rnd = (a, b) => a + random() * (b - a),
    first = (p) => p.name.split(' ')[0],
    esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
    snd = (k, v) => root.AUDIO.play(k, v);
  const W = 1.95, // half the room's width
    FAR = -5.3,
    NEAR = 5.2,
    H = 3,
    SEAT = 1.42,
    SC = 1.24; // how much bigger than their own units people are drawn, as on the rink
  const TEES = ['#3b5a8c', '#7a2f35', '#4c6b4a', '#c9c3b2', '#5b4a78', '#2f6f73', '#b5702c', '#6b6e76', '#8d8a3a'];
  const GEAR = ['helmet', 'gloves', 'jersey', 'skates', 'pads', 'pants', 'shoes'];

  /* ---------- shapes ---------- */
  const store = {},
    geo = (k, f) => (store[k] = store[k] || f());
  const plain = mat({ rim: 0.12 }),
    shiny = mat({ rim: 0.2, shine: 0.5 });
  const limb = (k, a, b, c) =>
    geo(k, () =>
      new Geo()
        .loft(
          [
            [0, a, a],
            [0.5, b, b],
            [1, c, c],
          ],
          6,
          '#ffffff',
        )
        .build(),
    );
  const canGeo = (c) =>
    geo('can' + c, () =>
      new Geo()
        .loft(
          [
            [-0.1, 0.045, 0.045, 0, 0, '#c9d2d6'],
            [-0.085, 0.058, 0.058, 0, 0, '#c9d2d6'],
            [-0.05, 0.058, 0.058, 0, 0, c],
            [0.05, 0.058, 0.058, 0, 0, c],
            [0.085, 0.058, 0.058, 0, 0, '#e8eef0'],
            [0.1, 0.045, 0.045, 0, 0, '#e8eef0'],
          ],
          8,
          c,
        )
        .box(0, 0.101, 0.02, 0.03, 0.004, 0.03, '#17181c')
        .box(0, 0.103, -0.01, 0.018, 0.006, 0.035, '#9aa4a8')
        .build(),
    );
  const ballGeo = () =>
    geo('ball', () =>
      new Geo()
        .loft(
          [
            [-0.08, 0.02, 0.02, 0, 0, '#8f9096'],
            [-0.05, 0.065, 0.06, 0, 0, '#d9d7cf'],
            [0, 0.085, 0.08, 0.005, 0, '#f4f2ea'],
            [0.05, 0.062, 0.068, 0, 0.005, '#c4c3bd'],
            [0.08, 0.02, 0.02, 0, 0, '#f4f2ea'],
          ],
          6,
          '#ffffff',
        )
        .build(),
    );
  // An open crate of ice with the cans standing in it
  const eskyGeo = (c) =>
    geo('esky' + c, () => {
      const g = new Geo();
      g.box(0, 0.16, 0, 0.56, 0.32, 0.36, '#d8dde0', '#eef6fa');
      g.box(0, 0.2, 0, 0.58, 0.08, 0.38, c);
      for (let i = 0; i < 6; i++)
        g.at(-0.18 + (i % 3) * 0.18, 0.36, i < 3 ? -0.08 : 0.09).box(0, 0, 0, 0.09, 0.1, 0.09, c, '#e8eef0');
      g.at();
      for (const x of [-0.31, 0.31]) g.box(x, 0.24, 0, 0.03, 0.05, 0.2, '#22242b');
      return g.build();
    });
  const cloth = (w, h, paint) => {
    const c = A.cv(w, h);
    paint(c.getContext('2d'), w, h);
    return c;
  };
  const fill = (g, x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };

  /* ---------- one teammate: the rink model, sat down, with kit that comes off ---------- */
  class Mate extends Puppet {
    constructor(p, t, i) {
      super({ ...p, pos: 'W' }, t);
      this.own = [];
      const M = (o) => {
          const m = mat(o);
          this.own.push(m);
          return m;
        },
        X = (c) => {
          const q = tex(c);
          this.own.push(q);
          return q;
        };
      const tee = TEES[(D.hash(p.id) + i) % TEES.length],
        shorts = ['#2b2d36', '#4a4f5c', '#5d553f', '#27384f'][D.hash(p.name) % 4],
        skin = A.SKIN[p.skin],
        kids = this.head.children;
      this.stick.visible = false;
      this.hel = [kids[1], p.face >= 2 ? kids[2] : null].filter(Boolean);
      this.skinM = M({ tint: skin, rim: 0.15 });
      this.teeM = M({
        map: X(
          cloth(64, 32, (g) => {
            fill(g, 0, 0, 64, 32, tee);
            fill(g, 0, 0, 64, 3, A.shade(tee, 0.2));
            fill(g, 0, 28, 64, 4, A.shade(tee, -0.25));
            fill(g, 43, 9, 10, 6, A.shade(tee, A.lum(tee) > 0.5 ? -0.45 : 0.5));
          }),
        ),
        rim: 0.18,
      });
      this.armM = M({
        map: X(
          cloth(8, 16, (g) => {
            fill(g, 0, 0, 8, 16, skin);
            fill(g, 0, 7, 8, 9, tee);
          }),
        ),
        rim: 0.18,
      });
      this.legM = M({
        map: X(
          cloth(8, 16, (g) => {
            fill(g, 0, 0, 8, 16, skin);
            fill(g, 0, 4, 8, 12, shorts);
          }),
        ),
        rim: 0.15,
      });
      this.pantM = M({ tint: t.col[3], rim: 0.2 });
      this.hipM = M({ tint: shorts, rim: 0.15 });
      this.sockM = M({ tint: ['#e8e4d8', '#22242b'][i % 2], rim: 0.15 });
      this.shoeC = ['#e8e4d8', '#2a2b33', '#a33a2a', '#2f5d8c'][D.hash(p.id + 's') % 4];
      this.can = new T.Mesh(canGeo(t.can), shiny);
      this.can.visible = false;
      this.can.frustumCulled = false;
      this.g.add(this.can);
      this.ct = 0;
      this.bag = new T.Mesh(
        geo('bag' + t.col[0] + t.col[2], () =>
          new Geo()
            .box(0, -0.3, 0, 0.8, 0.34, 0.32, t.col[0] === '#17181c' ? '#30323c' : t.col[0])
            .box(0, -0.3, 0, 0.12, 0.35, 0.33, t.col[2])
            .box(0, -0.08, 0, 0.3, 0.12, 0.03, '#17181c')
            .build(),
        ),
        plain,
      );
      this.bag.visible = false;
      this.g.add(this.bag);
    }
    skaterPose(d) {
      return d.pose;
    }
    update(d, dt, snap) {
      super.update(d, dt, snap);
      const h = this.hand[1].position;
      this.ct = snap ? d.tilt || 0 : lerp(this.ct, d.tilt || 0, 1 - exp(-10 * dt));
      this.can.position.set(h.x + 0.05, h.y + 0.05, h.z - 0.02);
      this.can.rotation.z = this.ct;
      this.bag.position.set(h.x, h.y, h.z);
    }
    // Takes one thing off and hands back copies of it to leave lying about.
    strip(k) {
      const copy = (ms) => ms.map((m) => new T.Mesh(m.geometry, m.material));
      let out = [];
      if (k === 'helmet') {
        out = [copy(this.hel)];
        this.hel.forEach((m) => (m.visible = false));
      } else if (k === 'gloves') {
        out = [copy([this.hand[0]]), copy([this.hand[1]])];
        const g = geo('fist', () => new Geo().box(0.01, -0.02, 0, 0.1, 0.12, 0.09, '#ffffff').build());
        this.hand.forEach((m) => {
          m.geometry = g;
          m.material = this.skinM;
        });
      } else if (k === 'jersey') {
        const m = new T.Mesh(
          geo('heap', () =>
            new Geo()
              .box(0, 0.05, 0, 0.42, 0.1, 0.34, '#ffffff')
              .box(0.05, 0.12, 0.02, 0.28, 0.07, 0.22, '#dddddd')
              .build(),
          ),
          this.ua[0].material,
        );
        out = [[m]];
        const b = this.torso.children[0];
        b.material = this.teeM;
        b.scale.set(0.92, 1, 0.84);
        this.ua.forEach((q) => {
          q.geometry = limb('bareua', 0.092, 0.075, 0.058);
          q.material = this.armM;
        });
        this.fa.forEach((q) => {
          q.geometry = limb('barefa', 0.06, 0.056, 0.042);
          q.material = this.skinM;
        });
      } else if (k === 'skates') {
        out = this.sk.map((q) => copy([q]));
        const g = geo('foot', () =>
          new Geo()
            .box(0.05, 0.09, 0, 0.25, 0.09, 0.095, '#ffffff')
            .box(-0.03, 0.17, 0, 0.1, 0.12, 0.09, '#ffffff')
            .build(),
        );
        this.sk.forEach((q) => {
          q.geometry = g;
          q.material = this.sockM;
        });
      } else if (k === 'pads') {
        out = this.sh.map((q) => copy([q]));
        this.sh.forEach((q) => {
          q.geometry = limb('baresh', 0.075, 0.08, 0.05);
          q.material = this.skinM;
        });
      } else if (k === 'pants') {
        const m = new T.Mesh(geo('heap'), this.pantM);
        m.scale.set(0.9, 0.9, 0.9);
        out = [[m]];
        this.hips.geometry = geo('barehips', () =>
          new Geo()
            .loft(
              [
                [-0.22, 0.12, 0.17],
                [-0.08, 0.15, 0.19],
                [0.06, 0.14, 0.175],
              ],
              8,
              '#ffffff',
            )
            .build(),
        );
        this.hips.material = this.hipM;
        this.th.forEach((q) => {
          q.geometry = limb('bareth', 0.115, 0.105, 0.078);
          q.material = this.legM;
        });
      } else if (k === 'shoes') {
        const c = this.shoeC,
          g = geo('shoe' + c, () =>
            new Geo()
              .box(0.05, 0.09, 0, 0.29, 0.1, 0.115, c)
              .box(0.05, 0.03, 0, 0.31, 0.04, 0.125, '#f4f1e6')
              .box(-0.03, 0.17, 0, 0.12, 0.08, 0.105, c)
              .build(),
          );
        this.sk.forEach((q) => {
          q.geometry = g;
          q.material = plain;
        });
      }
      return out;
    }
    dispose() {
      super.dispose();
      this.own.forEach((o) => o.dispose());
    }
  }

  /* ---------- poses. Hands are (forward, up, sideways) from between the feet ---------- */
  const L = (o, x, y, z) => {
      o.grip = 1;
      o.bx = o.tx = x;
      o.by = y - 1;
      o.ty = y;
      o.bz = o.tz = z;
    },
    R = (o, x, y, z) => {
      o.free = 1;
      o.hx = x;
      o.hy = y;
      o.hz = z;
    };
  function sitting(m, t) {
    const o = { crouch: 1, pitch: 0.1 + 0.02 * sin(t * 1.7 + m.i), lx: 0.44, rx: 0.4, lz: -0.21, rz: 0.21, rate: 9 };
    L(o, 0.3, 0.8, -0.2);
    if (m.can > 0) R(o, 0.36, 0.95, 0.2);
    else R(o, 0.3, 0.8, 0.2);
    if (m.i % 3 === 1) {
      o.pitch += 0.3;
      L(o, 0.38, 0.84, -0.1);
      if (!(m.can > 0)) R(o, 0.38, 0.84, 0.1);
    } // elbows on knees
    if (m.i % 3 === 2) {
      o.lx = 0.62;
      o.pitch -= 0.14;
    } // legs out, leaning back
    o.hyaw = clamp(m.lookY, -1.1, 1.1);
    return o;
  }
  function standing(m, t) {
    const o = { crouch: 0.08, pitch: 0.05, lx: 0, rx: 0, lz: -0.16, rz: 0.16, rate: 12, hyaw: 0 };
    L(o, 0.12, 0.82, -0.32);
    if (m.can > 0) R(o, 0.34, 1.12, 0.26);
    else R(o, 0.12, 0.82, 0.32);
    if (m.v > 0.1) {
      const s = sin(m.ph),
        c = cos(m.ph);
      o.rate = 20;
      o.lx = 0.3 * s;
      o.rx = -0.3 * s;
      o.ly = 0.12 * max(0, c);
      o.ry = 0.12 * max(0, -c);
      L(o, 0.12 - 0.22 * s, 0.86, -0.3);
      if (!(m.can > 0)) R(o, 0.12 + (m.hasBag ? 0.03 : 0.22) * s, m.hasBag ? 0.78 : 0.86, 0.33);
    }
    if (m.carry) {
      L(o, 0.4, 0.98, -0.27);
      R(o, 0.4, 0.98, 0.27);
      o.pitch = -0.04;
    }
    return o;
  }
  // Things people do. f(pose, progress 0 to 1, seconds, mate)
  const ACTS = {
    drink: {
      d: 2.1,
      f: (o, k, t, m) => {
        const u = clamp(min(k / 0.22, (1 - k) / 0.18), 0, 1);
        o.rate = 14;
        o.pitch = lerp(o.pitch, 0, u);
        o.hp = -0.42 * u;
        o.hyaw *= 1 - u;
        R(o, lerp(0.36, 0.27, u), lerp(0.95, 1.33, u), lerp(0.2, 0.05, u));
        m.tilt = 2.0 * u;
      },
    },
    helmet: {
      d: 1.9,
      f: (o, k) => {
        const u = min(1, k / 0.35),
          v = clamp((k - 0.45) / 0.4, 0, 1);
        L(o, lerp(0.02, 0.4, v), lerp(1.5, 0.95, v) + 0.1 * sin(u * PI), -0.17);
        R(o, lerp(0.02, 0.4, v), lerp(1.5, 0.95, v) + 0.1 * sin(u * PI), 0.17);
        o.hp = 0.25 * (1 - v);
      },
    },
    gloves: {
      d: 1.5,
      f: (o, k) => {
        const s = 0.09 * abs(sin(k * PI * 2));
        L(o, 0.38, 1.0, -0.06 - s);
        R(o, 0.42, 1.02, 0.06 + s);
        o.hp = 0.25;
      },
    },
    jersey: {
      d: 2.5,
      f: (o, k) => {
        const u = sin(min(1, k / 0.55) * PI * 0.5),
          v = clamp((k - 0.6) / 0.3, 0, 1);
        L(o, lerp(0.12, 0.35, v), lerp(lerp(0.8, 1.72, u), 0.9, v), -0.2);
        R(o, lerp(0.12, 0.35, v), lerp(lerp(0.8, 1.72, u), 0.9, v), 0.2);
        o.hp = 0.45 * u * (1 - v);
        o.pitch = 0.2 * u;
        o.roll = 0.12 * sin(k * 22) * (1 - v);
      },
    },
    low: {
      d: 2.6,
      f: (o, k) => {
        const u = clamp(min(k / 0.2, (1 - k) / 0.2), 0, 1),
          w = sin(k * 26) * 0.05,
          l = k < 0.5;
        o.pitch = lerp(o.pitch, 0.85, u);
        o.hp = 0.1;
        o.hyaw = 0;
        o[l ? 'ly' : 'ry'] = 0.14 * u;
        L(o, lerp(0.3, 0.5, u), lerp(0.8, 0.42 + w, u), l ? -0.2 : 0.1);
        R(o, lerp(0.3, 0.5, u), lerp(0.8, 0.42 - w, u), l ? -0.1 : 0.2);
      },
    },
    pants: {
      d: 2.4,
      f: (o, k) => {
        const u = clamp(min(k / 0.2, (1 - k) / 0.2), 0, 1),
          b = clamp((k - 0.3) / 0.4, 0, 1);
        o.crouch = lerp(1, 0.25, u);
        o.lx = lerp(o.lx, 0.1, u);
        o.rx = lerp(o.rx, 0.06, u);
        o.pitch = 0.3 + 0.5 * sin(b * PI);
        L(o, 0.2, lerp(0.9, 0.55, sin(b * PI)), -0.22);
        R(o, 0.2, lerp(0.9, 0.55, sin(b * PI)), 0.22);
        o.hyaw = 0;
      },
    },
    talk: {
      d: 2,
      f: (o, k, t, m) => {
        const w = sin(t * 7 + m.i);
        o.hp = 0.08 * sin(t * 9);
        if (m.quiet) return;
        o.pitch *= 0.5;
        L(o, 0.4 + 0.05 * w, 1.02 + 0.1 * w, -0.26);
      },
    },
    laugh: {
      d: 1.6,
      f: (o, k, t) => {
        o.pitch = 0.12 + 0.16 * abs(sin(t * 8));
        o.hp = -0.25;
        L(o, 0.25, 0.86 + 0.07 * abs(sin(t * 16)), -0.12);
      },
    },
    nod: { d: 0.8, f: (o, k) => (o.hp = 0.3 * sin(k * PI * 2)) },
    wave: {
      d: 1.7,
      f: (o, k, t, m) => {
        const u = clamp(min(k / 0.15, (1 - k) / 0.15), 0, 1),
          w = 0.14 * sin(t * 13);
        o.rate = 20;
        const b = o.by + 1;
        L(o, lerp(0.12, 0.12, u), lerp(b, m.sit ? 1.6 : 2.02, u), lerp(-0.3, -0.38 + w, u));
      },
    },
    catch: {
      d: 0.8,
      f: (o, k) => {
        const u = sin(k * PI);
        o.rate = 20;
        R(o, lerp(0.36, 0.45, u), lerp(0.95, 1.25, u), 0.16);
      },
    },
    toss: {
      d: 0.7,
      f: (o, k) => {
        const u = sin(k * PI);
        o.rate = 22;
        R(o, 0.3 + 0.3 * u, 0.98 + 0.35 * u, 0.24);
      },
    },
    wind: {
      d: 0.75,
      f: (o, k) => {
        const u = min(1, k / 0.45);
        o.rate = 18;
        o.pitch = -0.08;
        o.twist = 0.6 * u;
        o.hyaw = 0;
        R(o, lerp(0.3, -0.3, u), lerp(0.9, m_y(o, 1.5), u), 0.42);
        L(o, 0.45, m_y(o, 1.15), -0.2);
      },
    },
    throw: {
      d: 0.35,
      f: (o) => {
        o.rate = 34;
        o.pitch = 0.4;
        o.twist = -0.45;
        o.hyaw = 0;
        R(o, 0.62, m_y(o, 1.2), 0.05);
        L(o, 0.1, m_y(o, 0.95), -0.35);
      },
    },
    duck: {
      d: 0.95,
      f: (o) => {
        o.rate = 20;
        o.pitch = 1.05;
        o.crouch = 1;
        o.hp = 0.35;
        o.hyaw = 0;
        L(o, 0.42, 1.06, -0.13);
        R(o, 0.42, 1.06, 0.13);
        o.tilt = 0;
      },
    },
    hit: {
      d: 0.8,
      f: (o, k, t, m) => {
        const u = 1 - k;
        o.rate = 34;
        o.pitch = -0.32 * u + 0.05;
        o.hp = -0.4 * u;
        o.hyaw = 0.7 * u * m.hs;
        o.roll = 0.3 * u * m.hs;
        L(o, 0.18, m_y(o, 1.3), -0.16);
      },
    },
    cheer: {
      d: 1.8,
      f: (o, k, t) => {
        const w = 0.12 * sin(t * 12);
        o.rate = 20;
        o.hp = -0.2;
        L(o, 0.12, m_y(o, 1.62) + w, -0.34);
        R(o, 0.2, m_y(o, 1.55) - w, 0.32);
      },
    },
    chug: {
      d: 1e9,
      f: (o, k, t, m) => {
        o.rate = 14;
        o.pitch = -0.04;
        o.hyaw = 0;
        const u = m.pour;
        o.hp = -0.5 * u;
        R(o, lerp(0.36, 0.27, u), lerp(1.0, 1.35, u) + 0.012 * sin(t * 18) * u, lerp(0.2, 0.05, u));
        m.tilt = u * (1.5 + 0.9 * (1 - m.left));
      },
    },
  };
  // the same height above the seat or above standing hips
  const m_y = (o, y) => y + (1 - (o.crouch ?? 1)) * 0.42;

  /* ---------- the room itself ---------- */
  function room(t, res) {
    const G = new T.Group(),
      dis = [],
      M = (o) => {
        const m = mat(o);
        dis.push(m);
        return m;
      },
      X = (c, r) => {
        const q = tex(c, r);
        dis.push(q);
        return q;
      },
      add = (g, m, par) => {
        const q = new T.Mesh(g.build(), m);
        dis.push(q.geometry);
        (par || G).add(q);
        return q;
      };
    U.uFogC.value.set('#20242b');
    U.uFogN.value = 9;
    U.uFogF.value = 26;
    U.uAmb.value = 0.62;
    U.uSunC.value.setRGB(1, 1, 0.9);
    U.uGnd.value.setRGB(0.72, 0.74, 0.78);
    U.uRimC.value.setRGB(0.9, 1, 0.95);
    const deep = NEAR - FAR,
      main = t.col[0] === '#17181c' ? '#c22128' : A.lum(t.col[0]) > 0.8 ? t.col[2] : t.col[0];
    // rubber floor, wet in places
    const floorT = cloth(64, 64, (g) => {
      const r = D.rng(7);
      fill(g, 0, 0, 64, 64, '#43474f');
      for (let i = 0; i < 260; i++)
        fill(g, floor(r() * 64), floor(r() * 64), 1, 1, ['#5b606a', '#343841', '#6d7079', '#7a3a3a'][floor(r() * 4)]);
      for (const k of [0, 32]) {
        fill(g, k, 0, 1, 64, '#2f333b');
        fill(g, 0, k, 64, 1, '#2f333b');
      }
    });
    add(
      new Geo().grid([-W, 0, NEAR], [2 * W, 0, 0], [0, 0, -deep], 4, 12, '#ffffff', [0, 0, 2, 5]),
      M({ map: X(floorT, true), affine: 0.3, shine: 0.25 }),
    );
    // painted block walls: team colour below, cream above
    const wallT = cloth(64, 64, (g) => {
      fill(g, 0, 0, 64, 64, '#dcd7c6');
      fill(g, 0, 33, 64, 31, main);
      fill(g, 0, 31, 64, 3, '#f4f2ec');
      const r = D.rng(3);
      for (let y = 0; y < 64; y += 8) {
        fill(g, 0, y, 64, 1, 'rgba(0,0,0,.2)');
        for (let x = (y / 8) % 2 ? 0 : 8; x < 64; x += 16) fill(g, x, y, 1, 8, 'rgba(0,0,0,.17)');
      }
      for (let i = 0; i < 26; i++) fill(g, floor(r() * 60), floor(r() * 62), 1 + floor(r() * 4), 1, 'rgba(0,0,0,.13)');
    });
    const wallM = M({ map: X(wallT, true), affine: 0.4 });
    add(new Geo().grid([-W, 0, NEAR], [0, 0, -deep], [0, H, 0], 8, 3, '#d9d9e0', [0, 0, 5, 1]), wallM);
    add(new Geo().grid([W, 0, FAR], [0, 0, deep], [0, H, 0], 8, 3, '#ecebe6', [0, 0, 5, 1]), wallM);
    const dw = 0.56, // half the doorway
      dh = 2.35;
    add(
      new Geo()
        .grid([-W, 0, FAR], [W - dw, 0, 0], [0, H, 0], 2, 3, '#ffffff', [0, 0, 0.75, 1])
        .grid([dw, 0, FAR], [W - dw, 0, 0], [0, H, 0], 2, 3, '#ffffff', [0, 0, 0.75, 1])
        .grid([-dw, dh, FAR], [2 * dw, 0, 0], [0, H - dh, 0], 1, 1, '#ffffff', [0, dh / H, 0.5, 1]),
      wallM,
    );
    // ceiling with strip lights
    add(new Geo().grid([-W, H, FAR], [2 * W, 0, 0], [0, 0, deep], 4, 8, '#9b9c98'), M({}));
    const tube = M({ unlit: true, fog: 0 }),
      gt = new Geo();
    for (const z of [-3.6, -0.9, 1.8]) gt.box(0, H - 0.05, z, 1.5, 0.07, 0.16, '#fffff0');
    add(gt, tube);
    // the corridor behind the door
    add(
      new Geo()
        .quad([-1.4, 0, FAR - 2.2], [1.4, 0, FAR - 2.2], [1.4, H, FAR - 2.2], [-1.4, H, FAR - 2.2], '#5d6c72')
        .quad([-1.4, 0, FAR], [1.4, 0, FAR], [1.4, 0, FAR - 2.2], [-1.4, 0, FAR - 2.2], '#8e9384'),
      M({ unlit: true, double: true }),
    );
    const fr = new Geo();
    for (const s of [-1, 1]) fr.box(s * (dw + 0.04), dh / 2, FAR + 0.03, 0.1, dh, 0.1, '#33363f');
    fr.box(0, dh + 0.04, FAR + 0.03, dw * 2 + 0.18, 0.1, 0.1, '#33363f');
    add(fr, plain);
    const door = new T.Group();
    door.position.set(-dw, 0, FAR + 0.02);
    G.add(door);
    add(
      new Geo()
        .box(dw, dh / 2, 0, dw * 2, dh, 0.06, '#7c8791')
        .box(dw, 0.2, 0.035, dw * 2 - 0.1, 0.3, 0.02, '#aeb6ba')
        .box(dw * 1.8, 1.08, 0.06, 0.1, 0.05, 0.08, '#e8e4d8')
        .box(dw, 1.75, 0.035, 0.34, 0.5, 0.01, '#c4dbe0'),
      plain,
      door,
    );
    const sign = cloth(64, 24, (g) => {
      fill(g, 0, 0, 64, 24, '#0d7a3c');
      g.fillStyle = '#eaffef';
      g.font = 'bold 19px sans-serif';
      g.textAlign = 'center';
      g.fillText('EXIT', 32, 19);
    });
    add(
      new Geo().quad(
        [-0.3, 2.5, FAR + 0.1],
        [0.3, 2.5, FAR + 0.1],
        [0.3, 2.74, FAR + 0.1],
        [-0.3, 2.74, FAR + 0.1],
        '#ffffff',
      ),
      M({ map: X(sign), unlit: true, fog: 0, affine: 0 }),
    );
    // crest on one side of the door, whiteboard with the score on the other
    const lg = A.logo(t);
    add(
      new Geo().quad(
        [0.76, 1.45, FAR + 0.02],
        [1.76, 1.45, FAR + 0.02],
        [1.76, 2.45, FAR + 0.02],
        [0.76, 2.45, FAR + 0.02],
        '#ffffff',
      ),
      M({ map: X(lg), affine: 0 }),
    );
    const wb = cloth(96, 96, (g) => {
      fill(g, 0, 0, 96, 96, '#aeb6ba');
      fill(g, 3, 3, 90, 90, '#fbfbf6');
      g.fillStyle = '#1d3f8c';
      g.font = 'bold 30px sans-serif';
      g.textAlign = 'center';
      g.fillText(res.s[0] + '-' + res.s[1], 48, 32);
      g.strokeStyle = '#c22128';
      g.lineWidth = 2;
      g.strokeRect(12, 40, 72, 46);
      g.beginPath();
      g.moveTo(48, 40);
      g.lineTo(48, 86);
      g.moveTo(20, 76);
      g.bezierCurveTo(30, 50, 50, 84, 74, 56);
      g.stroke();
      g.fillStyle = '#17181c';
      g.font = 'bold 13px sans-serif';
      g.fillText('x', 20, 58);
      g.fillText('x', 36, 78);
      g.fillText('o', 62, 80);
      g.fillText('o', 70, 54);
    });
    add(
      new Geo().quad(
        [-1.76, 1.4, FAR + 0.02],
        [-0.76, 1.4, FAR + 0.02],
        [-0.76, 2.4, FAR + 0.02],
        [-1.76, 2.4, FAR + 0.02],
        '#ffffff',
      ),
      M({ map: X(wb), affine: 0 }),
    );
    // benches, the shelf above, coat hooks, a bin
    const w = new Geo();
    for (const s of [-1, 1]) {
      w.box(s * 1.64, 0.44, -1.2, 0.5, 0.07, 6.6, '#a9743f', '#c98f56');
      for (let z = -4.3; z < 2.2; z += 1.55) w.box(s * 1.6, 0.2, z, 0.34, 0.42, 0.07, '#33363f');
      w.box(s * 1.78, 2.0, -1.2, 0.34, 0.05, 6.6, '#8a5c30', '#a9743f');
      for (let z = -4.4; z < 2.2; z += 0.52) w.box(s * 1.89, 1.72, z, 0.1, 0.05, 0.04, '#c9d2d6');
      const r = D.rng(s + 5);
      for (let z = -4.1; z < 2; z += 0.95 + r() * 0.5) {
        const c = pick2(['#3d4a63', '#6a4a35', '#5b6a52', '#8a8577', t.col[0], t.col[2]], r);
        w.box(s * 1.83, 1.36, z, 0.13, 0.62, 0.32, c, A.shade(c, 0.2));
        if (r() > 0.4) w.box(s * 1.76, 2.13, z + 0.3, 0.24, 0.2, 0.36, pick2(['#22242b', '#7a2f35', '#d8d2c0'], r));
      }
    }
    w.box(-1.52, 0.32, FAR + 0.32, 0.4, 0.64, 0.4, '#4a5058', '#17181c');
    add(w, plain);
    G.sky = '#20242b';
    G.crowd = [];
    G.userData.dispose = () => dis.forEach((d) => d.dispose());
    return { G, door };
  }
  const pick2 = (a, r) => a[floor(r() * a.length)];

  /* ---------- the scene ---------- */
  class Locker {
    // o: {stage, res: the full-time result, box: element for bubbles, bar: element for the buttons, best, onBest, who: whose turn to bring the beers}
    constructor(o) {
      Object.assign(this, o);
      const t = { ...this.res.t[0] };
      t.can = A.lum(t.col[2]) > 0.85 || t.col[2] === t.col[0] ? '#d9a522' : t.col[2];
      this.t = t;
      this.time = 0;
      this.mode = 'chat';
      this.meshes = [];
      this.balls = [];
      this.cans = [];
      this.pops = [];
      this.queue = [];
      this.used = new Set();
      this.eye = { duck: 0 };
      this.sel = null;
      this.buildRoom();
      const all = t.lines.map((i) => t.players[i]).concat([t.players[t.goalie]]);
      this.you = all.find((p) => p.id === 'did80') || all[0];
      const others = all.filter((p) => p !== this.you).slice(0, 10);
      this.bringer = all.find((p) => p.id === this.who) || this.you;
      if (this.bringer !== this.you && !others.includes(this.bringer)) this.bringer = others[0];
      // shuffled seats, but the same ones if you come back to this game's room
      const r = D.rng(D.hash(this.who + this.res.s.join() + this.res.shots.join()));
      others
        .map((p) => [r(), p])
        .sort((a, b) => a[0] - b[0])
        .forEach((q, i) => (others[i] = q[1]));
      const rows = Math.ceil(others.length / 2),
        gap = rows > 1 ? min(1.35, 4.1 / (rows - 1)) : 1;
      this.m = others.map((p, i) => {
        const side = i % 2 ? 1 : -1,
          z = 0.3 - floor(i / 2) * gap - (side > 0 ? gap * 0.35 : 0),
          h = side < 0 ? 0.42 : PI - 0.42;
        const m = {
          p,
          i,
          side,
          seat: { x: side * SEAT, z, h },
          x: side * SEAT,
          z,
          h,
          sit: true,
          v: 0,
          ph: 0,
          can: 0,
          tilt: 0,
          gear: 0,
          next: 0.6 + r() * 5,
          lookY: 0,
          hs: 1,
          pour: 0,
          left: 1,
          quiet: B.QUIET.includes(p.id),
          pile: [],
          pup: new Mate(p, t, i),
        };
        this.stage.pup.set(p.id, m.pup);
        this.stage.scene.add(m.pup.g);
        m.pup.fresh = true;
        return m;
      });
      // most people have a few bits off already
      for (const m of this.m) for (let k = floor(r() * 2.6); k > 0; k--) this.off(m);
      this.leaving = this.m.slice().sort(() => r() - 0.5);
      this.nextBye = 55;
      this.nextTalk = 1.6;
      this.beer = 'wait';
      this.esky = this.mesh(eskyGeo(t.can), plain);
      this.esky.scale.setScalar(1.15);
      const yours = this.bringer === this.you;
      this.esky.position.set(yours ? 0 : 0.75, 0, yours ? 0.7 : FAR + 0.75);
      this.my = this.mesh(canGeo(t.can), shiny);
      this.my.visible = false;
      this.fist = this.mesh(
        new Geo().box(0, 0, 0, 0.13, 0.13, 0.11, '#ffffff').box(0.075, -0.16, 0.05, 0.11, 0.3, 0.11, '#ffffff').build(),
        mat({ tint: A.SKIN[this.you.skin], rim: 0.15 }),
      );
      this.fist.visible = false;
      this.mine = 0;
      this.sip = 0;
      this.box.innerHTML = '<div class="lkfade"></div><div class="lkhud"></div><div class="lksplat" hidden></div>';
      this.fadeEl = this.box.querySelector('.lkfade');
      this.hud = this.box.querySelector('.lkhud');
      this.splatEl = this.box.querySelector('.lksplat');
      this.bubs = new Map();
      this.tap = (e) => {
        if (e.target.closest('button')) return;
        const q = this.box.getBoundingClientRect();
        this.touch((e.clientX - q.left) / q.width, (e.clientY - q.top) / q.height);
      };
      this.box.addEventListener('pointerdown', this.tap);
      this.dn = (e) => {
        const b = e.target.closest('[data-hold]');
        if (!b) return;
        e.preventDefault();
        try {
          b.setPointerCapture(e.pointerId);
        } catch (x) {}
        b.classList.add('dn');
        this.hold(true);
      };
      this.upp = (e) => {
        if (!e.target.closest('[data-hold]')) return;
        e.target.closest('[data-hold]').classList.remove('dn');
        this.hold(false);
      };
      this.nomenu = (e) => e.preventDefault();
      this.bar.addEventListener('pointerdown', this.dn);
      this.bar.addEventListener('contextmenu', this.nomenu);
      for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) this.bar.addEventListener(k, this.upp);
      this.kd = (e) => this.key(e, true);
      this.ku = (e) => this.key(e, false);
      addEventListener('keydown', this.kd, true);
      addEventListener('keyup', this.ku, true);
      this.panel();
      root.AUDIO.radio(true);
    }
    buildRoom() {
      const st = this.stage,
        r = room(this.t, this.res);
      st.clear();
      if (st.ven) {
        st.scene.remove(st.ven);
        st.ven.userData.dispose();
      }
      st.ven = r.G;
      st.vkey = 'room';
      st.scene.add(r.G);
      st.r.setClearColor(new T.Color(r.G.sky));
      st.shadows.len = 0.35;
      st.shake = 0;
      this.door = r.door;
      this.doorTo = 0;
    }
    mesh(g, m) {
      const q = new T.Mesh(g, m);
      q.frustumCulled = false;
      this.stage.scene.add(q);
      this.meshes.push(q);
      return q;
    }
    drop(q) {
      this.stage.scene.remove(q);
      this.meshes = this.meshes.filter((x) => x !== q);
    }
    destroy() {
      this.box.removeEventListener('pointerdown', this.tap);
      this.bar.removeEventListener('pointerdown', this.dn);
      this.bar.removeEventListener('contextmenu', this.nomenu);
      for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) this.bar.removeEventListener(k, this.upp);
      removeEventListener('keydown', this.kd, true);
      removeEventListener('keyup', this.ku, true);
      this.box.innerHTML = '';
      this.meshes.forEach((q) => this.stage.scene.remove(q));
      this.fist.geometry.dispose();
      this.fist.material.dispose();
      clearTimeout(this.ft);
      root.AUDIO.radio(false);
      this.stage.clear();
      this.dead = true;
    }
    get here() {
      return this.m.filter((m) => !m.gone);
    }

    /* ---------- the buttons under the picture ---------- */
    panel() {
      const g = this.game,
        n = this.here.length,
        btn = (id, t, c = 'out', x = '') => `<button class="btn ${c}" data-act="rm" data-id="${id}" ${x}>${t}</button>`;
      let h;
      if (g && g.phase === 'over')
        h = `<p class="lkmsg"><b>${esc(g.head)}</b> ${esc(g.sub)}</p><div class="row">${btn('done', 'Done')}${btn(g.k, 'Again', 'red', n ? '' : 'disabled')}</div>`;
      else if (g)
        h = `<p class="lkmsg">${g.k === 'tape' ? 'Tap people to throw. When one winds up at you, duck.' : 'Hold to tip the can. Keep the marker in the green.'}</p><div class="row"><button class="btn red lkhold" data-hold>${g.k === 'tape' ? 'Duck' : 'Hold to drink'}</button>${btn('done', 'Stop')}</div>`;
      else {
        const msg =
          this.beer === 'yours'
            ? 'Your turn to bring the beers. Tap people to throw them one.'
            : !n
              ? 'Everyone has gone home. Get the lights?'
              : this.beer !== 'done'
                ? 'Beers are on the way. Tap someone for a chat.'
                : 'Tap someone for a chat, or your beer for a sip.';
        h = `<p class="lkmsg">${msg}</p><div class="row">${this.beer === 'yours' ? btn('round', 'Hand them all out') : btn('tape', 'Tape balls', 'out', n ? '' : 'disabled') + btn('chug', 'Chug-off', 'out', n ? '' : 'disabled')}${btn('home', 'Head home', 'red')}</div>`;
      }
      if (h !== this.shown) this.bar.innerHTML = this.shown = h;
    }

    /* ---------- talking ---------- */
    say(m, text, d) {
      if (!m) return;
      const key = m.p ? m.p.id : 'you';
      let b = this.bubs.get(key);
      if (!b) {
        b = { m, el: document.createElement('div') };
        b.el.className = 'lkbub';
        this.box.append(b.el);
        this.bubs.set(key, b);
      }
      b.el.innerHTML = `<b>${esc(first(m.p))}</b>${esc(this.words(text, m))}`;
      b.w = 0;
      b.end = this.time + (d || 1.5 + text.length * 0.05);
      if (m.p && !m.act && !m.path) this.act(m, 'talk', min(2.4, 0.8 + text.length * 0.04));
    }
    words(s, m) {
      const R = this.res,
        f = this.facts || (this.facts = this.gather());
      return s.replace(/\{(\w+)\}/g, (_, k) =>
        k === 'n' ? this.byeName : k === 'you' ? first(this.you) : k === 'them' ? R.t[1].name : (f[k] ?? ''),
      );
    }
    gather() {
      const R = this.res,
        n = {},
        mine = R.t[0].players;
      for (const g of R.goals) {
        if (g.team !== 0) continue;
        const p = mine.find((q) => g.who === q.name || g.who.startsWith(q.name + ' ('));
        if (p) n[p.id] = (n[p.id] || 0) + 1;
      }
      const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0],
        top = best && mine.find((p) => p.id === best[0]),
        gk = this.res.t[0].players[this.res.t[0].goalie],
        q = this.m.find((m) => m.quiet);
      return {
        topId: top && top.id,
        topc: best ? best[1] : 0,
        topn: best ? (best[1] === 1 ? 'A goal' : best[1] + ' goals') : '',
        topf: top ? first(top) : '',
        gkf: first(gk),
        gkId: gk.id,
        qf: q ? first(q.p) : '',
        beersf: first(this.bringer),
        score: R.s[0] + ' to ' + R.s[1],
        pens: R.pens[0],
      };
    }
    line(m, k) {
      const S = B.SAY;
      return pick((m.quiet && S[k + 'Q']) || S[k]);
    }
    chat() {
      const f = this.facts || (this.facts = this.gather()),
        R = this.res,
        d = R.s[0] - R.s[1],
        C = B.CHATS;
      const pools = [
        [C.any, 5],
        [d > 0 ? C.win : C.loss, 4],
        [abs(d) >= 4 ? (d > 0 ? C.bigwin : C.bigloss) : [], 2],
        [R.ot ? C.ot : [], 3],
        [f.topId ? (f.topId === this.you.id ? C.you : C.scorer) : [], f.topc > 1 ? 3 : 1.5],
        [R.pens[0] > 2 ? C.dirty : R.pens[0] ? [] : C.clean, 1],
        [this.beer === 'done' ? C.beers : [], 2],
        [C.gk, 1.2],
        [C.quiet, 2],
        [C.donkey, 0.7],
      ];
      const free = this.here.filter((m) => !m.path && !m.off);
      const get = (id) => free.find((m) => m.p.id === id),
        L = [];
      for (const [pool, w] of pools)
        for (const c of pool) {
          if (this.used.has(c)) continue;
          const who = {},
            need = new Set(c.map((l) => l[0]));
          if (need.has('q')) who.q = free.find((m) => m.quiet);
          if (need.has('top')) who.top = get(f.topId);
          if (need.has('gk')) who.gk = get(f.gkId);
          if (need.has('beers')) who.beers = get(this.bringer.id);
          if (need.has('mal')) who.mal = get(B.MAL);
          const rest = free
            .filter((m) => !m.quiet && !Object.values(who).includes(m))
            // nobody talks about themselves by name
            .filter(
              (m) =>
                !c.some(
                  (l) =>
                    (/\{topn?f?\}/.test(l[1]) && m.p.id === f.topId) ||
                    (/\{gkf\}/.test(l[1]) && m.p.id === f.gkId) ||
                    (/\{beersf\}/.test(l[1]) && m.p === this.bringer),
                ),
            )
            .sort(() => random() - 0.5);
          if (need.has('a')) who.a = rest.pop();
          if (need.has('b')) who.b = rest.pop();
          if ([...need].some((k) => !who[k])) continue;
          if (c.some((l) => /\{beersf\}/.test(l[1])) && this.bringer === this.you) continue;
          L.push([c, w / pool.length, who]);
        }
      if (!L.length) return void this.used.clear();
      let x = random() * L.reduce((a, q) => a + q[1], 0);
      const q = L.find((q) => (x -= q[1]) <= 0) || L[0];
      this.used.add(q[0]);
      let at = this.time;
      for (const [k, s] of q[0]) {
        this.queue.push({ at, m: q[2][k], s, bray: k === 'mal' });
        at += 1.3 + s.length * 0.045 + (q[2][k].quiet ? 0.3 : 0);
      }
      const other = q[2].b || q[2].q || q[2].a;
      if (random() < 0.35 && !other.quiet) this.queue.push({ at, m: other, act: 'laugh' });
      return at;
    }

    /* ---------- what people do ---------- */
    act(m, k, d) {
      m.act = { k, t: 0, d: d || ACTS[k].d };
    }
    // the next bit of kit comes off
    undress(m) {
      const k = GEAR[m.gear];
      this.act(m, { helmet: 'helmet', gloves: 'gloves', jersey: 'jersey', pants: 'pants' }[k] || 'low');
      m.act.strip = true;
      if (k === 'skates' || k === 'pants' || k === 'pads') snd('zip');
    }
    off(m) {
      const k = GEAR[m.gear++];
      if (!k) return;
      const put = (ms, x, y, z, ry, rx = 0, rz = 0) =>
          ms.forEach((q) => {
            q.scale.multiplyScalar(SC);
            q.position.set(m.seat.x + m.side * x, y, m.seat.z + z);
            q.rotation.set(rx, ry, rz);
            q.frustumCulled = false;
            this.stage.scene.add(q);
            this.meshes.push(q);
            m.pile.push(q);
          }),
        o = m.pup.strip(k),
        a = m.side < 0 ? 0 : PI;
      if (k === 'helmet') put(o[0], 0.22, 0.38, 0.48, a + 0.5);
      if (k === 'gloves') {
        put(o[0], -0.35, 0.1, 0.5, 0.6, PI / 2);
        put(o[1], -0.2, 0.1, 0.64, 1.9, PI / 2);
      }
      if (k === 'jersey') put(o[0], 0.2, 0.48, -0.44, 0.4);
      if (k === 'skates') {
        put(o[0], -0.72, 0, 0.42, a + 0.3);
        put(o[1], -0.78, 0, 0.6, a - 0.1);
      }
      if (k === 'pads') {
        put(o[0], -0.6, 0.11, -0.52, 0.5, PI / 2);
        put(o[1], -0.42, 0.11, -0.42, 0.2, PI / 2);
      }
      if (k === 'pants') put(o[0], -0.3, 0, 0.3, 1.1);
    }
    clearPile(m) {
      m.pile.forEach((q) => this.drop(q));
      m.pile = [];
    }
    walk(m, pts, then) {
      m.path = pts.slice();
      m.then = then;
      m.sit = false;
      m.act = null;
    }
    step(m, dt) {
      if (m.act) {
        const a = m.act,
          t0 = a.t;
        a.t += dt;
        if (a.strip && t0 < a.d * 0.5 && a.t >= a.d * 0.5) this.off(m);
        if (a.k === 'drink' && t0 < a.d * 0.4 && a.t >= a.d * 0.4) m.can = max(0.01, m.can - 0.2);
        if (a.t >= a.d) {
          m.act = null;
          if (a.then) a.then();
        }
      }
      if (m.path) {
        const q = m.path[0];
        if (q.wait != null) {
          m.v = 0;
          if (q.h != null) m.h = turn(m.h, q.h, dt * 7);
          if (q.do) {
            q.do();
            q.do = null;
          }
          if ((q.wait -= dt) <= 0) m.path.shift();
        } else {
          const dx = q.x - m.x,
            dz = q.z - m.z,
            d = hypot(dx, dz),
            s = (q.s || 1.9) * dt;
          m.v = q.s || 1.9;
          m.ph += dt * m.v * 4.6;
          if (d > 0.02) m.h = turn(m.h, atan2(dz, dx), dt * 9);
          if (d <= s) {
            m.x = q.x;
            m.z = q.z;
            m.path.shift();
          } else {
            m.x += (dx / d) * s;
            m.z += (dz / d) * s;
          }
        }
        if (m.path && !m.path.length) {
          m.path = null;
          m.v = 0;
          const f = m.then;
          m.then = null;
          if (f) f();
        }
      } else if (m.sit) m.h = turn(m.h, m.seat.h, dt * 6);
    }
    sitDown(m) {
      m.sit = true;
      m.path = null;
      m.v = 0;
      m.x = m.seat.x;
      m.z = m.seat.z;
    }
    home(m) {
      return [
        { x: m.side * 0.75, z: m.seat.z },
        { x: m.seat.x, z: m.seat.z },
      ];
    }

    // someone hands the beers round
    round() {
      const m = this.m.find((q) => q.p === this.bringer);
      this.say(m, this.line(m, 'bring'));
      this.beer = 'round';
      m.can = 0;
      const pts = [
          { x: m.side * 0.6, z: m.seat.z },
          { x: 0.4, z: FAR + 1.1 },
          {
            wait: 0.5,
            do: () => {
              m.carry = true;
              snd('clink');
            },
          },
        ],
        left = this.here.filter((q) => q !== m).sort((a, b) => a.seat.z - b.seat.z);
      for (let i = 0; i < left.length; i += 2) {
        const duo = left.slice(i, i + 2);
        pts.push({ x: 0, z: duo[0].seat.z - 0.55 });
        for (const q of duo)
          pts.push({
            wait: 0.55,
            h: atan2(q.seat.z - duo[0].seat.z + 0.55, q.seat.x),
            do: () => this.toss(m, q),
          });
      }
      pts.push({ x: 0, z: 1.35 });
      pts.push({
        wait: 0.9,
        h: PI / 2,
        do: () => {
          this.say(m, this.line(m, 'you'), 1.6);
          this.toss(m, null);
        },
      });
      pts.push({ x: m.side * 0.45, z: m.seat.z + 0.1 });
      pts.push({
        wait: 0.4,
        do: () => {
          m.carry = false;
          this.esky.position.set(0, 0, m.seat.z);
          this.esky.rotation.y = 0.2;
          snd('clink');
        },
      });
      pts.push(this.home(m)[1]);
      this.walk(m, pts, () => {
        this.sitDown(m);
        this.open(m);
        this.beersDone();
      });
    }
    beersDone() {
      this.beer = 'done';
      this.panel();
    }
    // a can through the air, to somebody or to you (null)
    toss(from, to) {
      const q = this.mesh(canGeo(this.t.can), shiny),
        a = from ? [from.x + cos(from.h) * 0.4, 1.3, from.z + sin(from.h) * 0.4] : [0.15, 1.35, this.cz - 0.6],
        b = to ? [to.x + cos(to.h) * 0.45, 1.2, to.z + sin(to.h) * 0.45] : [0.22, 1.45, this.cz - 0.5];
      if (from && !from.carry) this.act(from, 'toss');
      q.scale.setScalar(SC);
      this.cans.push({ q, a, b, t: 0, d: 0.35 + hypot(a[0] - b[0], a[2] - b[2]) * 0.1, to });
      if (to) this.act(to, 'catch', 0.9);
      snd('whoosh', 0.5);
    }
    open(m) {
      m.can = 1;
      m.pup.can.visible = true;
      snd('crack');
    }
    give(c) {
      if (c.to) {
        this.open(c.to);
        if (random() < 0.45 || c.to.quiet) this.say(c.to, this.line(c.to, 'thanks'), 1.3);
        c.to.next = this.time + rnd(0.8, 3);
      } else {
        this.mine = 1;
        snd('crack');
      }
      if (this.beer === 'yours' && this.here.every((m) => m.can > 0)) {
        this.mine = 1;
        this.beersDone();
      }
    }

    // home time
    bye(m, quick) {
      m.off = true;
      m.hasBag = true;
      m.can = 0;
      m.pup.can.visible = false;
      while (m.gear < GEAR.length) this.off(m);
      this.clearPile(m);
      m.pup.bag.visible = true;
      this.byeName = first(m.p);
      const words = !m.quiet && random() < 0.75;
      this.walk(
        m,
        [
          { x: m.side * 0.4, z: m.seat.z - 0.2 },
          { x: 0, z: FAR + 1.1 },
          {
            wait: 1.9,
            h: PI / 2,
            do: () => {
              this.act(m, 'wave');
              if (words) this.say(m, this.line(m, 'bye'));
              const o = this.here.filter((q) => q !== m && !q.off && !q.path).sort(() => random() - 0.5);
              if (o[0]) this.queue.push({ at: this.time + 1, m: o[0], s: this.line(o[0], 'byeback'), act: 'wave' });
              if (o[1]) this.queue.push({ at: this.time + 0.5, m: o[1], act: 'wave' });
              if (!o.length && words) this.queue.push({ at: this.time + 1.6, m, s: B.SAY.last[0] });
            },
          },
          {
            wait: 0.35,
            h: -PI / 2,
            do: () => {
              this.doorTo = 1;
              snd('door');
            },
          },
          { x: 0, z: FAR - 1.3 },
        ],
        () => this.gone(m),
      );
    }
    gone(m) {
      m.gone = true;
      m.path = null;
      this.doorTo = 0;
      snd('door');
      const b = this.bubs.get(m.p.id);
      if (b) b.end = 0;
      this.panel();
    }

    idle(m) {
      const r = random(),
        dressed = m.gear < GEAR.length;
      if (dressed && r < 0.62) this.undress(m);
      else if (m.can > 0.05 && r < 0.85) {
        this.act(m, 'drink');
        if (random() < 0.3) snd('gulp');
      } else if (m.can > 0 && m.can <= 0.05) {
        // an empty: put it down
        m.can = 0;
        m.pup.can.visible = false;
        const q = this.mesh(canGeo(this.t.can), shiny);
        q.scale.setScalar(SC);
        q.position.set(m.seat.x - m.side * 0.7, 0.12, m.seat.z - 0.2);
        snd('clink');
        if (random() < 0.4) snd('burp');
      }
      m.look = random() < 0.4 ? null : pick(this.here);
      m.next = this.time + (dressed ? rnd(0.8, 3.6) : rnd(2, 5.5));
    }

    /* ---------- one frame ---------- */
    frame(dt) {
      if (this.dead) return;
      this.time += dt;
      const now = this.time,
        g = this.game;
      if (!g) this.chatFrame();
      for (let i = this.queue.length - 1; i >= 0; i--) {
        const q = this.queue[i];
        if (q.at > now) continue;
        this.queue.splice(i, 1);
        if (q.m.gone || (q.m.off && !q.m.path)) continue;
        if (q.s) this.say(q.m, q.s);
        if (q.act && !q.m.path) this.act(q.m, q.act);
        if (q.bray) snd('bray');
      }
      for (const m of this.m) if (!m.gone) this.step(m, dt);
      for (const c of this.cans.slice()) {
        c.t += dt;
        const k = min(1, c.t / c.d);
        c.q.position.set(lerp(c.a[0], c.b[0], k), lerp(c.a[1], c.b[1], k) + 0.5 * sin(k * PI), lerp(c.a[2], c.b[2], k));
        c.q.rotation.set(k * 7, 0, k * 5);
        if (k >= 1) {
          this.drop(c.q);
          this.cans.splice(this.cans.indexOf(c), 1);
          this.give(c);
        }
      }
      if (g && !this.dead) this[g.k + 'Frame'](g, dt);
      if (this.dead) return;
      this.fly(dt);
      this.door.rotation.y = lerp(this.door.rotation.y, this.doorTo * 1.75, 1 - exp(-7 * dt));
      this.draw(dt);
      this.bubbles();
    }
    chatFrame() {
      const now = this.time;
      if (this.beer === 'wait' && now > 2.4) {
        if (this.bringer === this.you) {
          this.beer = 'yours';
          this.panel();
        } else this.round();
      }
      if (now > this.nextTalk && !this.queue.length && this.here.length && this.beer !== 'wait') {
        const e = this.chat();
        this.nextTalk = (e || now) + rnd(3, 6.5);
      }
      for (const m of this.here) if (!m.act && !m.path && !m.off && now > m.next) this.idle(m);
      if (this.beer === 'done' && now > this.nextBye && !this.here.some((m) => m.off)) {
        const m = this.leaving.find((q) => !q.gone && q.gear >= GEAR.length && !q.act && !(q.can > 0.3));
        if (m) {
          this.bye(m);
          this.nextBye = now + rnd(10, 17);
        }
      }
    }
    pose(m) {
      m.tilt = 0;
      const t = this.time;
      // look at whoever is talking, or at something for a while
      const sp = [...this.bubs.values()].pop(),
        tg = sp && sp.m !== m && !sp.m.gone ? sp.m : m.look && m.look !== m && !m.look.gone ? m.look : null,
        c = tg ? [tg.x, tg.z] : [0, this.cz];
      let a = atan2(c[1] - m.z, c[0] - m.x) - m.h;
      while (a > PI) a -= 2 * PI;
      while (a < -PI) a += 2 * PI;
      m.lookY = m.look === null && !sp ? 0.25 * sin(t * 0.5 + m.i) : a;
      const o = m.sit ? sitting(m, t) : standing(m, t);
      if (m.act) {
        ACTS[m.act.k].f(o, min(1, m.act.t / m.act.d), t, m);
        // whoever is holding a beer keeps it level
      }
      return o;
    }
    draw(dt) {
      const st = this.stage,
        tall = st.tall,
        g = this.game,
        asp = st.cam.aspect;
      const wide = clamp((asp - 0.5) / 1.2, 0, 1),
        dk = this.eye.duck,
        pour = g && g.k === 'chug' ? g.tilt * 0.12 : this.sip > 0 ? 0.1 * sin((1 - this.sip) * PI) : 0;
      this.cz = tall ? lerp(4.75, 3.9, clamp((asp - 0.5) / 0.5, 0, 1)) : 3.5;
      const s = sin(this.time * 0.6) * 0.03;
      const n = this.here.length ? 1 : 0;
      st.camera(
        dt,
        { x: 0, z: 0 },
        {
          mode: 'x',
          eye: [s, (tall ? 2.05 : 1.8) - dk * 0.95 + s * 0.4, this.cz],
          at: [s * 2, (tall ? 0.95 : 1.05) - dk * 0.25 + pour * 6, -1.2],
          fov: tall ? 61 : 52,
          k: 12,
          cut: !this.cutd,
        },
      );
      this.cutd = true;
      U.uAmb.value = lerp(U.uAmb.value, n ? 0.62 : 0.4, min(1, dt));
      st.ring.forEach((r) => (r.visible = false));
      st.dash.visible = st.aim.visible = st.pglow.visible = false;
      const sk = this.here.map((m) => ({
        p: m.p,
        team: 0,
        x: m.x,
        y: m.hop || 0,
        z: m.z,
        h: m.h,
        spd: 0,
        phase: 0,
        st: 'cele',
        t: this.time,
        hand: 1,
        px: 0,
        pz: 0,
        pose: this.pose(m),
        tilt: m.tilt,
      }));
      const car = this.here.find((m) => m.carry);
      if (car) {
        this.esky.position.set(car.x + cos(car.h) * 0.62, 0.98, car.z + sin(car.h) * 0.62);
        this.esky.rotation.y = -car.h + PI / 2;
      }
      // your own beer, bottom right
      const show = this.mine > 0 && !(g && g.k === 'tape');
      this.my.visible = this.fist.visible = show;
      if (show) {
        if (this.sip > 0) this.sip = max(0, this.sip - dt / 1.2);
        const u = g && g.k === 'chug' ? g.tilt : this.sip > 0 ? sin((1 - this.sip) * PI) * 0.8 : 0,
          hx = min(0.24, asp * 0.36),
          v = new T.Vector3(lerp(hx, 0.02, u), lerp(-0.36, -0.17, u), -0.72);
        st.cam.updateMatrixWorld();
        this.my.position.copy(st.cam.localToWorld(v.clone()));
        this.my.quaternion
          .copy(st.cam.quaternion)
          .multiply(new T.Quaternion().setFromEuler(new T.Euler(u * 1.5, 0, 0.1)));
        this.fist.position.copy(st.cam.localToWorld(v.add(new T.Vector3(0.05, -0.04, 0.035))));
        this.fist.quaternion.copy(st.cam.quaternion);
      }
      st.draw({ sk, go: [], puck: null }, [this.t, this.t], dt);
    }
    head(m, up = 0) {
      const v = m.pup.head.getWorldPosition(new T.Vector3());
      return this.stage.project(v.x, v.y + 0.22 + up, v.z);
    }
    bubbles() {
      const bw = this.box.clientWidth,
        bh = this.box.clientHeight,
        done = [];
      let prev = null;
      const L = [...this.bubs.entries()].sort((a, b) => a[1].end - b[1].end);
      for (const [k, b] of L) {
        if (this.time > b.end || b.m.gone) {
          b.el.remove();
          this.bubs.delete(k);
          continue;
        }
        if (!b.w) {
          b.w = b.el.offsetWidth;
          b.h = b.el.offsetHeight;
        }
        const p = this.head(b.m, 0.12),
          x = clamp(p.x * bw, b.w / 2 + 6, bw - b.w / 2 - 6);
        let y = clamp(p.y * bh - 12, b.h + (this.game ? 64 : 8), bh - 8);
        for (const q of done)
          if (abs(q.x - x) < (q.w + b.w) / 2 && y > q.y - q.h - 14 && y - b.h < q.y + 14)
            y = q.y - q.h - 16 > b.h ? q.y - q.h - 16 : q.y + b.h + 16;
        b.el.style.transform = `translate(${(x - b.w / 2).toFixed(1)}px,${(y - b.h).toFixed(1)}px)`;
        b.el.style.setProperty('--t', clamp(p.x * bw - x + b.w / 2, 12, b.w - 12).toFixed(1) + 'px');
        done.push({ x, y, w: b.w, h: b.h });
      }
      for (const q of this.pops.slice())
        if (this.time > q.end) {
          q.el.remove();
          this.pops.splice(this.pops.indexOf(q), 1);
        }
    }
    pop(p, text, c = '') {
      const el = document.createElement('div');
      el.className = 'lkpop ' + c;
      el.textContent = text;
      el.style.left = p.x * 100 + '%';
      el.style.top = p.y * 100 + '%';
      this.box.append(el);
      this.pops.push({ el, end: this.time + 0.8 });
    }

    /* ---------- touching things ---------- */
    near(fx, fy) {
      const bw = this.box.clientWidth,
        bh = this.box.clientHeight;
      let best = null,
        bd = 1e9;
      for (const m of this.here) {
        const a = this.head(m, -0.2),
          v = m.pup.hips.getWorldPosition(new T.Vector3()),
          b = this.stage.project(v.x, v.y, v.z),
          k = clamp(
            ((fy - a.y) * (b.y - a.y) + (fx - a.x) * (b.x - a.x)) / ((b.y - a.y) ** 2 + (b.x - a.x) ** 2 || 1),
            0,
            1,
          ),
          d = hypot((fx - lerp(a.x, b.x, k)) * bw, (fy - lerp(a.y, b.y, k)) * bh),
          size = max(34, abs(b.y - a.y) * bh * 0.6);
        if (d / size < 1 && d / size < bd) {
          bd = d / size;
          best = m;
        }
      }
      return best;
    }
    touch(fx, fy) {
      const g = this.game;
      if (g) {
        if (g.k === 'tape') this.lob(fx, fy);
        return;
      }
      if (this.mine > 0 && fy > 0.74 && fx > 0.52) return this.drink();
      const m = this.near(fx, fy);
      if (!m) return;
      if (this.beer === 'yours') {
        if (!(m.can > 0) && !m.owed) {
          m.owed = true;
          this.toss(null, m);
        }
        return;
      }
      if (m.off || (m.path && m.carry)) return;
      const L = B.SAY[m.quiet ? 'tappedQ' : 'tapped'];
      m.said = m.said ?? floor(random() * L.length);
      this.say(m, L[m.said++ % L.length]);
      if (m.quiet) this.act(m, 'nod');
    }
    drink() {
      if (this.sip > 0) return;
      if (this.mine <= 0.05) {
        this.mine = 1;
        snd('crack');
        return;
      }
      this.sip = 1;
      this.mine -= 0.16;
      snd('gulp');
      if (this.mine <= 0.05 || random() < 0.12) setTimeout(() => !this.dead && snd('burp'), 1300);
    }
    allBeers() {
      let d = 0;
      for (const m of this.here)
        if (!(m.can > 0) && !m.owed) {
          m.owed = true;
          setTimeout(() => !this.dead && !m.gone && !(m.can > 0) && this.toss(null, m), (d += 260));
        }
    }

    /* ---------- the two games: shared ---------- */
    fade(f) {
      this.fadeEl.classList.add('on');
      clearTimeout(this.ft);
      this.ft = setTimeout(() => {
        if (this.dead) return;
        f();
        this.fadeEl.classList.remove('on');
      }, 190);
    }
    // everyone back in their seat with a beer, whatever they were in the middle of
    settle() {
      for (const m of this.here) {
        if (m.off) {
          this.gone(m);
          continue;
        }
        m.carry = false;
        m.act = null;
        m.hop = 0;
        m.then = null;
        this.sitDown(m);
        m.h = m.seat.h;
        m.pup.fresh = true;
      }
      if (this.beer !== 'done') {
        this.cans.forEach((c) => this.drop(c.q));
        this.cans = [];
        this.esky.position.set(0, 0, this.bringer === this.you ? 0.7 : this.m.find((m) => m.p === this.bringer).seat.z);
        for (const m of this.here) {
          m.can = m.can || 1;
          m.pup.can.visible = true;
        }
        this.mine = 1;
        this.beer = 'done';
      }
      this.queue = [];
      for (const b of this.bubs.values()) b.end = 0;
    }
    start(k) {
      if (!this.here.length) return false;
      if (document.activeElement) document.activeElement.blur();
      this.game = null;
      this.fade(() => {
        this.settle();
        if (!this.here.length) return this.stop();
        this.game = { k, phase: 'intro', t: 0, held: false };
        this[k + 'Start'](this.game);
        this.panel();
      });
      return true;
    }
    stop() {
      const g = this.game;
      if (!g) return;
      this.fade(() => {
        this.game = null;
        this.eye.duck = 0;
        this.hud.innerHTML = '';
        this.settle();
        this.balls.forEach((b) => (b.live = false));
        for (const m of this.here) m.next = this.time + rnd(0.5, 4);
        if (this.mine <= 0.05) this.mine = 1;
        this.nextTalk = this.time + 1.5;
        this.nextBye = max(this.nextBye, this.time + 8);
        this.panel();
      });
    }
    over(g, head, sub) {
      g.phase = 'over';
      g.head = head;
      g.sub = sub;
      this.hold(false);
      this.panel();
      // for keys and gamepads, once a held button has been let go
      if (root.INPUT.lastKind !== 'touch')
        setTimeout(() => {
          const b = this.bar.querySelector('.btn.red');
          if (!this.dead && this.game === g && b) b.focus();
        }, 700);
    }
    hold(v) {
      const g = this.game;
      if (g) g.held = v && g.phase !== 'over';
    }
    key(e, down) {
      const g = this.game;
      if (!g || g.phase === 'over' || e.code === 'Escape' || e.code === 'Tab') return;
      const act = /^(Space|Enter|KeyK|KeyJ)$/.test(e.code),
        duck = /^(ArrowDown|KeyS|ShiftLeft|ShiftRight)$/.test(e.code),
        side = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[e.code];
      if (!act && !duck && !side) return;
      e.preventDefault();
      e.stopPropagation();
      root.INPUT.kind('keys');
      this.press(act ? 'act' : duck ? 'duck' : 'side', down, side, e.repeat);
    }
    press(k, down, side, rep) {
      const g = this.game;
      if (!g) return;
      if (g.k === 'chug') {
        if (k !== 'side') this.hold(down);
        return;
      }
      if (k === 'duck') this.hold(down);
      if (!down || rep) return;
      const L = this.here.slice().sort((a, b) => this.head(a).x - this.head(b).x);
      if (k === 'side') this.sel = L[(L.indexOf(this.sel) + side + L.length) % L.length] || L[0];
      if (k === 'act') {
        if (!this.sel || this.sel.gone) this.sel = L[floor(L.length / 2)];
        const p = this.head(this.sel, -0.35);
        this.lob(p.x, p.y);
      }
    }
    // a gamepad, read by the menus: {l, r, d, a} and what they were last time
    pad(s, was) {
      const g = this.game;
      if (!g || g.phase === 'over') return false;
      for (const [k, n, v] of [
        ['a', 'act'],
        ['d', 'duck'],
        ['l', 'side', -1],
        ['r', 'side', 1],
      ])
        if (!!s[k] !== !!was[k]) this.press(n, !!s[k], v);
      return true;
    }
    count(g, t) {
      const k = Math.ceil(g.go - g.t);
      if (k !== g.cd) {
        g.cd = k;
        snd(k > 0 ? 'tick' : 'whistle');
      }
      return k > 0 ? k : t;
    }

    /* ---------- tape balls ---------- */
    tapeStart(g) {
      Object.assign(g, { go: 3, left: 40, hits: 0, took: 0, cool: 0, atk: 1.2, run: 7, streak: 0 });
      this.hud.innerHTML =
        '<div class="lkscore"><div><small>You</small><b data-k="h">0</b></div><div><small>Time</small><b data-k="t">40</b></div><div><small>Them</small><b data-k="d">0</b></div></div><div class="lkbig"></div><div class="lksel" hidden></div>';
      this.say(pick(this.here.filter((m) => !m.quiet)) || this.here[0], pick(B.SAY.tape), 2.2);
      this.sel = null;
    }
    set(k, v) {
      const e = this.hud.querySelector(`[data-k="${k}"]`);
      if (e && e.textContent !== String(v)) e.textContent = v;
    }
    big(t) {
      const e = this.hud.querySelector('.lkbig');
      if (e && e.textContent !== String(t)) e.textContent = t;
    }
    ball(from, to, v, who, tgt) {
      const q = this.balls.length >= 44 ? this.balls.shift().q : this.mesh(ballGeo(), plain);
      q.scale.setScalar(1.15);
      const d = hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]),
        t = max(0.18, d / v),
        G = 7;
      const b = {
        q,
        x: from[0],
        y: from[1],
        z: from[2],
        vx: (to[0] - from[0]) / t,
        vy: (to[1] - from[1]) / t + (G * t) / 2,
        vz: (to[2] - from[2]) / t,
        live: true,
        who,
        tgt,
        s: rnd(-9, 9),
        t: 0,
        eta: t,
      };
      this.balls.push(b);
      snd('whoosh', 0.8);
      return b;
    }
    lob(fx, fy) {
      const g = this.game;
      if (g.phase !== 'play' || g.cool > 0 || g.held) return;
      g.cool = 0.27;
      const cam = this.stage.cam,
        o = cam.position,
        dir = new T.Vector3(fx * 2 - 1, 1 - fy * 2, 0.5).unproject(cam).sub(o).normalize();
      // how far away the thing under the finger is
      let D0 = 1e9;
      const m = this.near(fx, fy);
      if (m) D0 = hypot(m.x - o.x, m.z - o.z) * 0.97;
      else {
        const f = (p, d, w) => (d ? (w - p) / d : -1);
        for (const k of [f(o.x, dir.x, W), f(o.x, dir.x, -W), f(o.y, dir.y, 0), f(o.y, dir.y, H), f(o.z, dir.z, FAR)])
          if (k > 0.2) D0 = min(D0, k);
      }
      const to = dir.multiplyScalar(D0).add(o);
      this.ball([o.x + 0.22, o.y - 0.3, o.z - 0.45], [to.x, to.y, to.z], 11.5, 'you', m);
      // they see it coming, sometimes
      if (m && m.sit && (!m.act || m.act.k === 'drink') && random() < clamp(0.3 + g.hits * 0.014, 0, 0.62))
        this.queue.push({ at: this.time + rnd(0.06, 0.2), m, act: 'duck' });
    }
    body(m) {
      const p = m.pup;
      if (!m.hv) m.hv = [new T.Vector3(), new T.Vector3()];
      p.head.getWorldPosition(m.hv[0]);
      m.hv[0].y += 0.1;
      p.torso.getWorldPosition(m.hv[1]);
      m.hv[1].lerp(m.hv[0], 0.4);
      return m.hv;
    }
    fly(dt) {
      const g = this.game,
        E = this.stage.cam.position;
      for (const b of this.balls) {
        if (b.rest) continue;
        b.t += dt;
        const n = 2,
          h = dt / n;
        for (let i = 0; i < n; i++) {
          b.vy -= 7 * h;
          b.x += b.vx * h;
          b.y += b.vy * h;
          b.z += b.vz * h;
          if (b.live && g && g.phase === 'play') {
            if (b.who !== 'you' && !b.tgt && b.z > E.z - 0.35) {
              b.live = false;
              if (this.eye.duck > 0.55) {
                this.pop({ x: 0.5, y: 0.3 }, 'Ducked it');
                b.gone = true;
              } else {
                g.took++;
                this.set('d', g.took);
                this.splat();
                b.vz *= -0.3;
                b.vx *= 0.3;
                b.gone = true;
                if (!b.who.gone && !b.who.quiet && random() < 0.5) this.say(b.who, pick(B.SAY.got), 1.1);
              }
              break;
            }
            for (const m of this.here) {
              if (m === b.who || (b.who !== 'you' && m !== b.tgt)) continue;
              const [a, c] = this.body(m),
                r = b.who === 'you' ? 0.06 : 0;
              if (
                hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 0.27 + r ||
                hypot(b.x - c.x, b.y - c.y, b.z - c.z) < 0.34 + r
              ) {
                b.live = false;
                b.vx *= -0.25;
                b.vz *= -0.25;
                b.vy = 1.2;
                this.struck(m, b, g);
                break;
              }
            }
          }
        }
        if (b.y < 0.09) {
          b.y = 0.09;
          b.vy = abs(b.vy) * 0.42;
          b.vx *= 0.6;
          b.vz *= 0.6;
          b.live = false;
          if (b.vy < 0.5) b.rest = true;
        }
        if (abs(b.x) > W - 0.09) {
          b.x = clamp(b.x, -W + 0.09, W - 0.09);
          b.vx *= -0.4;
          b.live = false;
        }
        if (b.z < FAR + 0.1) {
          b.z = FAR + 0.1;
          b.vz *= -0.4;
          b.live = false;
        }
        if (b.y > H) b.vy = -abs(b.vy) * 0.4;
        b.q.visible = !b.gone;
        if (b.gone) b.rest = true;
        b.q.position.set(b.x, b.y, b.z);
        b.q.rotation.set(b.t * b.s, b.t * b.s * 0.7, 0);
      }
    }
    struck(m, b, g) {
      const wind = m.act && m.act.k === 'wind',
        run = !!m.path,
        again = m.act && m.act.k === 'hit'; // no points for hitting someone who has just been hit
      m.hs = b.vx > 0 ? 1 : -1;
      if (!run) this.act(m, 'hit');
      snd('splat');
      if (b.who !== 'you' || again) return;
      const n = run ? 3 : wind ? 2 : 1;
      g.hits += n;
      this.set('h', g.hits);
      this.pop(this.head(m), n === 3 ? '+3 on the run' : n === 2 ? '+2 got in first' : '+1', n > 1 ? 'hot' : '');
      if (random() < 0.3 || m.quiet) this.say(m, this.line(m, 'hit'), 1.1);
    }
    splat() {
      snd('splat');
      this.stage.shake = 0.35;
      const e = this.splatEl;
      e.hidden = true;
      void e.offsetWidth;
      e.style.left = rnd(22, 78) + '%';
      e.style.top = rnd(25, 62) + '%';
      e.hidden = false;
      this.splatEnd = this.time + 0.9;
      if (navigator.vibrate)
        try {
          navigator.vibrate(40);
        } catch (x) {}
    }
    tapeFrame(g, dt) {
      g.t += dt;
      g.cool -= dt;
      this.eye.duck = lerp(this.eye.duck, g.held ? 1 : 0, 1 - exp(-16 * dt));
      if (this.splatEnd && this.time > this.splatEnd) {
        this.splatEl.hidden = true;
        this.splatEnd = 0;
      }
      if (g.phase === 'intro') {
        this.big(this.count(g, ''));
        if (g.t >= g.go) {
          g.phase = 'play';
          this.big('');
        }
        return;
      }
      const se = this.hud.querySelector('.lksel');
      if (this.sel && !this.sel.gone && root.INPUT.lastKind !== 'touch' && g.phase === 'play') {
        const p = this.head(this.sel, 0.1);
        se.hidden = false;
        se.style.left = p.x * 100 + '%';
        se.style.top = p.y * 100 + '%';
      } else se.hidden = true;
      if (g.phase !== 'play') return;
      g.left -= dt;
      this.set('t', max(0, Math.ceil(g.left)));
      const free = this.here.filter((m) => m.sit && !m.act);
      // somebody has a go at you, or at each other
      g.atk -= dt;
      if (g.atk <= 0 && free.length) {
        g.atk = lerp(1.25, 0.65, 1 - g.left / 40) * rnd(0.8, 1.25) * (this.here.length < 4 ? 1.35 : 1);
        const m = pick(free),
          o = this.here.filter((q) => q !== m && !q.path),
          tg = random() < 0.75 || !o.length ? null : pick(o);
        this.act(m, 'wind');
        if (!tg) this.pop(this.head(m), '!', 'warn');
        m.act.then = () => {
          this.act(m, 'throw');
          const f = [m.x + cos(m.h) * 0.5, 1.45, m.z + sin(m.h) * 0.5],
            E = this.stage.cam.position;
          if (tg) {
            const [a] = this.body(tg);
            this.ball(f, [a.x, a.y - 0.1, a.z], 9, m, tg);
          } else this.ball(f, [E.x + rnd(-0.1, 0.1), (this.stage.tall ? 2.05 : 1.8) + 0.02, E.z - 0.2], 8.5, m, null);
        };
      }
      // and somebody makes a run for the other side
      g.run -= dt;
      if (g.run <= 0 && free.length > 1) {
        g.run = rnd(6, 9);
        const m = pick(free),
          z = min(m.seat.z, -0.2);
        this.walk(m, [{ x: -m.side * 0.85, z, s: 2.3 }, { wait: 0.25 }, { x: m.seat.x, z: m.seat.z, s: 2.3 }], () =>
          this.sitDown(m),
        );
      }
      for (const m of this.here) if (m.sit && !m.act && m.can > 0.3 && random() < dt * 0.05) this.act(m, 'drink');
      if (g.left <= 0) {
        snd('buzz');
        const best = this.best.tape || 0,
          w = g.hits - g.took,
          top = g.hits > best;
        if (top) this.onBest('tape', g.hits);
        this.eye.duck = 0;
        this.over(
          g,
          w > 0 ? 'You win.' : w ? 'They got you.' : 'All square.',
          `${g.hits} to ${g.took}. ${top && best ? 'New best!' : top ? '' : `Best is ${best}.`}`,
        );
        for (const m of this.here) if (!m.path && (w <= 0 || random() < 0.4)) this.act(m, w > 0 ? 'laugh' : 'cheer');
        this.big('');
      }
    }

    /* ---------- the chug-off ---------- */
    chugStart(g) {
      const near = this.here.slice().sort((a, b) => b.seat.z - a.seat.z),
        q = near.find((m) => m.quiet),
        L = near.slice(0, 3);
      if (q && !L.includes(q)) L[min(2, L.length - 1)] = q; // Josh never misses one
      Object.assign(g, { go: 3, tilt: 0, left: 1, time: 0, choke: 0, foam: 0, gulp: 0, place: 0, wob: rnd(0, 9) });
      const w = this.chugWins || 0;
      g.r = L.map((m) => {
        m.left = 1;
        m.pour = 0;
        m.can = 1;
        m.pup.can.visible = true;
        this.act(m, 'chug');
        return {
          m,
          v: (m.quiet ? rnd(0.118, 0.132) : rnd(0.082, 0.118)) * (1 + 0.05 * min(5, w)),
          stop: rnd(1.5, 5),
          rest: 0,
        };
      });
      this.mine = 1;
      const row = (n, k, me) =>
        `<div class="${me ? 'me' : ''}"><span>${esc(n)}</span><i><u data-b="${k}"></u></i><em data-p="${k}"></em></div>`;
      this.hud.innerHTML = `<div class="lkrace">${row('You', 'y', 1)}${g.r.map((r, i) => row(first(r.m.p), i)).join('')}</div><div class="lkgauge"><b></b><u></u></div><div class="lkbig"></div>`;
      g.el = {
        zone: this.hud.querySelector('.lkgauge b'),
        mark: this.hud.querySelector('.lkgauge u'),
        wrap: this.hud.querySelector('.lkgauge'),
      };
      this.say(pick(this.here.filter((m) => !m.quiet)) || this.here[0], pick(B.SAY.chug), 2.2);
    }
    chugFrame(g, dt) {
      g.t += dt;
      if (g.phase === 'intro') {
        this.big(this.count(g, ''));
        if (g.t >= g.go) {
          g.phase = 'play';
          this.big('');
        }
      }
      const on = g.phase === 'play',
        half = 0.105,
        mid = lerp(0.4, 0.82, 1 - g.left) + 0.045 * sin(g.t * 2.1 + g.wob);
      if (g.choke > 0) g.choke -= dt;
      const up = g.held && g.choke <= 0 && g.phase !== 'over' && g.left > 0;
      g.tilt = clamp(g.tilt + (up ? 0.85 : -1.05) * dt, 0, 1);
      if (!on && g.phase === 'intro') g.tilt = min(g.tilt, 0.25);
      if (on) {
        g.time += dt;
        const d = g.tilt - mid,
          ok = abs(d) < half;
        if (g.left > 0) {
          let v = 0;
          if (g.choke <= 0) {
            if (ok) v = 0.158;
            else if (d < 0) v = 0.05 * clamp(g.tilt / mid, 0, 1);
            else v = 0.05;
            g.foam = d > half ? g.foam + dt : max(0, g.foam - dt * 2);
            if (g.foam > 0.32) {
              g.choke = 0.9;
              g.foam = 0;
              snd('cough');
              this.pop({ x: 0.5, y: 0.62 }, 'Too much!', 'warn');
              const c = this.stage.cam.position;
              this.stage.fx.burst(16, () => ({
                x: c.x + rnd(-0.1, 0.1),
                y: c.y - 0.2,
                z: c.z - 0.7,
                vx: rnd(-0.7, 0.7),
                vy: rnd(0.2, 1.2),
                vz: rnd(-1.4, -0.3),
                g: 4,
                l: 0.7,
                s: 0.022,
                c: [1, 0.97, 0.85],
              }));
            }
          }
          g.left = max(0, g.left - v * dt);
          this.mine = max(0.01, g.left);
          g.gulp -= dt;
          if (v > 0.1 && g.gulp <= 0) {
            snd('gulp');
            g.gulp = 0.42;
          }
          if (g.left <= 0) this.finishChug(g, null);
        }
        for (const r of g.r) {
          if (r.place) continue;
          r.stop -= dt;
          if (r.stop <= 0) {
            r.rest = r.m.quiet ? 0.25 : rnd(0.4, 1);
            r.stop = rnd(2.5, 5);
          }
          r.rest -= dt;
          const go = r.rest <= 0;
          r.m.pour = lerp(r.m.pour, go ? 1 : 0.2, 1 - exp(-9 * dt));
          if (go) r.m.left = max(0, r.m.left - r.v * dt);
          if (r.m.left <= 0) this.finishChug(g, r);
        }
        g.el.wrap.classList.toggle('ok', ok && g.choke <= 0);
      } else if (g.phase === 'intro') for (const r of g.r) r.m.pour = 0.1;
      if (g.el) {
        g.el.zone.style.bottom = (mid - half) * 100 + '%';
        g.el.zone.style.height = half * 200 + '%';
        g.el.mark.style.bottom = g.tilt * 100 + '%';
        g.el.wrap.classList.toggle('bad', g.choke > 0);
        const w = (k, v) => (this.hud.querySelector(`[data-b="${k}"]`).style.width = v * 100 + '%');
        w('y', 1 - g.left);
        g.r.forEach((r, i) => w(i, 1 - r.m.left));
      }
    }
    finishChug(g, r) {
      const n = ++g.place,
        nth = D.nth(n);
      this.hud.querySelector(`[data-p="${r ? g.r.indexOf(r) : 'y'}"]`).textContent = nth;
      snd(r ? 'clink' : 'perfect');
      if (r) {
        r.place = n;
        r.m.pour = 0;
        r.m.can = 0.01;
        this.act(r.m, n === 1 ? 'cheer' : 'nod');
        if (n === 1) this.say(r.m, this.line(r.m, 'won'), 1.8);
        return;
      }
      g.held = false;
      setTimeout(() => !this.dead && snd('burp'), 500);
      const s = g.time.toFixed(1),
        best = this.best.chug,
        top = !best || g.time < best;
      if (top) this.onBest('chug', +s);
      this.chugWins = n === 1 ? (this.chugWins || 0) + 1 : 0;
      const beat = n === 1 && g.r.some((q) => q.m.quiet) ? g.r.find((q) => q.m.quiet) : null;
      for (const q of g.r) if (!q.place) this.act(q.m, 'nod');
      if (n === 1) {
        const l = g.r.filter((q) => !q.m.quiet);
        if (l.length) this.say(pick(l).m, pick(B.SAY.lost), 2.4);
      }
      this.over(
        g,
        n === 1 ? 'You win.' : `You came ${nth}.`,
        `${s} seconds. ${beat ? `You even beat ${first(beat.m.p)}. ` : ''}${top && best ? 'New best!' : top ? '' : `Best is ${best}.`}`,
      );
    }
  }
  function turn(a, b, k) {
    let d = b - a;
    while (d > PI) d -= 2 * PI;
    while (d < -PI) d += 2 * PI;
    return abs(d) <= k ? b : a + Math.sign(d) * k;
  }
  root.LOCKER = { Locker };
})(window);
