// Every sound is synthesised: no samples to download.
(function (root) {
  'use strict';
  let C = null,
    out,
    sfx,
    mus,
    radio,
    inRoom = false,
    crowdG,
    wheelG,
    wheelF,
    noise;
  const A = (root.AUDIO = { vol: { sfx: 0.8, music: 0.5 }, ready: false });
  A.init = function () {
    if (C) {
      if (C.state === 'suspended') C.resume().catch(() => {});
      return;
    }
    try {
      C = new (root.AudioContext || root.webkitAudioContext)();
    } catch (e) {
      return;
    }
    out = C.createDynamicsCompressor();
    out.threshold.value = -14;
    out.connect(C.destination);
    sfx = C.createGain();
    mus = C.createGain();
    sfx.connect(out);
    radio = C.createBiquadFilter();
    mus.connect(radio);
    radio.connect(out);
    A.radio(inRoom);
    A.setVol();
    noise = C.createBuffer(1, C.sampleRate * 2, C.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (f, q, type) => {
      const s = C.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      const F = C.createBiquadFilter();
      F.type = type;
      F.frequency.value = f;
      F.Q.value = q;
      const g = C.createGain();
      g.gain.value = 0;
      s.connect(F);
      F.connect(g);
      g.connect(sfx);
      s.start();
      return [g, F];
    };
    [crowdG] = loop(620, 0.6, 'bandpass');
    [wheelG, wheelF] = loop(1700, 1.6, 'bandpass');
    A.ready = true;
    if (C.state === 'suspended') C.resume().catch(() => {});
  };
  A.setVol = () => {
    if (!C) return;
    sfx.gain.value = A.vol.sfx * 0.9;
    mus.gain.value = A.vol.music * 0.6;
  };
  // In the locker room the music comes out of a small radio on the shelf
  A.radio = (v) => {
    inRoom = v;
    if (!C) return;
    radio.type = v ? 'bandpass' : 'lowpass';
    radio.frequency.value = v ? 1500 : 20000;
    radio.Q.value = v ? 0.9 : 0.1;
  };
  A.suspend = () => {
    if (C && C.state === 'running') C.suspend().catch(() => {});
  };
  A.resume = () => {
    if (C && C.state === 'suspended') C.resume().catch(() => {});
  };
  const now = () => C.currentTime;
  // small sounds need a lift to carry over the crowd on a phone speaker
  const LIFT = {
    pass: 6,
    recv: 6,
    bounce: 6,
    poke: 7,
    deke: 6,
    burst: 5,
    door: 3,
    stop: 7,
    shuffle: 5,
    drop: 4,
    tick: 5,
    ui: 5,
    ok: 3,
    no: 4,
    cash: 2.5,
    perfect: 4,
    steal: 3,
    burn: 3,
    pad: 3.5,
    glove: 4,
    boards: 4,
    shot: 3.5,
    slap: 3,
    hit: 3,
    post: 2,
    ooh: 4,
    cheer: 2,
    fire: 3,
    power: 3,
    switch: 5,
    steady: 5,
    bray: 3,
    organ: 3,
    boo: 2,
    whistle: 1.2,
    crack: 4,
    gulp: 6,
    burp: 4,
    splat: 5,
    whoosh: 4,
    zip: 4,
    clink: 4,
    cough: 4,
  };
  let G = 1;
  function tone(f, t, o = {}) {
    const s = C.createOscillator(),
      g = C.createGain(),
      a = o.at || now();
    s.type = o.type || 'square';
    s.frequency.setValueAtTime(f, a);
    if (o.to) s.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), a + t);
    g.gain.setValueAtTime(0.0001, a);
    g.gain.linearRampToValueAtTime((o.v || 0.2) * G, a + (o.atk || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0006, a + t);
    s.connect(g);
    g.connect(o.dest || sfx);
    s.start(a);
    s.stop(a + t + 0.03);
    if (o.vib) {
      const l = C.createOscillator(),
        lg = C.createGain();
      l.frequency.value = o.vib;
      lg.gain.value = f * 0.012;
      l.connect(lg);
      lg.connect(s.frequency);
      l.start(a);
      l.stop(a + t);
    }
  }
  function hiss(t, o = {}) {
    const s = C.createBufferSource(),
      F = C.createBiquadFilter(),
      g = C.createGain(),
      a = o.at || now();
    s.buffer = noise;
    F.type = o.type || 'bandpass';
    F.frequency.setValueAtTime(o.f || 1200, a);
    if (o.to) F.frequency.exponentialRampToValueAtTime(o.to, a + t);
    F.Q.value = o.q || 1;
    g.gain.setValueAtTime((o.v || 0.3) * G, a);
    g.gain.exponentialRampToValueAtTime(0.0006, a + t);
    s.connect(F);
    F.connect(g);
    g.connect(o.dest || sfx);
    s.start(a, Math.random());
    s.stop(a + t + 0.02);
  }
  const S = {
    pass: () => {
      hiss(0.05, { f: 2300, v: 0.3 });
      tone(360, 0.05, { v: 0.1, type: 'triangle' });
    },
    tap: () => {
      for (const k of [0, 0.19, 0.38]) {
        hiss(0.025, { f: 1900, v: 0.12, at: now() + k });
        tone(410, 0.035, { to: 300, v: 0.07, type: 'triangle', at: now() + k });
      }
    },
    recv: () => {
      hiss(0.03, { f: 1500, v: 0.2 });
      tone(240, 0.04, { v: 0.1, type: 'triangle' });
    },
    shot: (p) => {
      hiss(0.09, { f: 3200, to: 700, v: 0.5 + p * 0.3 });
      tone(170, 0.12, { to: 60, v: 0.3, type: 'triangle' });
    },
    slap: () => {
      hiss(0.14, { f: 4200, to: 500, v: 0.9 });
      tone(220, 0.16, { to: 45, v: 0.5, type: 'triangle' });
    },
    boards: (v) => {
      const k = Math.min(1, v / 16);
      tone(95 + Math.random() * 20, 0.16, { to: 48, v: 0.15 + 0.45 * k, type: 'triangle' });
      hiss(0.08, { f: 700, v: 0.1 + 0.3 * k });
    },
    bounce: () => {
      tone(900, 0.02, { v: 0.05 });
    },
    post: () => {
      [1870, 2790, 4210].forEach((f, i) => tone(f, 0.7 - i * 0.15, { v: 0.22 - i * 0.05, type: 'sine' }));
      hiss(0.03, { f: 5000, v: 0.3 });
    },
    pad: () => {
      tone(130, 0.12, { to: 60, v: 0.45, type: 'triangle' });
      hiss(0.07, { f: 500, v: 0.4 });
    },
    glove: () => {
      hiss(0.05, { f: 900, v: 0.7 });
      tone(200, 0.07, { to: 90, v: 0.3, type: 'triangle' });
    },
    hit: () => {
      tone(110, 0.25, { to: 35, v: 0.7, type: 'triangle' });
      hiss(0.16, { f: 380, v: 0.8, q: 0.7 });
      hiss(0.07, { f: 2400, v: 0.3 });
    },
    poke: () => hiss(0.06, { f: 2600, v: 0.16 }),
    steal: () => {
      hiss(0.05, { f: 2800, v: 0.4 });
      tone(620, 0.06, { v: 0.12 });
      tone(930, 0.09, { v: 0.12, at: now() + 0.06 });
    },
    burst: () => {
      hiss(0.26, { f: 700, to: 4200, v: 0.34 });
      tone(180, 0.16, { to: 420, v: 0.1, type: 'triangle' });
    },
    door: () => {
      tone(120, 0.09, { to: 70, v: 0.3, type: 'triangle' });
      hiss(0.05, { f: 900, v: 0.3 });
    },
    deke: () => {
      hiss(0.16, { f: 900, to: 3600, v: 0.28 });
    },
    burn: () => {
      [520, 700, 940].forEach((f, i) => tone(f, 0.08, { v: 0.12, at: now() + i * 0.05 }));
      hiss(0.25, { f: 3500, to: 900, v: 0.22 });
    },
    stop: () => hiss(0.16, { f: 2800, to: 1400, v: 0.18, q: 3 }),
    shuffle: () => hiss(0.05, { f: 3000 + Math.random() * 900, v: 0.05, q: 5 }),
    whistle: () => {
      for (const [a, l] of [
        [0, 0.16],
        [0.2, 0.42],
      ]) {
        tone(2350, l, { v: 0.2, vib: 38, at: now() + a, type: 'square' });
        tone(2480, l, { v: 0.13, vib: 34, at: now() + a, type: 'sine' });
      }
    },
    drop: () => {
      tone(700, 0.05, { v: 0.2, type: 'triangle' });
      hiss(0.04, { f: 1800, v: 0.4 });
    },
    horn: () => {
      [116, 146, 174, 233].forEach((f) => {
        tone(f, 1.7, { v: 0.2, type: 'sawtooth', atk: 0.03 });
        tone(f * 1.006, 1.7, { v: 0.14, type: 'square', atk: 0.03 });
      });
    },
    buzz: () => {
      [98, 104].forEach((f) => tone(f, 1.1, { v: 0.32, type: 'sawtooth', atk: 0.01 }));
    },
    cheer: (v) => {
      hiss(2.6, { f: 850, to: 560, v: 0.5 * v, q: 0.45 });
      hiss(1.6, { f: 1700, to: 1000, v: 0.24 * v, q: 0.6 });
    },
    ooh: () => {
      hiss(0.9, { f: 520, to: 340, v: 0.42, q: 1.3 });
    },
    boo: () => {
      [150, 163, 176].forEach((f) => tone(f, 1.1, { v: 0.07, type: 'sawtooth', to: f * 0.8, atk: 0.12 }));
    },
    ui: () => tone(660, 0.05, { v: 0.1 }),
    ok: () => {
      tone(520, 0.06, { v: 0.12 });
      tone(1040, 0.1, { v: 0.12, at: now() + 0.06 });
    },
    no: () => tone(150, 0.14, { v: 0.2, type: 'sawtooth' }),
    cash: () => {
      tone(1320, 0.06, { v: 0.13 });
      tone(1760, 0.2, { v: 0.13, at: now() + 0.07 });
    },
    fire: () => {
      hiss(0.7, { f: 400, to: 3800, v: 0.5 });
      tone(110, 0.6, { to: 640, v: 0.22, type: 'sawtooth' });
    },
    power: () => {
      hiss(0.5, { f: 300, to: 5200, v: 0.45, q: 2 });
      [196, 294, 392, 588].forEach((f, i) =>
        tone(f, 0.34 - i * 0.03, { to: f * 1.5, v: 0.13, type: 'sawtooth', at: now() + i * 0.055 }),
      );
    },
    switch: () => {
      tone(560, 0.035, { v: 0.1, type: 'triangle' });
      tone(840, 0.05, { v: 0.1, type: 'triangle', at: now() + 0.035 });
    },
    steady: () => tone(330, 0.045, { v: 0.09, type: 'triangle' }),
    bray: () => {
      // hee (breathing in), haw (letting go), twice
      for (const at of [0, 0.56]) {
        const a = now() + at;
        tone(560, 0.24, { to: 1080, v: 0.13, type: 'sawtooth', at: a, atk: 0.05, vib: 31 });
        hiss(0.24, { f: 1600, to: 3400, v: 0.14, q: 3, at: a });
        tone(470, 0.3, { to: 200, v: 0.2, type: 'sawtooth', at: a + 0.25, atk: 0.015, vib: 24 });
        tone(235, 0.3, { to: 100, v: 0.12, type: 'square', at: a + 0.25, atk: 0.015, vib: 24 });
      }
    },
    crack: () => {
      hiss(0.03, { f: 3800, v: 0.5 });
      tone(1500, 0.03, { to: 700, v: 0.12 });
      hiss(0.45, { f: 6500, to: 3500, v: 0.16, at: now() + 0.05 });
    },
    gulp: () => {
      tone(190, 0.09, { to: 330, v: 0.24, type: 'sine' });
      tone(300, 0.08, { to: 150, v: 0.16, type: 'sine', at: now() + 0.1 });
    },
    burp: () => {
      const f = 85 + Math.random() * 40;
      tone(f, 0.5, { to: f * 0.72, v: 0.22, type: 'sawtooth', atk: 0.03, vib: 27 });
      hiss(0.42, { f: 420, to: 260, v: 0.2, q: 2 });
    },
    splat: () => {
      hiss(0.06, { f: 1300, to: 500, v: 0.5 });
      tone(170, 0.08, { to: 80, v: 0.3, type: 'triangle' });
    },
    whoosh: (v) => hiss(0.16, { f: 700, to: 2300, v: 0.16 * v, q: 2 }),
    zip: () => hiss(0.3, { f: 1800, to: 4600, v: 0.12, q: 5 }),
    clink: () => {
      tone(2300, 0.09, { v: 0.08, type: 'triangle' });
      tone(3300, 0.06, { v: 0.05, type: 'triangle', at: now() + 0.03 });
    },
    cough: () => {
      for (const k of [0, 0.2]) hiss(0.12, { f: 800, to: 400, v: 0.42, q: 1.4, at: now() + k });
    },
    tick: () => tone(1000, 0.04, { v: 0.14 }),
    perfect: () => {
      tone(1250, 0.1, { v: 0.14, type: 'sine' });
      tone(1880, 0.16, { v: 0.12, type: 'sine', at: now() + 0.04 });
    },
    organ: () => {
      const R = [
          [392, 0],
          [392, 0.14],
          [392, 0.28],
          [523, 0.42],
          [659, 0.56],
          [784, 0.84],
        ],
        Q = [
          [523, 0],
          [659, 0.16],
          [784, 0.32],
          [1046, 0.48],
          [784, 0.72],
          [1046, 0.88],
        ],
        B = Math.random() < 0.5 ? R : Q;
      B.forEach(([f, a], i) => {
        const l = i === B.length - 1 ? 0.6 : 0.16;
        ['square', 'sine'].forEach((ty, k) =>
          tone(f * (k ? 2 : 1), l, { v: 0.06, type: ty, at: now() + a, atk: 0.01, vib: 6 }),
        );
      });
    },
  };
  A.play = (k, v) => {
    if (!C || C.state !== 'running' || !A.vol.sfx) return;
    G = LIFT[k] || 1;
    try {
      S[k](v ?? 1);
    } catch (e) {}
    G = 1;
  };
  A.bed = (cr, sp) => {
    if (!C) return;
    crowdG.gain.setTargetAtTime(cr, now(), 0.3);
    wheelG.gain.setTargetAtTime(sp * 0.055, now(), 0.08);
    wheelF.frequency.setTargetAtTime(900 + sp * 1500, now(), 0.08);
  };

  /* menu music: a four-bar skate-punk loop with a middle section */
  const m2f = (m) => 440 * Math.pow(2, (m - 69) / 12),
    BPM = 148,
    ST = 60 / BPM / 4;
  let on = false,
    step = 0,
    nx = 0,
    tm = null;
  const CH = [
      [40, 47, 52],
      [43, 50, 55],
      [45, 52, 57],
      [38, 45, 50],
    ],
    CH2 = [
      [36, 43, 48],
      [43, 50, 55],
      [38, 45, 50],
      [40, 47, 52],
    ],
    LEAD = [
      76, 0, 0, 79, 0, 76, 74, 0, 71, 0, 0, 74, 0, 71, 69, 0, 67, 0, 69, 0, 71, 0, 0, 0, 74, 0, 0, 71, 0, 69, 0, 0,
    ],
    LEAD2 = [
      72, 0, 76, 0, 79, 0, 0, 76, 74, 0, 79, 0, 83, 0, 0, 79, 81, 0, 78, 0, 74, 0, 0, 78, 79, 0, 76, 0, 71, 0, 0, 0,
    ];
  function sched() {
    if (!on || !C) return;
    while (nx < now() + 0.18) {
      const bar = step >> 4,
        sec = (bar >> 3) % 2,
        ch = (sec ? CH2 : CH)[bar % 4],
        s = step % 16,
        a = nx,
        D = mus;
      if (s === 0 || s === 6 || s === 10) tone(140, 0.16, { to: 42, v: 0.9, type: 'sine', at: a, dest: D });
      if (s === 4 || s === 12) {
        hiss(0.14, { f: 1900, v: 0.55, at: a, dest: D, q: 0.6 });
        tone(210, 0.08, { to: 120, v: 0.3, type: 'triangle', at: a, dest: D });
      }
      if (s % 2 === 0) hiss(s % 4 === 2 ? 0.07 : 0.03, { f: 8200, type: 'highpass', v: 0.13, at: a, dest: D });
      if (bar % 8 === 7 && s > 11) hiss(0.08, { f: 1500, v: 0.4, at: a, dest: D });
      tone(m2f(ch[0] - 12 + (s % 8 === 6 ? 12 : 0)), ST * 0.95, { v: 0.34, type: 'triangle', at: a, dest: D });
      if (sec ? s % 2 === 0 : s % 8 < 3 || s % 8 === 6)
        ch.forEach((n, i) =>
          tone(m2f(n + 12), sec ? ST * 1.7 : ST * 1.1, { v: 0.1, type: 'sawtooth', at: a + i * 0.001, dest: D }),
        );
      const L = (sec ? LEAD2 : LEAD)[step % 32];
      if (L && bar % 16 > 1) {
        tone(m2f(L), ST * 2.2, { v: 0.13, type: 'square', at: a, dest: D, vib: 5 });
        tone(m2f(L) * 1.005, ST * 2.2, { v: 0.07, type: 'square', at: a + ST * 1.5, dest: D });
      }
      step++;
      nx += ST;
    }
  }
  A.music = (v) => {
    if (!C) return;
    if (v && !on && A.vol.music > 0) {
      on = true;
      nx = now() + 0.08;
      clearInterval(tm);
      tm = setInterval(sched, 60);
    } else if (!v || !A.vol.music) {
      on = false;
      clearInterval(tm);
    }
  };
})(window);
