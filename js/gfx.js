// Renderer: a PS1-flavoured look on top of three.js. Low internal resolution, vertices snapped to the
// pixel grid, affine texture warp, per-vertex light, ordered dither down to 15-bit colour.
(function (root) {
  'use strict';
  const T = root.THREE,
    A = root.ART,
    S = root.SIM,
    R = S.R,
    { sin, cos, PI, abs, min, max, hypot, atan2, sign, floor, exp, sqrt } = Math;
  const lerp = S.lerp,
    clamp = S.clamp,
    wrap = S.wrap;

  /* ---------- material ---------- */
  const U = {
    uRes: { value: new T.Vector2(320, 240) },
    uFogC: { value: new T.Color('#222222') },
    uFogN: { value: 30 },
    uFogF: { value: 95 },
    uSun: { value: new T.Vector3(0.35, 0.85, 0.4).normalize() },
    uSunC: { value: new T.Color(1, 1, 1) },
    uAmb: { value: 0.55 },
    uGnd: { value: new T.Color(1, 1, 1) },
    uRimC: { value: new T.Color(1, 1, 1) },
    uTime: { value: 0 },
  };
  const VS = `uniform vec2 uRes; uniform vec3 uSun; uniform vec3 uSunC, uGnd, uRimC; uniform float uRim, uShine; uniform float uAmb, uFogN, uFogF, uTime, uAffine, uLit, uBounce; uniform vec2 uRep;
  varying vec3 vC; varying vec3 vS; varying vec3 vT; varying float vF;
  void main(){ vec4 wp = modelMatrix * vec4(position,1.); if(uBounce>0.) wp.y += uBounce*abs(sin(uTime*8.+floor(wp.x*.7)*1.9+floor(wp.z*.7)*2.7+floor(wp.y)*1.3));
    vec4 mv = viewMatrix*wp; vec4 p = projectionMatrix*mv; if(p.w>.05){ vec2 r=uRes*.5; p.xy=(floor(p.xy/p.w*r+.5)/r)*p.w; }
    vec3 n = normalize(mat3(modelMatrix)*normal); float l = max(0.,dot(n,uSun)); vC = color*mix(vec3(1.),uAmb*mix(uGnd,vec3(1.),clamp(n.y*.6+.6,0.,1.))+uSunC*l*.62,uLit);
    vec3 ey = normalize(cameraPosition-wp.xyz); float e = 1.-max(0.,dot(n,ey)); vS = uRimC*uRim*e*e*(.35+.65*max(0.,n.y*.5+.5))+uSunC*uShine*pow(max(0.,dot(n,normalize(uSun+ey))),14.);
    vF = clamp((-mv.z-uFogN)/(uFogF-uFogN),0.,1.); float w = mix(1.,max(p.w,.2),uAffine); vT = vec3(uv*uRep*w,w); gl_Position = p; }`;
  const FS = `uniform sampler2D map; uniform vec3 uFogC, uTint; uniform float uAlpha, uFogK, uFlash; varying vec3 vC; varying vec3 vS; varying vec3 vT; varying float vF;
  float b2(vec2 a){ a=floor(a); return fract(a.x/2.+a.y*a.y*.75); } float b4(vec2 a){ return b2(.5*a)*.25+b2(a); }
  void main(){ vec4 t = texture2D(map, vT.xy/vT.z); if(t.a<.35) discard; vec3 c = t.rgb*vC*uTint+vS; c = mix(c,vec3(1.),uFlash); c = mix(c,uFogC,vF*uFogK); float d=b4(gl_FragCoord.xy); c = floor(c*31.+d)/31.; gl_FragColor = vec4(c, uAlpha*t.a); }`;
  const white = tex(
    (() => {
      const c = A.cv(2, 2),
        g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, 2, 2);
      return c;
    })(),
  );
  function tex(c, rep) {
    const t = new T.CanvasTexture(c);
    t.magFilter = t.minFilter = T.NearestFilter;
    t.generateMipmaps = false;
    if (rep) t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  function mat(o = {}) {
    return new T.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      vertexColors: true,
      side: o.double ? T.DoubleSide : T.FrontSide,
      transparent: !!o.alpha,
      depthWrite: o.depthWrite !== undefined ? o.depthWrite : !o.alpha,
      blending: o.add ? T.AdditiveBlending : T.NormalBlending,
      polygonOffset: !!o.off,
      polygonOffsetFactor: -(o.off || 0),
      polygonOffsetUnits: -(o.off || 0) * 4,
      uniforms: {
        ...U,
        map: { value: o.map || white },
        uTint: { value: new T.Color(o.tint || '#ffffff') },
        uAlpha: { value: o.alpha || 1 },
        uAffine: { value: o.affine ?? 1 },
        uLit: { value: o.unlit ? 0 : 1 },
        uFogK: { value: o.fog ?? 1 },
        uBounce: { value: o.bounce || 0 },
        uRep: { value: new T.Vector2(...(o.rep || [1, 1])) },
        uFlash: { value: 0 },
        uRim: { value: o.rim || 0 },
        uShine: { value: o.shine || 0 },
      },
      ...(o.stencil || {}),
    });
  }

  /* ---------- geometry builder ---------- */
  class Geo {
    constructor() {
      this.p = [];
      this.n = [];
      this.u = [];
      this.c = [];
      this.m = new T.Matrix4();
    }
    at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
      this.m.compose(
        new T.Vector3(x, y, z),
        new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)),
        typeof s === 'number' ? new T.Vector3(s, s, s) : new T.Vector3(...s),
      );
      return this;
    }
    // col is one colour, or a list with one for each corner (as '#rrggbb' or [r, g, b]) to blend between
    tri(a, b, c, col, ua, ub, uc, na, nb, nc) {
      const v = [a, b, c].map((q) => new T.Vector3(...q).applyMatrix4(this.m));
      let N;
      if (!na) {
        N = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
      }
      const K = (Array.isArray(col) ? col : [col, col, col]).map((c) =>
        Array.isArray(c) ? { r: c[0], g: c[1], b: c[2] } : new T.Color(c || '#ffffff'),
      );
      v.forEach((q, i) => {
        const k = K[i];
        this.p.push(q.x, q.y, q.z);
        const nn = na ? new T.Vector3(...[na, nb, nc][i]).transformDirection(this.m) : N;
        this.n.push(nn.x, nn.y, nn.z);
        const uu = [ua, ub, uc][i] || [0, 0];
        this.u.push(uu[0], uu[1]);
        this.c.push(k.r, k.g, k.b);
      });
      return this;
    }
    quad(a, b, c, d, col, uv = [0, 0, 1, 1]) {
      const [u0, v0, u1, v1] = uv;
      const m = Array.isArray(col);
      this.tri(a, b, c, m ? [col[0], col[1], col[2]] : col, [u0, v0], [u1, v0], [u1, v1]);
      this.tri(a, c, d, m ? [col[0], col[2], col[3]] : col, [u0, v0], [u1, v1], [u0, v1]);
      return this;
    }
    grid(o, du, dv, nu, nv, col, uv = [0, 0, 1, 1]) {
      const P = (i, j) => [0, 1, 2].map((k) => o[k] + (du[k] * i) / nu + (dv[k] * j) / nv);
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const f = (a, b) => [lerp(uv[0], uv[2], a / nu), lerp(uv[1], uv[3], b / nv)];
          const a = f(i, j),
            c = f(i + 1, j + 1);
          this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), col, [a[0], a[1], c[0], c[1]]);
        }
      return this;
    }
    box(x, y, z, sx, sy, sz, col, col2) {
      const a = sx / 2,
        b = sy / 2,
        c = sz / 2,
        q = (p) => [x + p[0] * a, y + p[1] * b, z + p[2] * c];
      const F = [
        [
          [-1, -1, 1],
          [1, -1, 1],
          [1, 1, 1],
          [-1, 1, 1],
        ],
        [
          [1, -1, -1],
          [-1, -1, -1],
          [-1, 1, -1],
          [1, 1, -1],
        ],
        [
          [1, -1, 1],
          [1, -1, -1],
          [1, 1, -1],
          [1, 1, 1],
        ],
        [
          [-1, -1, -1],
          [-1, -1, 1],
          [-1, 1, 1],
          [-1, 1, -1],
        ],
        [
          [-1, 1, 1],
          [1, 1, 1],
          [1, 1, -1],
          [-1, 1, -1],
        ],
        [
          [-1, -1, -1],
          [1, -1, -1],
          [1, -1, 1],
          [-1, -1, 1],
        ],
      ];
      F.forEach((f, i) => this.quad(...f.map(q), i === 4 ? col2 || col : col));
      return this;
    }
    // rings: [y, rx, rz, offsetX, offsetZ, colour]; smooth sides, u runs round the body with the front at .75
    loft(rings, seg = 8, col, o = {}) {
      const y0 = rings[0][0],
        y1 = rings[rings.length - 1][0],
        pt = (r, k) => {
          const a = -PI / 2 + (2 * PI * k) / seg;
          return [(r[3] || 0) + r[1] * cos(a), r[0], (r[4] || 0) + r[2] * sin(a)];
        },
        nn = (k) => {
          const a = -PI / 2 + (2 * PI * k) / seg;
          return [cos(a), 0.15, sin(a)];
        };
      for (let i = 0; i < rings.length - 1; i++) {
        const a = rings[i],
          b = rings[i + 1],
          va = (a[0] - y0) / (y1 - y0 || 1),
          vb = (b[0] - y0) / (y1 - y0 || 1),
          cc = b[5] || a[5] || col,
          ca = o.blend ? a[5] || col : cc;
        for (let k = 0; k < seg; k++) {
          const u0 = 1 - k / seg,
            u1 = 1 - (k + 1) / seg,
            A0 = pt(a, k),
            A1 = pt(a, k + 1),
            B0 = pt(b, k),
            B1 = pt(b, k + 1);
          this.tri(A0, B1, A1, [ca, cc, ca], [u0, va], [u1, vb], [u1, va], nn(k), nn(k + 1), nn(k + 1));
          this.tri(A0, B0, B1, [ca, cc, cc], [u0, va], [u0, vb], [u1, vb], nn(k), nn(k), nn(k + 1));
        }
      }
      for (const [r, up] of [
        [rings[0], 0],
        [rings[rings.length - 1], 1],
      ])
        if (!o.open && r[1] > 0.01)
          for (let k = 0; k < seg; k++) {
            const c = [r[3] || 0, r[0], r[4] || 0],
              p = pt(r, k),
              q = pt(r, k + 1),
              uv = [o.capU ?? 0.99, up ? 0.99 : 0.01];
            up ? this.tri(c, q, p, r[5] || col, uv, uv, uv) : this.tri(c, p, q, r[5] || col, uv, uv, uv);
          }
      return this;
    }
    build() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
      g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
      g.computeBoundingSphere();
      return g;
    }
    mesh(m) {
      const q = new T.Mesh(this.build(), m || plain);
      return q;
    }
  }
  const plain = mat(),
    cloth = mat({ rim: 0.2, tint: '#ececec' }), // skaters stand out from the floor by a line of light round their edges
    hard = mat({ rim: 0.22, shine: 0.5 }); // helmets, masks, pads, skates

  /* ---------- players ---------- */
  const UP = new T.Vector3(0, 1, 0),
    v1 = new T.Vector3(),
    v2 = new T.Vector3(),
    v3 = new T.Vector3(),
    m4 = new T.Matrix4();
  const teamMats = {};
  function tmats(t) {
    const k = t.id + t.col.join() + t.pat;
    return (teamMats[k] = teamMats[k] || {
      sleeve: mat({ map: tex(A.sleeve(t)), rim: 0.2, tint: '#ececec' }),
      sock: mat({ map: tex(A.sock(t)), rim: 0.2, tint: '#ececec' }),
    });
  }
  const shared = {};
  const geoCache = (k, f) => (shared[k] = shared[k] || f());
  const blobMat = mat({ map: tex(A.blob()), alpha: 0.38, unlit: true, off: 2, fog: 0.4 });
  const STANCE = {
    crouch: 0.32,
    pitch: 0.42,
    roll: 0,
    twist: 0,
    lift: 0,
    fy: 0,
    tip: 0,
    lx: 0.02,
    ly: 0,
    lz: -0.2,
    rx: 0.02,
    ry: 0,
    rz: 0.2,
    bx: 0.95,
    by: 0.03,
    bz: 0.3,
    tx: 0.3,
    ty: 1.0,
    tz: -0.14,
    free: 0,
    hx: 0.5,
    hy: 1.5,
    hz: -0.5,
    hyaw: 0,
    hp: 0,
    spin: 0,
    blade: 0,
    side: 0,
    grip: 1.27,
    low: 0.74,
  };

  /* Goal celebrations. Written for a right-hander; hd = -1 mirrors them. t runs from the moment the puck went in.
     hold(): where the top hand is, which way the blade points from it, and how far along the stick the hand sits.
     free(): the other hand, off the stick. Hands are kept within arm's reach in update(). */
  function cele(o, d, hd) {
    const t = d.t,
      v = d.cv,
      n = d.p.num,
      s = sin,
      mx = max;
    const hold = (x, y, z, ux, uy, uz, g = 1.2) => {
        const l = hypot(ux, uy, uz);
        ux /= l;
        uy /= l;
        uz /= l;
        o.grip = g;
        o.bx = x + ux * g;
        o.by = y + uy * g;
        o.bz = (z + uz * g) * hd;
        o.tx = o.bx - ux;
        o.ty = o.by - uy;
        o.tz = o.bz - uz * hd;
      },
      free = (x, y, z) => {
        o.free = 1;
        o.hx = x;
        o.hy = y;
        o.hz = z * hd;
      };
    const arms = (T, k = 1) => {
      const w = s(T * 9);
      o.pitch = 0.06;
      o.crouch = 0.2;
      o.hp = -0.2;
      hold(0.14, 1.94 + 0.1 * w, -0.42, -0.2, 0.9, -0.4 + 0.35 * s(T * 4.5), 0.85);
      free(0.32 - 0.08 * w, 1.5 + 0.46 * w * k, 0.42);
    }; // stick up, other fist pumping
    o.hyaw = 0;
    o.rate = 24;
    if (v !== 'hug' && v !== 'chase' && v !== 'pump' && v !== 'ride' && v !== 'glass' && t < 0.55) {
      arms(t);
      hold(0.1, 1.98, -0.42, -0.15, 0.9, -0.4, 0.9);
      free(0.1, 1.98, 0.45);
      o.lift = 0.34 * s(min(1, t / 0.5) * PI);
      return;
    } // the first half second is pure joy
    const T = t - 0.55;
    switch (v) {
      case 'pump':
      case 'chase':
        arms(t + n * 0.13);
        break;
      case 'knee': {
        const c = s(T * 7.5),
          e = 0.5 + 0.5 * c;
        o.crouch = 1;
        o.pitch = -0.02 + 0.22 * (1 - e);
        o.hp = -0.25 * e;
        o.lx = 0.46;
        o.lz = -0.2;
        o.rx = -0.56;
        o.ry = 0.07;
        o.rz = 0.2;
        o.lift = -0.03;
        hold(0.32, 0.98, -0.46, 0.6, -0.76, -0.25, 1.15);
        free(lerp(0.02, 0.42, e), lerp(0.95, 1.72, e), 0.42);
        o.twist = -0.25 * (1 - e) * hd;
        break;
      } // one knee, sawing the arm down
      case 'ride': {
        const g = abs(s(t * 7)),
          q = s(t * 7);
        o.crouch = 0.24;
        o.pitch = 0.16 + 0.14 * s(t * 14);
        hold(0.46, 0.84, -0.08, -0.94, -0.3, 0.05, 0.95);
        free(0.12 + 0.22 * cos(t * 11), 1.95, 0.3 + 0.22 * s(t * 11));
        o.lift = 0.16 * g;
        o.lx = 0.3 * q;
        o.rx = -0.3 * q;
        o.ly = 0.14 * mx(0, q);
        o.ry = 0.14 * mx(0, -q);
        o.lz = -0.27;
        o.rz = 0.27;
        o.hp = -0.1;
        break;
      } // hobby horse, with a lasso
      case 'guitar': {
        const b = abs(s(T * 6.5)),
          w = ((T % 2.3) - 1.6) / 0.6,
          kk = mx(0, s(T * 3.6));
        o.rate = 42;
        o.crouch = 0.4 + 0.1 * b;
        o.pitch = -0.05 + 0.3 * b;
        o.hp = 0.4 * b;
        o.lz = -0.36;
        o.rz = 0.38;
        o.lx = 0.16;
        o.rx = -0.2 + 0.65 * kk;
        o.ry = 0.34 * kk;
        o.twist = 0.28 * s(T * 3.2) * hd;
        o.roll = 0.1 * s(T * 3.2);
        hold(0.34, 1.3, -0.46, 0.06, -0.42, 0.9, 1.02);
        w > 0
          ? free(0.2 + 0.3 * cos(w * 2 * PI + 1.5), 1.38 + 0.5 * s(w * 2 * PI + 1.5), 0.38)
          : free(0.36, 1.02 + 0.15 * s(T * 27), 0.14);
        break;
      } // windmill every couple of seconds
      case 'glass':
        if (d.cs == null || d.cs < 0) {
          arms(t);
          break;
        } else {
          const c = d.cs,
            q = min(1, (c % 1) / 0.55),
            air = s(q * PI),
            k = s(c * 17);
          o.rate = 36;
          o.crouch = 0.12 + 0.35 * (1 - air);
          o.pitch = 0.1;
          o.hp = -0.25;
          o.lift = 0.62 * air;
          hold(0.42, 1.86 + 0.1 * k, -0.3, -0.12, 0.95, -0.25, 0.75);
          free(0.46, 1.86 - 0.1 * k, 0.34);
          o.lx = -0.12;
          o.rx = -0.3;
          o.ry = 0.3 * air;
          o.ly = 0.12 * air;
          break;
        } // jumping at the glass
      case 'bow': {
        const c = T % 1.1,
          k = min(1, c / 0.6),
          go = c > 0.85;
        o.rate = go ? 40 : 18;
        o.crouch = 0.34;
        o.lx = 0.36;
        o.rx = -0.36;
        o.pitch = go ? -0.14 : 0.04;
        o.twist = 0.55 * k * hd;
        o.hp = -0.05;
        hold(0.6, 1.42, -0.16, go ? 0.25 : 0.02, -1, 0.03, 0.68);
        go ? free(-0.34, 1.75, 0.5) : free(lerp(0.52, -0.02, k), 1.44, lerp(-0.08, 0.3, k));
        break;
      } // draws the stick like a bow
      case 'spin': {
        const c = T % 1.45,
          a = (c - 0.22) / 0.62,
          up = a > 0 && a < 1;
        o.rate = 40;
        o.crouch = up ? 0.15 : 0.55 - 0.4 * min(1, mx(0, (c - 0.84) / 0.3));
        o.pitch = 0.05;
        o.hp = -0.2;
        o.lift = up ? 0.8 * s(a * PI) : 0;
        o.spin = up ? a * 2 * PI * hd : 0;
        hold(0.06, up ? 1.96 : 1.7 + 0.2 * abs(s(T * 8)), -0.27, 0, -0.02, 1, 1.27);
        if (up) {
          o.lx = -0.12;
          o.rx = -0.2;
          o.ly = 0.16;
          o.ry = 0.3;
        }
        break;
      } // full turn in the air, stick overhead
      case 'row': {
        const a = t * 5,
          c = cos(a);
        o.rate = 26;
        o.crouch = 1;
        o.lift = -0.36;
        o.pitch = 0.16 + 0.3 * c;
        o.lx = 0.72;
        o.rx = 0.72;
        o.ly = 0.26;
        o.ry = 0.26;
        o.lz = -0.2;
        o.rz = 0.2;
        hold(0.34 + 0.14 * c, 1.02 + 0.07 * s(a), -0.12, 0.5 * c, -0.5 + 0.28 * s(a), 0.8, 1.24);
        o.hp = -0.1;
        break;
      } // everyone in the boat
      case 'disco': {
        const q = s(T * 6.3),
          up = q > 0;
        o.rate = 20;
        o.crouch = 0.18 + 0.14 * abs(q);
        o.pitch = 0.04;
        o.roll = 0.24 * q;
        o.lz = -0.24;
        o.rz = 0.26;
        o.ly = 0.12 * mx(0, -q);
        o.ry = 0.12 * mx(0, q);
        o.lx = 0.05;
        o.hp = up ? -0.3 : 0.05;
        o.hyaw = up ? 0.5 * hd : -0.2 * hd;
        hold(0.34, 1.02, -0.46, 0.04, -1, -0.06, 1.0);
        up ? free(0.2, 1.98, 0.56) : free(0.36, 0.86, -0.12);
        break;
      } // point at the roof, point at the floor
      default: {
        const T2 = t + n * 0.21;
        o.rate = 28;
        o.crouch = 0.22;
        o.pitch = 0.3;
        o.lift = 0.24 * abs(s(T2 * 8));
        hold(0.36, 1.68, -0.34, 0.02, 0.9, -0.4, 0.8);
        free(0.52, 1.4 + 0.13 * s(T2 * 16), 0.16);
      } // the pile-on: bouncing, patting the helmet
    }
  }

  class Puppet {
    constructor(p, t, o = {}) {
      this.p = p;
      this.t = t;
      this.g = new T.Group();
      this.goalie = p.pos === 'G';
      this.c = { ...STANCE };
      this.face = 0;
      const M = tmats(t),
        b = p.build || 1,
        gk = this.goalie;
      const pants = t.col[3],
        hel = t.hel || (A.lum(t.col[3]) > 0.75 ? t.col[0] : t.col[3]),
        w = gk ? 1.2 : 1;
      this.b = b;
      const add = (geo, m, par) => {
        const q = new T.Mesh(geo, m);
        q.frustumCulled = false;
        (par || this.g).add(q);
        return q;
      };
      this.jm = mat({ map: tex(A.jersey(t, p.num, root.DATA.surname(p.name))), rim: 0.2, tint: '#ececec' });
      this.fm = mat({ map: tex(A.face(p)), rim: 0.1 });
      this.torso = new T.Group();
      this.g.add(this.torso);
      add(
        geoCache('torso' + gk, () =>
          new Geo()
            .loft(
              [
                [-0.08, 0.185 * w, 0.23 * w],
                [0.06, 0.18 * w, 0.225 * w],
                [0.26, 0.205 * w, 0.27 * w],
                [0.42, 0.205 * w, 0.315 * w],
                [0.51, 0.165 * w, 0.29 * w],
                [0.57, 0.105 * w, 0.17 * w],
                [0.62, 0.08, 0.095],
              ],
              10,
              '#ffffff',
            )
            .build(),
        ),
        this.jm,
        this.torso,
      );
      this.head = new T.Group();
      this.head.position.set(0.03, 0.66, 0);
      this.torso.add(this.head);
      const hs = gk ? 1.18 : 1.12;
      this.head.scale.setScalar(hs);
      add(
        geoCache('head', () =>
          new Geo()
            .loft(
              [
                [-0.1, 0.06, 0.06],
                [-0.03, 0.1, 0.09],
                [0.06, 0.13, 0.115],
                [0.17, 0.135, 0.12],
                [0.27, 0.09, 0.085],
              ],
              8,
              '#ffffff',
            )
            .build(),
        ),
        this.fm,
        this.head,
      );
      if (gk)
        add(
          geoCache('mask' + t.col.join(), () => {
            const g = new Geo();
            g.loft(
              [
                [-0.07, 0.1, 0.1, 0.03],
                [0.02, 0.16, 0.145, 0.015],
                [0.14, 0.165, 0.15],
                [0.25, 0.14, 0.13],
                [0.32, 0.06, 0.06],
              ],
              8,
              t.col[0],
            );
            g.box(0.135, 0.09, 0, 0.1, 0.1, 0.2, '#15161c');
            for (const z of [-0.06, 0, 0.06]) g.box(0.19, 0.09, z, 0.012, 0.11, 0.014, '#d9dee0');
            g.box(0.19, 0.09, 0, 0.012, 0.014, 0.21, '#d9dee0');
            g.box(0, 0.3, 0, 0.22, 0.05, 0.05, t.col[1]);
            for (const z of [-1, 1])
              g.box(0.03, 0.12, z * 0.15, 0.13, 0.05, 0.02, t.col[1]).box(
                -0.03,
                0.03,
                z * 0.142,
                0.1,
                0.04,
                0.02,
                t.col[2],
              );
            return g.build();
          }),
          hard,
          this.head,
        );
      else
        (add(
          geoCache('helm' + hel + t.col[1], () => {
            const g = new Geo();
            g.loft(
              [
                [0.13, 0.155, 0.145, -0.015],
                [0.2, 0.16, 0.148, -0.015],
                [0.28, 0.13, 0.12, -0.015],
                [0.325, 0.06, 0.06, -0.015],
              ],
              8,
              hel,
            );
            g.box(-0.09, 0.06, 0, 0.12, 0.16, 0.24, hel);
            g.box(-0.01, 0.315, 0, 0.2, 0.03, 0.05, t.col[1]);
            for (const z of [-0.07, 0.07]) g.box(0.0, 0.3, z, 0.13, 0.022, 0.022, '#0b0c10'); // vents
            for (const z of [-1, 1]) g.box(0.03, 0.12, z * 0.135, 0.09, 0.075, 0.03, hel); // ears
            g.box(0.12, 0.165, 0, 0.05, 0.02, 0.2, A.shade(hel, -0.35));
            g.box(0.02, 0.06, 0.125, 0.03, 0.16, 0.02, '#15161c').box(0.02, 0.06, -0.125, 0.03, 0.16, 0.02, '#15161c');
            return g.build();
          }),
          hard,
          this.head,
        ),
          p.face >= 2 &&
            add(
              geoCache('visor', () => new Geo().at(0, 0, 0).box(0.15, 0.115, 0, 0.02, 0.07, 0.22, '#bfe8f2').build()),
              geoCache('vism', () => mat({ alpha: 0.45, unlit: true })),
              this.head,
            ));
      if (p.hair < 3 && !gk)
        add(
          geoCache('hair' + p.hair, () =>
            new Geo()
              .loft(
                [
                  [-0.16, 0.03, 0.07, -0.13],
                  [-0.02, 0.05, 0.11, -0.11],
                  [0.08, 0.05, 0.11, -0.1],
                ],
                6,
                A.HAIR[p.hair],
              )
              .build(),
          ),
          cloth,
          this.head,
        );
      this.hips = add(
        geoCache('hips' + gk + pants, () =>
          new Geo()
            .loft(
              [
                [-0.24, 0.15 * w, 0.2 * w],
                [-0.1, 0.19 * w, 0.235 * w],
                [0.06, 0.165 * w, 0.2 * w],
              ],
              8,
              pants,
            )
            .build(),
        ),
        cloth,
      );
      const limb = (k, r0, r1, r2, c) =>
        geoCache(k + c, () =>
          new Geo()
            .loft(
              [
                [0, r0, r0],
                [0.5, r1, r1],
                [1, r2, r2],
              ],
              6,
              c,
            )
            .build(),
        );
      this.ua = [0, 1].map(() => add(limb('ua' + gk, 0.1 * w, 0.09 * w, 0.075 * w, '#ffffff'), M.sleeve));
      this.fa = [0, 1].map(() => add(limb('fa', 0.078, 0.07, 0.055, t.pat === 'devils' ? t.col[2] : t.col[0]), cloth));
      const gl = t.col[1] === t.col[0] ? '#222' : A.lum(t.col[1]) > 0.85 ? t.col[3] : t.col[1];
      const mit = geoCache('mit' + gl, () => {
        const g = new Geo();
        g.box(0, 0, 0, 0.13, 0.15, 0.13, gl, A.shade(gl, 0.25));
        for (const y of [-0.045, 0, 0.045]) g.box(0.068, y, 0, 0.012, 0.034, 0.12, A.shade(gl, 0.18));
        g.box(0, -0.09, 0, 0.155, 0.06, 0.155, A.shade(gl, -0.3));
        return g.build();
      });
      this.hand = [0, 1].map((i) =>
        add(
          gk
            ? i
              ? geoCache('trap' + t.col[1], () => {
                  const g = new Geo();
                  g.loft(
                    [
                      [-0.05, 0.06, 0.2],
                      [0.02, 0.1, 0.24],
                      [0.1, 0.05, 0.22],
                    ],
                    8,
                    A.lum(t.col[1]) > 0.9 ? '#d8d2c0' : t.col[1],
                  );
                  g.box(0.03, 0.04, 0.1, 0.1, 0.1, 0.16, '#2a2018');
                  return g.build();
                })
              : geoCache('blk' + t.col[1], () => {
                  const g = new Geo();
                  g.box(0.07, 0.02, 0, 0.06, 0.38, 0.24, '#f4f1e6');
                  g.box(0.105, 0.02, 0, 0.012, 0.3, 0.09, t.col[0]);
                  g.box(0, 0, 0, 0.12, 0.13, 0.12, '#333');
                  return g.build();
                })
            : mit,
          cloth,
        ),
      );
      this.th = [0, 1].map(() => add(limb('th' + gk, 0.125 * w, 0.115 * w, 0.09, pants), cloth));
      this.sh = [0, 1].map(() => add(limb('sh', 0.088, 0.1, 0.07, '#ffffff'), M.sock));
      if (gk)
        this.pad = [0, 1].map(() =>
          add(
            geoCache('pad' + t.col[0] + t.col[1], () => {
              const g = new Geo();
              g.box(0.1, 0.5, 0, 0.12, 1.25, 0.29, '#f4f1e6');
              for (const z of [-0.125, 0.125]) g.box(0.165, 0.5, z, 0.03, 1.22, 0.05, '#e4dfcf');
              g.box(0.17, 0.62, 0, 0.03, 0.13, 0.2, '#fffdf4');
              for (const y of [0.22, 0.5, 0.92]) g.box(0.162, y, 0, 0.006, 0.014, 0.2, '#a7a08c');
              g.box(0.1, 1.13, 0, 0.125, 0.04, 0.295, t.col[0]);
              g.box(0.165, 0.78, 0, 0.015, 0.16, 0.29, t.col[0]);
              g.box(0.165, 0.4, 0, 0.015, 0.1, 0.29, A.lum(t.col[1]) > 0.85 ? t.col[2] : t.col[1]);
              g.box(0.165, 0.1, 0, 0.015, 0.1, 0.29, t.col[0]);
              return g.build();
            }),
            hard,
          ),
        );
      this.sk = [0, 1].map(() =>
        add(
          geoCache('skate' + t.col[2], () => {
            const g = new Geo();
            g.box(0.03, 0.165, 0, 0.27, 0.1, 0.105, '#1b1c22');
            g.box(-0.05, 0.25, 0, 0.13, 0.12, 0.11, '#2a2b33');
            g.box(0.15, 0.15, 0, 0.05, 0.06, 0.1, '#d9dee0');
            g.box(0.03, 0.1, 0, 0.27, 0.035, 0.035, '#c4ccd0');
            g.box(0.07, 0.222, 0, 0.08, 0.016, 0.05, '#e8e4d8');
            g.box(-0.115, 0.24, 0, 0.012, 0.1, 0.05, A.lum(t.col[2]) > 0.85 ? '#f07a2a' : t.col[2]);
            for (const x of [-0.09, 0, 0.085, 0.165])
              g.at(x - 0.005, 0.045, 0, PI / 2, 0, 0).loft(
                [
                  [-0.022, 0.045, 0.045],
                  [0.022, 0.045, 0.045],
                ],
                6,
                A.lum(t.col[2]) > 0.85 ? '#f07a2a' : t.col[2],
              );
            return g.build();
          }),
          hard,
        ),
      );
      const stC = ['#d8b27a', '#22242b', '#c9d2d6', '#a33a2a'][p.num % 4];
      const Ls = (this.Ls = 1.36);
      this.stick = add(
        geoCache('stick' + gk + stC + t.col[2], () => {
          const g = new Geo();
          g.box(0, Ls / 2, 0, 0.032, Ls, 0.024, stC);
          g.box(0, Ls - 0.03, 0, 0.042, 0.1, 0.036, '#fff');
          g.box(0, Ls - 0.17, 0, 0.037, 0.16, 0.029, '#e9e6da');
          if (!gk) g.box(0, 0.52, 0, 0.036, 0.16, 0.028, A.lum(t.col[2]) > 0.85 ? '#f07a2a' : t.col[2]);
          if (gk) {
            g.box(0, 0.36, 0, 0.1, 0.6, 0.03, '#f2ead6');
            g.box(0.19, 0.02, 0, 0.42, 0.1, 0.03, '#f2ead6');
            g.box(0.2, 0.02, 0, 0.2, 0.104, 0.034, '#22242b');
          } else {
            g.box(0.02, 0.05, 0, 0.06, 0.1, 0.026, stC);
            g.box(0.15, 0.012, 0, 0.3, 0.075, 0.024, '#17181d');
            g.box(0.31, 0.014, -0.015, 0.06, 0.07, 0.022, '#17181d');
            for (const x of [0.1, 0.17, 0.24]) g.box(x, 0.012, 0, 0.014, 0.079, 0.028, '#3a3d47');
          }
          return g.build();
        }),
        cloth,
      );
      this.sh2 = []; // the lines its shadow is made of, see Shadows
      this.g.scale.setScalar((o.scale || 1.24) * b);
    }
    seg(m, a, b, w) {
      v1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const l = v1.length() || 0.001;
      m.position.set(a[0], a[1], a[2]);
      m.quaternion.setFromUnitVectors(UP, v1.multiplyScalar(1 / l));
      m.scale.set(w || 1, l, w || 1);
    }
    ik(a, h, l1, l2, pole) {
      const dx = h[0] - a[0],
        dy = h[1] - a[1],
        dz = h[2] - a[2];
      let d = hypot(dx, dy, dz) || 0.001;
      const dd = min(d, l1 + l2 - 0.005),
        ux = dx / d,
        uy = dy / d,
        uz = dz / d,
        x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd),
        hh = sqrt(max(0, l1 * l1 - x * x));
      let k = pole[0] * ux + pole[1] * uy + pole[2] * uz,
        px = pole[0] - k * ux,
        py = pole[1] - k * uy,
        pz = pole[2] - k * uz,
        pl = hypot(px, py, pz) || 1;
      const s = d > dd ? d / dd : 1;
      return [
        a[0] + ux * x * s + (px / pl) * hh,
        a[1] + uy * x * s + (py / pl) * hh,
        a[2] + uz * x * s + (pz / pl) * hh,
      ];
    }

    // d: {x,z,h,spd,phase,st,t,ch,hand,own,px,pz,dk,...} straight from the match (or from a replay frame)
    update(d, dt, snap) {
      const c = this.c,
        g = this.goalie ? this.goaliePose(d) : this.skaterPose(d),
        k = snap ? 1 : 1 - exp(-(g.rate || 16) * dt);
      {
        const w = 2 * PI,
          q = g.spin ?? 0;
        while (q - c.spin > PI + 0.01) c.spin += w;
        while (c.spin - q > PI + 0.01) c.spin -= w;
      }
      for (const n in STANCE)
        c[n] +=
          ((g[n] ?? STANCE[n]) - c[n]) *
          ((n[0] === 'l' && n.length === 2) || (n[0] === 'r' && n.length === 2) ? min(1, k * 1.6) : k);
      if (d.ears && !this.ears) {
        this.ears = new T.Mesh(
          geoCache('ears', () => {
            const g = new Geo();
            for (const z of [-1, 1]) {
              g.at(-0.03, 0.27, z * 0.075, z * 0.3, 0, 0.12).loft(
                [
                  [0, 0.03, 0.04],
                  [0.14, 0.04, 0.065],
                  [0.27, 0.03, 0.045],
                  [0.36, 0.008, 0.01],
                ],
                6,
                '#8d8176',
              );
              g.box(0.036, 0.14, 0, 0.012, 0.18, 0.05, '#dba79c');
            }
            return g.build();
          }),
          plain,
        );
        this.ears.frustumCulled = false;
        this.head.add(this.ears);
      }
      if (this.ears) this.ears.visible = !!d.ears;
      const G = this.g;
      G.position.set(d.x, c.lift + (d.y || 0), d.z);
      G.rotation.set(0, -(d.h + c.spin), 0);
      if (abs(c.tip) > 0.01) {
        G.rotateZ(c.tip);
        G.position.y += abs(sin(c.tip)) * 0.22;
      }
      if (abs(c.side) > 0.01) {
        G.rotateX(c.side);
        G.position.y += abs(sin(c.side)) * 0.3;
      }
      const hipY = lerp(0.98, 0.56, c.crouch),
        hip = [-0.1 * c.pitch - 0.12 * c.crouch, hipY, (c.lz + c.rz) * 0.5];
      this.hips.position.set(...hip);
      this.hips.rotation.set(c.roll * 0.5, -c.twist * 0.4, -c.pitch * 0.4);
      this.torso.position.set(hip[0], hip[1] + 0.04, hip[2]);
      this.torso.rotation.set(c.roll, -c.twist, -c.pitch, 'YXZ');
      this.torso.updateMatrix();
      this.head.rotation.set(0, -c.hyaw, c.pitch * 0.75 - c.hp); // hp: chin down
      const L2 = this.sh2;
      L2.length = 0;
      const up = (x, y) => {
        v2.set(x, y, 0).applyMatrix4(this.torso.matrix);
        return [v2.x, v2.y, v2.z];
      };
      L2.push([hip, up(0, 0.5), this.goalie ? 0.52 : 0.42], [up(0.03, 0.78), up(0.03, 0.86), 0.28]);
      const sp = (z) => {
          v2.set(0, 0.47, z).applyMatrix4(this.torso.matrix);
          return [v2.x, v2.y, v2.z];
        },
        w = this.goalie ? 1.2 : 1,
        Ls = sp(-0.27 * w),
        Rs = sp(0.27 * w);
      // legs
      [
        [-1, c.lx, c.ly, c.lz],
        [1, c.rx, c.ry, c.rz],
      ].forEach((f, i) => {
        const H = [hip[0], hip[1] - 0.06, hip[2] + f[0] * 0.11 * w],
          An = [f[1], f[2] + 0.2, f[3]],
          K = this.ik(H, [An[0] - 0.04, An[1] + 0.06, An[2]], 0.45, 0.45, [1, 0.1, f[0] * (this.goalie ? 0.0 : 0.25)]);
        this.seg(this.th[i], H, K);
        this.seg(this.sh[i], K, [An[0] - 0.04, An[1], An[2]]);
        L2.push(
          [H, K, 0.22],
          [K, An, this.pad ? 0.32 : 0.17],
          [[f[1] - 0.1, f[2] + 0.05, f[3]], [f[1] + 0.17, f[2] + 0.05, f[3]], 0.13],
        );
        const s = this.sk[i];
        s.position.set(f[1], f[2], f[3]);
        s.rotation.set(0, -f[0] * (0.1 + abs(f[3] - hip[2]) * 0.5), f[2] > 0.04 ? -0.35 : 0);
        if (this.pad) {
          const P = this.pad[i];
          v1.set(K[0] - An[0], K[1] - An[1], K[2] - An[2]).normalize();
          P.position.set(An[0], An[1] - 0.12, An[2]);
          m4.lookAt(v2.set(0, 0, 0), v3.set(-1, 0, 0), v1);
          P.quaternion.setFromUnitVectors(UP, v1);
          P.scale.set(1, 0.72, 1);
        }
      });
      // stick, then hands on it
      const B = [c.bx, c.by, c.bz],
        Tt = [c.tx, c.ty, c.tz];
      v1.set(Tt[0] - B[0], Tt[1] - B[1], Tt[2] - B[2]).normalize();
      const y = v1.clone(),
        fw = new T.Vector3(cos(c.blade), 0, sin(c.blade)),
        x = fw.sub(y.clone().multiplyScalar(fw.dot(y))).normalize(),
        z = x.clone().cross(y);
      m4.makeBasis(x, y, z);
      this.stick.quaternion.setFromRotationMatrix(m4);
      this.stick.position.set(...B);
      const on = (q) => [B[0] + y.x * q, B[1] + y.y * q, B[2] + y.z * q];
      const hand = d.hand || 1;
      let topH = on(this.goalie ? 0.74 : 1.27),
        lowH = on(0.74),
        freeH = [c.hx, c.hy, c.hz];
      if (!this.goalie) {
        topH = on(c.grip);
        lowH = on(c.low);
        const sT = hand > 0 ? Ls : Rs,
          sL = hand > 0 ? Rs : Ls,
          reach = (S, H) => {
            const q = hypot(H[0] - S[0], H[1] - S[1], H[2] - S[2]),
              k = q > 0.62 ? 0.62 / q : 1;
            return S.map((v, i) => v + (H[i] - v) * k);
          };
        freeH = reach(sL, freeH);
        if (d.st === 'cele' || d.st === 'sad') {
          const n = reach(sT, topH),
            m = n.map((v, i) => v - topH[i]);
          topH = n;
          lowH = lowH.map((v, i) => v + m[i]);
          this.stick.position.set(B[0] + m[0], B[1] + m[1], B[2] + m[2]);
        }
      } // arms never stretch: the stick moves to the hand
      if (c.free > 0.02 && !this.goalie) lowH = lowH.map((q, i) => lerp(q, freeH[i], c.free));
      const pair = this.goalie
        ? [
            [Ls, topH, 0, -1],
            [Rs, freeH, 1, 1],
          ]
        : hand > 0
          ? [
              [Ls, topH, 0, -1],
              [Rs, lowH, 1, 1],
            ]
          : [
              [Rs, topH, 1, 1],
              [Ls, lowH, 0, -1],
            ];
      for (const [s, h, i, sd] of pair) {
        const E = this.ik(s, h, 0.32, 0.32, [-0.5, -0.8, sd * 0.9]);
        this.seg(this.ua[i], s, E);
        this.seg(this.fa[i], E, h);
        L2.push([s, E, 0.17], [E, h, this.goalie ? 0.24 : 0.15]);
        const m = this.hand[i];
        m.position.set(...h);
        m.quaternion.copy(
          this.goalie && i ? this.torso.quaternion : this.goalie ? this.torso.quaternion : this.stick.quaternion,
        );
      }
      const S0 = this.stick.position;
      L2.push(
        [[S0.x, S0.y, S0.z], [S0.x + y.x * this.Ls, S0.y + y.y * this.Ls, S0.z + y.z * this.Ls], 0.05],
        [[S0.x, S0.y, S0.z], [S0.x + x.x * 0.32, S0.y + x.y * 0.32, S0.z + x.z * 0.32], 0.09],
      );
    }
    skaterPose(d) {
      const o = {},
        sn = min(1, d.spd / 6.5),
        ph = d.phase,
        s = sin(ph),
        hd = d.hand || 1,
        push = sn * (d.st === 'skate' || d.st === 'follow' || d.st === 'cele' || d.st === 'sad' ? 1 : 0.4),
        t = d.t;
      let bl;
      o.crouch = 0.28 + sn * 0.22;
      o.pitch = 0.32 + sn * 0.42 + (d.hus ? 0.14 : 0);
      o.roll = s * 0.1 * push;
      o.twist = -s * 0.16 * push;
      const L = max(0, s),
        Rr = max(0, -s);
      o.lx = 0.1 - L * 0.62 * push;
      o.lz = -0.17 - L * 0.34 * push;
      o.ly = max(0, cos(ph)) * 0.13 * push * (s > -0.2 ? 1 : 0);
      o.rx = 0.1 - Rr * 0.62 * push;
      o.rz = 0.17 + Rr * 0.34 * push;
      o.ry = max(0, -cos(ph)) * 0.13 * push * (s < 0.2 ? 1 : 0);
      if (d.brake) {
        o.lx = 0.3;
        o.lz = -0.35;
        o.rx = -0.3;
        o.rz = 0.25;
        o.pitch = 0.1;
        o.crouch = 0.5;
      }
      const cl = (wx, wz) => {
        const dx = (wx - d.x) / this.g.scale.x,
          dz = (wz - d.z) / this.g.scale.x,
          c = cos(d.h),
          n = sin(d.h);
        return [dx * c + dz * n, -dx * n + dz * c];
      };
      if (d.own) {
        const q = cl(d.px, d.pz);
        o.bx = q[0] - 0.16;
        o.bz = q[1] - 0.03 * hd;
        o.hyaw = clamp(q[1] * 0.5, -0.5, 0.5);
        o.tx = 0.3;
        o.tz = -0.16 * hd + q[1] * 0.15;
      } else {
        o.bx = 0.98;
        o.bz = 0.34 * hd;
        o.tz = -0.14 * hd;
        if (d.tap > 0) o.by = 0.02 + 0.34 * abs(sin((d.tap * PI) / 0.19)); // calling for it
        const q = cl(d.px, d.pz);
        o.hyaw = clamp(atan2(q[1], q[0]), -1.1, 1.1);
      }
      switch (d.st) {
        case 'windup': {
          const k = min(1, d.ch * 1.3);
          o.twist = 0.75 * k * hd;
          o.bx = lerp(0.7, -0.85, k);
          o.by = lerp(0.05, 1.35, k);
          o.bz = lerp(0.6, 0.75, k) * hd;
          o.tx = 0.42;
          o.ty = lerp(1, 1.02, k);
          o.tz = -0.05 * hd;
          o.pitch = 0.5;
          o.crouch = 0.5;
          o.lx = 0.28;
          o.lz = -0.26;
          o.rx = -0.22;
          o.rz = 0.28;
          o.blade = 1.2 * k * hd;
          break;
        }
        case 'follow':
          if (d.fk === 'shot') {
            const k = min(1, t / 0.1),
              e = max(0, 1 - max(0, t - 0.16) / 0.2);
            o.rate = 30;
            o.twist = -0.75 * k * e * hd;
            o.bx = lerp(0.6, 1.15, k * e);
            o.by = 0.05 + 1.05 * k * e;
            o.bz = lerp(0.6, -0.35, k) * hd;
            o.pitch = 0.55;
            o.crouch = 0.42;
            o.lx = 0.35;
            o.rx = -0.45;
            o.ry = 0.12 * e;
          } else {
            o.rate = 26;
            o.bx = 1.15;
            o.by = 0.16;
            o.bz = -0.15 * hd;
            o.twist = -0.3 * hd;
          }
          break;
        case 'poke': {
          const k = sin(min(1, t / 0.3) * PI);
          o.rate = 30;
          o.bx = 0.95 + 0.75 * k;
          o.bz = 0.08 * hd;
          o.by = 0.02;
          o.tx = 0.3 + 0.62 * k;
          o.ty = 0.95 - 0.22 * k;
          o.tz = -0.05 * hd;
          o.pitch = 0.55 + 0.4 * k;
          o.crouch = 0.5;
          o.free = k;
          o.hx = 0.1;
          o.hy = 0.95;
          o.hz = 0.55 * hd;
          o.lx = 0.4 * k;
          o.rx = -0.45 * k;
          break;
        }
        case 'check': // only Wrecking Ball gets to do this
          o.rate = 26;
          o.pitch = 0.85;
          o.roll = 0.35 * hd;
          o.twist = -0.65 * hd;
          o.crouch = 0.45;
          o.bx = 0.55;
          o.by = 0.55;
          o.bz = -0.75 * hd;
          o.tx = 0.5;
          o.ty = 1.05;
          o.tz = 0.35 * hd;
          o.lx = 0.42;
          o.rx = -0.5;
          o.hp = 0.1;
          break;
        case 'block':
          if (d.rise) break; // one knee down, stick flat along the floor, other arm out wide
          o.rate = 26;
          o.crouch = 1;
          o.pitch = 0.12;
          o.roll = o.twist = 0;
          o.lx = 0.42;
          o.ly = 0;
          o.lz = -0.24 * hd;
          o.rx = -0.52;
          o.ry = 0.07;
          o.rz = 0.24 * hd;
          o.lift = -0.03;
          o.bx = 0.72;
          o.by = 0.02;
          o.bz = 1.05 * hd;
          o.tx = 0.42;
          o.ty = 0.55;
          o.tz = 0.05 * hd;
          o.free = 1;
          o.hx = 0.3;
          o.hy = 0.85;
          o.hz = -0.85 * hd;
          o.hp = -0.05;
          break;
        case 'mule': {
          // The Donkey: head back for the bray, then both skates out behind him with the stick planted
          const k = clamp((t - 0.56) / 0.09, 0, 1) * (1 - clamp((t - 0.82) / 0.2, 0, 1)),
            c = clamp((t - 0.36) / 0.18, 0, 1) * (1 - clamp((t - 0.56) / 0.05, 0, 1)),
            bray = t < 0.5 ? 1 : 0;
          o.rate = 38;
          o.hyaw = 0;
          o.twist = o.roll = 0;
          o.crouch = lerp(0.42, 0.2, k) + 0.25 * c;
          o.pitch = lerp(0.72, 1.3, k);
          o.hp = -0.75 - bray * (0.35 + 0.25 * sin(t * 26));
          o.lift = 0.3 * k;
          o.lx = lerp(0.12 + 0.2 * c, -1.0, k);
          o.rx = lerp(0.12 + 0.2 * c, -0.94, k);
          o.ly = 0.62 * k;
          o.ry = 0.74 * k;
          o.lz = -0.22;
          o.rz = 0.22;
          o.bx = 0.82;
          o.by = 0.02 - 0.24 * k;
          o.bz = 0.12 * hd;
          o.tx = 0.74;
          o.ty = 1.02 - 0.24 * k;
          o.tz = -0.02 * hd;
          break;
        }
        case 'deke': {
          const u = min(1, t / d.dk.dur),
            sd = d.dk.side,
            w = sin(u * PI);
          o.rate = 26;
          o.crouch = 0.5 + 0.12 * w;
          if (d.dk.k === 'spin') {
            o.spin = u * 2 * PI * sd;
            o.rate = 60;
            o.pitch = 0.45;
            o.lz = -0.3;
            o.rz = 0.3;
          } else {
            o.roll = -sd * 0.42 * w;
            o.lz = -0.2 - (sd < 0 ? 0.45 : -0.05) * w;
            o.rz = 0.2 + (sd > 0 ? 0.45 : -0.05) * w;
            o.pitch = 0.6;
            if (d.dk.k === 'legs') {
              o.pitch = 0.9;
              o.lz = -0.42;
              o.rz = 0.42;
            }
          }
          break;
        }
        case 'fall': {
          const T0 = d.ft || 1.15,
            dn = min(1, t / 0.22),
            up = max(0, 1 - max(0, t - T0 * 0.72) / (T0 * 0.28));
          o.rate = 22;
          o.tip = -1.42 * dn * up * (d.fd || 1);
          o.pitch = -0.1;
          o.crouch = 0.1 + 0.5 * (1 - up);
          o.lx = 0.3;
          o.rx = -0.25;
          o.ly = 0.15;
          o.lz = -0.35;
          o.rz = 0.35;
          o.bx = 1.0;
          o.by = 1.7;
          o.bz = 0.9 * hd;
          o.tx = 0.5;
          o.ty = 1.5;
          o.tz = 0.4 * hd;
          o.free = 1;
          o.hx = 0.2;
          o.hy = 1.9;
          o.hz = -0.6 * hd;
          o.lift = 0.12 * sin(min(1, t / 0.3) * PI) * 3;
          if (d.fv === 1) {
            o.tip = 1.38 * dn * up;
            o.pitch = -0.12;
            o.bx = 0.9;
            o.by = 2.1;
            o.bz = 0.5 * hd;
            o.tx = 0.5;
            o.ty = 1.9;
            o.hx = 0.4;
            o.hy = 2.0;
            o.lx = 0.45;
            o.rx = 0.2;
            o.ly = 0.3;
            o.lift -= 0.2 * dn * up;
          } // flat on his back, wheels in the air
          else if (d.fv === 2) {
            const dz = dn * up;
            o.tip = 0;
            o.spin = (1 - up) * 0 + min(1, t / 0.5) * PI * 2;
            o.rate = t < 0.5 ? 60 : 18;
            o.crouch = lerp(0.3, 0.98, dz);
            o.pitch = -0.45 * dz;
            o.lift = -0.3 * dz;
            o.lx = 0.72 * dz;
            o.rx = 0.66 * dz;
            o.ly = 0.3 * dz;
            o.ry = 0.34 * dz;
            o.lz = -0.32;
            o.rz = 0.3;
            o.bx = 0.5;
            o.by = 0.5;
            o.bz = 0.9 * hd;
            o.tx = 0;
            o.ty = 1.0;
            o.hx = -0.35;
            o.hy = 0.5;
            o.hz = -0.5 * hd;
          } // spins round and sits down
          else if (d.fv === 3) {
            o.tip = 0;
            o.side = 1.4 * dn * up * hd;
            o.pitch = 0.2;
            o.lx = 0.35;
            o.rx = -0.4;
            o.lz = -0.2;
            o.rz = 0.2;
          } // legs go out sideways
          break;
        }
        case 'sit': {
          const b = sin(t * 1.6) * 0.03;
          o.crouch = 1;
          o.pitch = 0.5 + b;
          o.lift = 0.28;
          o.lx = 0.5;
          o.rx = 0.5;
          o.lz = -0.2;
          o.rz = 0.2;
          o.bx = 0.75;
          o.by = -0.1;
          o.bz = 0.1;
          o.tx = 0.35;
          o.ty = 1.0;
          o.tz = -0.1;
          o.hp = 0.25;
          o.hyaw = 0.6 * sin(t * 0.5);
          break;
        }
        case 'cele':
          cele(o, d, hd);
          break;
        case 'sad': {
          const n = d.p.num % 3;
          o.rate = 9;
          o.hyaw = 0.4 * sin(t * 2.6 + n);
          if (n === 1 && d.spd < 1.2) {
            o.pitch = 0.95;
            o.hp = 0.3;
            o.crouch = 0.5;
            o.lz = -0.27;
            o.rz = 0.27;
            o.grip = 1.2;
            o.bx = 0.42;
            o.by = 0.82;
            o.bz = 0.75 * hd;
            o.tx = 0.42;
            o.ty = 0.82;
            o.tz = -0.25 * hd;
          } else if (n === 2) {
            o.pitch = 0.02;
            o.hp = -0.5;
            o.crouch = 0.15;
            o.free = 1;
            o.hx = 0.12;
            o.hy = 1.78;
            o.hz = 0.2 * hd;
            o.bx = 0.85;
          } else {
            o.pitch = 0.7 + 0.05 * sin(t * 2);
            o.hp = 0.45;
            o.crouch = 0.25;
            o.bx = 0.8;
          }
          break;
        } // hands on knees, staring at the roof, or head down
        case 'idle': {
          const b = sin(t * 2.2 + (d.phase || 0));
          o.crouch = 0.06 + 0.03 * b;
          o.pitch = 0.08 + 0.02 * b;
          o.lz = -0.17;
          o.rz = 0.17;
          o.bx = 0.72;
          o.bz = 0.42 * hd;
          o.tx = 0.3;
          o.ty = 1.02;
          o.hyaw = 0.25 * sin(t * 0.7 + (d.phase || 0));
          break;
        }
      }
      if (d.burn && d.st !== 'fall') {
        o.pitch = -0.15;
        o.roll = sin(t * 18) * 0.3;
        o.free = 1;
        o.hx = 0.1;
        o.hy = 1.75;
        o.hz = -0.8 * hd;
        o.by = 0.6;
        o.lz = -0.38;
        o.rz = 0.38;
      }
      return o;
    }
    goaliePose(d) {
      const o = {
        crouch: 0.5,
        pitch: 0.55,
        lz: -0.33,
        rz: 0.33,
        lx: 0,
        rx: 0,
        bx: 0.62,
        by: 0.03,
        bz: -0.02,
        tx: 0.3,
        ty: 0.8,
        tz: -0.42,
        hx: 0.42,
        hy: 0.86,
        hz: 0.58,
        hp: 0,
        rate: 22,
        blade: (PI / 2) * -1,
      };
      const t = d.t;
      o.bz = -0.2;
      if (d.st === 'step') {
        const u = d.phase,
          s = d.sdir * d.loc;
        const lead = s > 0 ? 'r' : 'l',
          tr = s > 0 ? 'l' : 'r';
        o[lead + 'z'] = (s > 0 ? 0.33 : -0.33) + s * 0.2 * sin((min(1, u * 1.6) * PI) / 2);
        o[lead + 'y'] = 0.13 * sin(min(1, u * 1.6) * PI);
        o[tr + 'z'] = (s > 0 ? -0.33 : 0.33) + s * 0.12 * max(0, u - 0.45);
        o[tr + 'y'] = u > 0.45 ? 0.1 * sin(((u - 0.45) / 0.55) * PI) : 0;
        o.roll = -s * 0.1;
        o.crouch = 0.46 - 0.06 * sin(u * PI);
      } else if (d.st === 'save') {
        const s = sign(d.loc) || 1,
          e = min(1.05, abs(d.loc)),
          y = d.sy;
        o.rate = 34;
        if (d.sv === 'stack') {
          o.crouch = 0.98;
          o.pitch = 0.2;
          o.lx = -0.18;
          o.rx = -0.18;
          o.lz = -0.2;
          o.rz = 0.2;
          o.hy = 0.55;
          o.hz = 0.4;
          o.hx = 0.5;
        } else if (d.sv === 'kick') {
          o.crouch = 0.85;
          o.pitch = 0.55;
          o.roll = s * 0.25;
          if (s > 0) {
            o.rz = 0.35 + e * 0.8;
            o.rx = 0.18;
            o.ry = 0.06;
            o.lz = -0.22;
            o.lx = -0.25;
            o.hz = 0.8;
            o.hy = 0.55;
          } else {
            o.lz = -0.35 - e * 0.8;
            o.lx = 0.18;
            o.ly = 0.06;
            o.rz = 0.22;
            o.rx = -0.25;
            o.bz = -0.7;
          }
        } else if (s > 0) {
          o.roll = 0.3;
          o.hz = 0.35 + e * 0.85;
          o.hy = max(0.6, y / this.g.scale.y + 0.05);
          o.hx = 0.35;
          o.crouch = 0.4;
          o.rz = 0.5;
        } else {
          o.roll = -0.3;
          o.tz = -0.35 - e * 0.8;
          o.ty = max(0.7, y / this.g.scale.y);
          o.bz = -0.5 - e * 0.6;
          o.by = 0.35;
          o.crouch = 0.4;
          o.lz = -0.5;
        }
      } else if (d.st === 'down') {
        const dn = min(1, t / 0.2),
          up = min(1, max(0, (d.down || 0) / 0.3)),
          k = dn * up;
        o.rate = 24;
        if (d.long) {
          o.tip = 1.42 * k;
          o.lift = -0.24 * k;
          o.pitch = 0;
          o.crouch = 0.3;
          o.lx = 0.5 * k;
          o.rx = 0.35 * k;
          o.ly = 0.35 * k;
          o.lz = -0.5;
          o.rz = 0.5;
          o.hx = 0.1;
          o.hy = 1.7;
          o.hz = 1.0;
          o.by = 1.5;
          o.bz = -1.1;
          o.tz = -0.7;
          o.ty = 1.4;
        } else {
          o.crouch = 0.5 + 0.5 * k;
          o.pitch = 0.55 + 0.5 * k;
          o.lift = -0.18 * k;
          o.lz = -0.33 - 0.55 * k;
          o.rz = 0.33 + 0.55 * k;
          o.lx = o.rx = -0.12 * k;
          o.hx = 0.55;
          o.hy = 0.45;
          o.hz = 0.7;
          o.bz = -0.5;
        }
      } // flat on his back, or stuck in the splits
      else if (d.st === 'hold') {
        o.hz = 0.12;
        o.hy = 1.0;
        o.hx = 0.48;
        o.crouch = 0.35;
        o.pitch = 0.35;
      } else if (d.st === 'cele') {
        const w = sin(t * 10),
          b = abs(sin(t * 5));
        o.crouch = 0.12 + 0.25 * (1 - b);
        o.pitch = -0.06;
        o.hx = 0.15;
        o.hy = 1.65 + 0.25 * w;
        o.hz = 0.62;
        o.tx = 0.1;
        o.ty = 1.6 - 0.2 * w;
        o.tz = -0.55;
        o.bx = 0.1;
        o.by = 2.25 - 0.2 * w;
        o.bz = -0.95;
        o.lift = b * 0.3;
      } else if (d.st === 'sad') {
        const k = t > 0.9 && t < 2.3 ? max(0, sin(((t - 0.9) / 0.7) * PI)) : 0;
        o.rate = k ? 30 : 12;
        o.crouch = 0.7 - 0.3 * k;
        o.pitch = 0.85 - 0.5 * k;
        o.hp = 0.4;
        o.by = 0.03 + 1.1 * k;
        o.bx = 0.62 - 0.2 * k;
        o.hyaw = 0.35 * sin(t * 2.4);
      } // takes it out on the floor with his stick
      else {
        const b = sin(t * 5) * 0.02;
        o.crouch = 0.5 + b;
      }
      return o;
    }
    dispose() {
      this.jm.uniforms.map.value.dispose();
      this.fm.uniforms.map.value.dispose();
      this.jm.dispose();
      this.fm.dispose();
      if (this.g.parent) this.g.parent.remove(this.g);
    }
  }

  /* ---------- venues ---------- */
  function perimeter(off, n = 9) {
    // points round the rink, going so that the inside is on the left
    const L = R.L + off,
      W = R.W + off,
      C = R.C + off,
      P = [];
    for (const [cx, cz, a0] of [
      [L - C, W - C, 0],
      [-(L - C), W - C, PI / 2],
      [-(L - C), -(W - C), PI],
      [L - C, -(W - C), PI * 1.5],
    ])
      for (let i = 0; i <= n; i++) {
        const a = a0 + ((PI / 2) * i) / n;
        P.push([cx + cos(a) * C, cz + sin(a) * C]);
      }
    return P;
  }
  // Where the lights hang. They brighten the floor underneath, and a shiny floor shows them back.
  const grid2 = (xs, zs) => xs.flatMap((x) => zs.map((z) => [x, z]));
  const LAMPS = {
    barn: {
      y: 17.4,
      at: grid2([-18, -9, 0, 9, 18], [-7, 7]),
      r: 4.6,
      k: 0.3,
      base: 0.84,
      shine: 0.3,
      boards: 0.32,
      long: 0.8,
    },
    arena: {
      y: 18.6,
      at: grid2([-20, -10, 0, 10, 20], [-6, 6]),
      r: 4.2,
      k: 0.34,
      base: 0.8,
      shine: 0.42,
      boards: 0.42,
      long: 0.65,
    },
    lot: {
      y: 9.3,
      at: [
        [-16, -14.5],
        [0, -14.5],
        [16, -14.5],
        [-26, 0],
        [26, 0],
      ],
      r: 8.5,
      k: 0.75,
      base: 0.92,
      warm: 1.6,
      shine: 0,
      boards: 0.06,
      long: 1,
    },
    beach: { y: 30, at: [[30, -16]], r: 26, k: 0.3, base: 0.88, shine: 0, boards: 0.12, long: 1.3 },
  };
  const edge = (x, z) => {
    // how far inside the boards
    const ax = abs(x) - (R.L - R.C),
      az = abs(z) - (R.W - R.C);
    return ax > 0 && az > 0 ? R.C - hypot(ax, az) : min(R.L - abs(x), R.W - abs(z));
  };
  function venue(key, home, tall) {
    const V = root.DATA.VENUES[key],
      G = new T.Group(),
      dis = [];
    U.uFogC.value.set(V.fog);
    U.uFogN.value = key === 'arena' ? 34 : 30;
    U.uFogF.value = key === 'beach' ? 150 : 105;
    U.uAmb.value = V.amb;
    U.uSunC.value.setRGB(...V.light);
    U.uGnd.value
      .set(V.court[0])
      .lerp(new T.Color(0.5, 0.5, 0.5), 0.45)
      .multiplyScalar(1.35);
    U.uRimC.value.setRGB(...V.rim);
    const add = (m) => {
        G.add(m);
        return m;
      },
      M = (o) => {
        const m = mat(o);
        dis.push(m);
        return m;
      },
      tx = (c, r) => {
        const t = tex(c, r);
        dis.push(t);
        return t;
      };
    // floor, cut to the rounded outline by fanning cells
    const fl = new Geo(),
      P0 = perimeter(0, 8);
    const nx = 34,
      nz = 17;
    const uvf = (p) => [(p[0] + R.L) / (2 * R.L), 1 - (p[1] + R.W) / (2 * R.W)];
    const LP = LAMPS[key],
      lit = (p) => {
        let l = 0;
        for (const q of LP.at) l += LP.k * exp(-((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) / (LP.r * LP.r));
        const dim = 1 - 0.3 * exp(-max(0, edge(p[0], p[1])) / 1.1);
        return V.light.map((c) => dim * (LP.base + l * lerp(1, c, LP.warm || 1)));
      };
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const q = (a, b) => {
          const x = -R.L + (a * 2 * R.L) / nx,
            z = -R.W + (b * 2 * R.W) / nz,
            c = S.rink(x, z, 0);
          return [c.x, c.z];
        };
        const a = q(i, j),
          b = q(i + 1, j),
          c = q(i + 1, j + 1),
          d = q(i, j + 1),
          v = (p) => [p[0], 0, p[1]];
        fl.tri(v(d), v(c), v(b), [lit(d), lit(c), lit(b)], uvf(d), uvf(c), uvf(b));
        fl.tri(v(d), v(b), v(a), [lit(d), lit(b), lit(a)], uvf(d), uvf(b), uvf(a));
      }
    add(fl.mesh(M({ map: tx(A.court(V, home, R.L, R.W, tall)), affine: 0.35 })));
    const gnd = { barn: '#6b6259', lot: '#3c3f47', beach: '#e2c389', arena: '#1c1f2b' }[key];
    add(new Geo().grid([-75, -0.06, 60], [150, 0, 0], [0, 0, -120], 14, 12, gnd).mesh(M({})));
    // boards
    const bT = tx(A.boards(), true),
      bd = new Geo(),
      rail = new Geo(),
      rf = new Geo(),
      P2 = perimeter(-1.15, 9),
      P3 = perimeter(-0.25, 9),
      H = 1.15,
      P = perimeter(0.05, 9),
      Q = perimeter(0.22, 9);
    let u = 0;
    const N = P.length;
    for (let i = 0; i < N; i++) {
      const a = P[i],
        b = P[(i + 1) % N],
        d = hypot(b[0] - a[0], b[1] - a[1]);
      if (d < 0.01) continue;
      const n = Math.ceil(d / 3);
      for (let k = 0; k < n; k++) {
        const f = (q) => [lerp(a[0], b[0], q / n), lerp(a[1], b[1], q / n)],
          p = f(k),
          r = f(k + 1),
          u2 = u + d / n / 42;
        bd.quad(
          [p[0], 0, p[1]],
          [r[0], 0, r[1]],
          [r[0], H, r[1]],
          [p[0], H, p[1]],
          ['#cacad0', '#cacad0', '#ffffff', '#ffffff'],
          [u, 0, u2, 1],
        );
        // the boards again, upside down and fading out, in the shine of the floor
        const g0 = P2[i],
          g1 = P2[(i + 1) % N],
          h = (q, f0) => {
            const e = f(q);
            return [lerp(e[0], lerp(g0[0], g1[0], q / n), f0), 0.02, lerp(e[1], lerp(g0[1], g1[1], q / n), f0)];
          },
          br = [LP.boards, LP.boards, LP.boards];
        rf.quad(h(k + 1, 0.06), h(k, 0.06), h(k, 1), h(k + 1, 1), [br, br, [0, 0, 0], [0, 0, 0]], [u2, 0, u, 0.9]);
        u = u2;
      }
      const c = Q[i],
        e = Q[(i + 1) % N];
      rail.quad(
        [a[0], H, a[1]],
        [b[0], H, b[1]],
        [e[0], H, e[1]],
        [c[0], H, c[1]],
        ['#3f86dc', '#3f86dc', '#124a90', '#124a90'],
      );
      // a dark sill under the boards, so no daylight shows through where they meet the floor
      const e0 = P3[i],
        e1 = P3[(i + 1) % N];
      rail.quad([e0[0], -0.03, e0[1]], [e1[0], -0.03, e1[1]], [e[0], -0.03, e[1]], [c[0], -0.03, c[1]], '#2a241c');
    }
    add(bd.mesh(M({ map: bT, affine: 0.5 })));
    add(rf.mesh(M({ map: bT, affine: 0.5, unlit: true, alpha: 1, add: true, fog: 0 })));
    add(rail.mesh(M({ double: true })));
    // glass or fence: faces inward only, so the near side never blocks the view
    const gh = key === 'lot' || key === 'beach' ? 2.4 : 2.0,
      gg = new Geo(),
      po = new Geo();
    for (let i = 0; i < N; i++) {
      const a = P[i],
        b = P[(i + 1) % N],
        d = hypot(b[0] - a[0], b[1] - a[1]);
      if (d < 0.01) continue;
      const n = Math.ceil(d / 3);
      for (let k = 0; k < n; k++) {
        const f = (q) => [lerp(a[0], b[0], q / n), lerp(a[1], b[1], q / n)],
          p = f(k),
          r = f(k + 1),
          mx = abs(p[0] + r[0]) / 2;
        if (p[1] < -R.W + 0.3 && r[1] < -R.W + 0.3 && mx > 3 && mx < 12.5) continue;
        /* no glass in front of the benches */ gg.quad(
          [p[0], H, p[1]],
          [r[0], H, r[1]],
          [r[0], H + gh, r[1]],
          [p[0], H + gh, p[1]],
          '#fff',
          key === 'lot' || key === 'beach' ? [0, 0, d / n / 0.9, gh / 0.9] : [k / 2, 0, (k + 1) / 2, 1],
        );
        const x = p[0],
          z = p[1],
          l = hypot(x, z),
          ix = (-x / l) * 0.0,
          iz = 0;
        po.quad(
          [p[0] - (r[0] - p[0]) * 0.02, H, p[1] - (r[1] - p[1]) * 0.02],
          [p[0] + (r[0] - p[0]) * 0.02, H, p[1] + (r[1] - p[1]) * 0.02],
          [p[0] + (r[0] - p[0]) * 0.02, H + gh, p[1] + (r[1] - p[1]) * 0.02],
          [p[0] - (r[0] - p[0]) * 0.02, H + gh, p[1] - (r[1] - p[1]) * 0.02],
          key === 'lot' ? '#8a9298' : '#dfe7ea',
        );
      }
    }
    if (key === 'lot' || key === 'beach')
      add(gg.mesh(M({ map: tx(A.fence(), true), alpha: 0.8, affine: 0.6, depthWrite: true })));
    else add(gg.mesh(M({ map: tx(A.glass(), true), alpha: 0.4, tint: '#d8eef6', unlit: true, affine: 0 })));
    add(po.mesh(M({})));
    // nets
    const nt = tx(A.netTex(), true);
    for (const q of [1, -1]) {
      const g = new Geo(),
        f = new Geo(),
        x0 = q * R.GL,
        x1 = q * (R.GL + R.GD),
        xt = q * (R.GL + 0.55),
        w = R.GW,
        h = R.GH;
      const pipe = (a, b, r = 0.05, c = '#e02a34') => {
        const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
          l = d.length();
        g.m.compose(
          new T.Vector3(...a),
          new T.Quaternion().setFromUnitVectors(UP, d.normalize()),
          new T.Vector3(1, l, 1),
        );
        g.loft(
          [
            [0, r, r],
            [1, r, r],
          ],
          6,
          c,
        );
      };
      pipe([x0, 0, -w], [x0, h, -w]);
      pipe([x0, 0, w], [x0, h, w]);
      pipe([x0, h, -w - 0.04], [x0, h, w + 0.04]);
      for (const z of [-w, w]) {
        pipe([x0, 0.04, z], [x1, 0.04, z], 0.035, '#f3efe2');
        pipe([x0, h, z], [xt, h, z], 0.035, '#f3efe2');
        pipe([xt, h, z], [x1, 0.04, z], 0.03, '#f3efe2');
      }
      pipe([x1, 0.04, -w], [x1, 0.04, w], 0.035, '#f3efe2');
      add(g.mesh(M({})));
      f.quad([xt, h, -w], [xt, h, w], [x1, 0, w], [x1, 0, -w], '#fff', [0, 0, 5, 3]);
      f.quad([x0, h, -w], [x0, h, w], [xt, h, w], [xt, h, -w], '#ddd', [0, 0, 5, 1]);
      for (const z of [-w, w]) {
        f.tri([x0, 0, z], [x1, 0, z], [xt, h, z], '#ccc', [0, 0], [2, 0], [1, 3]);
        f.tri([x0, 0, z], [xt, h, z], [x0, h, z], '#ccc', [0, 0], [1, 3], [0, 3]);
      }
      const net = add(f.mesh(M({ map: nt, double: true, unlit: true, affine: 0.5 })));
      net.name = q > 0 ? 'net1' : 'net0';
    }
    // penalty boxes and benches on the far side
    const bx = new Geo();
    bx.box(0, 0.5, -R.W - 1.5, 3, 0.3, 0.6, '#7a5a34');
    for (const q of [-1, 1]) {
      bx.box(q * 8, 0.45, -R.W - 1.6, 8, 0.25, 0.6, '#7a5a34');
      bx.box(q * 8, 1.0, -R.W - 2.1, 8, 0.8, 0.1, home.col[q > 0 ? 1 : 0]);
    }
    add(bx.mesh(M({})));
    // stands
    const seats = (d, rows, cols, density, face) => {
      const ct = [1, 2, 3].map((k) => tx(A.crowd(density, cols, k * 7), true)),
        st = new Geo(),
        layers = ct.map(() => new Geo());
      const row = (i) => {
        const o = 3.6 + i * 1.25,
          y = 0.7 + i * 0.75;
        const strip = (a, b, n, rep) => {
          layers[i % 3].grid(
            [a[0], y, a[1]],
            [b[0] - a[0], 0, b[1] - a[1]],
            [0, 1.5, 0],
            n,
            1,
            A.shade('#ffffff', -min(0.5, i * 0.075)),
            [i * 0.37, 0, i * 0.37 + rep, 1],
          );
        };
        const L = R.L + 2,
          W = R.W + o;
        strip([-L, -W], [L, -W], 24, 3);
        st.box(0, y - 0.35, -W - 0.5, 2 * L, 0.7, 1.25, d);
        if (face) {
          strip([L, W], [-L, W], 24, 3);
          st.box(0, y - 0.35, W + 0.5, 2 * L, 0.7, 1.25, d);
        }
        const E = R.L + o,
          w = R.W + 1;
        strip([E, -w], [E, w], 12, 1.5);
        strip([-E, w], [-E, -w], 12, 1.5);
        st.box(E + 0.5, y - 0.35, 0, 1.25, 0.7, 2 * w, d);
        st.box(-E - 0.5, y - 0.35, 0, 1.25, 0.7, 2 * w, d);
      };
      for (let i = 0; i < rows; i++) row(i);
      const near = st.mesh(M({}));
      add(near);
      G.crowd = layers.map((l, i) => {
        const m = M({ map: ct[i], bounce: 0.001, unlit: false });
        const q = add(l.mesh(m));
        q.frustumCulled = false;
        return m;
      });
    };
    const cols = [home.col[0], home.col[1], home.col[2], '#5a6472', '#8a4a3a', '#d9d0c0', '#2f3b52'];
    if (key === 'arena') seats('#252a3c', 9, cols, 0.95, false);
    else if (key === 'barn') seats('#8a6238', 4, cols, 0.55, false);
    else if (key === 'beach') seats('#b98a58', 3, cols, 0.7, false);
    else {
      G.crowd = [];
      const lay = new Geo(),
        ct = tx(A.crowd(0.6, cols, 5), true);
      lay.grid([-24, 0, -R.W - 2.6], [48, 0, 0], [0, 1.5, 0], 24, 1, '#fff', [0, 0, 3, 1]);
      lay.grid([R.L + 2.6, 0, -11], [0, 0, 22], [0, 1.5, 0], 12, 1, '#fff', [0, 0, 1.5, 1]);
      lay.grid([-R.L - 2.6, 0, 11], [0, 0, -22], [0, 1.5, 0], 12, 1, '#fff', [0, 0, 1.5, 1]);
      const m = M({ map: ct, bounce: 0.001 });
      add(lay.mesh(m));
      G.crowd.push(m);
    }
    // backdrop
    const sk = new Geo(),
      rad = 74,
      n = 24,
      sh = key === 'barn' ? 23 : 46;
    const RX = key === 'barn' ? 44 : rad,
      RZ = key === 'barn' ? 30 : rad;
    if (key === 'barn') {
      const c = [
        [-RX, -RZ],
        [RX, -RZ],
        [RX, RZ],
        [-RX, RZ],
      ];
      for (let i = 0; i < 4; i++) {
        const a = c[i],
          b = c[(i + 1) % 4];
        sk.grid([a[0], -1, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, sh, 0], 10, 2, '#fff', [0, 0, i % 2 ? 1 : 1.5, 1]);
      }
    } else
      for (let i = 0; i < n; i++) {
        const a = (2 * PI * i) / n,
          b = (2 * PI * (i + 1)) / n;
        sk.quad(
          [cos(b) * RX, -6, sin(b) * RZ].map((v, k) => (k === 0 ? cos(a) * RX : k === 2 ? sin(a) * RZ : v)),
          [cos(b) * RX, -6, sin(b) * RZ],
          [cos(b) * RX, sh, sin(b) * RZ],
          [cos(a) * RX, sh, sin(a) * RZ],
          '#fff',
          [(i / n) * 2, 0, ((i + 1) / n) * 2, 1],
        );
      }
    const skm = add(sk.mesh(M({ map: tx(A.sky(key), true), unlit: true, fog: key === 'barn' ? 0.5 : 0, affine: 0 })));
    skm.frustumCulled = false;
    props(key, G, M, tx, home);
    G.sky = V.sky;
    G.userData.dispose = () => {
      G.traverse((o) => {
        if (o.geometry && !Object.values(shared).includes(o.geometry)) o.geometry.dispose();
      });
      dis.forEach((d) => d.dispose());
    };
    return G;
  }
  function props(key, G, M, tx, home) {
    const g = new Geo(),
      lit = new Geo(),
      beam = new Geo(),
      add = (m) => G.add(m);
    if (key === 'barn') {
      for (let i = -2; i <= 2; i++) {
        const x = i * 11;
        g.box(x, 18.5, 0, 0.5, 0.5, 60, '#8c2a22');
        g.box(x, 20.5, 0, 0.4, 0.4, 60, '#5a1c18');
        for (let z = -24; z <= 24; z += 6) {
          g.at(x, 19.5, z, 0.78, 0, 0).box(0, 0, 0, 0.25, 2.8, 0.25, '#4a3a30').at();
        }
      }
      for (let i = -2; i <= 2; i++)
        for (const z of [-7, 7]) {
          g.box(i * 9, 17.6, z, 3.2, 0.3, 1, '#2a2a2a');
          lit.box(i * 9, 17.4, z, 3, 0.15, 0.8, '#fff6d8');
        }
      const bn = [
        ['BEER\nLEAGUE', '#d7263d', '#fff'],
        ['CHAMPS\n1994', '#1657a6', '#f5c21b'],
        ['NO\nFIGHTING', '#f5c21b', '#111'],
        ['CHAMPS\n1987', '#1f6b45', '#fff'],
        ['SKATE\nSHARP 0$', '#fff', '#d7263d'],
      ];
      bn.forEach((b, i) => {
        const q = new Geo().quad(
          [-14 + i * 7 - 2, 8, -29.4],
          [-14 + i * 7 + 2, 8, -29.4],
          [-14 + i * 7 + 2, 10.4, -29.4],
          [-14 + i * 7 - 2, 10.4, -29.4],
        );
        add(q.mesh(M({ map: tx(A.banner(...b)), affine: 0 })));
      });
      g.box(-29, 1.4, -21, 1.4, 2.8, 1.2, '#c8202a');
      lit.box(-29, 1.7, -20.38, 1.1, 1.8, 0.05, '#ffe9b0');
      g.box(-27, 1.4, -21, 1.4, 2.8, 1.2, '#1657a6');
      lit.box(-27, 1.7, -20.38, 1.1, 1.8, 0.05, '#bfe6ff');
      g.box(22, 0.5, -21.5, 6, 1, 1.4, '#6b4a2a');
      for (let i = 0; i < 4; i++) {
        g.at(20.4 + i * 1.1, 1.0, -21.5)
          .loft(
            [
              [0, 0.24, 0.24],
              [0.35, 0.3, 0.3],
              [0.7, 0.24, 0.24],
            ],
            8,
            '#c9d2d6',
          )
          .at();
      }
    } else if (key === 'lot') {
      const car = (x, z, r, c, van) => {
        g.at(x, 0, z, 0, r, 0);
        g.box(0, 0.75, 0, 4.3, 0.75, 1.8, c);
        if (van) g.box(-0.2, 1.65, 0, 3.7, 1.1, 1.7, c).box(1.67, 1.7, 0, 0.1, 0.7, 1.5, '#20303c');
        else {
          g.box(-0.2, 1.4, 0, 2.2, 0.65, 1.55, c);
          g.box(-0.2, 1.42, 0, 2.25, 0.45, 1.4, '#20303c');
        }
        g.box(2.16, 0.8, 0.6, 0.06, 0.22, 0.35, '#fff6c8')
          .box(2.16, 0.8, -0.6, 0.06, 0.22, 0.35, '#fff6c8')
          .box(-2.16, 0.85, 0.6, 0.06, 0.2, 0.35, '#e02a34')
          .box(-2.16, 0.85, -0.6, 0.06, 0.2, 0.35, '#e02a34');
        for (const a of [-1.35, 1.35]) for (const b of [-0.85, 0.85]) g.box(a, 0.35, b, 0.7, 0.7, 0.25, '#15161a');
        g.at();
      };
      const C = ['#a33a2a', '#d9d0c0', '#1f5f7a', '#3a3f4a', '#b98a2a', '#4a6b3a', '#7a7f88'];
      for (let i = 0; i < 11; i++)
        car(
          -27 + i * 5.4,
          -R.W - 7.5 + (i % 3) * 0.4,
          (PI / 2) * (i % 4 === 1 ? -1 : 1) + ((i % 5) - 2) * 0.04,
          C[i % 7],
          i % 4 === 2,
        );
      for (let i = 0; i < 5; i++) {
        car(R.L + 8.5, -10 + i * 5, i % 2 ? PI : 0, C[(i + 3) % 7], i === 1);
        car(-R.L - 8.5, -10 + i * 5, i % 2 ? 0 : PI, C[(i + 5) % 7], i === 3);
      }
      for (const p of [
        [-16, -16.5],
        [0, -16.5],
        [16, -16.5],
        [-29, 0],
        [29, 0],
      ]) {
        g.at(p[0], 0, p[1])
          .loft(
            [
              [0, 0.14, 0.14],
              [9.5, 0.09, 0.09],
            ],
            6,
            '#6a727a',
          )
          .at();
        g.box(p[0], 9.5, p[1] + 0.8, 0.8, 0.2, 2, '#4a525a');
        lit.box(p[0], 9.36, p[1] + 1, 0.7, 0.1, 1.5, '#fff2b8');
        const x = p[0],
          z = p[1] + 1;
        beam
          .at(x, 0.1, z)
          .loft(
            [
              [0, 3.2, 3.2, 0, 0, '#000000'],
              [9.2, 0.3, 0.3, 0, 0, '#ffe9a8'],
            ],
            8,
            '#ffe9a8',
            { open: true },
          )
          .at();
      }
      g.box(24, 1, -21, 5, 2, 2.4, '#2f6b4a');
      g.box(24, 2.1, -21, 5, 0.15, 2.4, '#244f38');
      g.box(-22, 4, -34, 30, 8, 6, '#8a7a68');
      const q = new Geo().quad([-32, 5, -30.9], [-12, 5, -30.9], [-12, 7.6, -30.9], [-32, 7.6, -30.9]);
      add(q.mesh(M({ map: tx(A.banner('HARDWARE', '#d7263d', '#fff')), unlit: true, affine: 0 })));
    } else if (key === 'beach') {
      const palm = (x, z, h, r) => {
        for (let i = 0; i < 5; i++)
          g.at(x + sin(r) * i * 0.35, (i * h) / 5, z + cos(r) * i * 0.12, 0, i, -sin(r) * 0.1)
            .loft(
              [
                [0, 0.26, 0.26],
                [h / 5, 0.19, 0.19],
              ],
              6,
              i % 2 ? '#8a5f38' : '#7a5230',
            )
            .at();
        const tx0 = x + sin(r) * 1.75,
          tz = z + cos(r) * 0.6;
        for (let k = 0; k < 7; k++) {
          const a = (k * PI * 2) / 7 + r,
            c = cos(a),
            s = sin(a),
            p = (d, y, w) => [
              [tx0 + c * d - s * w, h + y, tz + s * d + c * w],
              [tx0 + c * d + s * w, h + y, tz + s * d - c * w],
            ];
          const A0 = p(0, 0, 0.1),
            A1 = p(1.5, 0.5, 0.42),
            A2 = p(3, -0.5, 0.3),
            A3 = p(3.8, -1.7, 0.03);
          for (const [m, n] of [
            [A0, A1],
            [A1, A2],
            [A2, A3],
          ]) {
            g.quad(m[0], n[0], n[1], m[1], k % 2 ? '#2f8a4a' : '#3aa055');
            g.quad(m[1], n[1], n[0], m[0], '#256e3a');
          }
        }
      };
      [
        [-26, -22, 8, 0],
        [-14, -21, 9.5, 2],
        [2, -23, 8.5, 1],
        [15, -21, 10, 3],
        [27, -22, 8, 5],
        [33, -8, 9, 2],
        [-33, -6, 9, 4],
        [33, 9, 8, 1],
        [-33, 10, 8, 0],
      ].forEach((p) => palm(...p));
      g.box(8, 2.6, -26, 3, 2.2, 3, '#e8f06a');
      g.box(8, 3.9, -26, 3.6, 0.3, 3.6, '#d7263d');
      for (const a of [-1.2, 1.2]) for (const b of [-1.2, 1.2]) g.box(8 + a, 0.8, -26 + b, 0.2, 2.4, 0.2, '#f3efe2');
      for (let i = 0; i < 6; i++) {
        const x = -22 + i * 9,
          z = -30 - (i % 2) * 4;
        g.at(x, 0, z)
          .loft(
            [
              [0, 0.05, 0.05],
              [2.3, 0.05, 0.05],
            ],
            5,
            '#fff',
          )
          .at();
        g.at(x, 2, z)
          .loft(
            [
              [0, 1.7, 1.7],
              [0.7, 0.1, 0.1],
            ],
            8,
            ['#d7263d', '#f5c21b', '#1657a6'][i % 3],
          )
          .at();
      }
      g.box(-30, 1.8, -19, 5, 3.6, 3, '#17b5b0');
      g.box(-30, 3.7, -18.6, 5.6, 0.3, 4.2, '#ff5fa2');
      const q = new Geo().quad([-32.2, 2.4, -17.45], [-27.8, 2.4, -17.45], [-27.8, 3.5, -17.45], [-32.2, 3.5, -17.45]);
      add(q.mesh(M({ map: tx(A.banner('SHAVED ICE', '#ff5fa2', '#fff')), affine: 0 })));
    } else {
      g.box(0, 15.5, 0, 6, 3.6, 6, '#15161c');
      for (const [x, z, r] of [
        [0, 3.05, 0],
        [0, -3.05, PI],
        [3.05, 0, PI / 2],
        [-3.05, 0, -PI / 2],
      ]) {
        const q = new Geo()
          .at(x, 15.5, z, 0, r, 0)
          .quad([-2.8, -1.5, 0], [2.8, -1.5, 0], [2.8, 1.5, 0], [-2.8, 1.5, 0]);
        add(q.mesh(M({ map: tx(A.banner('ROLLER\nDOME', '#0b0d16', '#f5c21b')), unlit: true, affine: 0 })));
      }
      g.box(0, 17.6, 0, 7, 0.4, 7, '#d7263d');
      for (let i = -2; i <= 2; i++)
        for (const z of [-10, 10]) {
          g.box(i * 10, 19, z, 2, 0.6, 2, '#333');
          lit.box(i * 10, 18.6, z, 1.6, 0.2, 1.6, '#ffffff');
          beam
            .at(i * 10, 0, z * 0.6, z > 0 ? 0.25 : -0.25, 0, 0)
            .loft(
              [
                [0, 3.4, 3.4, 0, 0, '#000000'],
                [6, 2.5, 2.5, 0, 0, '#1c2230'],
                [18.6, 0.5, 0.5, 0, 0, '#cfe0ff'],
              ],
              8,
              '#cfe0ff',
              { open: true, blend: true },
            )
            .at();
        }
    }
    add(g.mesh(M({})));
    if (lit.p.length) add(lit.mesh(M({ unlit: true, fog: 0.2 })));
    if (beam.p.length) {
      const b = beam.mesh(M({ unlit: true, alpha: 0.13, add: true, double: true, fog: 0 }));
      b.renderOrder = 5;
      add(b);
    }
  }

  /* ---------- shadows and shine ---------- */
  // One mesh for everybody's shadow. Each limb, the body and the stick is a flat six-sided strip thrown along the floor away
  // from the light, and the stencil makes sure that where they overlap the floor is only darkened once.
  class Shadows {
    constructor(n = 14 * 17) {
      this.n = n;
      const g = (this.geo = new T.BufferGeometry()),
        v = n * 12;
      this.pos = new Float32Array(v * 3);
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(v * 3).fill(0.577), 3));
      g.setAttribute('color', new T.BufferAttribute(new Float32Array(v * 3).fill(1), 3));
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(v * 2), 2));
      const stencil = {
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: T.NotEqualStencilFunc,
        stencilZPass: T.ReplaceStencilOp,
      };
      this.mesh = new T.Mesh(g, mat({ unlit: true, alpha: 0.42, tint: '#05060c', off: 2, fog: 0.4, stencil }));
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 1;
      this.len = 0.8;
      this.begin();
    }
    begin() {
      this.k = 0;
    }
    // everything one puppet is made of, moved to where it stands and laid on the floor
    puppet(q) {
      q.g.updateMatrix();
      const e = q.g.matrix.elements,
        sc = q.g.scale.x,
        sx = (-U.uSun.value.x / U.uSun.value.y) * this.len,
        sz = (-U.uSun.value.z / U.uSun.value.y) * this.len;
      const put = (p) => {
        const y = max(0, e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]),
          c = S.rink(
            e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12] + sx * y,
            e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14] + sz * y,
            0.02,
          );
        return [c.x, c.z];
      };
      for (const [a, b, w] of q.sh2) {
        if (this.k >= this.n) return;
        const A0 = put(a),
          B0 = put(b);
        let dx = B0[0] - A0[0],
          dz = B0[1] - A0[1];
        const l = hypot(dx, dz),
          h = (w * sc) / 2;
        if (l > 0.001) {
          dx *= h / l;
          dz *= h / l;
        } else {
          dx = h;
          dz = 0;
        }
        const p = [
          [A0[0] - dx, A0[1] - dz],
          [A0[0] - dx * 0.3 - dz, A0[1] - dz * 0.3 + dx],
          [B0[0] + dx * 0.3 - dz, B0[1] + dz * 0.3 + dx],
          [B0[0] + dx, B0[1] + dz],
          [B0[0] + dx * 0.3 + dz, B0[1] + dz * 0.3 - dx],
          [A0[0] - dx * 0.3 + dz, A0[1] - dz * 0.3 - dx],
        ];
        let o = this.k++ * 36;
        for (let j = 1; j < 5; j++)
          for (const v of [p[0], p[j], p[j + 1]]) {
            this.pos[o++] = v[0];
            this.pos[o++] = 0.02;
            this.pos[o++] = v[1];
          }
      }
    }
    end() {
      this.geo.setDrawRange(0, this.k * 12);
      this.geo.attributes.position.needsUpdate = true;
    }
  }
  // The lamps showing in a shiny floor. They slide about as the camera moves, which is what makes it look polished.
  class Glints {
    constructor(n = 10) {
      this.n = n;
      const g = (this.geo = new T.BufferGeometry()),
        v = n * 24;
      this.pos = new Float32Array(v * 3);
      this.col = new Float32Array(v * 3);
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(v * 3).fill(0.577), 3));
      g.setAttribute('color', new T.BufferAttribute(this.col, 3));
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(v * 2), 2));
      this.mesh = new T.Mesh(g, mat({ unlit: true, alpha: 1, add: true, off: 1, fog: 0, double: true }));
      this.mesh.frustumCulled = false;
    }
    update(key, eye) {
      const L = LAMPS[key],
        V = root.DATA.VENUES[key];
      this.mesh.visible = !!(L && L.shine);
      if (!this.mesh.visible) return;
      this.col.fill(0);
      L.at.forEach(([lx, lz], i) => {
        const t = eye.y / (eye.y + L.y),
          x = lerp(eye.x, lx, t),
          z = lerp(eye.z, lz, t),
          d = hypot(lx - eye.x, lz - eye.z) || 1,
          fx = (lx - eye.x) / d,
          fz = (lz - eye.z) / d,
          far = clamp(d / (eye.y + L.y), 0, 2),
          k = L.shine * clamp(edge(x, z) / 1.5, 0, 1) * (0.45 + far * 0.45),
          a = 1.5 + far * 1.5,
          b = 1.15;
        for (let j = 0; j < 8; j++)
          for (let q = 0; q < 3; q++) {
            const o = (i * 24 + j * 3 + q) * 3,
              an = ((j + q - 1) * PI) / 4,
              u = q ? cos(an) * a : 0,
              w = q ? sin(an) * b : 0;
            this.pos[o] = x + fx * u - fz * w;
            this.pos[o + 1] = 0.015;
            this.pos[o + 2] = z + fz * u + fx * w;
            if (!q) for (let c = 0; c < 3; c++) this.col[o + c] = k * V.light[c];
          }
      });
      this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true;
    }
  }

  /* ---------- particles ---------- */
  class FX {
    constructor(n = 260) {
      this.n = n;
      this.a = [];
      const g = (this.geo = new T.BufferGeometry());
      this.pos = new Float32Array(n * 18);
      this.col = new Float32Array(n * 18);
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
      g.setAttribute('color', new T.BufferAttribute(this.col, 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 18).fill(0.577), 3));
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 12), 2));
      this.mesh = new T.Mesh(g, mat({ unlit: true, double: true, affine: 0 }));
      this.mesh.frustumCulled = false;
    }
    add(o) {
      if (this.a.length >= this.n) this.a.shift();
      this.a.push(
        Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9, l: 0.6, s: 0.1, c: [1, 1, 1], t: 0, dr: 1 }, o),
      );
    }
    burst(n, f) {
      for (let i = 0; i < n; i++) this.add(f(i));
    }
    update(dt, cam) {
      const e = cam.matrixWorld.elements,
        rx = e[0],
        ry = e[1],
        rz = e[2],
        ux = e[4],
        uy = e[5],
        uz = e[6];
      this.a = this.a.filter((p) => (p.t += dt) < p.l);
      this.pos.fill(0);
      this.a.forEach((p, i) => {
        p.vy -= p.g * dt;
        const f = exp(-p.dr * dt);
        p.vx *= f;
        p.vz *= f;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.03 && p.g > 0) {
          p.y = 0.03;
          p.vy *= -0.35;
        }
        const k = p.t / p.l,
          s = p.s * (p.grow ? 1 + k * p.grow : 1 - k * 0.7),
          c = p.c2 ? p.c.map((v, j) => lerp(v, p.c2[j], k)) : p.c,
          sw = p.fl ? abs(cos(p.t * 9 + i)) : 1;
        const q = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, -1],
          [1, 1],
          [-1, 1],
        ];
        for (let j = 0; j < 6; j++) {
          const a = q[j][0] * s * sw,
            b = q[j][1] * s,
            o = i * 18 + j * 3;
          this.pos[o] = p.x + rx * a + ux * b;
          this.pos[o + 1] = p.y + ry * a + uy * b;
          this.pos[o + 2] = p.z + rz * a + uz * b;
          this.col[o] = c[0];
          this.col[o + 1] = c[1];
          this.col[o + 2] = c[2];
        }
      });
      this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true;
    }
  }

  /* ---------- stage ---------- */
  class Stage {
    constructor(canvas) {
      this.cv = canvas;
      this.r = new T.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: !!root.__TEST,
      });
      this.r.setPixelRatio(1);
      this.r.outputEncoding = T.LinearEncoding;
      this.scene = new T.Scene();
      this.cam = new T.PerspectiveCamera(46, 4 / 3, 0.3, 260);
      this.fx = new FX();
      this.scene.add(this.fx.mesh);
      this.shadows = new Shadows();
      this.scene.add(this.shadows.mesh);
      this.glints = new Glints();
      this.scene.add(this.glints.mesh);
      this.pup = new Map();
      this.mode = 'dolly';
      this.look = new T.Vector3();
      this.eye = new T.Vector3(0, 12, 26);
      this.shake = 0;
      this.detail = 1;
      this.puck = new Geo()
        .loft(
          [
            [0, 0.15, 0.15, 0, 0, '#ff6a1a'],
            [0.09, 0.15, 0.15, 0, 0, '#ff8a2a'],
          ],
          8,
          '#ff6a1a',
        )
        .mesh(mat({ unlit: true }));
      this.puck.frustumCulled = false;
      this.scene.add(this.puck);
      this.pshadow = new T.Mesh(new Geo().quad([-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1]).build(), blobMat);
      this.scene.add(this.pshadow);
      const rq = () => new Geo().quad([-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1]).build(),
        mk = (k, c, a) => {
          const m = new T.Mesh(rq(), mat({ map: tex(A.ringTex(k)), alpha: a, unlit: true, tint: c, off: 3, fog: 0 }));
          m.visible = false;
          m.renderOrder = 2;
          this.scene.add(m);
          return m;
        };
      this.ring = [mk('ring', '#ffe04a', 0.95), mk('ring', '#4ad0ff', 0.95)];
      this.dash = mk('dash', '#ffffff', 0.8);
      this.draw2 = [mk('hoop', '#ffffff', 0.9), mk('hoop', '#ffffff', 0.55)]; // face-off: the one closing in, and where it lands
      this.gate = mk('dash', '#ffe04a', 0.95);
      this.spot = [mk('spot', '#dc9cff', 0.5), mk('spot', '#dc9cff', 0.5)];
      this.band = [mk('band', '#dc9cff', 0.5), mk('band', '#dc9cff', 0.5)];
      this.aura = [mk('ring', '#b07cff', 0.9), mk('ring', '#b07cff', 0.9)];
      this.pglow = mk('ring', '#ff9a3a', 0.5);
      this.aim = new T.Mesh(
        new Geo().quad([0, -1, -1], [0, -1, 1], [0, 1, 1], [0, 1, -1]).build(),
        mat({ map: tex(A.ringTex('aim')), alpha: 0.95, unlit: true, tint: '#ffe04a', double: true, fog: 0 }),
      );
      this.aim.visible = false;
      this.scene.add(this.aim);
      this.resize();
    }
    setVenue(key, home) {
      if (this.ven) {
        this.scene.remove(this.ven);
        this.ven.userData.dispose();
      }
      this.vkey = key;
      this.ven = venue(key, home, this.tall);
      this.scene.add(this.ven);
      this.r.setClearColor(new T.Color(this.ven.sky));
      this.shadows.len = LAMPS[key].long;
    }
    clear() {
      for (const p of this.pup.values()) p.dispose();
      this.pup.clear();
      this.fx.a = [];
      this.ring.concat(this.aura, this.draw2).forEach((r) => (r.visible = false));
      this.zones(null);
      this.setBenches(null);
      this.gate.visible = this.dash.visible = this.aim.visible = this.pglow.visible = false;
      this.puck.visible = this.pshadow.visible = false;
    }
    // the purple patches where a power move goes off: circles or rectangles, turned round for the side going left
    zones(spots, d, a, spin) {
      let c = 0,
        b = 0;
      for (const q of spots || []) {
        if (q.r) {
          const m = this.spot[c++];
          m.visible = true;
          m.position.set(q.x * d, 0.035, q.z * d);
          m.scale.set(q.r, 1, q.r);
          m.rotation.y = spin;
          m.material.uniforms.uAlpha.value = a;
        } else
          for (const z of q.zin ? [-1, 1] : [0]) {
            const m = this.band[b++],
              h = q.zin ? (q.z - q.zin) / 2 : q.z;
            m.visible = true;
            m.position.set(((q.x0 + q.x1) / 2) * d, 0.035, z * (q.zin + h || 0));
            m.scale.set((q.x1 - q.x0) / 2, 1, h);
            m.material.uniforms.uAlpha.value = a;
          }
      }
      for (; c < 2; c++) this.spot[c].visible = false;
      for (; b < 2; b++) this.band[b].visible = false;
    }
    // both benches, with whoever is not on the floor, plus a coach at the gate end
    setBenches(teams) {
      if (this.bench)
        this.bench.forEach((m) => {
          this.scene.remove(m);
          m.geometry.dispose();
        });
      this.bench = null;
      if (!teams) return;
      this.bt = [0, 0];
      this.bench = teams.map((t, i) => {
        const g = new Geo(),
          q = i ? 1 : -1,
          n = clamp(t.lines.length - 3, 2, 5),
          hel = t.hel || (A.lum(t.col[3]) > 0.75 ? t.col[0] : t.col[3]),
          z = -R.W - 1.55;
        for (let k = 0; k < n; k++) {
          const x = q * (6.6 + k * 1.15),
            y = 0.92 + ((k * 37) % 5) * 0.02,
            r = (((k * 53) % 7) - 3) * 0.07;
          g.at(x, y, z, 0, r, 0, 1.18);
          g.loft(
            [
              [0, 0.2, 0.16],
              [0.3, 0.25, 0.18],
              [0.5, 0.22, 0.15],
              [0.58, 0.09, 0.09],
            ],
            8,
            t.col[0],
          );
          g.box(0, 0.1, 0.03, 0.46, 0.09, 0.33, t.col[2]);
          for (const s of [-1, 1]) {
            g.box(s * 0.29, 0.26, 0.06, 0.13, 0.36, 0.17, k % 2 ? t.col[1] : t.col[0]);
            g.box(s * 0.24, 0.06, 0.24, 0.13, 0.13, 0.3, t.col[0]);
            g.box(s * 0.12, -0.02, 0.3, 0.17, 0.17, 0.5, t.col[3]);
          }
          g.loft(
            [
              [0.58, 0.1, 0.1],
              [0.7, 0.125, 0.13],
              [0.86, 0.11, 0.12],
            ],
            8,
            ['#e8b48e', '#c98d64', '#f0c6a4', '#8d5a3b'][(k + i) % 4],
          );
          g.loft(
            [
              [0.74, 0.15, 0.15],
              [0.86, 0.145, 0.145],
              [0.95, 0.07, 0.07],
            ],
            8,
            hel,
          );
          g.at();
        }
        const cx = q * 12.1;
        g.at(cx, 0.7, z - 0.1, 0, q * -0.4, 0, 1.2);
        g.loft(
          [
            [0, 0.16, 0.13],
            [0.45, 0.17, 0.14],
            [0.8, 0.24, 0.16],
            [1.02, 0.2, 0.14],
            [1.08, 0.08, 0.08],
          ],
          8,
          '#2c3140',
        );
        g.loft(
          [
            [1.08, 0.09, 0.09],
            [1.2, 0.12, 0.125],
            [1.34, 0.11, 0.11],
            [1.38, 0.05, 0.05],
          ],
          8,
          '#e0a982',
        );
        g.box(0, 1.33, 0.03, 0.27, 0.07, 0.32, t.col[0]);
        for (const s of [-1, 1]) g.box(s * 0.16, 0.72, 0.16, 0.3, 0.11, 0.12, '#2c3140');
        g.at();
        const m = g.mesh(plain);
        this.scene.add(m);
        return m;
      });
    }
    cheer(team, dt) {
      if (!this.bench) return;
      this.bench.forEach((m, i) => {
        this.bt[i] = i === team ? this.bt[i] + dt : 0;
        m.position.y = i === team ? abs(sin(this.bt[i] * 9)) * 0.22 : 0;
      });
    }
    puppet(p, t) {
      let q = this.pup.get(p.id);
      if (!q) {
        q = new Puppet(p, t);
        this.pup.set(p.id, q);
        this.scene.add(q.g);
        q.fresh = true;
      }
      return q;
    }
    resize() {
      const c = this.cv,
        w = c.clientWidth || 320,
        h = c.clientHeight || 240,
        dpr = min(3, root.devicePixelRatio || 1),
        target = this.detail ? 350 : 230;
      const sd = min(w, h * 1.1),
        k = max(1, Math.round((sd * dpr) / target));
      const W = max(120, Math.round((w * dpr) / k)),
        H = max(120, Math.round((h * dpr) / k));
      if (this.W !== W || this.H !== H) {
        this.W = W;
        this.H = H;
        this.r.setSize(W, H, false);
        U.uRes.value.set(W, H);
      }
      this.cam.aspect = w / h;
      this.tall = w / h < 1;
      this.cam.updateProjectionMatrix();
    }

    // frame: {sk:[...], go:[...], puck:{...}}; see capture() in main.js
    draw(f, teams, dt, o = {}) {
      U.uTime.value += dt;
      const seen = new Set();
      this.shadows.begin();
      for (const s of f.sk.concat(f.go)) {
        const q = this.puppet(s.p, teams[s.team]);
        seen.add(s.p.id);
        const vis = !s.out;
        q.g.visible = vis;
        if (vis) {
          q.update(s, dt, q.fresh);
          q.fresh = false;
          const fl = s.fire ? 0.5 + 0.5 * sin(U.uTime.value * 20) : 0;
          q.jm.uniforms.uFlash.value = fl * 0.35;
          this.shadows.puppet(q);
        }
      }
      this.shadows.end();
      this.glints.update(this.vkey, this.cam.position);
      for (const [id, q] of this.pup) if (!seen.has(id)) q.g.visible = false;
      const P = f.puck;
      this.puck.visible = this.pshadow.visible = !!P;
      if (P) {
        this.puck.position.set(P.x, P.y - 0.03, P.z);
        this.puck.rotation.y = P.spin || 0;
        this.puck.scale.setScalar(this.tall ? 1.55 : 1.35);
        this.pshadow.position.set(P.x, 0.03, P.z);
        this.pshadow.scale.set(0.2, 1, 0.2);
        const free = !P.owned && o.play;
        this.pglow.visible = !!free;
        if (free) {
          const s = 0.55 + 0.12 * sin(U.uTime.value * 10);
          this.pglow.position.set(P.x, 0.035, P.z);
          this.pglow.scale.set(s, 1, s);
          this.pglow.rotation.y += dt * 4;
        }
      }
      this.fx.update(dt, this.cam);
      this.r.render(this.scene, this.cam);
    }
    excite(v) {
      if (this.ven) this.ven.crowd.forEach((m) => (m.uniforms.uBounce.value = v));
    }

    /* cameras. All of them return through this.eye and this.look so cuts and glides share one path. */
    camera(dt, foc, o = {}) {
      const m = o.mode || this.mode,
        E = v1,
        L = v2;
      let fov = 44,
        k = o.k || 4.2;
      const x = foc.x,
        z = foc.z,
        tall = this.tall,
        asp = this.cam.aspect;
      if (m === 'end') {
        const cx = clamp(x, -19, 17);
        E.set(cx - (tall ? 10.6 : 11.5), tall ? 11.8 : 9.6, z * (tall ? 0.72 : 0.6));
        L.set(cx + (tall ? 2.6 : 4.2), 0, z * (tall ? 0.76 : 0.66));
        fov = tall ? 56 : 46;
      } else if (m === 'iso') {
        const cx = clamp(x, -18, 18);
        E.set(cx - 9.5, 13.5, z * 0.45 + 14.5);
        L.set(cx + 0.8, 0, z * 0.5);
        fov = tall ? 54 : 34;
      } else if (m === 'dolly') {
        const cx = clamp(x, -17.5, 17.5) * 0.97;
        E.set(cx, 11.6, 21.5 + z * 0.34);
        L.set(cx, 0.2, z * 0.5 - 0.5);
        fov = tall ? 56 : asp > 1.9 ? 29 : 32;
      } else {
        E.set(...o.eye);
        L.set(...o.at);
        fov = o.fov || 40;
        k = o.k || 99;
      }
      const q = o.cut ? 1 : 1 - exp(-k * dt);
      this.eye.lerp(E, q);
      this.look.lerp(L, q);
      this.cam.fov += (fov - this.cam.fov) * (o.cut ? 1 : min(1, dt * 5));
      this.cam.position.copy(this.eye);
      if (this.shake > 0.01) {
        this.cam.position.x += (Math.random() - 0.5) * this.shake;
        this.cam.position.y += (Math.random() - 0.5) * this.shake;
        this.shake *= exp(-7 * dt);
      }
      this.cam.lookAt(this.look);
      this.cam.updateProjectionMatrix();
      this.cam.updateMatrixWorld();
      v3.subVectors(this.look, this.eye);
      const l = hypot(v3.x, v3.z) || 1;
      this.fw = [v3.x / l, v3.z / l];
    }
    stick(sx, sy) {
      const [fx, fz] = this.fw || [0, -1];
      return [fx * sy - fz * sx, fz * sy + fx * sx];
    } // screen stick (y up) to world
    project(x, y, z) {
      v3.set(x, y, z).project(this.cam);
      return { x: (v3.x + 1) / 2, y: (1 - v3.y) / 2, on: v3.z < 1 && abs(v3.x) < 1.1 && abs(v3.y) < 1.1 };
    }
  }
  root.GFX = { Stage, Puppet, Geo, mat, tex, U, venue };
})(window);
