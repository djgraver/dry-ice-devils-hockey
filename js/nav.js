// Browser history. The menus say which screens should be on the back stack; this makes the real history match.
// Each history entry remembers the whole stack below it, so back, forward and reload always know where they are.
// Routes look like #/player?id=did7&tid=did for a screen, and #/play/pause for a dialog on top of one.
(function (root) {
  'use strict';
  let have = [], // what the browser's history holds, up to the entry we are on
    want = [], // what the menus want it to hold
    ahead = null, // entries just stepped back over, so we can return to them instead of adding copies
    moving = 0, // a jump is under way: its popstate is ours, not the person's
    queued = false,
    works = true,
    onPop = null;
  const top = (a) => a[a.length - 1];
  const shared = (a, b) => {
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return n;
  };
  function write(kind, s) {
    try {
      history[kind + 'State']({ did: 1, s }, '', top(s));
    } catch (e) {
      try {
        history[kind + 'State']({ did: 1, s }, ''); // some embedded pages may not change their address
      } catch (x) {
        works = false; // on-screen back buttons still work
      }
    }
    have = s;
    ahead = null;
  }
  function jump(n) {
    clearTimeout(moving);
    moving = setTimeout(() => {
      moving = 0;
      write('replace', want.slice());
    }, 1500);
    history.go(n);
  }
  function sync() {
    queued = false;
    if (moving) return;
    if (!works) {
      have = want.slice();
      return;
    }
    let p = shared(have, want);
    if (p === have.length && p === want.length) {
      ahead = null;
      return;
    }
    if (p === have.length && ahead) {
      const k = shared(ahead, want);
      if (k > p) return jump(k - p);
    }
    if (p === want.length) return jump(p - have.length);
    if (p < have.length - 1) return jump(p - have.length + 1);
    if (p === have.length - 1) write('replace', want.slice(0, ++p));
    while (p < want.length) write('push', want.slice(0, ++p));
  }
  const NAV = (root.NAV = {
    get want() {
      return want;
    },
    set(s) {
      want = s;
      if (queued) return;
      queued = true;
      queueMicrotask(sync);
    },
    // The stack this page was on before a reload, or just the address it was opened with.
    start(fn) {
      onPop = fn;
      const s = history.state;
      if (s && s.did && Array.isArray(s.s) && s.s.length) have = s.s;
      else write('replace', [location.hash || '#/']);
      return have;
    },
  });
  addEventListener('popstate', (e) => {
    if (!onPop) return;
    const s = e.state && e.state.did ? e.state.s : null;
    if (moving) {
      clearTimeout(moving);
      moving = 0;
      if (s) have = s;
      return sync();
    }
    const was = have;
    if (s) have = s;
    else write('replace', [...was, location.hash || '#/']); // an address typed by hand
    if (shared(was, have) === was.length && was.length === have.length) return;
    ahead = was;
    onPop(have, have.length < was.length);
    NAV.set(want);
  });
})(window);
