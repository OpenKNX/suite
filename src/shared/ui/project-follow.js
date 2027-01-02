
const union = (a, b) => {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return a === null || b === null ? null : [...new Set([...a, ...b])];
};

export function createProjectFollow({ follows, status, refresh, ids = () => [] }) {
  const map = new Map();

  const entry = (prj) => {
    let e = map.get(prj);
    if (!e) { e = { state: undefined, busy: false, done: null, next: null, seq: 0, stale: 0 }; map.set(prj, e); }
    return e;
  };
  const forget = (prj) => { map.delete(prj); };

  async function run(prj, e) {
    const alive = () => map.get(prj) === e && follows(prj);
    try {
      while (e.next) {
        const { state, devices } = e.next;
        e.next = null;
        e.state = state;
        const { stale } = e;
        let failed = null;
        if (alive()) {
          try { await refresh(prj, devices, { alive }); } catch (err) { failed = err ?? true; }
        }
        if (!alive() || failed?.status === 423) { if (map.get(prj) === e) forget(prj); return; }
        if (failed) {
          e.state = undefined;
          if (e.next) e.next.devices = union(devices, e.next.devices);
        } else if (devices === null && e.stale === stale) e.stale = 0;
      }
    } finally {
      e.busy = false;
    }
  }

  function changed({ prj, state, devices = null } = {}) {
    if (typeof prj !== 'string' || typeof state !== 'string') return Promise.resolve();
    if (!follows(prj)) { forget(prj); return Promise.resolve(); }
    const e = entry(prj);
    e.seq++;
    if (!e.next && e.state === state) return e.done ?? Promise.resolve();
    if (e.state === undefined || e.stale) devices = null;
    e.next = { state, devices: union(e.next?.devices, devices) };
    if (!e.busy) {
      e.busy = true;
      e.done = run(prj, e);
    }
    return e.done;
  }

  async function fetchState(prj) {
    const e = entry(prj);
    const { seq, stale } = e;
    let r;
    try { r = await status(prj); } catch (err) {
      if (err?.status === 423 && map.get(prj) === e) forget(prj);
      return { failed: true };
    }
    if (map.get(prj) !== e || e.seq !== seq) return null;
    if (typeof r?.state !== 'string') return { failed: true };
    if (r.state === e.state && e.stale === stale) e.stale = 0;
    return { e, state: r.state };
  }

  async function check(prj) {
    if (!follows(prj)) return false;
    const got = await fetchState(prj);
    if (got?.failed) return false;
    if (got && follows(prj)) await changed({ prj, state: got.state, devices: null });
    await map.get(prj)?.done;
    return map.get(prj)?.state !== undefined;
  }

  return {
    changed,
    resync: (prj) => (prj === undefined ? Promise.all(ids().map(check)).then(() => {}) : check(prj)),
    async prime(prj) {
      const got = await fetchState(prj);
      if (!got || got.failed || got.e.busy) return;
      got.e.state = got.state;
    },
    markStale() { for (const prj of ids()) if (follows(prj)) entry(prj).stale++; },
    forget,
  };
}
