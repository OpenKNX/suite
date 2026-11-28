import { DiscoveryBusy, DiscoveryAborted, withConnections, overlayResult } from './discovery.js';
import { pickConnection, connectionAvailable, isRouterTunnel, CONNECTION_AUTO } from '../../core/knxip.js';

export const BACKGROUND_PAUSE_MS = 5000;
export const CHOICE_DEAD_MS = 60_000;

const sortedKeys = (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);

export function createMonitor({ discovery, connections, pauseMs = BACKGROUND_PAUSE_MS, deadMs = CHOICE_DEAD_MS, now = Date.now }) {
  let fixedKey = () => null;
  let multicastOf = () => null;
  let avoidKeys = () => [];
  const opts = { timeoutMs: undefined, addresses: null, interfaces: null };
  let latest = null;
  let view = null;
  let revision = 0;
  let sig = '';
  let error = null;
  let running = false;
  let manual = false;
  let current = null;
  let queue = Promise.resolve();
  let timer = null;
  let stopped = true;
  let boundKeys = () => [];
  const seen = new Set();
  const lastAuto = new Map();
  const lostSince = new Map();

  function show(v) {
    view = v;
    const next = v ? JSON.stringify([v.devices, v.interfaces], sortedKeys) : '';
    if (next !== sig) { sig = next; revision++; }
  }
  const keyOf = (o) => JSON.stringify([o.timeoutMs ?? null, o.addresses ?? null, o.interfaces ?? null]);

  async function execute(o, background) {
    running = true;
    const ac = new AbortController();
    let partial = null;
    const self = { background, key: keyOf(o), ac };
    current = self;
    try {
      const r = await discovery.search({ ...o, connections: connections?.list() ?? [], signal: ac.signal, onResult: (p) => { partial = p; show(overlayResult(latest, p)); } });
      latest = r; error = null;
      show(r);
      return r;
    } catch (e) {
      if (partial) { latest = overlayResult(latest, partial); show(latest); }
      if (!(e instanceof DiscoveryAborted)) error = String(e?.message ?? e);
      throw e;
    } finally {
      running = false;
      if (current === self) current = null;
    }
  }

  function run(o = {}, { manual: isManual = false } = {}) {
    if (isManual) {
      if (manual) return Promise.reject(new DiscoveryBusy('busy'));
      manual = true;
    } else if (manual) {
      return Promise.resolve(latest);
    }
    const eff = { ...opts, ...o };
    const bg = isManual && current?.background ? current : null;
    if (bg && bg.key === keyOf(eff)) {
      return bg.promise.then((r) => {
        opts.timeoutMs = o.timeoutMs; opts.addresses = o.addresses ?? null; opts.interfaces = o.interfaces ?? null;
        return r;
      }).finally(() => { manual = false; });
    }
    bg?.ac.abort();
    const p = queue.then(() => {
      const pr = execute(eff, !isManual);
      if (current) current.promise = pr;
      return pr;
    }).then((r) => {
      if (isManual) { opts.timeoutMs = o.timeoutMs; opts.addresses = o.addresses ?? null; opts.interfaces = o.interfaces ?? null; }
      return r;
    }).finally(() => { if (isManual) manual = false; });
    queue = p.catch(() => {});
    return p;
  }

  function schedule(delay) {
    if (stopped) return;
    timer = setTimeout(async () => {
      try { await run(); } catch { }
      schedule(pauseMs);
    }, delay);
    timer.unref?.();
  }

  const start = () => { if (!stopped) return; stopped = false; schedule(0); };
  const stop = () => { stopped = true; clearTimeout(timer); timer = null; };
  function automaticFor(mode, result) {
    let av = [];
    try { av = result ? [...new Set(avoidKeys(result, mode) ?? [])] : []; } catch { av = []; }
    let fx = null;
    try { fx = result ? fixedKey(result) ?? null : null; } catch { fx = null; }
    const exclude = mode === 'busmon' ? (result?.devices ?? []).filter((d) => d.control).map((d) => `tunnel:${d.control.ip}:${d.control.port}`).filter((k) => isRouterTunnel(result, k)) : [];
    return pickConnection(result, { avoid: av, fixed: fx, exclude });
  }
  const automaticKey = (mode) => {
    const snap = connections?.snapshot?.() ?? (connections ? { connections: connections.list() } : null);
    return automaticFor(mode, view && snap ? withConnections(view, snap.connections) : view);
  };
  const effectiveKey = (mode, key) => {
    if (!key) return automaticKey(mode);
    const snap = connections?.snapshot?.() ?? (connections ? { connections: connections.list() } : null);
    const result = view && snap ? withConnections(view, snap.connections) : view;
    let bound;
    try { bound = new Set(boundKeys() ?? []); } catch { bound = new Set(); }
    return connectionAvailable(result, key) || seen.has(key) || bound.has(key) ? key : automaticFor(mode, result);
  };
  const state = () => {
    const snap = connections?.snapshot?.() ?? (connections ? { connections: connections.list(), active: connections.getActive() ?? null,
      monitors: { group: connections.getMonitorChoice?.('group') ?? null, busmon: connections.getMonitorChoice?.('busmon') ?? null } } : null);
    const chosen = snap?.active && snap.active !== CONNECTION_AUTO ? snap.active : null;
    const result = view && snap ? withConnections(view, snap.connections) : view;
    let bound;
    try { bound = new Set(boundKeys() ?? []); } catch { bound = new Set(); }
    const t = now();
    const own = { group: snap?.monitors?.group ?? null, busmon: snap?.monitors?.busmon ?? null };
    const lastKeys = new Set(lastAuto.values());
    for (const k of lostSince.keys()) if (k !== chosen && k !== own.group && k !== own.busmon && !lastKeys.has(k)) lostSince.delete(k);
    const hold = (key) => {
      if (connectionAvailable(result, key)) { seen.add(key); lostSince.delete(key); return 'ok'; }
      if (bound.has(key) || !lostSince.has(key)) lostSince.set(key, t);
      return t - lostSince.get(key) < deadMs ? 'held' : 'gone';
    };
    let avoid = [];
    try { avoid = result ? [...new Set(avoidKeys(result) ?? [])] : []; } catch { avoid = []; }
    let fixed = null;
    try { fixed = !chosen && result ? fixedKey(result) ?? null : null; } catch { fixed = null; }
    const g = chosen ? hold(chosen) : 'gone';
    const stable = (scope, fresh, fx) => {
      const last = lastAuto.get(scope);
      if (last && last !== fresh && !connectionAvailable(result, last) && !(fx && fresh === fx) && hold(last) === 'held') return { key: last, held: true };
      if (fresh) lastAuto.set(scope, fresh);
      return { key: fresh, held: false };
    };
    const freshGlobal = g === 'gone' ? pickConnection(result, { avoid, fixed }) : null;
    const sg = !chosen && g === 'gone' ? stable('global', freshGlobal, fixed) : { key: freshGlobal, held: false };
    const global = g === 'ok' ? { active: chosen, auto: false } : g === 'held' ? { active: chosen, auto: false, unreachable: true } : { active: sg.key, auto: true, ...(!chosen && { automatic: true }), ...(sg.held && { unreachable: true }) };
    const autoOf = (mode) => {
      const fx = (() => { try { return result ? fixedKey(result) ?? null : null; } catch { return null; } })();
      return stable(mode, automaticFor(mode, result), fx);
    };
    const of = (mode) => {
      const k = own[mode];
      if (!k) { const a = autoOf(mode); return { chosen: null, active: a.key, auto: false, ...(a.held && { unreachable: true }) }; }
      const h = k === chosen ? g : (seen.has(k) || bound.has(k) || connectionAvailable(result, k)) ? hold(k) : 'gone';
      return h === 'ok' ? { chosen: k, active: k, auto: false } : h === 'held' ? { chosen: k, active: k, auto: false, unreachable: true }
        : { chosen: k, active: autoOf(mode).key, auto: true };
    };
    let multicast = null;
    try { multicast = multicastOf() || null; } catch { multicast = null; }
    return { result, revision, running, error, ...global, ...(avoid.length && { avoid }), ...(multicast && { multicast }), chosen, monitors: { group: of('group'), busmon: of('busmon') } };
  };
  const setAvoid = (fn) => { avoidKeys = typeof fn === 'function' ? fn : () => []; };
  const setFixed = (fn) => { fixedKey = typeof fn === 'function' ? fn : () => null; };
  const setMulticast = (fn) => { multicastOf = typeof fn === 'function' ? fn : () => null; };
  const setBound = (fn) => { boundKeys = typeof fn === 'function' ? fn : () => []; };

  return { start, stop, run, state, automaticKey, effectiveKey, setBound, setAvoid, setFixed, setMulticast };
}
