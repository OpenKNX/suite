import dgram from 'node:dgram';
import os from 'node:os';
import { iaText, KNXIP_MULTICAST } from '../../../shared/core/knxip.js';
import { buildDisconnectRequest, buildRoutingIndication } from '../../../shared/core/knxip-tunnel.js';
import { TUNNEL_TIMING } from '../../../shared/server/knxip/tunnel-engine.js';
import { parseCemi, buildGroupCemi, CEMI } from '../../../shared/core/cemi.js';
import { parseBusmon } from '../../core/busmonitor.js';
import { DEFAULT_MAX_TELEGRAMS } from '../../../shared/core/diagnostics-settings.js';
import { IP_SECURE_TIMING } from '../../../shared/server/knx-secure/ip-secure-tunnel.js';
import { createRoutingSeen, ownOf } from '../../../shared/core/knxip-routing.js';
import { createTelegramRing } from './telegram-ring.js';
import { keyIdOf } from './routing-secure.js';
import { BusError, wait, closeSocket } from './bus-util.js';
import { TAG, EVENTS, confirmFailed, createTelegramView } from './bus-telegrams.js';
import { targetFromSearch } from './bus-target.js';
import { createTunnelLink } from './bus-tunnel.js';
import { createRoutingLink, routingCardKey } from './bus-routing.js';
import { createRoutingOwn } from './bus-routing-own.js';
import { connectionText, closeReason, lostReason, failReason, targetText, openedDetail } from './connection-log.js';

export { BusError };
export { createRoutingSeen };

export const BUS_TIMING = { checkMs: 3000, connectMs: 3000, lateConnectMs: 10000, disconnectMs: 1000, settleMs: 200, ...TUNNEL_TIMING,
  routingGapMs: 20, routingListenMs: 1500, routingProbeMs: 700, routingSyncMs: 3000, secure: IP_SECURE_TIMING };
const FATAL = new Set(['busmonitorUnsupported', 'busmonitorRouter', 'busmonitorBusy', 'secureNoAccess', 'secureNeedsTcp', 'secureLogin', 'secureServer']);

export const sameLink = (a, b, forIa = null) => typeof a?.key !== 'function' || typeof b?.key !== 'function' || a.key() === b.key(undefined, { forIa });

