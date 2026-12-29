// Installs the offline copy (sw.js) and offers new versions. The game runs the same where this isn't allowed.
(function (root) {
  'use strict';
  const HOUR = 36e5;
  let waiting = null,
    asked = false,
    checked = Date.now();
  root.OFFLINE = {
    // The update button: hand over to the new version, then start it. The address keeps the screen you were on.
    update() {
      if (!waiting) return;
      asked = true;
      waiting.postMessage('update');
    },
  };
  const offer = (w) => {
    waiting = w;
    document.getElementById('update').hidden = false;
  };
  async function start() {
    const S = navigator.serviceWorker;
    if (!S) return;
    // Also fires when the very first install takes charge, which needs no reload.
    S.addEventListener('controllerchange', () => {
      if (asked) location.reload();
      asked = false;
    });
    const reg = await S.register('sw.js', { scope: './', updateViaCache: 'none' });
    const watch = (w) => {
      if (!w) return;
      const look = () => w.state === 'installed' && S.controller && offer(w);
      w.addEventListener('statechange', look);
      look();
    };
    watch(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    // A home-screen app can stay open for days, so look again when it comes back. Nothing waits for this.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - checked < HOUR) return;
      checked = Date.now();
      reg.update().catch(() => {});
    });
    // Ask the browser not to clear the saved league and the offline copy when space runs low.
    if (matchMedia('(display-mode: standalone)').matches && navigator.storage && navigator.storage.persist)
      navigator.storage.persist().catch(() => {});
  }
  addEventListener('load', async () => {
    try {
      await start();
    } catch (e) {
      console.info('No offline copy here:', e.message);
    }
  });
})(window);
