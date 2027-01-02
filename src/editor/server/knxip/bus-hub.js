import dgram from 'node:dgram';
import { iaText } from '../../../shared/core/knxip.js';
import { buildDisconnectRequest } from '../../../shared/core/knxip-tunnel.js';
import { TUNNEL_TIMING } from '../../../shared/server/knxip/tunnel-engine.js';
import { IP_SECURE_TIMING } from '../../../shared/server/knx-secure/ip-secure-tunnel.js';
import { createRoutingSeen, ownOf } from '../../../shared/core/knxip-routing.js';
import { keyIdOf } from './routing-secure.js';
import { BusError, wait, closeSocket } from './bus-util.js';
import { createTunnelLink } from './bus-tunnel.js';
import { createUsbLink } from './bus-usb.js';
import { openInterfaceMgmt } from '../../../shared/server/knxip/interface-mgmt.js';
import { createRoutingLink } from './bus-routing.js';
import { createTunnelProbe } from './tunnel-probe.js';
import { connectionText, closeReason, lostReason, failReason, targetText, openedDetail } from './connection-log.js';
import { accessChain, accessList } from '../../../shared/server/knx-secure/secure-attempts.js';

const CONN_ALWAYS = new Set(['connect-refused']);
export const BUS_TIMING = { checkMs: 3000, missingMs: 8000, probeMs: 1000, connectMs: 3000, lateConnectMs: 10000, disconnectMs: 1000, settleMs: 200, ...TUNNEL_TIMING,
  reconnectFirstMs: 1000, reconnectMaxMs: 5000, reconnectForMs: 60000, reconnectStableMs: 10000,
  routingGapMs: 20, routingListenMs: 1500, routingProbeMs: 700, routingSyncMs: 3000, secure: IP_SECURE_TIMING };

