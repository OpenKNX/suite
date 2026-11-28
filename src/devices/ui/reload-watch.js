export const RELOAD_GUARD_KEY = 'openknx.devices.bootReload';
export const RELOAD_GUARD_MS = 10000;

const sessionStore = () => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };

export function createReloadWatch({ busy = () => false, reload, pollMs = 1000, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id), storage = sessionStore(), now = () => Date.now() } = {}) {
  let boot = null;
  let rev = null;
  let wanted = false;
  let done = false;
  let timer = null;

  const guarded = (from, to) => {
    try {
      const m = JSON.parse(storage?.getItem(RELOAD_GUARD_KEY) || 'null');
      return !!m && m.from === from && m.to === to && Number(m.at) > 0 && now() - Number(m.at) < RELOAD_GUARD_MS;
    } catch { return false; }
  };
  const mark = (from, to) => { try { storage?.setItem(RELOAD_GUARD_KEY, JSON.stringify({ from, to, at: now() })); } catch { } };

  const run = () => {
    timer = null;
    if (done || !wanted) return;
    if (busy()) { timer = setTimer(run, pollMs); return; }
    done = true;
    wanted = false;
    reload();
  };
  const want = () => {
    if (done) return;
    wanted = true;
    if (timer === null) run();
  };

  return {
    hello(data) {
      const b = typeof data?.boot === 'string' ? data.boot : null;
      const r = typeof data?.rev === 'number' ? data.rev : null;
      const missed = r != null && rev != null && r !== rev;
      if (r != null) rev = r;
      if (b == null) { if (missed) want(); return; }
      if (boot == null) { boot = b; if (missed) want(); return; }
      if (b !== boot) {
        if (guarded(boot, b)) return;
        mark(boot, b);
        want();
      } else if (missed) want();
    },
    reload() { want(); },
    pending: () => wanted,
    destroy() { done = true; wanted = false; if (timer !== null) { clearTimer(timer); timer = null; } },
  };
}
