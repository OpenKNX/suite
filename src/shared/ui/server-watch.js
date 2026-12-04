import { viewStorage } from '../platform/view-storage.js';
import { ApiError, isServerGone } from '../platform/api-client.js';

export const RELOAD_GUARD_KEY = 'openknx.bootReload';
export const RELOAD_GUARD_MS = 10000;

export function knownBoot(ctx) {
  return ctx.boot ?? ctx.storedBoot ?? null;
}

export function bootChanged(was, boot) {
  return typeof boot === 'string' && was != null && was !== boot;
}

export const OFFLINE_AFTER_MS = 2000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createServerWatch(ctx, { retryMs = [1000, 2000, 5000], wait = sleep, now = () => Date.now() } = {}) {
  let ctl = null;
  let docCtl = null;
  let running = false;
  let attempt = 0;
  let offlineTimer = null;
  const clearOffline = () => { if (offlineTimer != null) { clearTimeout(offlineTimer); offlineTimer = null; } };
  let lastRev = null;

  const guarded = (from, to) => {
    try {
      const m = JSON.parse(sessionStorage.getItem(RELOAD_GUARD_KEY) || 'null');
      return !!m && m.from === from && m.to === to && Number(m.at) > 0 && now() - Number(m.at) < RELOAD_GUARD_MS;
    } catch { return false; }
  };
  const markReload = (from, to) => { try { sessionStorage.setItem(RELOAD_GUARD_KEY, JSON.stringify({ from, to, at: now() })); } catch { } };

  function onEvent({ type, data }) {
    if (type === 'hello') {
      attempt = 0;
      clearOffline();
      try { viewStorage().resync?.()?.catch?.(() => {}); } catch { }
      const rev = typeof data?.rev === 'number' ? data.rev : null;
      const missed = rev != null && lastRev != null && rev !== lastRev;
      if (rev != null) lastRev = rev;
      const boot = data?.boot;
      if (typeof boot !== 'string') { if (missed) ctx.reloadPage(); return; }
      const was = knownBoot(ctx);
      if (was == null) { ctx.boot = boot; if (missed) ctx.reloadPage(); return; }
      if (bootChanged(was, boot)) {
        if (guarded(was, boot)) return;
        markReload(was, boot);
        ctx.reloadPage();
      } else if (missed) {
        ctx.reloadPage();
      }
    } else if (type === 'reload') {
      ctx.reloadPage();
    } else if (type === 'view') {
      viewStorage().applyRemote?.(data);
    } else if (type === 'editLock') {
      ctx.onEditLock?.(data);
    } else if (type === 'projectClosed') {
      ctx.onProjectClosed?.(data);
    } else if (type === 'projectUpgrade') {
      ctx.onProjectUpgrade?.(data);
    } else if (type === 'projectPrepare') {
      ctx.onProjectPrepare?.(data);
    } else if (type === 'projectIdleLock') {
      ctx.onProjectIdleLock?.(data);
    }
  }

  async function loop(my) {
    while (running && ctl === my) {
      let failed = null;
      try { await ctx.config.api.events({ onEvent, signal: my.signal }); } catch (e) { failed = e; }
      if (!running || ctl !== my) return;
      const appAnswer = failed instanceof ApiError && !isServerGone(failed);
      if (!appAnswer && offlineTimer == null) offlineTimer = setTimeout(() => { offlineTimer = null; if (running) ctx.serverOffline?.show(); }, OFFLINE_AFTER_MS);
      await wait(retryMs[Math.min(attempt, retryMs.length - 1)]);
      attempt++;
    }
  }

  const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

  function connect() {
    if (!running || ctl) return;
    ctl = new AbortController();
    loop(ctl);
  }
  function disconnect() {
    const c = ctl;
    ctl = null;
    clearOffline();
    c?.abort();
  }

  return {
    start() {
      if (running || typeof ctx.config?.api?.events !== 'function') return;
      running = true;
      if (typeof document !== 'undefined') {
        docCtl = new AbortController();
        document.addEventListener('visibilitychange', () => { if (visible()) { attempt = 0; connect(); } else disconnect(); }, { signal: docCtl.signal });
      }
      if (visible()) connect();
    },
    destroy() {
      running = false;
      disconnect();
      docCtl?.abort();
      docCtl = null;
    },
  };
}
