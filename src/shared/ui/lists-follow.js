const RETRY_MS = [5000, 30000];
export function createListsFollow() {
  const entries = [];
  let connected = false;

  const seen = (e) => { try { return !!(e.visible ?? (() => true))(); } catch { return false; } };

  async function run(e) {
    clearTimeout(e.timer);
    if (!seen(e)) { e.stale = true; e.onStale?.(); return; }
    if (e.busy) { e.again = true; return; }
    e.busy = true;
    e.stale = false;
    let r;
    let failed = false;
    try { r = await e.load(); } catch { failed = true; e.stale = true; }
    e.busy = false;
    if (e.again || r === 'again') { e.again = false; run(e); return; }
    if (failed && seen(e)) e.timer = setTimeout(() => run(e), RETRY_MS[e.failed ? 1 : 0]);
    e.failed = failed;
  }
  const each = (what) => { for (const e of entries) if (what === null || e.what === what) run(e); };

  return {
    add(what, { visible, load, onStale, fetchedOnShow = false }) {
      entries.push({ what, visible, load, onStale, fetchedOnShow, busy: false, again: false, stale: false, failed: false, timer: undefined });
    },
    changed(what) { if (typeof what === 'string') each(what); },
    hello() {
      const missed = connected;
      connected = true;
      if (missed) each(null);
    },
    lost() {
      connected = true;
      for (const e of entries) { clearTimeout(e.timer); e.failed = false; }
    },
    shown() {
      for (const e of entries) {
        if (!e.stale || !seen(e)) continue;
        if (e.fetchedOnShow) e.stale = false; else run(e);
      }
    },
  };
}
