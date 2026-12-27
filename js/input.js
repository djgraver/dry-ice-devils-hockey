// Keyboard, touch and gamepad, folded into the same small state: stick x/y plus four buttons (heat is the burst button, which lights the fire when it is ready).
(function (root) {
  'use strict';
  const tapped = new Set(); // quick taps that ended before the next tick still count once
  const { hypot, min, max } = Math;
  const keys = new Set();
  const K1 = {
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    pass: ['KeyJ', 'KeyZ'],
    shoot: ['KeyK', 'KeyX'],
    deke: ['KeyL', 'KeyC'],
    heat: ['Space', 'ShiftLeft', 'ShiftRight'],
  };
  const P1 = {
      up: ['KeyW'],
      down: ['KeyS'],
      left: ['KeyA'],
      right: ['KeyD'],
      pass: ['KeyF'],
      shoot: ['KeyG'],
      deke: ['KeyH'],
      heat: ['KeyT', 'ShiftLeft'],
    },
    P2 = {
      up: ['ArrowUp'],
      down: ['ArrowDown'],
      left: ['ArrowLeft'],
      right: ['ArrowRight'],
      pass: ['Comma'],
      shoot: ['Period'],
      deke: ['Slash'],
      heat: ['Enter', 'ShiftRight'],
    };
  const IN = (root.INPUT = {
    touch: { x: 0, y: 0, m: 0, pass: false, shoot: false, deke: false, heat: false },
    lastKind: matchMedia('(pointer:coarse)').matches ? 'touch' : 'keys',
    onPause: null,
    active: false,
  });
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (IN.active && /^(Arrow|Space|Slash|Comma|Period|Enter)/.test(e.code)) e.preventDefault();
    if (!e.repeat) tapped.add(e.code);
    keys.add(e.code);
    if (e.isTrusted || root.__TEST) IN.kind('keys');
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat && IN.onPause) IN.onPause();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  IN.kind = (k) => {
    if (IN.lastKind !== k) {
      IN.lastKind = k;
      document.body.dataset.input = k;
    }
  };
  const has = (a) => a.some((k) => keys.has(k) || tapped.has(k));
  function pads() {
    try {
      return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(
        (p) => p && p.connected && p.axes.length >= 2,
      );
    } catch (e) {
      return [];
    }
  }
  let padStart = false;
  // n = player index, two = local two-player match
  IN.read = function (n, two, peek) {
    const K = two ? (n ? P2 : P1) : K1,
      o = { sx: 0, sy: 0, pass: has(K.pass), shoot: has(K.shoot), deke: has(K.deke), heat: has(K.heat) };
    o.sx = (has(K.right) ? 1 : 0) - (has(K.left) ? 1 : 0);
    o.sy = (has(K.up) ? 1 : 0) - (has(K.down) ? 1 : 0);
    const l = hypot(o.sx, o.sy);
    if (l > 1) {
      o.sx /= l;
      o.sy /= l;
    }
    const gp = pads(),
      p = two ? (gp.length > 1 ? gp[n] : n === 1 ? gp[0] : null) : gp[0];
    if (p) {
      const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed),
        ax = p.axes[0],
        ay = p.axes[1];
      let gx = Math.abs(ax) > 0.2 ? ax : 0,
        gy = Math.abs(ay) > 0.2 ? -ay : 0;
      if (b(14)) gx = -1;
      if (b(15)) gx = 1;
      if (b(12)) gy = 1;
      if (b(13)) gy = -1;
      if (gx || gy) {
        o.sx = gx;
        o.sy = gy;
      }
      o.pass = o.pass || b(0);
      o.shoot = o.shoot || b(2) || b(1);
      o.deke = o.deke || b(3) || b(4);
      o.heat = o.heat || b(5) || b(6) || b(7);
      if (gx || gy || b(0) || b(1) || b(2) || b(3)) IN.kind('pad');
      if (b(9) && !padStart && IN.onPause) IN.onPause();
      padStart = b(9);
    }
    if (n === 0) {
      const t = IN.touch;
      if (t.m > 0.12) {
        o.sx = t.x;
        o.sy = t.y;
      }
      for (const k of ['pass', 'shoot', 'deke', 'heat']) o[k] = o[k] || t[k] || tapped.has(k);
    }
    if (!peek && (!two || n === 1)) tapped.clear();
    return o;
  };
  IN.bindTouch = function (zone, base, knob, btns) {
    let id = null,
      ox = 0,
      oy = 0;
    const rad = () => max(34, base.offsetWidth * 0.38);
    const mv = (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - ox,
        dy = e.clientY - oy;
      const r = rad(),
        d = hypot(dx, dy) || 1,
        m = d / r,
        c = min(1, m);
      IN.touch.x = (dx / d) * c;
      IN.touch.y = (-dy / d) * c;
      IN.touch.m = m;
      const k = min(m, 1.35);
      knob.style.transform = `translate(${(dx / d) * k * r}px,${(dy / d) * k * r}px)`;
      if (m > 1.7) {
        ox += dx * (1 - 1.7 / m);
        oy += dy * (1 - 1.7 / m);
      }
    };
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      IN.touch.x = IN.touch.y = IN.touch.m = 0;
      knob.style.transform = '';
      base.classList.remove('on');
      base.style.left = base.style.top = '';
    };
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      e.preventDefault();
      IN.kind('touch');
      id = e.pointerId;
      try {
        zone.setPointerCapture(id);
      } catch (x) {}
      const z = zone.getBoundingClientRect();
      ox = e.clientX;
      oy = e.clientY;
      base.classList.add('on');
      base.style.left = ox - z.left + 'px';
      base.style.top = oy - z.top + 'px';
      mv(e);
    });
    zone.addEventListener('pointermove', mv);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((k) => zone.addEventListener(k, end));
    for (const k in btns) {
      const b = btns[k],
        dn = (e) => {
          e.preventDefault();
          IN.kind('touch');
          try {
            b.setPointerCapture(e.pointerId);
          } catch (x) {}
          IN.touch[k] = true;
          tapped.add(k);
          b.classList.add('dn');
          if (navigator.vibrate)
            try {
              navigator.vibrate(8);
            } catch (x) {}
        },
        up = () => {
          IN.touch[k] = false;
          b.classList.remove('dn');
        };
      b.addEventListener('pointerdown', dn);
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((q) => b.addEventListener(q, up));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    IN.reset = () => {
      id = null;
      Object.assign(IN.touch, { x: 0, y: 0, m: 0, pass: false, shoot: false, deke: false, heat: false });
      knob.style.transform = '';
      base.classList.remove('on');
      base.style.left = base.style.top = '';
      for (const k in btns) btns[k].classList.remove('dn');
      keys.clear();
      tapped.clear();
    };
  };
})(window);