export function createBusHub({ timing = {}, createSocket = (o) => dgram.createSocket(o), openTcp = undefined, openMgmt = null, secureAccess = null, cloudConnect = null, openUsb = null, usbMakerName = null, routingSeen = createRoutingSeen(), routingKey = null, routingConfirmed = null, telegramLog = null, log = null } = {}) {
  const T = { ...BUS_TIMING, ...timing };
  const entries = new Map();
  const closing = new Set();

  const subsOf = (c) => c?.hubEntry?.subs ?? new Set();
  const tlogOn = (c) => { try { return !!telegramLog && (!!c?.logTail || [...subsOf(c)].some((s) => !s.busmon && s.logs?.())) && telegramLog.enabled(); } catch { return false; } };
  const ownText = (c) => { const x = c.kind === 'routing' ? ownOf(c.card) : c.ia; return Number.isInteger(x) ? iaText(x) : ''; };
  function logFrame(c, dir, cemi) { if (tlogOn(c)) { try { telegramLog.frame({ dir, cemi, conn: c.key, own: ownText(c) }); } catch { } } }
  const userOf = (c) => { const e = c?.hubEntry; const s = e?.opener && e.subs.has(e.opener) ? e.opener : [...(e?.subs ?? [])][0] ?? e?.opener; try { return s?.user?.() ?? 'Gruppenmonitor'; } catch { return 'Gruppenmonitor'; } };
  function progLog(event, c, fields = {}) {
    if (!log) return;
    try { log(connectionText(event, { user: c.logUser ?? userOf(c), target: targetText(c), channel: c.channel, ...fields })); } catch { }
  }
  const nameOf = (s) => { try { return s?.user?.() ?? null; } catch { return null; } };
  function logConn(event, c, fields) {
    if (event === 'opened' && c) { c.logUser = userOf(c); for (const s of [...subsOf(c), c.hubEntry?.opener]) if (s) s.lastFail = null; progLog('opened', c, { detail: openedDetail(c) }); }
    const always = CONN_ALWAYS.has(event) || event.startsWith('unique-');
    let on = false;
    try { on = always ? !!telegramLog && telegramLog.enabled() : tlogOn(c); } catch { on = false; }
    if (on) { try { telegramLog.conn(event, c?.key ?? '', fields); } catch { } }
  }
  const roleOf = (s) => { try { const r = s?.role?.(); if (r && typeof r === 'object') return { kind: r.kind ?? null, lane: r.lane ?? null }; } catch { } return { kind: s?.busmon ? 'busMonitor' : null, lane: null }; };
  function connectionsOf(key, except = null) {
    const out = [];
    for (const e of entries.values()) {
      if (e.key !== key || e === except || e.kind === 'routing') continue;
      out.push({ layer: e.busmon ? 'busmon' : 'link', state: e.state, ...(e.conn?.ready && Number.isInteger(e.conn.ia) && { ia: iaText(e.conn.ia) }), users: [...e.subs].map(roleOf) });
    }
    for (const x of closing) if (x.key === key) out.push({ layer: null, state: 'closing', users: [] });
    return out;
  }
  function trackClosing(key, promise) {
    const x = { key, promise: Promise.resolve(promise).then(() => {}, () => {}) };
    closing.add(x);
    x.promise.then(() => closing.delete(x));
    return promise;
  }
  async function settleKey(key) {
    let waited = false;
    for (;;) {
      const before = [...closing].filter((x) => x.key === key);
      if (!before.length) break;
      waited = true;
      await Promise.all(before.map((x) => x.promise));
    }
    if (waited) await wait(T.settleMs);
  }

  const attachConn = (c) => { const e = c.hubEntry; if (e) e.conn = c; };
  const detachConn = (c) => { const e = c.hubEntry; if (e && e.conn === c) e.conn = null; };
  function onTunnelFrame(c, cemi) {
    logFrame(c, 'in', cemi);
    for (const fn of [...c.listeners]) { try { fn(cemi); } catch { } }
    for (const s of [...subsOf(c)]) { try { s.onFrame?.(cemi); } catch { } }
  }
  const accessOf = async (tg) => {
    const own = (await secureAccess?.(tg)) ?? null;
    const extra = [...(tg.hubEntry?.subs ?? [])].filter((s) => typeof s.access === 'function');
    if (!extra.length) return own;
    const more = await Promise.all(extra.map((s) => Promise.resolve().then(s.access).catch(() => null)));
    return accessChain([own, ...more].flatMap((a) => accessList(a)).map(({ alternatives: _a, ...a }) => a));
  };
  const FILL = ['medium', 'apdu', 'deviceIa', 'hostIa', 'serial', 'mac', 'tunnelVersion', 'tunnels', 'addresses'];
  const empty = (v) => v === null || v === undefined || (Array.isArray(v) && !v.length);
  const fill = (e) => { if (e.conn) for (const [k, v] of Object.entries(e.info)) if (empty(e.conn[k])) e.conn[k] = v; };
  function enrich(e, tg) {
    if (e.kind !== 'tunnel') return;
    for (const k of FILL) if (!empty(tg[k]) && empty(e.info[k])) e.info[k] = tg[k];
    fill(e);
  }
  const tunnelLink = createTunnelLink({ busmon: false, T, createSocket, ...(openTcp && { openTcp }), secureAccess: accessOf, cloudConnect, logConn, logFrame, onFrame: onTunnelFrame, drop: lose, attach: attachConn, detach: detachConn, connectionsOf, openMgmt, trackClosing, settleKey });
  const tunnelBusmon = createTunnelLink({ busmon: true, T, createSocket, ...(openTcp && { openTcp }), secureAccess: accessOf, cloudConnect, logConn, logFrame, onFrame: onTunnelFrame, drop: lose, attach: attachConn, detach: detachConn, connectionsOf, openMgmt, trackClosing, settleKey });
  const usb = createUsbLink({ openUsb, makerName: usbMakerName, logConn, logFrame, onFrame: onTunnelFrame, drop: lose, attach: attachConn, detach: detachConn, trackClosing });
  const routing = createRoutingLink({ busmon: false, T, createSocket, routingSeen, routingKey, routingConfirmed, logConn, logFrame,
    record: (t, dir, c) => { for (const s of [...subsOf(c)]) if (!s.busmon) { try { s.onRouting?.(t, dir); } catch { } } },
    recordBusmonRaw: (cemi, c) => { for (const s of [...subsOf(c)]) if (s.busmon) { try { s.onBusmonRaw?.(cemi); } catch { } } },
    passive: (c) => ![...subsOf(c)].some((s) => !s.busmon),
    attach: attachConn, drop: lose });

  const tunnelProbe = createTunnelProbe({ createUdp: () => createSocket({ type: 'udp4' }), ...(openTcp && { openTcp }), timing: { probeMs: T.probeMs } });

  function disconnect(c) {
    c.closing = true;
    const entry = { promise: null, key: c.key };
    closing.add(entry);
    entry.promise = new Promise((resolve) => {
      let over = false;
      const timer = setTimeout(() => finish(), T.disconnectMs);
      timer.unref?.();
      function finish() { if (over) return; over = true; clearTimeout(timer); closeSocket(c.socket); closing.delete(entry); resolve(); }
      c.onDisconnected = finish;
      try { c.socket.send(Buffer.from(buildDisconnectRequest(c.channel, c.ctrl)), c.port, c.ip, (e) => { if (e) finish(); }); } catch { finish(); }
    });
  }
  function dropConn(c, code = null, detail = '', reason = 'switch') {
    if (!c) return;
    c.engine?.stop();
    c.secure?.stop();
    if (c.ready) { logConn(code ? 'lost' : 'closed', c, code ? { code } : {}); progLog('closed', c, { reason: code ? lostReason(c, code, detail) : closeReason(reason), ...(!code && c.hubEntry?.lastUser && { user: c.hubEntry.lastUser }) }); }
    if (c.kind === 'tunnel' && c.ready && c.closedByPeer) { }
    else if (c.kind === 'tunnel' && c.ready) disconnect(c);
    else if (c.kind === 'usb') usb.close(c);
    else if (c.connecting && c.onAbortConnect) { c.connecting = false; c.onAbortConnect(); }
    else closeSocket(c.socket);
    const wasReady = c.ready;
    c.ready = false;
    if (wasReady) for (const x of [...c.errListeners]) { c.errListeners.delete(x); try { x.fn(new BusError(code ?? 'closed', detail)); } catch { } }
    if (c.card?.pending?.owner === c) { const pe = c.card.pending; c.card.pending = null; pe.abort.abort(); }
  }
  function lose(c, code = null, detail = '', soft = false) {
    const e = c?.hubEntry;
    if (soft) { if (e && e.conn === c) for (const s of [...e.subs]) { try { s.onLoss?.(code ?? 'closed', detail, true); } catch { } } return; }
    if (!e || e.conn !== c) { dropConn(c, code, detail); return; }
    if (entries.get(e.id) === e) entries.delete(e.id);
    e.state = 'failed';
    dropConn(c, code, detail);
    e.conn = null;
    const subs = [...e.subs];
    e.subs.clear();
    for (const s of subs) { try { s.onLoss?.(code ?? 'closed', detail); } catch { } }
  }
  function closeEntry(e, reason) {
    if (entries.get(e.id) === e) entries.delete(e.id);
    e.state = 'closing';
    const c = e.conn;
    e.conn = null;
    dropConn(c, null, '', reason);
  }

  const secretOf = (tg) => (tg.kind === 'routing' && typeof routingKey === 'function' ? routingKey(tg) ?? null : null);
  const idOf = (tg, busmon, k) => {
    if (tg.kind !== 'routing') return `${busmon ? 'busmon' : 'link'}|${tg.key}${tg.cloud ? `|${tg.project ?? ''}` : ''}`;
    return `routing|${tg.key}|${tg.group ?? ''}|${k ? keyIdOf(k) : ''}`;
  };
  function handle(e, sub) {
    return {
      id: e.id, key: e.key, kind: e.kind, entry: e,
      get conn() { return e.conn; },
      get opening() { return e.state === 'opening' ? e.opening : null; },
      ready: e.opening,
      release(reason = 'stop', { logs = false } = {}) {
        if (!e.subs.delete(sub)) return;
        if (logs && e.conn) e.conn.logTail = true;
        if (e.subs.size) { if (e.kind === 'routing' && e.conn) routing.passivate(e.conn); return; }
        e.lastUser = nameOf(sub);
        e.lastReason = reason;
        if (e.state === 'open') { closeEntry(e, reason); return; }
        if (e.state === 'opening') {
          if (entries.get(e.id) === e) entries.delete(e.id);
          e.state = 'closing';
          const c = e.conn;
          e.abort.abort();
          if (c?.connecting && c.onAbortConnect) { c.connecting = false; c.onAbortConnect(); }
          const x = { key: e.key, promise: e.opening.then(() => {}, () => {}) };
          closing.add(x);
          x.promise.then(() => closing.delete(x));
        }
      },
    };
  }
  function attach(tg, sub) {
    const busmon = !!sub.busmon;
    const secret = secretOf(tg);
    const id = idOf(tg, busmon, secret);
    const have = entries.get(id);
    if (have && (have.state === 'opening' || have.state === 'open')) {
      have.subs.add(sub);
      enrich(have, tg);
      if (have.kind === 'routing' && have.conn) routing.activate(have.conn);
      return handle(have, sub);
    }
    const e = { id, key: tg.key, kind: tg.kind, busmon, subs: new Set([sub]), conn: null, state: 'opening', opener: sub, opening: null, abort: new AbortController(), lastReason: null, lastUser: null, info: {} };
    const taken = tg.kind === 'usb' && [...entries.values()].some((x) => x.key === tg.key && (x.state === 'opening' || x.state === 'open'));
    if (!taken) entries.set(id, e);
    e.opening = (async () => {
      if (taken) throw new BusError(busmon ? 'busmonitorBusy' : 'usbBusmonitor');
      let waited = false;
      for (;;) {
        const before = [...closing].filter((x) => x.key === tg.key);
        if (!before.length) break;
        waited = true;
        await Promise.all(before.map((x) => x.promise));
      }
      if (waited) await wait(T.settleMs);
      if (!e.subs.size || e.state !== 'opening') throw new BusError('closed');
      const t = { ...tg, hubEntry: e, uniqueSignal: e.abort.signal, ...((tg.cloud || tg.kind === 'usb') && { signal: e.abort.signal }) };
      await (tg.kind === 'routing' ? routing.open(t, { key: secret }) : tg.kind === 'usb' ? usb.open(t, busmon) : (busmon ? tunnelBusmon : tunnelLink).open(t));
    })();
    e.opening.then(() => {
      if (e.state !== 'opening') { if (e.conn) { const c = e.conn; e.conn = null; dropConn(c, null, '', e.lastReason ?? 'stop'); } return; }
      e.state = 'open';
      fill(e);
      if (!e.subs.size) closeEntry(e, e.lastReason ?? 'stop');
    }, (err) => {
      if (entries.get(e.id) === e) entries.delete(e.id);
      if (e.state === 'opening') e.state = 'failed';
      if (err && typeof err === 'object') err.opener = e.opener;
      if (err?.code === 'closed' && !e.conn) return;
      const failed = { code: err?.code ?? 'connect', detail: err?.detail ?? String(err?.message ?? err) };
      const o = e.opener;
      const failKey = `${tg.key}|${failed.code}|${failed.detail}`;
      if (!o || (o.lastFail !== failKey && !o.quiet?.(failed.code, o.lastFail))) { if (o) o.lastFail = failKey; progLog('failed', tg, { user: (() => { try { return o?.user?.(); } catch { return null; } })() ?? 'Gruppenmonitor', reason: failReason(failed.code, failed.detail) }); }
      if (o && !o.busmon && o.logs?.() && telegramLog) { try { if (telegramLog.enabled()) telegramLog.conn('open-failed', tg.key ?? '', failed); } catch { } }
    });
    return handle(e, sub);
  }

  async function reserve(key) {
    for (;;) {
      const busy = [
        ...[...entries.values()].filter((e) => e.key === key && e.kind === 'tunnel' && !e.busmon && e.state === 'opening').map((e) => e.opening.then(() => {}, () => {})),
        ...[...closing].filter((x) => x.key === key).map((x) => x.promise),
      ];
      if (!busy.length) break;
      await Promise.all(busy);
    }
    const c = [...entries.values()].find((e) => e.key === key && e.kind === 'tunnel' && !e.busmon && e.state === 'open')?.conn;
    if (c?.ready) return { standing: { protocol: c.tcp ? 'tcp' : 'udp', secure: !!c.secureSession }, release() {} };
    let done;
    trackClosing(key, new Promise((resolve) => { done = resolve; }));
    return { standing: null, release: () => done() };
  }

  return {
    reserve,
    drop: (c) => lose(c, 'closed', 'address'),
    attach,
    async settled() { let waited = false; while (closing.size) { waited = true; await Promise.all([...closing].map((e) => e.promise)); } if (waited) await wait(T.settleMs); },
    releasing(key) { for (const e of closing) if (e.key === key) return true; return false; },
    tunnelSend: (c, cemi, logIt = false) => (c.kind === 'usb' ? usb : c.hubEntry?.busmon ? tunnelBusmon : tunnelLink).send(c, cemi, logIt),
    usbInfo: (key) => usb.info(key),
    usbInfoUpdate: (key, patch) => usb.updateInfo(key, patch),
    openMgmt: (tg, o = {}) => (openMgmt ? openMgmt(tg, o.signal) : openInterfaceMgmt({ ip: tg.ip, port: tg.port, local: tg.local ?? null, nat: !!tg.nat, createSocket, timing: o.timing ?? {}, signal: o.signal, secure: o.secure ?? null })),
    routing,
    entries: () => [...entries.values()].map((e) => ({ id: e.id, key: e.key, kind: e.kind, busmon: e.busmon, state: e.state, subs: e.subs.size, ready: !!e.conn?.ready, users: [...e.subs].map(roleOf) })),
    uses() {
      const out = new Map();
      for (const e of entries.values()) {
        if (e.state !== 'open' || !e.conn?.ready || e.conn.closing) continue;
        const list = out.get(e.key) ?? new Map();
        for (const u of [...e.subs].map(roleOf)) list.set(`${u.kind}|${u.lane}`, u);
        out.set(e.key, list);
      }
      return Object.fromEntries([...out].map(([key, list]) => [key, [...list.values()]]));
    },
    connectionsOf: (key) => connectionsOf(key),
    noteReset(key, o) { tunnelLink.noteReset(key, o); },
    probe: (tg) => tunnelProbe({ ip: tg?.ip, port: tg?.port, protocol: tg?.protocol ?? null }),
    holds(key) { for (const e of entries.values()) if (e.key === key && e.kind !== 'routing' && (e.state === 'open' || e.state === 'opening')) return true; return false; },
    T,
  };
}
