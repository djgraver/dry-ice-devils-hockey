// Saves, the beer league season, and the cups. No drawing here.
(function (root) {
  'use strict';
  const D = root.DATA,
    KEY = 'did-hockey-1',
    { max, min, floor, round, random } = Math;
  const pick = (a) => a[floor(random() * a.length)],
    clone = (o) => JSON.parse(JSON.stringify(o));
  const fresh = () => ({
    v: 1,
    at: 0,
    set: { cam: 'auto', len: 120, diff: 1, refs: 1, replays: true, say: false, sfx: 0.8, music: 0.5, radar: true },
    edits: {},
    lines: {},
    league: null,
    cup: null,
    trophies: [],
    unlocked: [],
    rec: { w: 0, l: 0, gf: 0, ga: 0 },
    learned: false,
    shout: 0, // games with a visit to the locker room, so everyone takes a turn at bringing the beers
    room: {}, // best scores in there
    last: { a: 'did', b: 'sin', v: 'barn' },
  });
  const M = (root.META = { s: fresh(), cloud: null });

  /* ---------- saving: this browser at once, and the person's private cloud slot when it is there ---------- */
  const merge = (o) => {
    const f = fresh();
    const s = Object.assign(f, o);
    s.set = Object.assign(fresh().set, o.set || {});
    const mal = s.edits && s.edits.did22;
    if (mal && mal.name === 'Jo Tesoriero') delete mal.name; // Mal Moss took this spot in version 5; keep the other edits
    return s;
  };
  M.load = function () {
    try {
      const r = localStorage.getItem(KEY);
      if (r) M.s = merge(JSON.parse(r));
    } catch (e) {}
  };
  let tm = null,
    busy = false,
    again = false;
  M.save = function () {
    M.s.at = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(M.s));
    } catch (e) {}
    if (M.cloud) {
      clearTimeout(tm);
      tm = setTimeout(push, 900);
    }
  };
  async function push() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      await M.cloud.set({ json: JSON.stringify(M.s), at: M.s.at });
    } catch (e) {}
    busy = false;
    if (again) {
      again = false;
      push();
    }
  }
  M.link = async function (onNewer) {
    try {
      const c = root.claude;
      if (!c || !c.use) return;
      const [db, user] = await Promise.all([c.use('db'), c.use('user')]);
      if (!db || !user) return;
      const id = await user.id();
      if (!id) return;
      const doc = db.doc('data/users/' + id + '/save'),
        snap = await doc.get();
      if (snap.metadata && snap.metadata.fromCache) return;
      if (snap.exists) {
        const d = snap.data();
        if (d && d.json && d.at > M.s.at) {
          M.s = merge(JSON.parse(d.json));
          try {
            localStorage.setItem(KEY, d.json);
          } catch (e) {}
          onNewer();
        }
      }
      M.cloud = doc;
      if (!snap.exists && M.s.at) push();
    } catch (e) {}
  };

  /* ---------- teams with the player's own edits applied ---------- */
  M.team = function (id) {
    const b = D.byId[id];
    if (!b) return null;
    const ed = M.s.edits;
    const t = { ...b, players: b.players.map((p) => (ed[p.id] ? applyEdit(p, ed[p.id]) : p)) };
    if (M.s.lines[id] && M.s.lines[id].length === b.lines.length) t.lines = M.s.lines[id].slice();
    return t;
  };
  function applyEdit(p, e) {
    const q = { ...p, ...e };
    if (e.type && e.type !== p.type && D.TYPES[e.type] && p.pos !== 'G') {
      const a = D.TYPES[p.type].o,
        b = D.TYPES[e.type].o;
      ['spd', 'sht', 'hnd', 'pas', 'def', 'phy'].forEach((k, i) => (q[k] = D.clampR(p[k] - a[i] + b[i])));
      q.role = D.TYPES[e.type].name;
    }
    return q;
  }
  M.open = (t) => t.set !== 'secret' || M.s.unlocked.includes(t.id);
  M.list = () => D.TEAMS.filter(M.open);
  const sr = (M.rate = (t) => D.teamOvr(t));

  /* ---------- beer league ---------- */
  function rounds(ids) {
    const n = ids.length,
      a = ids.slice(),
      out = [];
    for (let r = 0; r < n - 1; r++) {
      const g = [];
      for (let i = 0; i < n / 2; i++) g.push(r % 2 ? [a[i], a[n - 1 - i]] : [a[n - 1 - i], a[i]]);
      out.push(g);
      a.splice(1, 0, a.pop());
    }
    return out;
  }
  const row = () => ({ w: 0, l: 0, o: 0, gf: 0, ga: 0 });
  M.newLeague = function (team) {
    M.s.league = { team, div: 0, season: 1, money: 80, morale: 55, gear: {}, up: {}, xp: {}, ringers: [], champs: 0 };
    M.newSeason();
  };
  M.newSeason = function () {
    const L = M.s.league,
      dv = D.DIVS[L.div];
    let foes = dv.foes.filter((f) => f !== L.team);
    if (foes.length > 7) foes = foes.slice(0, 7);
    for (const t of D.TEAMS)
      if (foes.length < 7 && t.set === 'beer' && t.id !== L.team && !foes.includes(t.id)) foes.push(t.id);
    const ids = [L.team, ...foes.sort(() => random() - 0.5)];
    Object.assign(L, {
      ids,
      fix: rounds(ids),
      week: 0,
      table: Object.fromEntries(ids.map((i) => [i, row()])),
      stats: {},
      po: null,
      over: null,
      mods: { out: [], slumps: {}, foe: 0 },
      event: null,
      res: [],
    });
    M.save();
  };
  M.ringer = (i) => {
    const f = D.FREE_AGENTS[i],
      p = D.makePlayer('fa' + i, 66 + ((i * 7) % 9), `${f[0]}|${((i * 13 + 23) % 98) + 1}|${f[1]}|${f[2]}`);
    return p;
  };
  M.ringerCost = (p) => 90 + max(0, D.ovr(p) - 64) * 14;
  M.myTeam = function () {
    // league squad: base team, hired ringers, gear, training, this week's trouble
    const L = M.s.league,
      t = M.team(L.team),
      gi = t.goalie;
    const g = t.players[gi],
      sk = t.players.filter((_, i) => i !== gi).concat(L.ringers.map(M.ringer));
    const up = (p) => {
      const u = L.up[p.id];
      if (!u) return p;
      const q = { ...p };
      for (const k in u) q[k] = min(99, q[k] + u[k]);
      return q;
    };
    t.players = sk.map(up).concat([up(g)]);
    t.goalie = t.players.length - 1;
    let ln = (L.lines || []).filter((i) => i < sk.length);
    for (let i = 0; i < sk.length; i++) if (!ln.includes(i)) ln.push(i);
    if (!L.lines && M.s.lines[L.team]) {
      ln = M.s.lines[L.team].slice();
      for (let i = 0; i < sk.length; i++) if (!ln.includes(i)) ln.push(i);
    }
    t.allLines = ln.slice();
    t.lines = ln.filter((i) => !L.mods.out.includes(t.players[i].id));
    const mod = { slumps: { ...L.mods.slumps } };
    for (const it of D.SHOP) {
      const lv = L.gear[it.id] || 0;
      if (lv) it.k.forEach((k) => (mod[k] = (mod[k] || 0) + it.amt * lv));
    }
    mod.all = round((L.morale - 50) / 12);
    t.mod = mod;
    return t;
  };
  const TARGET = [62, 69, 77, 86];
  M.foeTeam = function (id) {
    const L = M.s.league,
      t = M.team(id),
      j = (D.hash(id + L.season) % 8) - 3.5;
    t.mod = { all: round(TARGET[L.div] + j - sr(t)) - (L.mods.foe || 0) };
    t.shown = round(TARGET[L.div] + j);
    return t;
  };
  M.myRating = () => {
    const t = M.myTeam(),
      L = M.s.league;
    let g = 0;
    for (const it of D.SHOP) g += (L.gear[it.id] || 0) * it.amt * it.k.length;
    return round(sr(t) + g / 7 + (t.mod.all || 0) * 0.8);
  };
  M.table = function (tb) {
    return Object.entries(tb)
      .map(([id, r]) => ({ id, ...r, pts: r.w * 2 + r.o, gp: r.w + r.l + r.o }))
      .sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || (a.id < b.id ? -1 : 1));
  };
  function post(tb, a, b, sa, sb, ot) {
    tb[a].gf += sa;
    tb[a].ga += sb;
    tb[b].gf += sb;
    tb[b].ga += sa;
    const [w, l] = sa > sb ? [a, b] : [b, a];
    tb[w].w++;
    ot ? tb[l].o++ : tb[l].l++;
  }
  M.nextGame = function () {
    const L = M.s.league;
    if (!L || L.over) return null;
    if (L.po) {
      const g = L.po.find((m) => m.sa == null && (m.a === L.team || m.b === L.team));
      return g
        ? {
            foe: g.a === L.team ? g.b : g.a,
            home: g.a === L.team,
            label: g.k === 'f' ? 'Championship final' : 'Playoff semi-final',
            po: g,
          }
        : null;
    }
    const g = L.fix[L.week].find((m) => m.includes(L.team));
    return {
      foe: g[0] === L.team ? g[1] : g[0],
      home: g[0] === L.team,
      label: 'Round ' + (L.week + 1) + ' of ' + L.fix.length,
    };
  };
  M.leagueDiff = () => D.DIVS[M.s.league.div].diff;
  const sim = (a, b, ra, rb) => {
    const r = root.SIM.quick(ra, rb, random);
    return r;
  };
  const lr = (id) => (id === M.s.league.team ? M.myRating() : M.foeTeam(id).shown);
  M.finishLeague = function (R) {
    // R: {us, them, ot, stats}; returns notes for the post-game screen
    const L = M.s.league,
      g = M.nextGame(),
      notes = [],
      win = R.us > R.them;
    const pay = (win ? 60 : 25) + R.us * 5;
    L.money += pay;
    notes.push(`Gate and tinnies: $${pay}`);
    L.morale = max(5, min(100, L.morale + (win ? 7 : -5)));
    const T = M.myTeam();
    for (const st of Object.values(R.stats)) {
      if (st.team !== 0) continue;
      const c = (L.stats[st.id] = L.stats[st.id] || { g: 0, a: 0, gp: 0, k: 0, sv: 0, ga: 0 });
      if (st.pos === 'G' || st.gp) c.gp++;
      ['g', 'a', 'k', 'sv', 'ga'].forEach((k) => (c[k] += st[k]));
      const p = T.players.find((q) => q.id === st.id);
      if (!p) continue;
      const xp = p.pos === 'G' ? st.sv * 4 + (win ? 25 : 8) : st.g * 22 + st.a * 15 + st.k * 6 + (win ? 14 : 6);
      L.xp[p.id] = (L.xp[p.id] || 0) + xp;
      while (L.xp[p.id] >= 100) {
        L.xp[p.id] -= 100;
        const k = grow(p);
        const u = (L.up[p.id] = L.up[p.id] || {});
        u[k] = (u[k] || 0) + 2;
        notes.push(`${p.name} levelled up: ${SN[k]} +2`);
      }
    }
    if (g.po) {
      const m = g.po;
      const me = m.a === L.team;
      m.sa = me ? R.us : R.them;
      m.sb = me ? R.them : R.us;
      m.ot = R.ot;
      M.stepPlayoff();
    } else {
      post(L.table, L.team, g.foe, R.us, R.them, R.ot);
      const out = [];
      for (const [a, b] of L.fix[L.week]) {
        if (a === L.team || b === L.team) {
          out.push({ a: L.team, b: g.foe, sa: R.us, sb: R.them, ot: R.ot });
          continue;
        }
        const r = sim(a, b, lr(a), lr(b));
        post(L.table, a, b, r.a, r.b, r.ot);
        out.push({ a, b, sa: r.a, sb: r.b, ot: r.ot });
      }
      L.res = out;
      L.week++;
      if (L.week >= L.fix.length) {
        const t = M.table(L.table)
          .slice(0, 4)
          .map((r) => r.id);
        L.po = [
          { k: 's', a: t[0], b: t[3] },
          { k: 's', a: t[1], b: t[2] },
        ];
        if (!t.includes(L.team)) M.stepPlayoff();
      }
    }
    L.mods = { out: [], slumps: {}, foe: 0 };
    L.event = null;
    if (M.nextGame() && random() < 0.7) {
      const e = floor(random() * D.EVENTS.length),
        sk = T.players.filter((p) => p.pos !== 'G');
      L.event = { e: e === L.lastE ? (e + 1) % D.EVENTS.length : e, p: pick(sk).id };
      L.lastE = L.event.e;
    }
    M.save();
    return notes;
  };
  const SN = (M.SN = {
    spd: 'wheels',
    sht: 'shot',
    hnd: 'hands',
    pas: 'passing',
    def: 'defence',
    phy: 'grit',
    ref: 'reflexes',
    shf: 'shuffle',
    glv: 'glove',
  });
  function grow(p) {
    if (p.pos === 'G') return pick(['ref', 'shf', 'glv']);
    const o = D.TYPES[p.type].o,
      ks = ['spd', 'sht', 'hnd', 'pas', 'def', 'phy'],
      w = ks.map((k, i) => max(1, 6 + o[i]) * (p[k] > 95 ? 0 : 1));
    let r = random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < 6; i++) {
      r -= w[i];
      if (r <= 0) return ks[i];
    }
    return 'spd';
  }
  M.stepPlayoff = function () {
    const L = M.s.league;
    const run = (m) => {
        if (m.sa == null && m.a !== L.team && m.b !== L.team) {
          const r = sim(m.a, m.b, lr(m.a), lr(m.b));
          m.sa = r.a;
          m.sb = r.b;
          m.ot = r.ot;
        }
      },
      wn = (m) => (m.sa > m.sb ? m.a : m.b);
    L.po.forEach(run);
    if (L.po.length === 2 && L.po.every((m) => m.sa != null)) {
      L.po.push({ k: 'f', a: wn(L.po[0]), b: wn(L.po[1]) });
      run(L.po[2]);
    }
    if (L.po.length === 3 && L.po[2].sa != null) {
      const c = wn(L.po[2]),
        pos = M.table(L.table).findIndex((r) => r.id === L.team) + 1;
      const won = c === L.team,
        fin = [L.po[2].a, L.po[2].b].includes(L.team);
      L.over = { champ: c, won, pos, up: (won || fin) && L.div < 3 };
      if (won) {
        L.champs++;
        L.money += 150;
        M.trophy(D.DIVS[L.div].name + ' premiership', L.team, 'keg');
      }
    }
  };
  M.nextSeason = function () {
    const L = M.s.league;
    if (L.over && L.over.up) L.div++;
    L.season++;
    L.morale = max(45, L.morale);
    M.newSeason();
  };
  M.applyEvent = function (side) {
    const L = M.s.league,
      ev = L.event,
      E = D.EVENTS[ev.e],
      f = E[side][1],
      T = M.myTeam(),
      P = T.players.find((p) => p.id === ev.p) || T.players[0],
      out = [];
    if (f.cash && L.money + f.cash < 0) return null;
    if (f.cash) {
      L.money += f.cash;
      out.push((f.cash > 0 ? '+$' : '-$') + Math.abs(f.cash));
    }
    if (f.morale) {
      L.morale = max(0, min(100, L.morale + f.morale));
      out.push('Morale ' + (f.morale > 0 ? 'up' : 'down'));
    }
    if (f.out) {
      L.mods.out.push(P.id);
      out.push(P.name + ' misses this game');
    }
    if (f.slump) {
      L.mods.slumps[P.id] = -f.slump;
      out.push(P.name + ' is off the boil this game');
    }
    if (f.slumpAll) {
      T.players.forEach((p) => (L.mods.slumps[p.id] = (L.mods.slumps[p.id] || 0) - f.slumpAll));
      out.push('Everyone is a bit slow this game');
    }
    if (f.foeSlump) {
      L.mods.foe = f.foeSlump;
      out.push('The other side is rattled');
    }
    if (f.train) {
      const k = grow(P),
        u = (L.up[P.id] = L.up[P.id] || {});
      u[k] = (u[k] || 0) + 2;
      out.push(`${P.name}: ${SN[k]} +2`);
    }
    L.event = null;
    M.save();
    return out.length ? out.join('. ') + '.' : 'Nothing happens. Classic.';
  };
  M.buy = function (id) {
    const L = M.s.league,
      it = D.SHOP.find((s) => s.id === id),
      lv = L.gear[id] || 0,
      c = it.cost[lv];
    if (c == null || L.money < c) return false;
    L.money -= c;
    L.gear[id] = lv + 1;
    M.save();
    return true;
  };
  M.train = function (pid) {
    const L = M.s.league;
    if (L.money < 45) return null;
    const p = M.myTeam().players.find((q) => q.id === pid),
      k = grow(p);
    L.money -= 45;
    const u = (L.up[pid] = L.up[pid] || {});
    u[k] = (u[k] || 0) + 2;
    M.save();
    return `${p.name}: ${SN[k]} +2`;
  };
  M.shout = function () {
    const L = M.s.league;
    if (L.money < 30 || L.morale >= 100) return false;
    L.money -= 30;
    L.morale = min(100, L.morale + 15);
    M.save();
    return true;
  };
  M.sign = function (i) {
    const L = M.s.league,
      p = M.ringer(i),
      c = M.ringerCost(p);
    if (L.money < c || L.ringers.length >= 2 || L.ringers.includes(i)) return false;
    L.money -= c;
    L.ringers.push(i);
    if (L.lines) L.lines.push(L.lines.length);
    M.save();
    return true;
  };
  M.release = function (i) {
    const L = M.s.league,
      k = L.ringers.indexOf(i);
    if (k < 0) return;
    L.ringers.splice(k, 1);
    L.lines = null;
    M.save();
  };

  /* ---------- cups ---------- */
  M.trophy = (name, team, kind) => {
    M.s.trophies.push({ name, team, kind, at: Date.now() });
  };
  M.newCup = function (id, team) {
    const C = D.CUPS[id];
    let f = D.TEAMS.filter((t) => t.set === C.set).map((t) => t.id);
    if (!f.includes(team)) {
      if (f.length >= 8) {
        const lo = f.slice().sort((a, b) => sr(D.byId[a]) - sr(D.byId[b]));
        f = f.filter((x) => x !== lo[0]);
      }
      f.push(team);
    }
    f = f.slice(0, 8).sort(() => random() - 0.5);
    const c = { id, team, teams: f, fmt: C.fmt, round: 0, rds: [], out: false, champ: null };
    if (C.fmt === 'ko') c.rds = [[0, 1, 2, 3].map((i) => ({ a: f[i * 2], b: f[i * 2 + 1] }))];
    else {
      c.groups = [f.slice(0, 4), f.slice(4)];
      c.tables = c.groups.map((g) => Object.fromEntries(g.map((i) => [i, row()])));
      const rr = c.groups.map(rounds);
      c.rds = [0, 1, 2].map((r) => rr.flatMap((g, gi) => g[r].map((m) => ({ a: m[0], b: m[1], g: gi }))));
    }
    M.s.cup = c;
    M.save();
    return c;
  };
  M.cupAvg = (c) => round(c.teams.reduce((a, t) => a + sr(D.byId[t]), 0) / 8);
  M.cupBoost = (c) => max(0, M.cupAvg(c) - 1 - sr(M.team(c.team)));
  M.cupGame = function () {
    const c = M.s.cup;
    if (!c || c.champ) return null;
    return (c.rds[c.round] && c.rds[c.round].find((m) => m.sa == null && (m.a === c.team || m.b === c.team))) || null;
  };
  M.roundName = (c, r) => {
    if (c.fmt === 'ko') return ['Quarter-final', 'Semi-final', 'Final'][r];
    return r < 3 ? 'Pool game ' + (r + 1) : ['Semi-final', 'Final'][r - 3];
  };
  M.finishCup = function (sa, sb, ot) {
    const c = M.s.cup,
      m = M.cupGame(),
      me = m.a === c.team;
    m.sa = me ? sa : sb;
    m.sb = me ? sb : sa;
    m.ot = ot;
    advance(c);
    M.save();
  };
  function advance(c) {
    for (let guard = 0; guard < 8 && !c.champ; guard++) {
      const R = c.rds[c.round];
      for (const m of R) {
        if (m.sa == null) {
          if (m.a === c.team || m.b === c.team) return;
          const bo = (id) => sr(D.byId[id]),
            r = sim(m.a, m.b, bo(m.a), bo(m.b));
          m.sa = r.a;
          m.sb = r.b;
          m.ot = r.ot;
        }
        if (m.g != null && !m.done) {
          m.done = 1;
          post(c.tables[m.g], m.a, m.b, m.sa, m.sb, m.ot);
        }
      }
      const wn = (m) => (m.sa > m.sb ? m.a : m.b);
      const lastPool = c.fmt === 'groups' && c.round === 2;
      if (c.fmt === 'groups' && c.round < 2) {
        c.round++;
        continue;
      }
      if (lastPool) {
        const [A, B] = c.tables.map(M.table);
        c.rds.push([
          { a: A[0].id, b: B[1].id },
          { a: B[0].id, b: A[1].id },
        ]);
        if (!c.rds[3].some((m) => [m.a, m.b].includes(c.team))) c.out = true;
        c.round++;
        continue;
      }
      if (R.length === 1) {
        c.champ = wn(R[0]);
        if (c.champ === c.team) {
          const C = D.CUPS[c.id];
          M.trophy(C.trophy, c.team, c.id);
          if (C.unlock && !M.s.unlocked.includes(C.unlock)) {
            M.s.unlocked.push(C.unlock);
            c.unlock = C.unlock;
          }
          if (M.s.league) M.s.league.money += 0;
        }
        return;
      }
      const nx = [];
      for (let i = 0; i < R.length; i += 2) nx.push({ a: wn(R[i]), b: wn(R[i + 1]) });
      if (!nx.some((m) => [m.a, m.b].includes(c.team))) c.out = true;
      c.rds.push(nx);
      c.round++;
    }
  }
  M.advanceCup = () => {
    advance(M.s.cup);
    M.save();
  };
  M.fresh = fresh;
})(typeof window !== 'undefined' ? window : globalThis);
