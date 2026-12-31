// Menus, screens and the main loop.
(function (root) {
  'use strict';
  const D = root.DATA,
    M = root.META,
    A = root.ART,
    $ = (id) => document.getElementById(id),
    { min, max, round } = Math;
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let stage,
    scene = null,
    screen = 'load',
    prm = {},
    result = null, // the last full-time screen, kept so a reload can show it again
    attractN = 0,
    ctx = null;
  const panel = () => $('panel'),
    body = document.body,
    touch = matchMedia('(pointer:coarse)').matches;
  const img = (t, s) => `<img src="${A.logoURL(t)}" alt="${s ? '' : esc(t.name)}">`,
    bar = (v) => `<i><u style="width:${Math.max(4, ((v - 35) / 64) * 100)}%"></u></i>`,
    face = (p, t) => `<img src="${A.portrait(p, t)}" alt="">`;
  const hd = (t, sub, back = true) =>
    `<div class="hd">${back ? '<button class="back" data-act="back" aria-label="Back"></button>' : ''}<h2>${t}${sub ? `<small>${sub}</small>` : ''}</h2></div>`;
  const last = (p) => p.name.split(' ').slice(1).join(' ') || p.name;
  const team = (id) => M.team(id);

  /* ---------- scenes behind the menus ---------- */
  function setScene(s) {
    if (scene && scene.destroy) scene.destroy();
    $('room').hidden = true;
    scene = s;
  }
  function attract() {
    if (scene && scene.o && scene.o.attract) return;
    const L = [
        ['did', 'sin', 'barn'],
        ['did', 'vdg', 'lot'],
        ['war', 'did', 'beach'],
        ['did', 'aus', 'arena'],
      ],
      p = L[attractN++ % L.length],
      ab = D.kits(team(p[0]), team(p[1]));
    setScene(
      new MATCH.Match({
        stage,
        teams: ab,
        venue: p[2],
        home: team(p[0]),
        opts: { humans: [], seed: Date.now() % 1e6, len: 60, diff: 2, ot: false },
        attract: true,
        settings: {},
        onEnd: () => {
          scene.dead = true;
          attractAgain();
        },
      }),
    );
  }
  function attractAgain() {
    scene.o.attract = null;
    attract();
  }
  function show(t, sel) {
    if (!(scene instanceof MATCH.Show)) setScene(new MATCH.Show(stage, 'barn'));
    if (sel === undefined) sel = null;
    const k = t.id + (sel ? sel.id + sel.num + sel.name + sel.skin + sel.hair + sel.face + sel.type : '');
    if (scene.key !== k) {
      stage.clear();
      scene.key = k;
      scene.team(t, sel);
    }
  }

  /* ---------- router ----------
     Every screen has an address, #/name?its=settings, and every dialog has one too, #/screen/dialog.
     NAV.want is the back stack, oldest first. Changing it is all it takes: nav.js brings the browser's history into line. */
  const enc = (s, p = {}) => {
      const q = Object.keys(p)
        .sort()
        .filter((k) => (typeof p[k] === 'string' && p[k]) || p[k] === true)
        .map((k) => k + '=' + encodeURIComponent(p[k] === true ? '1' : p[k]));
      return '#/' + (s === 'title' ? '' : s) + (q.length ? '?' + q.join('&') : '');
    },
    dec = (r) => {
      const [n, q] = r.replace(/^#?\/?/, '').split('?'),
        s = n || 'title';
      return [s, s === 'post' ? result || {} : Object.fromEntries(new URLSearchParams(q || ''))];
    },
    RINK = '#/play',
    top = (a) => a[a.length - 1],
    isModal = (r) => /^#\/\w+\/\w/.test(r),
    bare = (a) => a.filter((r) => !isModal(r)),
    up = (r) => {
      const [s, p] = dec(r),
        to = {
          quick: 'title',
          pick: 'quick',
          teams: 'title',
          roster: 'teams',
          player: p.lg ? 'hub' : 'roster',
          edit: 'player',
          pregame: 'hub',
          cupstart: 'cups',
          cup: 'cups',
          post: (result || {}).next,
          room: 'post',
        }[s];
      if (s === 'title') return [r];
      const a = { roster: { id: p.tid }, player: { id: p.id, tid: p.lg ? '' : p.tid, lg: p.lg } }[to];
      return [...up(enc(to || 'title', a)), r];
    };
  // Can this address be shown right now? Old ones can point at a season that was erased or a player who was released.
  function ok(r) {
    if (isModal(r)) return false;
    const [s, p] = dec(r),
      L = M.s.league,
      t = (id) => D.byId[id] && M.open(D.byId[id]) && team(id),
      has = (t) => t && t.players.some((x) => x.id === p.id);
    if (!Object.hasOwn(SCR, s)) return false;
    if (s === 'post' || s === 'room') return !!result;
    if (s === 'hub') return !!L;
    if (s === 'pregame') return !!(L && !L.over && !L.event);
    if (s === 'cup') return !!M.s.cup;
    if (s === 'cupstart') return !!D.CUPS[p.id] && (!p.t || !!t(p.t));
    if (s === 'pick') return p.k === 'a' || p.k === 'b';
    if (s === 'lstart') return !p.id || !!t(p.id);
    if (s === 'roster') return !!t(p.id);
    if (s === 'player') return !!has(p.lg ? L && M.myTeam() : t(p.tid));
    if (s === 'edit') return !!has(t(p.tid)) && (!p.lg || !!L);
    return true;
  }
  // o.same: the same screen with something changed on it, so no new step back. o.under: the whole back stack beneath it.
  function go(s, p = {}, o = {}) {
    if (s === 'post') keepResult(p);
    const r = enc(s, p);
    let w = bare(NAV.want);
    if (o.under) w = o.under.slice();
    else if (s === 'title') w = [];
    else if (o.same || top(w) === RINK || top(w) === r) w = w.slice(0, -1);
    NAV.set([...w, r]);
    enter(s, p, o.same);
  }
  function enter(s, p, same) {
    hideModal();
    screen = s;
    prm = p;
    draw();
    const b = panel().querySelector('.bd');
    if (b && !same) b.scrollTop = 0;
    if (INPUT.lastKind !== 'touch' && !same) {
      const f = panel().querySelector('[data-first]') || panel().querySelector('.btn.red,.btn');
      if (f) f.focus({ preventScroll: true });
    }
  }
  function draw() {
    const S = SCR[screen],
      b = panel().querySelector('.bd'),
      y = b ? b.scrollTop : 0;
    body.dataset.view = S.view || 'menu';
    INPUT.active = false;
    panel().innerHTML = S.html(prm);
    const n = panel().querySelector('.bd');
    if (n) n.scrollTop = y;
    stage.resize();
    if (S.scene) S.scene(prm);
    AUDIO.music(true);
  }
  // The latest screen on the stack that can still be shown.
  function land(w) {
    w = bare(w).filter((r) => r !== RINK && ok(r));
    if (!w.length || top(w) === '#/') w = ['#/'];
    NAV.set(w);
    enter(...dec(top(w)));
  }
  const playing = () => body.dataset.view === 'play';
  // One step back, for the on-screen buttons, Esc and gamepad B: close the dialog, pause the match, or leave the screen.
  function back() {
    if (isModal(top(NAV.want))) popModal();
    else if (playing()) pause();
    else land(NAV.want.slice(0, -1));
  }
  // The phone's or browser's own back and forward buttons. now = the stack they landed on.
  function moved(now, isBack) {
    const w = NAV.want,
      t = top(now);
    if (isBack && (playing() || isModal(top(w)))) return back();
    if (isBack) return land(now);
    // Forward, or an address typed by hand. A dialog opens again if it still can; anything else out of date is undone.
    const act = { '#/play/pause': pause, '#/hub/event': ACT.event, '#/options/erase': ACT.wipe }[t];
    if (act && !isModal(top(w)) && playing() === (act === pause)) {
      if (dec(top(w))[0] === t.split('/')[1] && !(act === ACT.event && !M.s.league.event)) act();
    } else if (!playing() && !isModal(top(w)) && ok(t)) land(now);
  }
  function keepResult(p) {
    result = p;
    try {
      sessionStorage.setItem('did-post', JSON.stringify(p));
    } catch (e) {}
  }
  function startScreen() {
    try {
      result = JSON.parse(sessionStorage.getItem('did-post'));
    } catch (e) {}
    const w = NAV.start(moved),
      lost = w.includes(RINK);
    land(w.length > 1 ? w : ok(w[0]) ? up(w[0]) : ['#/']);
    if (lost) toast('That game was cut off by the reload');
  }

  /* ---------- dialogs ---------- */
  function modal(name, h) {
    const m = $('modal'),
      r = '#/' + (playing() ? 'play' : screen) + '/' + name;
    m.innerHTML = `<div role="dialog" aria-modal="true">${h}</div>`;
    m.hidden = false;
    if (top(NAV.want) !== r) NAV.set([...NAV.want, r]);
    if (INPUT.lastKind !== 'touch') {
      const f = m.querySelector('.btn');
      if (f) f.focus();
    }
  }
  const mhd = (t) =>
    `<div class="mhd"><button class="back" data-act="back" aria-label="Back"></button><h2>${t}</h2></div>`;
  function hideModal() {
    $('modal').hidden = true;
    $('modal').innerHTML = '';
  }
  function closeModal() {
    hideModal();
    if (isModal(top(NAV.want))) NAV.set(bare(NAV.want));
  }
  function popModal() {
    const n = top(NAV.want).split('/')[2];
    if (n === 'help') {
      NAV.set(NAV.want.slice(0, -1));
      pauseMenu();
    } else if (n === 'game') leaveGame();
    else if (n === 'pause') resume();
    else if (n === 'break') intermission.next();
    else closeModal();
  }

  /* ---------- shared bits ---------- */
  const teamGrid = (sel, list, act) =>
    `<div class="tms">${list.map((t) => (M.open(t) ? `<button data-act="${act}" data-id="${t.id}" aria-pressed="${t.id === sel}">${img(t, 1)}<span>${esc(t.name)}</span></button>` : `<button class="lock" disabled><img src="${A.logoURL({ ...t, logo: 'lock', col: ['#888', '#bbb', '#999', '#444'] })}" alt=""><span>Win a cup to unlock</span></button>`)).join('')}</div>`;
  const bars = (t) => {
    const b = D.teamBars(t);
    return `<div class="bars">${Object.entries(b)
      .map(([k, v]) => `<div><span>${k}</span>${bar(v)}<span class="num">${v}</span></div>`)
      .join('')}</div>`;
  };
  const bars2 = (a, b) => {
    const p = D.teamBars(a),
      q = D.teamBars(b);
    return `<div class="bars cmp">${Object.keys(p)
      .map(
        (k) =>
          `<div><span class="num">${p[k]}</span>${bar(p[k])}<span>${k}</span>${bar(q[k])}<span class="num">${q[k]}</span></div>`,
      )
      .join('')}</div>`;
  };
  const seg = (k, v, opts) =>
    `<div class="seg" role="group">${opts.map((o) => `<button data-act="set" data-k="${k}" data-v="${o[0]}" aria-pressed="${String(v) === String(o[0])}">${o[1]}</button>`).join('')}</div>`;
  const plRow = (p, t, o = {}) =>
    `<button class="pl${o.pick ? ' pick' : ''}" data-act="${o.act || 'player'}" data-id="${p.id}">${face(p, t)}<span class="n">${p.num}</span><span><b>${esc(p.name)}</b><small>${esc(o.note || p.role + ', ' + D.MOVES[p.pow].name)}</small></span><span class="o">${D.ovr(p)}</span></button>`;
  const lineList = (t, pickId, act) => {
    const s = t.allLines || t.lines,
      L = M.s.league;
    let h = '';
    s.forEach((i, n) => {
      const p = t.players[i];
      if (n % 3 === 0)
        h += `<div class="lnh">${['First line', 'Second line', 'Third line', 'Fourth line'][n / 3]}</div>`;
      const out = t.mod && L && L.mods.out.includes(p.id),
        sl = t.mod && L && L.mods.slumps[p.id];
      h += plRow(p, t, {
        act,
        pick: pickId === p.id,
        note: out ? 'Out this game' : sl ? p.role + ', off the boil' : undefined,
      });
    });
    return h + `<div class="lnh">In goal</div>` + plRow(t.players[t.goalie], t, { act });
  };
  const tbl = (tb, me, cut) =>
    `<table><tr><th>Team</th><th>GP</th><th>W</th><th>L</th><th>OTL</th><th>+/-</th><th>Pts</th></tr>${M.table(tb)
      .map(
        (r, i) =>
          `<tr class="${r.id === me ? 'me' : ''}${cut && i === cut ? ' cut' : ''}"><td><span class="t">${img(D.byId[r.id], 1)}${esc(D.byId[r.id].name)}</span></td><td>${r.gp}</td><td>${r.w}</td><td>${r.l}</td><td>${r.o}</td><td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td>${r.pts}</td></tr>`,
      )
      .join('')}</table>`;
  const mt = (m, me) => {
    const f = (id, s, w) =>
      id
        ? `<span class="${s != null && !w ? 'lo' : ''}">${img(D.byId[id], 1)}${esc(D.byId[id].name)}</span><span class="num ${s != null && !w ? 'lo' : ''}">${s != null ? s + (w && m.ot ? ' OT' : '') : ''}</span>`
        : '<span class="lo">To be decided</span><span></span>';
    return `<div class="mt${m.a === me || m.b === me ? ' me' : ''}">${f(m.a, m.sa, m.sa > m.sb)}${f(m.b, m.sb, m.sb > m.sa)}</div>`;
  };
  const SK = { spd: 'Wheels', sht: 'Shot', hnd: 'Hands', pas: 'Passing', def: 'Defence', phy: 'Grit' },
    GK = { ref: 'Reflexes', shf: 'Shuffle', glv: 'Glove' };

  /* ---------- screens ---------- */
  const SCR = {
    title: {
      view: 'title',
      scene: attract,
      html: () => {
        const L = M.s.league,
          c = M.s.cup,
          g = L && !L.over && M.nextGame();
        return `<div class="ttl"><img src="${CREST.big}" alt=""><div><h1>Dry Ice Devils</h1><p>Inline hockey. Three on three, plus goalies.</p></div></div><div class="bd"><div class="menu">
      <button class="btn red" data-act="go" data-id="${L ? 'hub' : 'lstart'}" data-first>Beer league<small>${L ? (g ? `${D.DIVS[L.div].name}, next: ${esc(D.byId[g.foe].name)}` : 'Season wrapped up') : 'Season, squad, shop, finals'}</small></button>
      <button class="btn" data-act="go" data-id="cups">Tournaments<small>${c && !c.champ && !c.out ? esc(D.CUPS[c.id].name) + ' in progress' : 'Four cups'}</small></button>
      <button class="btn" data-act="go" data-id="quick">Quick game<small>Any team, any rink</small></button>
      <button class="btn" data-act="learn">Learn to play<small>${M.s.learned ? 'Eleven drills, done' : 'Eleven quick drills'}</small></button>
      <div class="two"><button class="btn sm out" data-act="go" data-id="teams">Teams and players</button><button class="btn sm out" data-act="go" data-id="trophies">Trophy shelf</button><button class="btn sm out" data-act="go" data-id="controls">Controls</button><button class="btn sm out" data-act="go" data-id="options">Options</button></div><claude-share hidden><button class="btn sm out">Share the game with the team</button></claude-share><p class="ver">Version ${D.VERSION}</p></div></div>`;
      },
    },

    quick: {
      html: () => {
        const q = M.s.last,
          a = team(q.a),
          b = team(q.b),
          S = M.s.set;
        return (
          hd('Quick game') +
          `<div class="bd"><div class="vs"><button data-act="pickteam" data-id="a">${img(a, 1)}<span>${esc(a.name)}</span><small>You, rated ${D.teamOvr(a)}</small></button><em>v</em><button data-act="pickteam" data-id="b">${img(b, 1)}<span>${esc(b.name)}</span><small>${q.two ? 'Player 2, rated' : 'Rated'} ${D.teamOvr(b)}</small></button></div><div style="height:12px"></div>${bars2(a, b)}<div style="height:16px"></div>
      <div class="opt"><span>Rink</span>${seg(
        'venue',
        q.v,
        Object.entries(D.VENUES).map(([k, v]) => [
          k,
          v.name.replace('The Old Roller Rink', 'Roller rink').replace('Boardwalk Court', 'Boardwalk'),
        ]),
      )}</div><div class="opt"><span>Opposition</span>${seg('diff', S.diff, [
        [0, 'Easy'],
        [1, 'Fair'],
        [2, 'Tough'],
        [3, 'Brutal'],
      ])}</div><div class="opt"><span>Each period</span>${seg('len', S.len, [
        [60, '1 min'],
        [120, '2 min'],
        [180, '3 min'],
        [300, '5 min'],
      ])}</div>${
        touch && !(navigator.getGamepads && [...navigator.getGamepads()].some(Boolean))
          ? ''
          : `<div class="opt"><span>Players</span>${seg('two', q.two ? 1 : 0, [
              [0, 'One'],
              [1, 'Two, same screen'],
            ])}${q.two ? '<p class="sub">Player 1: WASD, F pass, G shoot, H deke, T or left Shift burst. Player 2: arrows, comma pass, full stop shoot, slash deke, Enter or right Shift burst. Gamepads work too.</p>' : ''}</div>`
      }</div><div class="ft"><button class="btn out" data-act="lineup" data-id="${a.id}">Lines</button><button class="btn red" data-act="playquick" data-first>Play</button></div>`
        );
      },
      scene: () => show(team(M.s.last.a)),
    },
    pick: {
      html: (p) =>
        hd(p.k === 'a' ? 'Your team' : 'Opposition') +
        `<div class="bd">${[
          ['tas', 'Tassie'],
          ['beer', 'Beer league'],
          ['tour', 'Street tour'],
          ['world', 'World'],
          ['secret', 'Unlocks'],
        ]
          .map(
            ([s, n]) =>
              `<h3>${n}</h3>${teamGrid(
                M.s.last[p.k],
                D.TEAMS.filter((t) => t.set === s),
                'choose',
              )}`,
          )
          .join('')}</div>`,
      scene: (p) => show(team(M.s.last[p.k])),
    },

    teams: {
      html: (p) =>
        hd('Teams and players', 'Tap a team to see who is on it') +
        `<div class="bd">${[
          ['tas', 'Tassie'],
          ['beer', 'Beer league'],
          ['tour', 'Street tour'],
          ['world', 'World'],
          ['secret', 'Unlocks'],
        ]
          .map(
            ([s, n]) =>
              `<h3>${n}</h3>${teamGrid(
                null,
                D.TEAMS.filter((t) => t.set === s),
                'roster',
              )}`,
          )
          .join('')}</div>`,
      scene: () => show(team('did')),
    },
    roster: {
      html: (p) => {
        const t = team(p.id);
        return (
          hd(esc(t.name), esc(t.tag)) +
          `<div class="bd">${bars(t)}<p class="sub" style="margin-top:12px">First three start. The rest come on as legs run out, top lines first.${p.swap ? ' Now tap who they swap with.' : ''}</p>${lineList(t, p.swap, 'rosterp')}</div><div class="ft"><button class="btn out" data-act="swapmode">${p.sm ? 'Done' : 'Change lines'}</button><button class="btn red" data-act="useteam" data-id="${t.id}">Play as them</button></div>`
        );
      },
      scene: (p) => show(team(p.id)),
    },
    player: {
      html: (p) => {
        const t = p.lg ? M.myTeam() : team(p.tid),
          q = t.players.find((x) => x.id === p.id),
          ks = q.pos === 'G' ? GK : SK,
          L = p.lg && M.s.league,
          st = L && L.stats[q.id];
        return (
          hd(esc(q.name), `${q.num}, ${esc(q.role.toLowerCase())}`) +
          `<div class="bd">${q.nick ? `<p><b>${esc(q.nick)}.</b> ${esc(q.bio)}</p>` : q.bio.length > 12 ? `<p>${esc(q.bio)}</p>` : ''}${D.GUESSED.includes(D.byId[t.id].players.find((x) => x.id === q.id)?.name) && !(M.s.edits[q.id] && M.s.edits[q.id].num != null) ? '<p class="sub">Number is a placeholder. Set the real one with Edit.</p>' : ''}<div class="pwm"><b>${D.MOVES[q.pow].name}</b><span>${D.MOVES[q.pow].what}</span><small>${D.MOVES[q.pow].where}</small></div><div class="bars">${Object.entries(
            ks,
          )
            .map(([k, n]) => `<div><span>${n}</span>${bar(q[k])}<span class="num">${q[k]}</span></div>`)
            .join(
              '',
            )}</div>${st ? `<h3>This season</h3><p class="num">${q.pos === 'G' ? `${st.sv} saves, ${st.ga} goals against` : `${st.g} goals, ${st.a} assists, ${st.k} picks`}. ${L.xp[q.id] || 0} of 100 to the next level.</p>` : ''}</div><div class="ft">${L ? `<button class="btn out" data-act="train" data-id="${q.id}" ${L.money < 45 ? 'disabled' : ''}>Extra training $45</button>` : ''}${q.id.startsWith('fa') ? `<button class="btn out" data-act="release" data-id="${q.id}">Release</button>` : `<button class="btn" data-act="edit" data-id="${q.id}">Edit</button>`}</div>`
        );
      },
      scene: (p) => {
        const t = p.lg ? M.myTeam() : team(p.tid);
        show(
          t,
          t.players.find((x) => x.id === p.id),
        );
      },
    },
    edit: {
      html: (p) => {
        const t = team(p.tid),
          q = t.players.find((x) => x.id === p.id);
        return (
          hd('Edit player') +
          `<div class="bd"><div class="opt"><label for="en">Name</label><input type="text" id="en" maxlength="24" value="${esc(q.name)}" autocomplete="off"></div><div class="two"><div class="opt"><label for="ej">Number</label><input type="number" id="ej" min="0" max="99" inputmode="numeric" value="${q.num}"></div><div class="opt"><label for="eh">Shoots</label><select id="eh"><option value="1" ${q.hand > 0 ? 'selected' : ''}>Right</option><option value="-1" ${q.hand < 0 ? 'selected' : ''}>Left</option></select></div></div>${
            q.pos === 'G'
              ? ''
              : `<div class="two"><div class="opt"><label for="et">Style</label><select id="et">${Object.entries(
                  D.TYPES,
                )
                  .map(([k, v]) => `<option value="${k}" ${q.type === k ? 'selected' : ''}>${v.name}</option>`)
                  .join(
                    '',
                  )}</select></div><div class="opt"><label for="ew">Power move</label><select id="ew">${Object.entries(
                  D.MOVES,
                )
                  .filter(([, v]) => v.need !== 'goalie')
                  .map(([k, v]) => `<option value="${k}" ${q.pow === k ? 'selected' : ''}>${v.name}</option>`)
                  .join('')}</select></div></div>`
          }<div class="opt"><span>Look</span><div class="two"><button class="btn sm out" data-act="cyc" data-k="skin" data-n="5">Skin</button><button class="btn sm out" data-act="cyc" data-k="hair" data-n="6">Hair</button><button class="btn sm out" data-act="cyc" data-k="face" data-n="5">Face</button><button class="btn sm out" data-act="resetp">Undo all edits</button></div></div></div><div class="ft"><button class="btn red" data-act="saveedit">Save</button></div>`
        );
      },
      scene: (p) => {
        const t = team(p.tid);
        show(
          t,
          t.players.find((x) => x.id === p.id),
        );
      },
    },

    lstart: {
      html: (p) => {
        const t = team(p.id || 'did');
        return (
          hd('Beer league', 'Seven rounds, then finals. Win the grade and move up.') +
          `<div class="bd"><div class="next">${img(t, 1)}<div><h2>${esc(t.name)}</h2><p>${esc(t.tag)}</p></div></div><h3>Or take another side</h3>${teamGrid(
            t.id,
            D.TEAMS.filter((x) => x.set === 'tas' || x.set === 'beer'),
            'lpick',
          )}</div><div class="ft"><button class="btn red" data-act="lgo" data-id="${t.id}" data-first>Start season one</button></div>`
        );
      },
      scene: (p) => show(team(p.id || 'did')),
    },
    hub: {
      view: 'hub',
      html: (p) => {
        const L = M.s.league,
          tab = p.tab || 'next',
          T = M.myTeam(),
          dv = D.DIVS[L.div];
        const tabs = [
          ['next', 'Next game'],
          ['table', 'Table'],
          ['squad', 'Squad'],
          ['shop', 'Shop'],
          ['stats', 'Leaders'],
        ];
        let h = '';
        if (tab === 'next') h = hubNext(L, T, dv);
        if (tab === 'table')
          h =
            tbl(L.table, L.team, 4) +
            `<p class="sub" style="margin-top:8px">Top four play finals.</p>` +
            (L.po
              ? `<h3>Finals</h3><div class="brk">${L.po.map((m) => mt(m, L.team)).join('')}</div>`
              : L.res.length
                ? `<h3>Last round</h3><div class="brk">${L.res.map((m) => mt(m, L.team)).join('')}</div>`
                : '');
        if (tab === 'squad')
          h = `<p class="sub">${p.sm ? (p.swap ? 'Now tap who they swap with.' : 'Tap a player to move.') : 'Tired players skate off and change during play.'}</p>${lineList(T, p.swap, 'squadp')}`;
        if (tab === 'shop') h = shop(L);
        if (tab === 'stats') h = leaders(L, T);
        return (
          hd(`${dv.name}`, `Season ${L.season}. ${dv.sub}`) +
          `<div class="tabs">${tabs.map((t) => `<button data-act="tab" data-id="${t[0]}" aria-pressed="${t[0] === tab}">${t[1]}</button>`).join('')}</div><div class="bd">${h}</div>${tab === 'next' ? `<div class="ft">${L.over ? `<button class="btn red" data-act="nextseason" data-first>${L.over.up ? `Move up to ${D.DIVS[L.div + 1].name}` : 'Go again'}</button>` : L.event ? '<button class="btn red" data-act="event" data-first>Sort it out</button>' : '<button class="btn red" data-act="pregame" data-first>Get dressed</button>'}</div>` : tab === 'squad' ? `<div class="ft"><button class="btn out" data-act="hubswap">${p.sm ? 'Done' : 'Change lines'}</button></div>` : ''}`
        );
      },
      scene: () => show(M.myTeam()),
    },
    pregame: {
      view: 'hub',
      html: (p) => {
        const g = M.nextGame(),
          T = M.myTeam(),
          f = M.foeTeam(g.foe);
        return (
          hd('Before the game', `${g.label} against ${esc(f.name)}`) +
          `<div class="bd"><h3>Pick one thing to do in the change room</h3><div class="rit">${D.RITUALS.map((r) => `<button data-act="rit" data-id="${r.id}" aria-pressed="${p.r === r.id}">${r.name}<small>${r.desc}</small></button>`).join('')}</div><h3>How they line up</h3><p class="sub">${esc(f.tag)} Watch ${esc(best(f).name)}, ${best(f).role.toLowerCase()}.</p></div><div class="ft"><button class="btn red" data-act="playleague" ${p.r ? '' : 'disabled'}>Drop the puck</button></div>`
        );
      },
      scene: () => show(M.myTeam()),
    },

    cups: {
      html: () =>
        hd('Tournaments', 'Any team can enter any cup. Underdogs get a boost.') +
        `<div class="bd"><div class="menu">${Object.entries(D.CUPS)
          .map(([k, C]) => {
            const on = M.s.cup && M.s.cup.id === k && !M.s.cup.champ && !M.s.cup.out,
              n = M.s.trophies.filter((t) => t.name === C.trophy).length;
            return `<button class="btn${on ? ' red' : ''}" data-act="cup" data-id="${k}">${C.name}<small>${on ? 'In progress' : n ? `Won ${n} time${n > 1 ? 's' : ''}` : ['Easy', 'Fair', 'Tough', 'Brutal'][C.diff]}</small></button>`;
          })
          .join('')}</div></div>`,
      scene: attract,
    },
    cupstart: {
      html: (p) => {
        const C = D.CUPS[p.id],
          t = team(p.t || 'did');
        return (
          hd(C.name, C.blurb) +
          `<div class="bd"><div class="next">${img(t, 1)}<div><h2>${esc(t.name)}</h2><p>Playing for ${C.trophy}</p></div></div><h3>Enter another side</h3>${teamGrid(
            t.id,
            D.TEAMS.filter((x) => ['tas', C.set].includes(x.set) || M.s.unlocked.includes(x.id)),
            'cuppick',
          )}</div><div class="ft"><button class="btn red" data-act="cupgo" data-first>Enter</button></div>`
        );
      },
      scene: (p) => show(team(p.t || 'did')),
    },
    cup: {
      view: 'hub',
      html: () => {
        const c = M.s.cup,
          C = D.CUPS[c.id],
          g = M.cupGame(),
          foe = g && team(g.a === c.team ? g.b : g.a);
        let top;
        if (c.champ)
          top = `<div class="next">${img(D.byId[c.champ], 1)}<div><h2>${c.champ === c.team ? 'You won it!' : esc(D.byId[c.champ].name) + ' win'}</h2><p>${c.champ === c.team ? `${C.trophy} is on your shelf.${c.unlock ? ` ${esc(D.byId[c.unlock].name)} unlocked.` : ''}` : 'Next year, then.'}</p></div></div>`;
        else if (g)
          top = `<div class="next">${img(foe, 1)}<div><h2>${esc(foe.name)}</h2><p>${M.roundName(c, c.round)}. ${esc(foe.tag)}</p></div></div>${M.cupBoost(c) ? `<p class="sub" style="margin-top:8px">Your side gets a +${M.cupBoost(c)} boost to keep up with this field.</p>` : ''}`;
        else
          top = `<div class="next">${img(D.byId[c.team], 1)}<div><h2>Knocked out</h2><p>See who takes it.</p></div></div>`;
        const pools = c.tables ? c.tables.map((t, i) => `<h3>Pool ${'AB'[i]}</h3>${tbl(t, c.team, 2)}`).join('') : '';
        const rds = c.rds
          .map((r, i) =>
            c.fmt === 'groups' && i < 3
              ? ''
              : `<h3>${M.roundName(c, i)}${r.length > 1 ? 's' : ''}</h3><div class="brk">${r.map((m) => mt(m, c.team)).join('')}</div>`,
          )
          .reverse()
          .join('');
        return (
          hd(C.name) +
          `<div class="bd">${top}${rds}${pools}</div><div class="ft">${c.champ ? '<button class="btn red" data-act="cupagain" data-first>Back to cups</button>' : g ? `<button class="btn out" data-act="lineup" data-id="${c.team}">Lines</button><button class="btn red" data-act="playcup" data-first>Play</button>` : '<button class="btn red" data-act="cupfin" data-first>Finish the cup</button>'}</div>`
        );
      },
      scene: () => show(team(M.s.cup.team)),
    },

    post: {
      view: 'hub',
      html: (p) => {
        const r = p.r,
          w = r.s[0] > r.s[1];
        return `${hd(p.two ? `${esc(r.t[w ? 0 : 1].name)} win` : w ? 'Winners' : 'Next time', r.ot ? 'Decided in overtime' : 'Full time')}<div class="bd"><div class="final"><div>${img(r.t[0], 1)}<span>${esc(r.t[0].name)}</span></div><strong class="num">${r.s[0]}–${r.s[1]}</strong><div>${img(r.t[1], 1)}<span>${esc(r.t[1].name)}</span></div></div><div class="bars cmp">${[
          ['Shots', r.shots],
          ['Picks', r.picks],
          ['Penalties', r.pens],
          ['Puck time', r.poss],
        ]
          .map(([n, v]) => {
            const tot = max(1, v[0] + v[1]);
            return `<div><span class="num">${v[0]}</span><i><u style="width:${(v[0] / tot) * 100}%"></u></i><span>${n}</span><i><u style="width:${(v[1] / tot) * 100}%"></u></i><span class="num">${v[1]}</span></div>`;
          })
          .join(
            '',
          )}</div><div class="menu lkgo"><button class="btn" data-act="go" data-id="room">Locker room<small>Beers, banter, tape balls</small></button></div>${p.notes && p.notes.length ? `<h3>Around the club</h3><ul class="notes">${p.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}<h3>Three stars</h3><div class="stars">${r.stars.map((x) => `<div class="star">${face(x.p, r.t[x.team])}<span><b>${x.p.num} ${esc(x.p.name)}</b><small>${x.line}</small></span></div>`).join('')}</div><h3>Goals</h3>${r.goals.length ? `<table>${r.goals.map((g) => `<tr><td><span class="t">${img(r.t[g.team], 1)}${esc(g.who)}</span></td><td>${g.when}</td></tr>`).join('')}</table>` : '<p class="sub">None. Goalies everywhere rejoice.</p>'}</div><div class="ft">${p.again ? '<button class="btn out" data-act="playquick">Rematch</button>' : ''}<button class="btn red" data-act="postdone" data-first>Carry on</button></div>`;
      },
      scene: (p) => show(p.r.t[p.r.s[0] > p.r.s[1] ? 0 : 1]),
    },

    // Optional, after a game: see locker.js
    room: {
      view: 'room',
      html: () =>
        hd('Locker room', result.r.s[0] > result.r.s[1] ? 'After the win' : 'After the loss') +
        '<div class="lkbar" id="lkbar"></div>',
      scene: () => {
        const t = result.r.t[0];
        if (!result.who) {
          // everyone gets a turn before anyone gets a second; yours comes last
          const L = t.lines.map((i) => t.players[i]).concat([t.players[t.goalie]]),
            k = (p) => (p.id === 'did80' ? 1e12 : D.hash('beer' + p.id));
          L.sort((a, b) => k(a) - k(b));
          result.who = L[(M.s.shout || 0) % L.length].id;
          M.s.shout = (M.s.shout || 0) + 1;
          M.save();
          keepResult(result);
        }
        setScene(null);
        const b = $('room');
        stage.resize();
        setScene(
          new LOCKER.Locker({
            stage,
            res: result.r,
            who: result.who,
            box: b,
            bar: $('lkbar'),
            best: M.s.room,
            onBest: (k, v) => {
              M.s.room[k] = v;
              M.save();
            },
          }),
        );
        b.hidden = false;
      },
    },

    trophies: {
      html: () => {
        const T = M.s.trophies,
          r = M.s.rec;
        return (
          hd('Trophy shelf', `${r.w} wins, ${r.l} losses, ${r.gf} goals for, ${r.ga} against`) +
          `<div class="bd">${
            T.length
              ? T.slice()
                  .reverse()
                  .map(
                    (t) =>
                      `<div class="troph"><img src="${cupPic(t.kind)}" alt=""><div><b>${esc(t.name)}</b><div class="sub">${esc((D.byId[t.team] || {}).name || '')}, ${new Date(t.at).toLocaleDateString()}</div></div></div>`,
                  )
                  .join('')
              : '<p>Nothing yet. There is a dusty patch where a hubcap could go.</p>'
          }<h3>Still to win</h3>${
            Object.entries(D.CUPS)
              .filter(([k, C]) => !T.some((t) => t.name === C.trophy))
              .map(
                ([k, C]) =>
                  `<div class="troph" style="opacity:.6"><img src="${cupPic(k)}" alt=""><div><b>${C.trophy}</b><div class="sub">${C.name}${C.unlock ? '. Unlocks a team' : ''}</div></div></div>`,
              )
              .join('') || '<p class="sub">You have the lot.</p>'
          }</div>`
        );
      },
      scene: attract,
    },
    controls: {
      html: () =>
        hd('Controls') +
        `<div class="bd"><table class="keyt"><tr><th>With the puck</th><th>Touch</th><th>Keys</th><th>Pad</th></tr>${[
          ['Pass, hold for saucer', 'Pass', 'J', 'A'],
          ['Shoot, hold for power', 'Shoot', 'K', 'X'],
          ['Dump, from your half', 'Shoot', 'K', 'X'],
          ['Deke, plus a direction', 'Deke', 'L', 'Y'],
        ]
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join(
            '',
          )}</table><h3>Without it</h3><table class="keyt"><tr><th>On defence</th><th>Touch</th><th>Keys</th><th>Pad</th></tr>${[
          ['Switch player', 'Pass', 'J', 'A'],
          ['Pick (steal it)', 'Deke', 'L', 'Y'],
          ['Block, hold to stay down', 'Shoot', 'K', 'X'],
          ['One-timer, pass coming', 'Shoot', 'K', 'X'],
        ]
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join('')}</table><h3>Always</h3><table class="keyt">${[
          ['Skate', 'Stick', 'WASD'],
          ['Burst, hold to sprint', 'Burst', 'Space, RT'],
          ['Power move, on your purple patch', 'Same button', 'Space, RT'],
          ['Fire, when the bar is full', 'Same button', 'Space, RT'],
          ['Change your player', 'Skate to your bench', ''],
          ['Win the draw', 'Any, as the ring closes', 'Any'],
        ]
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join(
            '',
          )}</table><h3>Power moves</h3><p>Every player has one, and it only works from their own spot. Pick up the puck and the spot glows purple on the floor. Get there and the Burst button turns purple with the name of the move. Three each per game, shown as purple bars by the name, with a 20 second breather between them.</p><table class="keyt moves"><tr><th>Move</th><th>Where</th><th>Devils</th></tr>${Object.entries(
          D.MOVES,
        )
          .map(
            ([k, v]) =>
              `<tr><td>${v.name}</td><td>${v.where}</td><td>${team('did')
                .players.filter((p) => p.pow === k)
                .map((p) => esc(D.surname(p.name)))
                .join(', ')}</td></tr>`,
          )
          .join(
            '',
          )}</table><h3>Worth knowing</h3><p>Let go of a shot in the green for a cleaner strike. Goalies shuffle in steps, so move them sideways first: a pass across, then a one-timer, beats most of them.</p><p>Inline is non-contact, so there are no hits, Wrecking Ball aside. Defend with your stick: get between them and your net, then Pick. When they wind up, Block drops you to one knee across the lane. You cannot move down there, so go early or not at all, and a deke goes straight round you. Reaching in from behind trips people, and the ref does look up now and then. Switch goes to the closest player first, then the one nearer your net, then round everyone in turn.</p><p>Tired legs are slow legs. Teammates head to the bench on their own, best when you have the puck up the floor, because you are a skater short until they get there. When your own player is gassed, press Switch or skate to the glowing ring by your bench.</p></div>`,
      scene: attract,
    },
    options: {
      html: () => {
        const S = M.s.set;
        return (
          hd('Options') +
          `<div class="bd"><div class="opt"><span>Camera</span>${seg('cam', S.cam, [
            ['auto', 'Auto'],
            ['dolly', 'Side dolly'],
            ['iso', 'Angled'],
            ['end', 'From the end'],
          ])}</div><div class="opt"><span>Opposition</span>${seg('diff', S.diff, [
            [0, 'Easy'],
            [1, 'Fair'],
            [2, 'Tough'],
            [3, 'Brutal'],
          ])}<p class="sub">For quick games. League and cups set their own.</p></div><div class="opt"><span>Each period</span>${seg(
            'len',
            S.len,
            [
              [60, '1 min'],
              [120, '2 min'],
              [180, '3 min'],
              [300, '5 min'],
            ],
          )}</div><div class="opt"><span>Referee</span>${seg('refs', S.refs, [
            [0, 'On the phone'],
            [1, 'Awake'],
            [2, 'Strict'],
          ])}</div><div class="opt"><span>Goal replays</span>${seg('replays', S.replays ? 1 : 0, [
            [1, 'On'],
            [0, 'Off'],
          ])}</div>${
            root.TTS
              ? `<div class="opt"><span>Announcer reads out goals</span>${seg('say', S.say ? 1 : 0, [
                  [1, 'On'],
                  [0, 'Off'],
                ])}</div>`
              : ''
          }<div class="opt"><label for="vs">Sound</label><input type="range" id="vs" min="0" max="1" step=".05" value="${S.sfx}"></div><div class="opt"><label for="vm">Music</label><input type="range" id="vm" min="0" max="1" step=".05" value="${S.music}"></div><button class="btn sm out" data-act="wipe">Erase all progress</button></div>`
        );
      },
      scene: attract,
    },
  };
  const best = (t) => t.players.filter((p) => p.pos !== 'G').sort((a, b) => D.ovr(b) - D.ovr(a))[0];
  function hubNext(L, T, dv) {
    if (L.over)
      return `<div class="next">${img(D.byId[L.over.champ], 1)}<div><h2>${L.over.won ? 'Premiers!' : esc(D.byId[L.over.champ].name) + ' take it'}</h2><p>${L.over.won ? 'The keg is yours. So is the cleaning bill.' : `You finished ${['', 'first', 'second', 'third', 'fourth'][L.over.pos] || L.over.pos + 'th'} on the ladder.`} ${L.over.up ? 'You are going up a grade.' : ''}</p></div></div><div class="chips"><span>$${L.money}</span><span>${L.champs} premiership${L.champs === 1 ? '' : 's'}</span></div>`;
    const g = M.nextGame(),
      f = M.foeTeam(g.foe),
      P = L.event && T.players.find((p) => p.id === L.event.p);
    return `<div class="next">${img(f, 1)}<div><h2>${esc(f.name)}</h2><p>${g.label}. They rate ${f.shown}, you rate ${M.myRating()}.</p></div></div><div class="chips"><span>$${L.money}</span><span>${rec(L)}</span></div><div class="opt"><span>Morale</span><i class="meter"><u style="width:${L.morale}%"></u></i></div>${P ? `<h3>${esc(D.EVENTS[L.event.e].t.replace('{P}', P.name))}</h3><p class="sub">${esc(D.EVENTS[L.event.e].d)}</p>` : L.note ? `<h3>Noticeboard</h3><p>${esc(L.note)}</p>` : `<h3>Noticeboard</h3><p class="sub">${['Whoever took the pump, bring it back.', 'Fees are due. Fees are always due.', 'Lost: one shin pad. Smells like it.', 'Canteen is out of pies again.', 'Wheels off the carpet, please.', 'Tape is not a snack.', 'The good change room is locked.'][L.week % 7]}</p>`}`;
  }
  const rec = (L) => {
    const r = L.table[L.team];
    return `${r.w} won, ${r.l} lost, ${r.o} lost in OT`;
  };
  function shop(L) {
    return `<div class="chips"><span>$${L.money} in the tin</span></div>${D.SHOP.map((s) => {
      const lv = L.gear[s.id] || 0,
        c = s.cost[lv];
      return `<div class="shop"><div><b>${s.name}</b><p>${s.desc} Level ${lv} of 3.</p></div>${c ? `<button class="btn sm" data-act="buy" data-id="${s.id}" ${L.money < c ? 'disabled' : ''}>$${c}</button>` : '<span class="sub">Maxed</span>'}</div>`;
    }).join(
      '',
    )}<div class="shop"><div><b>Shout the team</b><p>Lifts morale, and morale lifts everyone.</p></div><button class="btn sm" data-act="shout" ${L.money < 30 || L.morale >= 100 ? 'disabled' : ''}>$30</button></div><h3>Ringers at the bar</h3><p class="sub">Two at most. They join your squad.</p>${[
      0, 1, 2, 3,
    ]
      .map((k) => (L.season * 3 + L.div * 5 + k * 4) % 14)
      .filter((v, i, a) => a.indexOf(v) === i)
      .map((i) => {
        const p = M.ringer(i),
          c = M.ringerCost(p),
          h = L.ringers.includes(i);
        return `<div class="shop"><div><b>${esc(p.name)}</b><p>${p.role}, rated ${D.ovr(p)}. ${esc(p.bio)}</p></div>${h ? '<span class="sub">Signed</span>' : `<button class="btn sm" data-act="sign" data-id="${i}" ${L.money < c || L.ringers.length >= 2 ? 'disabled' : ''}>$${c}</button>`}</div>`;
      })
      .join('')}`;
  }
  function leaders(L, T) {
    const r = T.players
        .filter((p) => p.pos !== 'G')
        .map((p) => ({ p, s: L.stats[p.id] || { g: 0, a: 0, gp: 0, k: 0, h: 0 } }))
        .sort((a, b) => b.s.g + b.s.a - (a.s.g + a.s.a) || b.s.g - a.s.g),
      G = T.players[T.goalie],
      gs = L.stats[G.id];
    return `<table><tr><th>Skater</th><th>G</th><th>A</th><th>Pts</th><th>Picks</th></tr>${r.map((x) => `<tr><td>${x.p.num} ${esc(x.p.name)}</td><td>${x.s.g}</td><td>${x.s.a}</td><td>${x.s.g + x.s.a}</td><td>${x.s.k}</td></tr>`).join('')}</table><h3>In goal</h3><p>${G.num} ${esc(G.name)}. ${gs ? `${gs.sv} saves from ${gs.sv + gs.ga} shots, ${((gs.sv / max(1, gs.sv + gs.ga)) * 100).toFixed(1)}%.` : 'Yet to face a shot.'}</p>`;
  }
  const cpc = {};
  function cupPic(k) {
    if (cpc[k]) return cpc[k];
    const c = A.cv(32, 32),
      g = c.getContext('2d'),
      R = (x, y, w, h, f) => {
        g.fillStyle = f;
        g.fillRect(x, y, w, h);
      },
      O = (x, y, r, f) => {
        g.fillStyle = f;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      };
    R(10, 26, 12, 4, '#3b2415');
    R(8, 29, 16, 3, '#3b2415');
    if (k === 'lot') {
      O(16, 14, 12, '#5f6167');
      O(16, 14, 10, '#c9d2d6');
      for (let i = 0; i < 6; i++) O(16 + Math.cos(i * 1.047) * 6.5, 14 + Math.sin(i * 1.047) * 6.5, 1.8, '#5f6167');
      O(16, 14, 2.5, '#e02424');
    } else if (k === 'beach') {
      g.save();
      g.translate(16, 14);
      g.rotate(0.3);
      g.fillStyle = '#e0a81c';
      g.beginPath();
      g.ellipse(0, 0, 6.5, 12, 0, 0, 7);
      g.fill();
      R(-5, -5, 2.5, 5, '#ff5fa2');
      R(2.5, -5, 2.5, 5, '#ff5fa2');
      R(-3, -7, 6, 2.5, '#ff5fa2');
      g.restore();
    } else if (k === 'keg') {
      R(8, 3, 16, 23, '#8b8d92');
      R(10, 3, 4, 23, '#c9d2d6');
      R(7, 8, 18, 2, '#5f6167');
      R(7, 19, 18, 2, '#5f6167');
      O(16, 14, 3, '#f5c21b');
    } else if (k === 'tas') {
      O(16, 14, 12, '#c98a12');
      O(16, 14, 10, '#f5c94a');
      g.fillStyle = '#1c7a43';
      g.beginPath();
      [
        [9, 9],
        [23, 9],
        [21, 16],
        [16, 22],
        [11, 16],
      ].forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
      g.fill();
    } else {
      O(16, 13, 12, '#8d6a10');
      O(16, 13, 10.5, '#f5c94a');
      O(16, 13, 5.5, '#8d6a10');
      O(16, 13, 4, '#fff2b0');
      for (let i = 0; i < 8; i++) O(16 + Math.cos(i * 0.785) * 8, 13 + Math.sin(i * 0.785) * 8, 1.6, '#fff2b0');
    }
    return (cpc[k] = c.toDataURL());
  }

  /* ---------- playing ---------- */
  function play(o) {
    hideModal();
    // A rematch takes the place of the result it came from.
    NAV.set([...bare(NAV.want).filter((r) => r !== RINK && r !== '#/post'), RINK]);
    AUDIO.init();
    AUDIO.music(false);
    setScene(null);
    ctx = o;
    body.dataset.view = 'play';
    stage.mode = M.s.set.cam;
    INPUT.active = true;
    if (INPUT.reset) INPUT.reset();
    stage.resize();
    const S = M.s.set;
    const ab = D.kits(o.a, o.b);
    scene = new MATCH.Match({
      stage,
      teams: ab,
      venue: o.venue,
      home: o.a,
      two: o.two,
      coach: o.coach,
      settings: S,
      say: S.say && root.TTS ? (t) => root.TTS(t) : null,
      opts: {
        len: o.len || S.len,
        diff: o.diff ?? S.diff,
        refs: S.refs,
        humans: o.two ? [0, 1] : [0],
        seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0,
        practice: o.coach ? { skaters: [3, 1] } : null,
      },
      onEnd: finish,
      onBreak: intermission,
    });
  }
  function intermission(m, next) {
    const S = m.sim,
      T = m.teams,
      tie = S.score[0] === S.score[1],
      reg = S.period >= S.o.periods;
    INPUT.reset();
    modal(
      'break',
      `<h2>${reg ? 'All square' : `End of the ${D.nth(S.period)} period`}</h2><div class="final"><div>${img(T[0], 1)}</div><strong class="num">${S.score[0]}–${S.score[1]}</strong><div>${img(T[1], 1)}</div></div><p>${reg ? 'Overtime. Next goal wins, and a skater drops off each side every 40 seconds.' : tie ? (S.period > 1 ? 'Nothing in it, one period to go.' : 'Nothing in it.') : S.score[0] > S.score[1] ? 'You are in front. Keep the puck, make them chase.' : 'Behind, not beaten. Go side to side and make that goalie shuffle.'}</p><p class="sub">Shots ${S.shots[0]} to ${S.shots[1]}</p><button class="btn red" data-act="closebreak">${reg ? 'Settle it' : ['', 'Second', 'Third'][S.period] + ' period'}</button>`,
    );
    intermission.next = () => {
      closeModal();
      INPUT.reset();
      next();
    };
  }
  function finish(m) {
    if (m.coach) {
      M.s.learned = true;
      M.save();
      go('title');
      return;
    }
    const S = m.sim,
      st = Object.values(S.stats),
      sum = (k) => [0, 1].map((i) => st.filter((x) => x.team === i).reduce((a, x) => a + x[k], 0)),
      P = {};
    m.teams.forEach((t, i) => t.players.forEach((p) => (P[p.id] = { p, team: i })));
    const used = new Set();
    S.teams.forEach((t) =>
      Object.values(t.roster).forEach((r) => {
        if (r.legs < 100 || S.sk.some((s) => s.r === r)) used.add(r.p.id);
      }),
    );
    st.forEach((x) => (x.gp = x.pos === 'G' || used.has(x.id) ? 1 : 0));
    const sc = (x) =>
        x.pos === 'G' ? x.sv * 0.9 - x.ga * 1.4 + (x.ga === 0 ? 6 : 0) : x.g * 3.2 + x.a * 2.2 + x.k * 0.5,
      w = S.score[0] > S.score[1] ? 0 : 1;
    const stars = st
      .slice()
      .sort((a, b) => sc(b) + (b.team === w ? 1.5 : 0) - sc(a) - (a.team === w ? 1.5 : 0))
      .slice(0, 3)
      .map((x) => ({
        ...P[x.id],
        line:
          x.pos === 'G'
            ? `${x.sv} save${x.sv === 1 ? '' : 's'}, ${x.ga} against`
            : [
                `${x.g} goal${x.g === 1 ? '' : 's'}`,
                `${x.a} assist${x.a === 1 ? '' : 's'}`,
                x.k ? `${x.k} pick${x.k === 1 ? '' : 's'}` : '',
              ]
                .filter(Boolean)
                .join(', '),
      }));
    const tot = max(1, S.possT[0] + S.possT[1]);
    const goals = m.hl.map((g) => {
      return {
        team: g.team,
        who: g.s ? `${g.s.p.name}${g.as ? ` (${last(g.as.p)})` : ''}` : 'Own goal',
        when: g.ot
          ? 'OT'
          : `${D.nth(g.period)} ${Math.floor((S.o.len - g.clock) / 60)}:${String(Math.floor((S.o.len - g.clock) % 60)).padStart(2, '0')}`,
      };
    });
    const r = {
      s: S.score.slice(),
      t: m.teams,
      ot: S.period > S.o.periods,
      shots: S.shots.slice(),
      picks: sum('k'),
      pens: S.penN.slice(),
      poss: [round((S.possT[0] / tot) * 100), 100 - round((S.possT[0] / tot) * 100)],
      stars,
      goals,
    };
    let notes = [];
    const c = ctx;
    if (!c.two) {
      const R = M.s.rec;
      R[r.s[0] > r.s[1] ? 'w' : 'l']++;
      R.gf += r.s[0];
      R.ga += r.s[1];
    }
    if (c.mode === 'league') {
      notes = M.finishLeague({ us: r.s[0], them: r.s[1], ot: r.ot, stats: S.stats });
      M.s.league.note = null;
    } else if (c.mode === 'cup') M.finishCup(r.s[0], r.s[1], r.ot);
    M.save();
    const next = after(c);
    go('post', { r, notes, two: c.two, again: c.mode === 'quick', next }, { under: up(enc(next)) });
  }
  // A game inside the locker room is one step deeper, so back stops the game and stays in the room.
  function leaveGame() {
    closeModal();
    if (scene instanceof LOCKER.Locker) scene.stop();
  }
  const after = (c) => ({ league: 'hub', cup: 'cup', quick: 'quick' })[c.mode] || 'title';
  function pause() {
    if (!playing() || !scene || !$('modal').hidden) {
      if (!$('modal').hidden && scene && scene.paused) popModal();
      return;
    }
    scene.paused = true;
    INPUT.reset();
    pauseMenu();
  }
  function pauseMenu() {
    modal(
      'pause',
      `${mhd('Paused')}<button class="btn red" data-act="resume">Back to it</button><div class="opt"><span>Camera</span>${seg(
        'cam',
        M.s.set.cam,
        [
          ['auto', 'Auto'],
          ['dolly', 'Side'],
          ['iso', 'Angled'],
          ['end', 'End'],
        ],
      )}</div><button class="btn out" data-act="phelp">Controls</button><button class="btn out" data-act="quit">${ctx.coach ? 'Leave training' : ctx.mode === 'quick' ? 'Quit game' : 'Forfeit, lose 0 to 5'}</button>`,
    );
  }
  function resume() {
    closeModal();
    INPUT.reset();
    if (scene) scene.paused = false;
  }

  /* ---------- actions ---------- */
  const swapIn = (arr, t, a, b) => {
    const i = arr.findIndex((n) => t.players[n].id === a),
      j = arr.findIndex((n) => t.players[n].id === b);
    if (i >= 0 && j >= 0) [arr[i], arr[j]] = [arr[j], arr[i]];
    return arr;
  };
  const ACT = {
    go: (d) => go(d.id),
    back,
    roster: (d) => go('roster', { id: d.id }),
    learn: () => play({ a: team('did'), b: team('sin'), venue: 'barn', coach: true, diff: 0, mode: 'learn' }),
    pickteam: (d) => go('pick', { k: d.id }),
    choose: (d) => {
      const q = M.s.last;
      if (d.id === q[prm.k === 'a' ? 'b' : 'a']) q[prm.k === 'a' ? 'b' : 'a'] = q[prm.k];
      q[prm.k] = d.id;
      M.save();
      back();
    },
    set: (d) => {
      const S = M.s.set,
        v = d.v;
      if (d.k === 'venue') {
        M.s.last.v = v;
      } else if (d.k === 'two') M.s.last.two = v === '1';
      else if (['replays', 'say'].includes(d.k)) S[d.k] = v === '1';
      else S[d.k] = isNaN(v) ? v : +v;
      M.save();
      if (!$('modal').hidden) {
        stage.mode = S.cam;
        $('modal')
          .querySelectorAll('.seg button')
          .forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.cam));
      } else go(screen, prm, { same: true });
    },
    playquick: () => {
      const q = M.s.last;
      play({ a: team(q.a), b: team(q.b), venue: q.v, two: q.two, mode: 'quick' });
    },
    lineup: (d) => go('roster', { id: d.id }),
    useteam: (d) => {
      M.s.last.a = d.id;
      if (M.s.last.b === d.id) M.s.last.b = d.id === 'sin' ? 'did' : 'sin';
      M.save();
      go('quick', {}, { under: ['#/'] });
    },
    swapmode: () => go('roster', { ...prm, sm: !prm.sm, swap: null }, { same: true }),
    rosterp: (d) => {
      if (!prm.sm) return go('player', { tid: prm.id, id: d.id });
      const t = team(prm.id);
      if (t.players[t.goalie].id === d.id) return;
      if (!prm.swap) return go('roster', { ...prm, swap: d.id }, { same: true });
      M.s.lines[prm.id] = swapIn(t.lines.slice(), t, prm.swap, d.id);
      if (M.s.league && M.s.league.team === prm.id) M.s.league.lines = null;
      M.save();
      go('roster', { ...prm, swap: null }, { same: true });
      if (scene instanceof MATCH.Show) {
        scene.key = '';
        show(team(prm.id));
      }
    },
    edit: (d) => go('edit', { tid: prm.lg ? M.s.league.team : prm.tid, id: d.id, lg: prm.lg }),
    cyc: (d) => {
      grab();
      const b = team(prm.tid).players.find((p) => p.id === prm.id),
        e = (M.s.edits[prm.id] = M.s.edits[prm.id] || {});
      e[d.k] = (b[d.k] + 1) % +d.n;
      go('edit', prm, { same: true });
    },
    resetp: () => {
      delete M.s.edits[prm.id];
      M.save();
      go('edit', prm, { same: true });
    },
    saveedit: () => {
      grab();
      M.save();
      AUDIO.play('ok');
      back();
    },
    lpick: (d) => go('lstart', { id: d.id }, { same: true }),
    lgo: (d) => {
      M.newLeague(d.id);
      go('hub', {}, { under: ['#/'] });
    },
    tab: (d) => go('hub', { tab: d.id }, { same: true }),
    hubswap: () => go('hub', { ...prm, sm: !prm.sm, swap: null }, { same: true }),
    squadp: (d) => {
      if (!prm.sm) return go('player', { lg: true, id: d.id });
      const t = M.myTeam();
      if (t.players[t.goalie].id === d.id) return;
      if (!prm.swap) return go('hub', { ...prm, swap: d.id }, { same: true });
      M.s.league.lines = swapIn(t.allLines.slice(), t, prm.swap, d.id);
      M.save();
      go('hub', { ...prm, swap: null }, { same: true });
      scene.key = '';
      show(M.myTeam());
    },
    buy: (d) => {
      AUDIO.play(M.buy(d.id) ? 'cash' : 'no');
      go('hub', prm, { same: true });
    },
    shout: () => {
      AUDIO.play(M.shout() ? 'cash' : 'no');
      go('hub', prm, { same: true });
    },
    sign: (d) => {
      AUDIO.play(M.sign(+d.id) ? 'cash' : 'no');
      go('hub', prm, { same: true });
    },
    release: (d) => {
      const i = D.FREE_AGENTS.findIndex((_, i) => M.ringer(i).id === d.id);
      M.release(i);
      back();
    },
    train: (d) => {
      const r = M.train(d.id);
      if (r) {
        AUDIO.play('cash');
        toast(r);
      }
      go('player', prm, { same: true });
    },
    event: () => {
      const L = M.s.league,
        E = D.EVENTS[L.event.e],
        P = M.myTeam().players.find((p) => p.id === L.event.p) || { name: 'Someone' };
      modal(
        'event',
        `${mhd(esc(E.t.replace('{P}', P.name)))}<p>${esc(E.d)}</p><button class="btn red" data-act="ev" data-id="a" ${E.a[1].cash < 0 && L.money + E.a[1].cash < 0 ? 'disabled' : ''}>${E.a[0]}</button><button class="btn out" data-act="ev" data-id="b">${E.b[0]}</button>`,
      );
    },
    ev: (d) => {
      const r = M.applyEvent(d.id);
      if (!r) {
        AUDIO.play('no');
        return;
      }
      M.s.league.note = r;
      closeModal();
      go('hub', { tab: 'next' }, { same: true });
      toast(r);
    },
    pregame: () => go('pregame', {}),
    rit: (d) => go('pregame', { r: d.id }, { same: true }),
    playleague: () => {
      const g = M.nextGame(),
        T = M.myTeam(),
        r = D.RITUALS.find((x) => x.id === prm.r),
        f = M.foeTeam(g.foe);
      for (const k in r.eff) T.mod[k] = k === 'legs' ? r.eff[k] : (T.mod[k] || 0) + r.eff[k];
      play({
        a: T,
        b: f,
        venue: g.po && g.po.k === 'f' ? 'arena' : g.home || M.s.league.week % 2 === 0 ? 'barn' : 'lot',
        diff: M.leagueDiff(),
        mode: 'league',
      });
    },
    nextseason: () => {
      M.nextSeason();
      go('hub', {}, { same: true });
    },
    cup: (d) => {
      const c = M.s.cup;
      if (c && c.id === d.id && !c.champ) go('cup');
      else go('cupstart', { id: d.id });
    },
    cuppick: (d) => go('cupstart', { ...prm, t: d.id }, { same: true }),
    cupgo: () => {
      M.newCup(prm.id, prm.t || 'did');
      go('cup', {}, { under: ['#/', '#/cups'] });
    },
    playcup: () => {
      const c = M.s.cup,
        C = D.CUPS[c.id],
        g = M.cupGame(),
        f = g.a === c.team ? g.b : g.a,
        T = team(c.team),
        last = c.round === (c.fmt === 'ko' ? 2 : 4);
      T.mod = { all: M.cupBoost(c) };
      play({ a: T, b: team(f), venue: last && c.id !== 'beach' ? 'arena' : C.venue, diff: C.diff, mode: 'cup' });
    },
    cupfin: () => {
      M.advanceCup();
      go('cup', {}, { same: true });
    },
    cupagain: () => {
      go('cups', {}, { under: ['#/'] });
    },
    postdone: back,
    rm: (d) => {
      if (!(scene instanceof LOCKER.Locker)) return;
      if (d.id === 'home') land(bare(NAV.want).filter((r) => !['room', 'post'].includes(dec(r)[0])));
      else if (d.id === 'done') leaveGame();
      else if (d.id === 'round') scene.allBeers();
      else if (scene.start(d.id)) NAV.set([...bare(NAV.want), '#/room/game']);
    },
    pause,
    resume,
    quit: () => {
      const c = ctx,
        next = after(c);
      INPUT.reset();
      if (c.mode === 'league') M.finishLeague({ us: 0, them: 5, ot: false, stats: {} });
      else if (c.mode === 'cup') M.finishCup(0, 5, false);
      go(next, {}, { under: up(enc(next)).slice(0, -1) });
    },
    phelp: () => {
      modal(
        'help',
        SCR.controls
          .html()
          .replace(/<div class="hd">.*?<\/h2><\/div>/, mhd('Controls'))
          .replace('class="bd"', '') + '<button class="btn red" data-act="resume">Back to it</button>',
      );
    },
    closebreak: () => intermission.next && intermission.next(),
    wipe: () =>
      modal(
        'erase',
        mhd('Erase everything?') +
          '<p>League, cups, trophies and player edits all go. This cannot be undone.</p><button class="btn red" data-act="wipeok">Erase it</button><button class="btn out" data-act="cancel">Keep it</button>',
      ),
    wipeok: () => {
      M.s = M.fresh();
      M.save();
      go('title');
    },
    cancel: closeModal,
    update: () => OFFLINE.update(),
  };
  function grab() {
    const e = (M.s.edits[prm.id] = M.s.edits[prm.id] || {}),
      b = D.byId[prm.tid].players.find((p) => p.id === prm.id);
    const n = $('en').value.trim().slice(0, 24),
      j = parseInt($('ej').value, 10);
    if (n) e.name = n;
    if (!isNaN(j)) {
      const v = max(0, min(99, j));
      if (v !== b.num || e.num != null) e.num = v;
    }
    e.hand = +$('eh').value;
    if ($('et')) e.type = $('et').value;
    if ($('ew') && ($('ew').value !== b.pow || e.pow)) e.pow = $('ew').value;
  }
  let tt = null;
  function toast(t) {
    const c = document.createElement('div');
    c.textContent = t;
    c.setAttribute('role', 'status');
    c.style.cssText =
      'position:fixed;left:50%;bottom:92px;transform:translateX(-50%);background:#17181c;color:#fff;padding:10px 16px;border-radius:4px;z-index:40;font-weight:700;width:max-content;max-width:88vw;text-align:center';
    document.body.append(c);
    clearTimeout(tt);
    setTimeout(() => c.remove(), 2600);
  }

  /* ---------- wiring and loop ---------- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    AUDIO.init();
    if (!playing()) AUDIO.play('ui');
    const f = ACT[b.dataset.act];
    if (f) f(b.dataset);
  });
  document.addEventListener('input', (e) => {
    const S = M.s.set;
    if (e.target.id === 'vs') S.sfx = +e.target.value;
    else if (e.target.id === 'vm') S.music = +e.target.value;
    else return;
    AUDIO.vol = { sfx: S.sfx, music: S.music };
    AUDIO.setVol();
    AUDIO.music(false);
    AUDIO.music(S.music > 0);
    M.save();
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  addEventListener(
    'pointerdown',
    () => {
      AUDIO.init();
      if (!playing()) AUDIO.music(true);
    },
    { passive: true },
  );
  $('stage').addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (playing() && $('modal').hidden) return;
    const inField = /INPUT|SELECT/.test(e.target.tagName);
    if (e.code === 'Escape' && !(scene && scene.paused)) {
      if ($('modal').hidden ? screen !== 'title' : !playing()) back();
      return;
    }
    const dir = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    if (!dir || inField) return;
    e.preventDefault();
    nav(dir);
  });
  function nav(dir) {
    const c = $('modal').hidden ? panel() : $('modal'),
      L = [...c.querySelectorAll('button:not(:disabled),input,select')].filter((b) => b.offsetParent);
    if (!L.length) return;
    const i = L.indexOf(document.activeElement),
      n = L[(i + dir + L.length) % L.length];
    n.focus();
    n.scrollIntoView({ block: 'nearest' });
  }
  let gpOld = {};
  function padNav() {
    const p = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
    if (!p) return;
    const b = (i) => p.buttons[i] && p.buttons[i].pressed,
      s = {
        d: b(13) || p.axes[1] > 0.6,
        u: b(12) || p.axes[1] < -0.6,
        r: b(15) || p.axes[0] > 0.6,
        l: b(14) || p.axes[0] < -0.6,
        a: b(0),
        b: b(1),
      };
    const hit = (k) => s[k] && !gpOld[k];
    if (scene instanceof LOCKER.Locker && scene.pad(s, gpOld)) {
      if (hit('b')) back();
      gpOld = s;
      return;
    }
    if (hit('d') || hit('r')) nav(1);
    if (hit('u') || hit('l')) nav(-1);
    if (hit('a') && document.activeElement && document.activeElement !== body) document.activeElement.click();
    if (hit('b')) {
      if ($('modal').hidden ? screen !== 'title' : !playing() || (scene && scene.paused)) back();
    }
    gpOld = s;
  }
  let lt = 0,
    slowN = 0,
    frames = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    const dt = min(0.05, (t - lt) / 1000 || 0.016);
    lt = t;
    if (document.hidden) return;
    try {
      padMenu();
      if (scene && !root.__STOP) scene.frame(dt);
    } catch (e) {
      console.error(e);
    }
    if (++frames > 60) {
      slowN += dt > 0.034 ? 1 : slowN > 0 ? -0.5 : 0;
      if (slowN > 90 && stage.detail) {
        stage.detail = 0;
        stage.resize();
      }
    }
  }
  const padMenu = () => {
    if (!playing() || !$('modal').hidden)
      try {
        padNav();
      } catch (e) {}
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      AUDIO.suspend();
      if (playing() && scene && !scene.paused && $('modal').hidden) pause();
    } else AUDIO.resume();
  });
  async function boot() {
    const step = async (t, p) => {
      $('loadt').textContent = t;
      $('loadb').style.width = p + '%';
      await new Promise((r) => setTimeout(r, 30));
    };
    await step('Taping sticks', 20);
    await A.ready;
    M.load();
    await step('Sweeping the floor', 45);
    try {
      stage = new GFX.Stage($('stage'));
    } catch (e) {
      $('loadt').textContent = 'This browser has 3D graphics turned off, so the game cannot start.';
      return;
    }
    await step('Waking the goalie', 75);
    if (document.fonts && document.fonts.load)
      await Promise.race([
        Promise.all([
          document.fonts.load('20px "Racing Sans One"'),
          document.fonts.load('600 16px "Saira Semi Condensed"'),
        ]).catch(() => {}),
        new Promise((r) => setTimeout(r, 1800)),
      ]);
    AUDIO.vol = { sfx: M.s.set.sfx, music: M.s.set.music };
    document.body.dataset.input = INPUT.lastKind;
    INPUT.bindTouch($('zone'), $('base'), $('knob'), {
      pass: $('b-pass'),
      shoot: $('b-shoot'),
      deke: $('b-deke'),
      heat: $('b-heat'),
    });
    INPUT.onPause = pause;
    new ResizeObserver(() => {
      stage.resize();
      if (scene)
        try {
          scene.frame(0);
        } catch (e) {}
    }).observe($('stage'));
    startScreen();
    requestAnimationFrame(loop);
    M.link(() => {
      AUDIO.vol = { sfx: M.s.set.sfx, music: M.s.set.music };
      if (!playing()) land(NAV.want);
    });
    try {
      const c = root.claude;
      if (c && c.use) {
        const t = await c.use('tts');
        if (t) root.TTS = (s) => t.speak(s, { rate: 1.25, language: 'en' }).catch(() => {});
      }
    } catch (e) {}
  }
  root.UI = {
    go,
    play,
    team,
    get scene() {
      return scene;
    },
    get stage() {
      return stage;
    },
    get screen() {
      return screen;
    },
    pause,
  };
  boot();
})(window);
