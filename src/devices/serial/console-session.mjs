import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { openConsoleLink } from './console-link.mjs';
import { openNetLink, isDeviceAddress, netAddressOf } from './console-net-link.mjs';
import { checkKeys, MAX_KEYS } from '../usb/console-text.mjs';
import { posixResetRisk } from '../usb/usb-ids.mjs';

export const CHUNK = 16 * 1024;
export const LOG_MAX = 32 * 1024;
const LOG_PATHS = 16;
export const MAX_LINE = 255;

const LINE = /^[ -~]*$/;
const pathOf = (deviceId) => `net:${deviceId}`;

export { MAX_KEYS };

const identityOf = (d) => `${d.vendorId}:${d.productId}:${d.usbSerial ?? ''}`;

export function consoleBytes(data) {
  const r = checkKeys(data);
  if (!r.ok) throw new ManagedError(400, 'badKeys', N_('Die Eingabe ist leer, zu lang oder enthält nicht erlaubte Zeichen'));
  return new TextEncoder().encode(r.data);
}

export function createConsoleHub({
  serialList, send = () => {}, openLink = openConsoleLink, platform = process.platform, conflict = () => null, discovery = null, openNet = openNetLink, netOptions = {}, beforeNet = () => {}, addressOk = netOptions.addressOk ?? isDeviceAddress, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  flushMs = 50, maxBytesPerSec = 256 * 1024, maxKeysPerSec = 1024, reconnectMs = 30000, retryMs = 1000, newId = () => `con-${Math.random().toString(36).slice(2, 10)}`,
} = {}) {
  const sessions = new Map();
  const logs = new Map();
  let alive = true;
  const shutdown = new AbortController();

  const byPath = (path) => [...sessions.values()].find((s) => s.path === path) ?? null;
  const portOf = (s) => serialList?.list().find((d) => d.path === s.path) ?? null;
  const deviceOf = (id) => discovery?.list().find((d) => d.id === id && netAddressOf(d, addressOk)) ?? null;
  const targetOf = (s) => (s.net ? deviceOf(s.net.device) : portOf(s));
  const emit = (s, data) => send('console', { id: s.id, path: s.path, ...s.net, ...data });
  const timer = (fn, ms) => { const h = setTimer(fn, ms); h?.unref?.(); return h; };
  const status = (s, state, extra = {}) => { if (state !== 'busy') s.state = state; emit(s, { type: 'status', state, ...extra }); };

  function flush(s) {
    clearTimer(s.flushTimer);
    s.flushTimer = null;
    if (!s.pending && !s.dropped) return;
    let text = s.pending;
    const dropped = s.dropped;
    s.pending = '';
    s.dropped = 0;
    if (!text) { emit(s, { type: 'data', text: '', dropped }); return; }
    for (let i = 0; i < text.length; i += CHUNK) {
      emit(s, { type: 'data', text: text.slice(i, i + CHUNK), ...(i === 0 && dropped ? { dropped } : {}) });
    }
  }

  function remember(s, chunk) {
    let log = logs.get(s.path);
    if (!log || log.identity !== s.identity) {
      log = { identity: s.identity, text: '', at: now() };
      logs.delete(s.path);
      logs.set(s.path, log);
      if (logs.size > LOG_PATHS) logs.delete(logs.keys().next().value);
    }
    log.text = (log.text + chunk).slice(-LOG_MAX);
    log.at = now();
  }

  function push(s, bytes) {
    const t = now();
    if (t - s.windowStart >= 1000) { s.windowStart = t; s.windowBytes = 0; }
    if (s.windowBytes + bytes.length > maxBytesPerSec) { s.dropped += bytes.length; } else {
      s.windowBytes += bytes.length;
      const chunk = s.decoder.decode(bytes, { stream: true });
      s.pending += chunk;
      if (chunk) remember(s, chunk);
    }
    if (s.pending.length >= CHUNK) flush(s);
    else if (!s.flushTimer) s.flushTimer = timer(() => flush(s), flushMs);
  }

  async function connect(s, target) {
    const holder = { opened: null, link: null, early: [], endedWith: null };
    const on = {
      onData: (bytes) => { if (!holder.link) holder.early.push(bytes); else if (s.link === holder.link) push(s, bytes); },
      onEnd: (reason) => { if (!holder.link) holder.endedWith = reason; else if (s.link === holder.link) lose(s, reason); },
    };
    holder.opened = s.net
      ? await openNet({ ...netOptions, address: netAddressOf(target, addressOk), signal: shutdown.signal, ...on })
      : await openLink({ path: s.path, chip: target.chip ?? null, kind: target.kind ?? null, platform, ...on });
    return holder;
  }
  function adopt(s, holder) {
    holder.link = holder.opened;
    s.link = holder.opened;
    for (const bytes of holder.early.splice(0)) push(s, bytes);
    if (holder.endedWith !== null) lose(s, holder.endedWith);
  }

  function stopRecovery(s) {
    clearTimer(s.retryTimer);
    clearTimer(s.giveUpTimer);
    s.retryTimer = null;
    s.giveUpTimer = null;
  }

  function lose(s, reason) {
    if (!sessions.has(s.id) || s.state === 'lost') return;
    const link = s.link;
    s.link = null;
    Promise.resolve().then(() => link?.close()).catch(() => {});
    flush(s);
    status(s, 'lost', { reason: String(reason ?? '') });
    s.giveUpTimer = timer(() => finish(s, s.net ? 'unreachable' : s.busyShown && portOf(s) ? 'busy' : 'unplugged'), reconnectMs);
    s.retryTimer = timer(() => retry(s), retryMs);
  }

  async function retry(s) {
    clearTimer(s.retryTimer);
    s.retryTimer = null;
    if (!alive || !sessions.has(s.id) || s.state !== 'lost' || s.reopening) return;
    const target = targetOf(s);
    if (target && !s.net && identityOf(target) !== s.identity) { finish(s, 'changed'); return; }
    if (target && (s.net || !conflict(s.path))) {
      s.reopening = true;
      try {
        const holder = await connect(s, target);
        if (!alive || !sessions.has(s.id)) { holder.opened.close(); return; }
        stopRecovery(s);
        status(s, 'open', { reconnected: true });
        adopt(s, holder);
        return;
      } catch (e) {
        if (e?.code === 'EACCES' && !s.busyShown) { s.busyShown = true; status(s, 'busy', { reason: e.detail ?? 'busy' }); }
      } finally { s.reopening = false; }
    }
    if (alive && sessions.has(s.id) && s.state === 'lost' && !s.retryTimer) s.retryTimer = timer(() => retry(s), retryMs);
  }

  function finish(s, reason) {
    if (!sessions.delete(s.id)) return;
    stopRecovery(s);
    const link = s.link;
    s.link = null;
    flush(s);
    emit(s, { type: 'status', state: 'closed', reason });
    s.state = 'closed';
    return Promise.resolve().then(() => link?.close()).catch(() => {});
  }

  const off = serialList ? serialList.on('change', (ev) => {
    const path = ev.device?.path;
    const s = path ? byPath(path) : null;
    if (!s) return;
    if (ev.type === 'removed') { if (s.state !== 'lost' && s.state !== 'closed') lose(s, 'unplugged'); return; }
    if (s.state === 'lost') retry(s);
  }) : () => {};

  const newSession = (path, extra) => ({ id: newId(), path, net: null, identity: null, state: 'opening', link: null, decoder: new TextDecoder(), pending: '', dropped: 0, flushTimer: null, windowStart: 0, windowBytes: 0, keyStart: 0, keyBytes: 0, retryTimer: null, giveUpTimer: null, reopening: false, busyShown: false, ...extra });

  function spend(s, size) {
    const t = now();
    if (t - s.keyStart >= 1000) { s.keyStart = t; s.keyBytes = 0; }
    if (s.keyBytes + size > maxKeysPerSec) throw new ManagedError(429, 'rateLimited', N_('Zu viele Eingaben auf einmal'));
    s.keyBytes += size;
  }

  async function write(s, data) {
    try { await s.link.write(data); } catch (e) { lose(s, e?.code ?? 'write'); throw new ManagedError(409, 'notConnected', N_('Die Konsole ist gerade nicht verbunden')); }
  }

  const sessionOf = (id) => {
    const s = sessions.get(id);
    if (!s) throw new ManagedError(404, 'unknownSession', N_('Diese Konsole ist nicht geöffnet'));
    return s;
  };

  return {
    has: (path) => Boolean(byPath(path)),
    hasDevice: (deviceId) => Boolean(byPath(pathOf(deviceId))),
    recent: (path) => { const log = logs.get(path); return log ? { ...log, open: Boolean(byPath(path)) } : null; },
    snapshot: () => [...sessions.values()].map((s) => ({ id: s.id, path: s.path, state: s.state, ...s.net })),

    async openDevice(deviceId) {
      if (!alive) throw new ManagedError(409, 'shutdown', N_('Devices wird beendet'));
      const device = deviceId ? deviceOf(deviceId) : null;
      if (!device) throw new ManagedError(404, 'unknownDevice', N_('Dieses Gerät wird im Netzwerk nicht erkannt'));
      const path = pathOf(device.id);
      if (byPath(path)) throw new ManagedError(409, 'consoleOpen', N_('Die Konsole dieses Geräts ist schon geöffnet'));
      const s = newSession(path, { net: { kind: 'net', device: device.id } });
      sessions.set(s.id, s);
      const undo = beforeNet(device.id);
      let holder;
      try {
        holder = await connect(s, device);
      } catch {
        sessions.delete(s.id);
        undo?.();
        throw new ManagedError(409, 'openFailed', N_('Die Konsole des Geräts ließ sich über das Netzwerk nicht öffnen'));
      }
      if (!alive || !sessions.has(s.id)) { holder.opened.close(); throw new ManagedError(409, 'shutdown', N_('Devices wird beendet')); }
      status(s, 'open');
      adopt(s, holder);
      return { id: s.id, path, ...s.net };
    },

    async open(path) {
      if (!alive) throw new ManagedError(409, 'shutdown', N_('Devices wird beendet'));
      const port = serialList?.list().find((d) => d.path === path && path);
      if (!port) throw new ManagedError(404, 'unknownPort', N_('Dieser Anschluss ist nicht in der USB-Liste'));
      if (port.kind === 'bootloader' || !port.chip) throw new ManagedError(409, 'bootloader', N_('Ein Gerät im Bootloader hat keine Konsole'));
      if (byPath(path)) throw new ManagedError(409, 'consoleOpen', N_('Die Konsole dieses Geräts ist schon geöffnet'));
      const c = conflict(path);
      if (c) throw new ManagedError(409, c.code ?? 'busy', c.text);
      const s = newSession(path, { identity: identityOf(port) });
      sessions.set(s.id, s);
      let holder;
      try {
        holder = await connect(s, port);
      } catch (e) {
        sessions.delete(s.id);
        if (e?.code === 'EACCES' && (platform === 'linux' || platform === 'darwin') && (e.detail === 'EACCES' || e.detail === 'EPERM')) throw new ManagedError(409, 'noPermission', N_('Kein Zugriff auf den Anschluss – unter Linux den Benutzer in die Gruppe „dialout“ (bei manchen Systemen „uucp“) aufnehmen und neu anmelden'));
        if (e?.code === 'EACCES') throw new ManagedError(409, 'portBusy', N_('Der Anschluss ist belegt (von einem anderen Programm?)'));
        if (e?.code === 'ENOENT') throw new ManagedError(404, 'unknownPort', N_('Dieser Anschluss ist nicht in der USB-Liste'));
        throw new ManagedError(409, 'openFailed', N_('Der Anschluss ließ sich nicht öffnen: {reason}'), { reason: e?.detail ?? e?.message ?? String(e) });
      }
      if (!alive || !sessions.has(s.id)) { holder.opened.close(); throw new ManagedError(409, 'shutdown', N_('Devices wird beendet')); }
      status(s, 'open');
      adopt(s, holder);
      return { id: s.id, path, ...(posixResetRisk(port, platform) ? { resetRisk: true } : {}) };
    },

    async keys(id, data) {
      const s = sessionOf(id);
      if (s.net) throw new ManagedError(400, 'netSession', N_('Die Konsole über das Netzwerk nimmt nur ganze Zeilen an'));
      const bytes = consoleBytes(data);
      if (!s.link) throw new ManagedError(409, 'notConnected', N_('Die Konsole ist gerade nicht verbunden'));
      spend(s, bytes.length);
      await write(s, bytes);
    },

    async line(id, text) {
      const s = sessionOf(id);
      if (!s.net) throw new ManagedError(400, 'notNet', N_('Ganze Zeilen nimmt nur die Konsole über das Netzwerk an'));
      if (typeof text !== 'string' || text.length > MAX_LINE || !LINE.test(text)) throw new ManagedError(400, 'badLine', N_('Die Zeile ist zu lang oder enthält nicht erlaubte Zeichen'));
      if (!s.link) throw new ManagedError(409, 'notConnected', N_('Die Konsole ist gerade nicht verbunden'));
      spend(s, text.length + 1);
      await write(s, text);
    },

    async close(id, reason = 'client') { await finish(sessionOf(id), reason); },

    async closeByPath(path, reason = 'flash') { const s = byPath(path); if (s) await finish(s, reason); },

    async closeAll(reason = 'shutdown') { await Promise.all([...sessions.values()].map((s) => finish(s, reason))); },

    destroy() { alive = false; shutdown.abort(); off(); for (const s of [...sessions.values()]) finish(s, 'shutdown'); },
  };
}
