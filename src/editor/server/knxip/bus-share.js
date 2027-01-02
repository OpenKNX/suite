import { targetFromSearch } from './bus-target.js';
import { BusError } from './bus-util.js';
import { transportControl, createTransportClaims, foreignFrame } from './transport-claims.js';
import { parseLData } from '../../../shared/core/line-scan.js';

const OWN_TRY = new Set(['secureNoAccess', 'secureLogin', 'secureServer', 'secureNeedsTcp', 'timeout', 'connect']);
const SILENT = new Set(['heartbeat', 'sequence', 'tcp', 'session']);
const TPCI_CONNECT = 0x80;
const TPCI_DISCONNECT = 0x81;

export function createBusShare({ hub, monitor = null }) {
  const known = new Map();
  const lastFail = new Map();

  function targetOf(connection, local) {
    const { key, label, ip, port } = connection;
    let found = null;
    try { found = targetFromSearch(monitor?.state?.() ?? {}, key, known); } catch { }
    const base = found ?? { key, kind: 'tunnel', manual: false, name: ip, ip, port, router: false, secured: false, securedMgmt: false, tunnels: [], addresses: [] };
    return {
      ...base,
      name: base.name && base.name !== ip ? base.name : label ?? ip,
      nat: base.manual ? !!base.nat : !!connection.nat,
      protocol: base.protocol ?? connection.protocol ?? null,
      local: base.local ?? local ?? null,
      router: !!base.router || !!connection.router,
      secured: !!base.secured || !!connection.secured,
      securedMgmt: !!base.securedMgmt || !!connection.securedMgmt,
      serial: base.serial ?? connection.serial ?? null,
      hostIa: base.hostIa ?? connection.hostIa ?? null,
      apdu: base.apdu ?? connection.apdu ?? null,
      deviceIa: base.deviceIa ?? connection.deviceIa ?? null,
    };
  }

  async function join(o) {
    const { connection, monitor: mode = 'group', user = 'Gruppenmonitor', role = null, secure = null, onFrame = null, onLost = () => {}, signal = null, now = Date.now } = o;
    if (signal?.aborted) throw new BusError('closed');
    const busmon = mode === 'bus';
    const failId = `${user}|${connection.key}|${mode}`;
    const listeners = new Set();
    const errListeners = new Set();
    let conn = null;
    let handle = null;
    let claims = null;
    let over = false;
    let lostAs = null;
    const claimsOfEntry = () => { claims ??= (handle.entry.transportClaims ??= createTransportClaims()); return claims; };
    function followClaims(cemi) {
      if (!claims) return;
      const f = parseLData(cemi);
      if (!f || f.group) return;
      if (f.kind === 'ind' && f.tpci === TPCI_DISCONNECT && f.dst === conn?.ia) claims.release(f.src, sub);
      else if (f.kind === 'con' && f.tpci === TPCI_CONNECT && f.ok === false) claims.release(f.dst, sub);
    }
    const sub = {
      busmon,
      get lastFail() { return lastFail.get(failId) ?? null; },
      set lastFail(v) { lastFail.set(failId, v); },
      user: () => user,
      logs: () => false,
      role: () => role ?? { kind: null, lane: null },
      ...(secure && { access: () => secure.resolve() }),
      onFrame(cemi) {
        if (over) return;
        conn ??= handle?.conn ?? null;
        onFrame?.(cemi);
        if (listeners.size && !foreignFrame(cemi, claimsOfEntry(), sub)) for (const fn of [...listeners]) { try { fn(cemi); } catch { } }
        followClaims(cemi);
      },
      onLoss(code, detail, soft = false) {
        if (over || soft) return;
        over = true;
        claims?.releaseAll(sub);
        const why = code === 'closed' && !detail && conn?.closedByPeer ? 'interface' : detail;
        lostAs = new BusError(code, detail);
        for (const fn of [...errListeners]) { errListeners.delete(fn); try { fn(new BusError(code, detail)); } catch { } }
        listeners.clear();
        onLost(code, why, code === 'closed' && SILENT.has(why) ? conn?.aliveAt ?? now() : now());
      },
    };
    handle = hub.attach(targetOf(connection, o.local), sub);
    let onAbort = null;
    try {
      await Promise.race([handle.ready, new Promise((_, reject) => { onAbort = () => reject(new BusError('closed')); signal?.addEventListener('abort', onAbort, { once: true }); })]);
    } catch (e) {
      over = true;
      handle.release('stop');
      if (e && typeof e === 'object') e.foreign = !!e.opener && e.opener !== sub;
      throw e;
    } finally { signal?.removeEventListener('abort', onAbort); }
    conn ??= handle.conn;
    if (!conn) { handle.release('stop'); throw new BusError('closed'); }
    const open = () => !over && !!conn.ready && !conn.closing;
    return {
      get ia() { return conn.ia; },
      transport: conn.tcp ? 'tcp' : 'udp',
      secure: !!conn.secureSession,
      isOpen: open,
      send(cemi) {
        if (!open()) return Promise.reject(new BusError('closed'));
        let t = null;
        try { t = transportControl(cemi); } catch { t = null; }
        if (t?.kind === 'disconnect') claims?.release(t.ia, sub);
        else if (t && !claimsOfEntry().claim(t.ia, sub)) return Promise.reject(new BusError('targetInUse', `${t.ia >> 12}.${(t.ia >> 8) & 15}.${t.ia & 255}`));
        return hub.tunnelSend(conn, cemi, false);
      },
      listen(fn, onError) {
        listeners.add(fn);
        if (typeof onError === 'function') {
          errListeners.add(onError);
          if (!open()) setImmediate(() => { if (errListeners.delete(onError)) { try { onError(lostAs ?? new BusError('closed')); } catch { } } });
        }
        return () => { listeners.delete(fn); errListeners.delete(onError); };
      },
      close: async () => {
        over = true;
        listeners.clear();
        errListeners.clear();
        claims?.releaseAll(sub);
        const entry = handle.entry;
        handle.release('stop');
        if (entry.state !== 'open') await hub.settled();
      },
    };
  }

  return {
    async open(o) {
      try { return await join(o); } catch (e) {
        if (!e?.foreign || !OWN_TRY.has(e.code) || o.signal?.aborted) throw e;
        return join(o);
      }
    },
    uses: () => hub.uses(),
    isOpen: (key) => hub.entries().some((e) => e.key === key && e.kind === 'tunnel' && e.state === 'open'),
    reserve: (ip, port) => hub.reserve(`tunnel:${ip}:${port}`),
  };
}