export function createBus({ monitor, createSocket = (o) => dgram.createSocket(o), timing = {}, mode = 'group', capacity = DEFAULT_MAX_TELEGRAMS, onGroupValue = null, targetKey = null, chosenKey = null, choiceKey = null, holder = mode, routingSeen = createRoutingSeen(), reserved = null, telegramLog = null, routingKey = null, routingGroup = null, routingConfirmed = null, routingMissing = null, secureAccess = null, secureKeys = null, log = null } = {}) {
  const T = { ...BUS_TIMING, ...timing };
  const busmon = mode === 'busmon';
  const peers = [];
  const watched = [];
  let waitingRelease = false;
  const closing = new Set();
  let running = false;
  let startedAt = null;
  let lastLink = null;
  let stoppedAt = null;
  let leased = false;
  const job = { count: 0, ia: null, pinKey: null, group: null, project: null };
  const wantedGroup = (forIa = null) => forIa?.group ?? (job.count > 0 ? job.group : null) ?? (rec.key && running && !leased ? rec.group : null) ?? (typeof routingGroup === 'function' ? routingGroup() : null) ?? KNXIP_MULTICAST;
  const rec = { key: null, choice: null, group: null };
  const unbind = () => { rec.key = null; rec.choice = null; rec.group = null; };
  const known = new Map();
  let conn = null;
  let opening = null;
  let openingKey = null;
  let error = null;
  let check = null;
  let starting = null;
  let tail = false;
  const tlogOn = () => !!telegramLog && !busmon && (holder === 'tools' || job.count > 0 || tail) && telegramLog.enabled();
  const ownText = (c) => { const x = c.kind === 'routing' ? ownOf(c.card) : c.ia; return Number.isInteger(x) ? iaText(x) : ''; };
  function logFrame(c, dir, cemi) { if (tlogOn()) { try { telegramLog.frame({ dir, cemi, conn: c.key, own: ownText(c) }); } catch { } } }
  const userName = () => (holder === 'tools' ? 'Werkzeuge' : busmon || holder === 'busmon' ? 'Busmonitor' : job.count > 0 || tail ? 'Werkzeuge (Gruppenmonitor-Verbindung)' : 'Gruppenmonitor');
  let lastFail = null;
  let haltReason = null;
  function progLog(event, c, fields = {}) {
    if (!log) return;
    try { log(connectionText(event, { user: c.logUser ?? userName(), target: targetText(c), channel: c.channel, ...fields })); } catch { }
  }
  function logConn(event, c, fields) {
    if (event === 'opened' && c) { c.logUser = userName(); lastFail = null; progLog('opened', c, { detail: openedDetail(c) }); }
    if (tlogOn()) { try { telegramLog.conn(event, c?.key ?? '', fields); } catch { } } }
  const ring = createTelegramRing({ capacity, slotBytes: busmon ? 48 : 32 });

  function record(t, dir) {
    if (leased) return;
    ring.push(Date.now(), dir === 'out' ? TAG.out : TAG.in, t.raw);
    if (onGroupValue && running && !busmon && t.group && !confirmFailed(t)) { try { onGroupValue(t, dir); } catch { } }
  }

  function recordBusmon(cemi) {
    if (parseBusmon(cemi)) ring.push(Date.now(), TAG.in, cemi);
  }

  function recordEvent(event) {
    ring.push(Date.now(), TAG.event + EVENTS.indexOf(event), []);
  }

  const view = createTelegramView({ ring, busmon });

  const targetKeyOf = (st, forIa = null) => (targetKey ? targetKey(st, { forIa }) : st.active) ?? null;
  const choiceOf = (st) => (choiceKey ? choiceKey(st) ?? null : targetKeyOf(st));
  function wantKey(st, forIa = null) {
    if (job.count > 0 && job.pinKey) return job.pinKey;
    if (rec.key && running && !leased) {
      if (choiceOf(st) === rec.choice) return rec.key;
      unbind();
    }
    return targetKeyOf(st, forIa ?? (job.count > 0 ? job.ia : null));
  }
  const holdsKey = () => (conn && !conn.closing ? conn.key : null) ?? openingKey;
  const waiting = () => !!rec.key && running && !leased && !(conn?.ready && !conn.closing);
  function target(st = monitor?.state?.() ?? {}, forceKey = null, forIa = null) {
    const key = forceKey ?? wantKey(st, forIa);
    if (!key) return null;
    const tg = targetFromSearch(st, key, known);
    const project = forIa?.project ?? (job.count > 0 ? job.project : null) ?? null;
    return tg?.kind === 'routing' ? { ...tg, group: wantedGroup(forIa), ...(project && { project }) } : tg;
  }

  const attach = (c) => { conn = c; };
  const detach = (c) => { if (conn === c) conn = null; };
  function onTunnelFrame(c, cemi) {
    logFrame(c, 'in', cemi);
    for (const fn of [...c.listeners]) { try { fn(cemi); } catch { } }
    if (busmon) { recordBusmon(cemi); return; }
    const t = parseCemi(cemi);
    if (t && (t.kind === 'ind' || t.kind === 'con'))
      record(t, t.kind === 'con' ? 'out' : 'in');
  }
  const tunnel = createTunnelLink({ busmon, T, createSocket, secureAccess, logConn, logFrame, onFrame: onTunnelFrame, drop, attach, detach });
  const routing = createRoutingLink({ busmon, T, createSocket, routingSeen, routingKey, routingConfirmed, logConn, logFrame, record, recordBusmonRaw: (cemi) => { ring.push(Date.now(), TAG.in, cemi); }, attach });
  const routingAddress = createRoutingOwn({ T, routingSend: routing.send });
  const secureChanged = (c, tg) => { const k = typeof routingKey === 'function' ? routingKey(tg) : null; return (k ? keyIdOf(k) : null) !== (c.keyId ?? null); };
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
  function drop(c, code = null, detail = '', reason = 'switch') {
    if (!c) return;
    c.engine?.stop();
    c.secure?.stop();
    if (c.ready) { logConn(code ? 'lost' : 'closed', c, code ? { code } : {}); progLog('closed', c, { reason: code ? lostReason(c, code, detail) : closeReason(reason) }); }
    if (c.kind === 'tunnel' && c.ready && c.closedByPeer) { }
    else if (c.kind === 'tunnel' && c.ready) disconnect(c);
    else if (c.connecting && c.onAbortConnect) { c.connecting = false; c.onAbortConnect(); }
    else closeSocket(c.socket);
    const wasReady = c.ready;
    c.ready = false;
    if (wasReady) for (const x of [...c.errListeners]) { c.errListeners.delete(x); try { x.fn(new BusError(code ?? 'closed', detail)); } catch { } }
    if (c.card?.pending?.owner === c) { const pe = c.card.pending; c.card.pending = null; pe.abort.abort(); }
    if (conn === c) { conn = null; if (code) error = { code, detail }; }
  }

  function endOccupied(by) {
    if (!leased) { recordEvent('stop'); stoppedAt = Date.now(); }
    running = false;
    leased = false;
    unbind();
    clearInterval(check);
    check = null;
    drop(conn, null, '', 'occupied');
    error = { code: 'occupied', detail: by };
  }

  function setError(e) {
    if (waiting() && error && !FATAL.has(e.code)) return;
    error = e;
  }

  function tickFailed(e) {
    try { if (!conn?.ready) setError(e instanceof BusError ? { code: e.code, detail: e.detail } : { code: 'connect', detail: '' }); } catch { }
  }

  async function ensure() {
    if (!running || opening) return;
    const st = monitor?.state?.() ?? {};
    if (job.count > 0 && conn?.ready && !conn.closing) return;
    if (conn?.ready && !conn.closing && chosenKey && chosenKey(st) === conn.key && !(conn.kind === 'routing' && secureChanged(conn, conn))) return;
    const decided = choiceOf(st);
    const want = wantKey(st);
    if (conn?.ready && !conn.closing && rec.key && want === rec.key && conn.key === rec.key && !(conn.kind === 'routing' && secureChanged(conn, conn))) return;
    const tg = target(st, want);
    if (!tg) { if (conn) drop(conn); setError({ code: 'none', detail: '' }); return; }
    if (conn && conn.key === tg.key && conn.ready && !(conn.kind === 'routing' && (secureChanged(conn, tg) || conn.group !== tg.group))) return;
    if (conn) drop(conn);
    const shared = tg.kind === 'routing';
    const leaving = shared ? [] : [...peers, ...watched].filter((p) => p.releasing?.(tg.key));
    if (leaving.length) {
      if (!waitingRelease) {
        waitingRelease = true;
        Promise.all(leaving.map((p) => p.settled())).catch(() => {}).then(() => { waitingRelease = false; if (running) ensure().catch(() => {}); });
      }
      return;
    }
    const other = shared ? null : [...peers, ...watched].find((p) => p.holds() === tg.key);
    if (other) { endOccupied(other.holderId()); return; }
    openingKey = tg.key;
    opening = (tg.kind === 'routing' ? routing.open(tg) : tunnel.open(tg))
      .then(() => {
        error = null;
        if (job.count > 0 && tg.kind === 'routing' && job.group === null) job.group = tg.group;
        if (job.count > 0 && job.pinKey === null) job.pinKey = tg.key;
        if (running && !leased && !rec.key) { rec.key = tg.key; rec.choice = decided; rec.group = tg.kind === 'routing' ? tg.group : null; }
      })
      .catch((e) => {
        const failed = { code: e.code ?? 'connect', detail: e.detail ?? String(e?.message ?? e) };
        setError(failed);
        logConn('open-failed', tg, { code: failed.code, detail: failed.detail });
        const failKey = `${tg.key}|${failed.code}|${failed.detail}`;
        if (failKey !== lastFail) { lastFail = failKey; progLog('failed', tg, { user: userName(), reason: failReason(failed.code, failed.detail) }); }
        if (FATAL.has(failed.code) || (running && !leased && job.count === 0 && !rec.key)) { if (running && !leased) stoppedAt = Date.now(); running = false; unbind(); clearInterval(check); check = null; }
      })
      .finally(() => {
        const was = openingKey;
        opening = null; openingKey = null;
        if (!running && conn) drop(conn, null, '', 'stop');
        else if (running && (target()?.key ?? null) !== was) ensure().catch(() => {});
      });
    await opening;
  }

  return {
    async start() {
      if (running) {
        if (leased && conn?.ready && !conn.closing && !rec.key) { rec.key = conn.key; rec.choice = choiceOf(monitor?.state?.() ?? {}); rec.group = conn.kind === 'routing' ? conn.group : null; }
        if (leased) startedAt = Date.now();
        stoppedAt = null;
        leased = false;
        return this.status();
      }
      while (!running && starting) await starting;
      if (running) return this.start();
      let startDone; starting = new Promise((resolve) => { startDone = resolve; });
      try {
      error = null;
      lastFail = null;
      const own = this.key();
      const others = [...new Set([...peers, ...watched])];
      const shared = own?.startsWith('routing:') ?? false;
      const wait4 = others.filter((p) => watched.includes(p) || (own !== null && !shared && p.releasing?.(own)));
      if (wait4.length) { await Promise.all(wait4.map((p) => p.settled())); }
      const other = own === null || shared ? null : others.find((p) => p.holds() === own || (p.active?.() && p.key() === own));
      if (other) throw new BusError('occupied', other.holderId());
      running = true;
      } finally { starting = null; startDone(); }
      startedAt = Date.now(); stoppedAt = null; lastLink = null;
      check = setInterval(() => { ensure().catch(tickFailed); }, T.checkMs);
      check.unref?.();
      await ensure();
      return this.status();
    },
    stop() {
      if (running && !leased) { recordEvent('stop'); stoppedAt = Date.now(); }
      running = false;
      leased = false;
      unbind();
      clearInterval(check);
      check = null;
      const why = haltReason ?? 'stop'; haltReason = null;
      drop(conn, null, '', why);
      error = null;
      return this.status();
    },
    clear() { ring.clear(); return this.status(); },
    setCapacity(n) { ring.resize(n); },
    exclude(other) { if (other && other !== this && !peers.includes(other)) peers.push(other); },
    watch(other) { if (other && other !== this && !watched.includes(other)) watched.push(other); },
    holderId() { return holder; },
    async settled() {
      if (closing.size) { await Promise.all([...closing].map((e) => e.promise)); await wait(T.settleMs); }
    },
    status(snap, { forIa = null } = {}) {
      const st = snap ?? monitor?.state?.() ?? {};
      const tg = target(st, null, forIa);
      if (conn?.ready) lastLink = { kind: conn.kind, name: conn.name, ...(conn.kind === 'tunnel' && { ip: conn.ip, port: conn.port, transport: conn.tcp ? 'tcp' : 'udp', nat: !!conn.nat, ...(conn.serial && { serial: conn.serial }), ...(conn.mac && { mac: conn.mac }) }) };
      const run = { link: lastLink, startedAt: startedAt === null ? null : new Date(startedAt).toISOString(), stoppedAt: stoppedAt === null || running ? null : new Date(stoppedAt).toISOString(), host: os.hostname() };
      const buffer = { lastId: ring.lastId, count: ring.length, capacity: ring.capacity, received: ring.received, dropped: ring.dropped };
      const own = tg?.kind === 'routing' ? ownOf(conn?.ready && !conn.closing && conn.kind === 'routing' && conn.key === tg.key ? conn.card : routingSeen.card(routingCardKey(tg))) : null;
      const targetOf = () => (!tg ? null : tg.kind === 'routing' ? { key: tg.key, kind: tg.kind, group: conn?.ready && !conn.closing && conn.key === tg.key && conn.group ? conn.group : tg.group, ia: own !== null ? iaText(own) : null, addresses: own !== null ? [iaText(own)] : [] }
        : tg.kind !== 'tunnel' ? { key: tg.key, kind: tg.kind }
        : { key: tg.key, kind: tg.kind, name: tg.name, tunnels: tg.tunnels ?? [], addresses: tg.addresses ?? [], interfaceIa: Number.isInteger(tg.deviceIa) ? iaText(tg.deviceIa) : null, medium: tg.medium ?? null,
          ia: conn?.ready && conn.key === tg.key && Number.isInteger(conn.ia) ? iaText(conn.ia) : null });
      const use = { inUse: job.count > 0 && !!conn?.ready && !conn.closing, linkKey: conn?.ready && !conn.closing ? conn.key : null, jobKey: job.count > 0 ? (job.pinKey ?? holdsKey()) : null };
      if (leased) return { mode, running: false, connected: false, connection: null, target: targetOf(), error: null, waiting: false, ...use, ...buffer, ...run, link: null, startedAt: null, stoppedAt: null };
      return { mode, running, connected: !!conn?.ready, waiting: waiting(), ...use, connection: conn ? { key: conn.key, kind: conn.kind, name: conn.name, ia: !busmon && conn.kind === 'routing' ? (ownOf(conn.card) !== null ? iaText(ownOf(conn.card)) : null) : conn.ia !== null && conn.ia !== undefined && !busmon ? iaText(conn.ia) : null,
        ...(conn.secure ? { secure: { synced: conn.synced, ...conn.secureStats } } : {}) } : null,
        target: targetOf(), error, ...buffer, ...run };
    },
    telegrams(since = 0, limit = Infinity) {
      let keys = null;
      let have = false;
      const keysOf = () => { if (!have) { keys = secureKeys?.() ?? null; have = true; } return keys; };
      return ring.since(since, limit).map((e) => view.telegramOf(e, keysOf)).filter(Boolean);
    },
    async send({ ga, service, data = [], small = false, project = null }) {
      if (busmon) throw new BusError('passive');
      const c = conn;
      if (!c?.ready) throw new BusError('notConnected');
      if (c.kind === 'routing') {
        const src = await routingAddress.own(c, { reserved: typeof reserved === 'function' ? reserved(project) : reserved, signal: null });
        const cemi = buildGroupCemi({ code: CEMI.L_DATA_IND, src, dst: ga, service, data, small });
        await routing.datagram(c, buildRoutingIndication(cemi), routing.conflictGuard(c, src));
        record(parseCemi(cemi), 'out');
        return;
      }
      await tunnel.send(c, buildGroupCemi({ code: CEMI.L_DATA_REQ, src: 0, dst: ga, service, data, small }));
    },
    close(reason = 'exit') { haltReason = reason; this.stop(); },
    active() { return running; },
    reconcile() { if (running) ensure().catch(() => {}); },
    key(snap, { forIa = null } = {}) { return target(snap, null, forIa)?.key ?? null; },
    targetFor(key) { const tg = key ? target(undefined, key) : null; return tg ? { key: tg.key, kind: tg.kind, ...(tg.kind === 'tunnel' && { medium: tg.medium ?? null, interfaceIa: Number.isInteger(tg.deviceIa) ? iaText(tg.deviceIa) : null }) } : null; },
    bound() {
      if (job.count > 0) return job.pinKey ?? holdsKey();
      return rec.key && running && !leased ? rec.key : null;
    },
    holds() { return holdsKey(); },
    jobs() { return job.count; },
    routingGroup() { return conn?.kind === 'routing' && conn.ready && !conn.closing ? conn.group : wantedGroup(); },
    releasing(key) { for (const e of closing) if (e.key === key) return true; return false; },
    async acquire({ key = null, forIa = null } = {}) {
      if (busmon) throw new BusError('passive');
      job.count++;
      if (job.count === 1) { job.ia = forIa ?? null; job.group = forIa?.group ?? null; job.project = forIa?.project ?? null; }
      if (key && job.count === 1) job.pinKey = key;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        if (--job.count > 0) return;
        job.pinKey = null; job.ia = null; job.group = null; job.project = null;
        if (leased) { tail = true; haltReason = 'job'; try { this.stop(); } finally { tail = false; } }
        else if (running) ensure().catch(() => {});
      };
      try {
        while (!running && starting) await starting;
        if (!running) {
          leased = true;
          await this.start();
          if (!running && error) throw new BusError(error.code, error.detail);
        }
        await opening;
        if (job.pinKey === null && job.count > 0) job.pinKey = conn && !conn.closing ? conn.key : null;
        if (conn?.kind === 'routing' && !conn.closing && routingMissing?.(conn)) throw new BusError('routingKeyMissing');
        if (conn) logConn('acquired', conn, { sharedWithGroupMonitor: !leased && holder === 'group' ? 1 : null });
      } catch (e) { release(); throw e; }
      return { release };
    },
    async ownAddress({ reserved: res = reserved, signal = null } = {}) {
      if (busmon) throw new BusError('passive');
      const c = conn;
      if (!c?.ready) throw error ? new BusError(error.code, error.detail) : new BusError('notConnected');
      if (c.kind === 'tunnel') return c.ia;
      const own = await routingAddress.own(c, { reserved: typeof res === 'function' ? res() : res, signal });
      logConn('own-address', c, { ia: iaText(own) });
      return own;
    },
    link() {
      if (busmon) throw new BusError('passive');
      const c = conn;
      if (!c?.ready) throw error ? new BusError(error.code, error.detail) : new BusError('notConnected');
      if (c.kind === 'routing') {
        const own = ownOf(c.card);
        if (own === null) throw new BusError('ownAddress');
        c.card.own.ts = Date.now();
        const tg = target();
        const guard = routing.conflictGuard(c, own);
        return {
          ia: own, confirms: false, routing: true, maxApdu: 254, maxApduVia: 'ip', interfaceIa: null, endpoint: null,
          routers: (tg && tg.key === c.key ? tg.routers : c.routers) ?? [],
          send: (cemi) => {
            if (c.card.own?.ia === own) c.card.own.ts = Date.now();
            return c.ready ? routing.send(c, cemi, own, guard, true) : Promise.reject(new BusError('closed'));
          },
          listen: (fn, onError) => {
            c.listeners.add(fn);
            const e = typeof onError === 'function' ? { ia: own, fn: onError } : null;
            if (e) { c.errListeners.add(e); const x = !c.ready ? { err: new BusError('closed') } : c.card.conflicts.get(own); if (x) setImmediate(() => { if (!c.errListeners.delete(e)) return; try { onError(x.err); } catch { } }); }
            return () => { c.listeners.delete(fn); if (e) c.errListeners.delete(e); };
          },
          stats: () => ({ lost: c.lost }),
        };
      }
      const tg = target();
      const fresh = tg && tg.key === c.key ? tg : c;
      return {
        ia: c.ia,
        maxApdu: fresh.apdu ?? null,
        interfaceIa: fresh.deviceIa ?? null,
        medium: c.medium ?? null,
        tunnelVersion: fresh.tunnelVersion ?? null,
        feature: (id, ms) => (c.ready && c.engine ? c.engine.featureGet(id, ms) : Promise.resolve(null)),
        endpoint: { key: c.key, ip: c.ip, port: c.port, local: c.local ?? null, nat: !!c.nat, serial: fresh.serial ?? c.serial ?? null, hostIa: fresh.hostIa ?? c.hostIa ?? null, securedMgmt: !!(fresh.securedMgmt ?? c.securedMgmt) },
        send: (cemi) => (c.ready ? tunnel.send(c, cemi, true) : Promise.reject(new BusError('closed'))),
        listen: (fn, onError) => {
          c.listeners.add(fn);
          const e = typeof onError === 'function' ? { ia: null, fn: onError } : null;
          if (e) { c.errListeners.add(e); if (!c.ready) setImmediate(() => { if (c.errListeners.delete(e)) { try { onError(new BusError('closed')); } catch { } } }); }
          return () => { c.listeners.delete(fn); if (e) c.errListeners.delete(e); };
        },
      };
    },
  };
}
