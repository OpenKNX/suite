import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { crossSite } from './flash.mjs';
import { parseAddress } from '../../shared/core/line-scan.js';
import { iaText, connectionAvailable } from '../../shared/core/knxip.js';
import { connectionTargetOf, TunnelError } from '../filetransfer/tunnel-link.mjs';
import { isMulticastAddress } from '../../shared/core/backbone-security.js';
import { openLink } from '../filetransfer/link.mjs';
import { pingAddress, createPingQueue } from '../filetransfer/ping.mjs';
import { readInterfaceApdu } from '../../shared/server/knxip/interface-apdu.js';
import { createFileTransport, FILE_SESSION_TIMING } from '../filetransfer/session.mjs';
import { discoverWayPath, projectCouplersOf } from '../../shared/core/apdu-discover.js';
import { createApduCache } from '../../shared/core/apdu.js';
import { createFileTransferClient, FILE_TIMING, normalizeTreePath } from '../filetransfer/client.mjs';
import { FileTransferError } from '../filetransfer/protocol.mjs';
import { fileCrc32 } from '../checksum/crc.mjs';
import { prepareFirmware, readDeviceFirmware, compareFirmware, FIRMWARE_PATH } from '../filetransfer/firmware.mjs';

export const MAX_UPLOAD = 16 * 1024 * 1024;
const MUTATING = new Set(['upload', 'upload-local', 'download-local', 'delete', 'rename', 'mkdir', 'rmdir', 'rmtree', 'format', 'fwupdate']);
const ROUTE = /^\/api\/files\/(version|features|list|exists|info|download|upload|upload-local|download-local|delete|rename|mkdir|rmdir|rmtree|format|fwupdate|cancel)$/;
export const RETRY_WAITS_MS = [2000, 5000, 10000];
const RETRYABLE = new Set(['noReply', 'unreachable', 'closed', 'tooManyErrors', 'heartbeat', 'fileNotOpen']);
export const SHORT_TIMEOUT_MS = 30000;
export const HUB_OPEN_MS = 15000;
export const CLOSE_MS = 3000;
export const PING_SLOTS = 5;
export const INFO_RESERVE_MS = 5000;
const hex32 = (n) => n.toString(16).toUpperCase().padStart(8, '0');

const STATUS = { noReply: 504, unreachable: 504, noFileTransfer: 409, closed: 502, badResponse: 502, crc: 502, sequence: 502, tooManyErrors: 504, aborted: 409, heartbeat: 504, apduTooSmall: 409, pathInvalid: 400, pathTooLong: 400, tooLarge: 413, noUpdateSupport: 409, versionIncompatible: 409, sizeMismatch: 502, firmwareCrcMismatch: 502, tooDeep: 409 };

export function asManaged(e) {
  if (e instanceof ManagedError) return e;
  if (e instanceof TunnelError) {
    if (e.code === 'none') return new ManagedError(409, 'noConnection', N_('Es ist keine KNX-Verbindung gewählt'));
    if (e.code === 'routingKeyMissing') return new ManagedError(409, 'routingKeyMissing', N_('Der Backbone ist gesichert (KNX IP Secure) – im Schlüsselbund fehlt der Backbone Key.'));
    if (e.code === 'noFreeAddress') return new ManagedError(409, 'noFreeAddress', N_('Im Backbone 0.0.x ist keine freie Absenderadresse zu finden.'));
    if (e.code === 'addressInUse') return new ManagedError(502, 'addressInUse', N_('Die Absenderadresse {address} wird von einem anderen Teilnehmer auf dem Bus genutzt.'), { address: e.detail || '?' });
    if (e.code === 'secureNoAccess') return new ManagedError(409, 'secureNoAccess', N_('Die Schnittstelle ist gesichert (KNX IP Secure) – für sie sind keine Zugangsdaten hinterlegt.'));
    if (e.code === 'secureNeedsTcp') return new ManagedError(409, 'secureNeedsTcp', N_('Der Tunnel ist gesichert (KNX IP Secure) und geht nur über TCP – Protokoll auf TCP oder Automatisch stellen.'));
    if (e.code === 'secureLogin') return new ManagedError(409, 'secureLogin', N_('Anmeldung an der gesicherten Schnittstelle fehlgeschlagen – Benutzer oder Passwort stimmen nicht.'));
    if (e.code === 'secureServer') return new ManagedError(409, 'secureServer', N_('Die Schnittstelle weist sich nicht mit dem hinterlegten Authentifizierungscode aus – der Code oder das Gerät stimmt nicht.'));
    if (e.code === 'secureSession') return new ManagedError(502, 'secureSession', N_('Die gesicherte Sitzung mit der Schnittstelle konnte nicht aufgebaut werden ({detail}).'), { detail: e.detail || '?' });
    return new ManagedError(502, 'tunnel', N_('Die Tunnelverbindung zur KNX-Schnittstelle ist fehlgeschlagen ({reason})'), { reason: e.detail || e.code });
  }
  if (e instanceof FileTransferError) return new ManagedError(STATUS[e.code] ?? (e.device !== null ? 422 : 502), e.code, e.text, e.params);
  if (e?.name === 'AbortError') return new ManagedError(409, 'aborted', N_('Abgebrochen'));
  return e;
}
const errorOf = (m) => ({ code: m.code, text: m.text, params: m.params, ...(m.status === 422 && { device: true }) });

export function createFiles({ knx = null, maxApdu = null, send = () => {}, helpers, network = false, access = null, catalogFile = null, local = null, secureAccess = null, routingKey = null, routingOpen = null, reserved = null, multicast = null, projectDeviceAt = null, log = () => {}, deps = {} } = {}) {
  const {
    openTunnel = (target, { signal = null } = {}) => openLink({ target, secureAccess, routingKey, routingOpen, reserved, ...link, signal }), createTransport = createFileTransport, createClient = createFileTransferClient,
    apduProbe = (endpoint) => (endpoint?.secured ? null : readInterfaceApdu(endpoint)), idleMs = 5000, progressMs = 200, now = () => Date.now(), timers = { setTimeout, clearTimeout },
    discoverWay = discoverWayPath, wayTiming = {}, wayMaxMs = 120000, wayKeepMs = 1000, link = {}, maxBytes = MAX_UPLOAD, clientTiming = {}, sessionTiming = {}, retryWaitsMs = RETRY_WAITS_MS, shortTimeoutMs = SHORT_TIMEOUT_MS, hubOpenMs = HUB_OPEN_MS, closeMs = CLOSE_MS, infoReserveMs = INFO_RESERVE_MS, ping: pingDep = pingAddress, pingTiming = {}, pingSlots = PING_SLOTS,
  } = deps;
  const { json, readJson } = helpers;
  const infoTimeoutMs = deps.infoTimeoutMs ?? (clientTiming.infoReplyMs ?? FILE_TIMING.infoReplyMs) * ((sessionTiming.appRetries ?? FILE_SESSION_TIMING.appRetries) + 1) + infoReserveMs;
  const limitOf = (op) => (op === 'info' ? Math.max(infoTimeoutMs, shortTimeoutMs) : shortTimeoutMs);
  const jobs = new Map();
  const last = new Map();
  let runs = 0;
  let hub = null;
  let hubOpening = null;
  let hubOpeningKey = null;
  const hubWaiters = [];
  let closed = false;
  let pingTimer = null;
  const pingRuns = new Map();
  const pingWaiting = [];
  let pingActive = 0;
  let pinging = 0;
  let busyUntil = 0;

  const within = (p, ms) => new Promise((resolve) => {
    const id = timers.setTimeout(resolve, ms);
    id.unref?.();
    Promise.resolve(p).then(() => { timers.clearTimeout(id); resolve(); }, () => { timers.clearTimeout(id); resolve(); });
  });
  async function closeSession(sess) {
    if (!sess || !sess.hub) return;
    timers.clearTimeout(sess.timer);
    sess.hub.sessions.delete(sess.ia);
    sess.hub = null;
    await within(sess.transport.close(), closeMs);
  }
  async function closeHub() {
    const h = hub;
    hub = null;
    if (!h) return;
    h.pingQueue?.dispose();
    for (const s of [...h.sessions.values()]) await closeSession(s);
    await within(h.close(), closeMs);
  }
  const wakeHubWaiters = () => { for (const w of hubWaiters.splice(0)) w(); };
  const othersUseHub = (ia) => [...jobs].some(([k, j]) => k !== ia && !j.waiting);
  let pendingKey = null;
  let pendingOwner = null;
  const waitForHub = (signal, budget) => new Promise((resolve, reject) => {
    const timeout = () => new ManagedError(504, 'timeout', N_('Zeitüberschreitung: Das Gerät hat nicht rechtzeitig geantwortet'));
    if (signal?.aborted) return reject(new FileTransferError('aborted'));
    if (budget && budget.ms <= 0) return reject(timeout());
    const t0 = now();
    let timer = null;
    let done = false;
    const finish = (fn) => {
      if (done) return;
      done = true;
      const i = hubWaiters.indexOf(wake);
      if (i >= 0) hubWaiters.splice(i, 1);
      if (timer) timers.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (budget) budget.ms -= now() - t0;
      fn();
    };
    const wake = () => finish(resolve);
    const onAbort = () => finish(() => reject(new FileTransferError('aborted')));
    if (budget) { timer = timers.setTimeout(() => finish(() => reject(timeout())), budget.ms); timer.unref?.(); }
    signal?.addEventListener('abort', onAbort, { once: true });
    hubWaiters.push(wake);
  });
  async function getHub(ia, { signal = null, budget = null, forPing = false } = {}) {
    if (!knx?.monitor) throw new TunnelError('none');
    const token = {};
    try {
      for (;;) {
        if (signal?.aborted) throw new FileTransferError('aborted');
        const st = { forPing, key: null };
        const h = await tryHub(ia, st);
        if (h) return h;
        if (pendingKey === null && st.key !== null) { pendingKey = st.key; pendingOwner = token; }
        const job = jobs.get(ia);
        if (job) job.waiting = true;
        try { await waitForHub(signal, budget); } finally { if (job) job.waiting = false; }
        if (closed) throw new ManagedError(503, 'closing', N_('Der Server wird beendet'));
      }
    } finally {
      if (pendingOwner === token) { pendingKey = null; pendingOwner = null; wakeHubWaiters(); }
    }
  }
  async function tryHub(ia, st = {}) {
    const state = knx.monitor.state();
    const target = connectionTargetOf(state, { ia });
    if (pendingKey !== null && ((hub && hub.key === pendingKey) || (hubOpening && hubOpeningKey === pendingKey))) { pendingKey = null; pendingOwner = null; }
    if (target && pendingKey !== null && target.key !== pendingKey) { st.key = target.key; return null; }
    if (!st.forPing && hub && (state.automatic || state.auto) && hub.sessions.size > 0 && connectionAvailable(state.result, hub.key)) return hub;
    if (target?.kind === 'routing') { let m = null; try { m = multicast?.() ?? null; } catch { m = null; } if (isMulticastAddress(m)) target.multicast = m; }
    if (!target) throw new TunnelError('none');
    if (hub && hub.key !== target.key) {
      st.key = target.key;
      if (othersUseHub(ia)) return null;
      await closeHub();
      if (hub) return null;
    }
    if (hub) return hub;
    if (hubOpening && hubOpeningKey !== target.key) { st.key = target.key; return null; }
    if (!hubOpening) {
      hubOpeningKey = target.key;
      let abandoned = false;
      const ac = new AbortController();
      const opening = (async () => {
        const t = await openTunnel(target, { signal: ac.signal });
        if (abandoned) { await within(t.close?.(), closeMs); throw new TunnelError('closed'); }
        const h = { key: target.key, link: t.link, close: t.close, sessions: new Map() };
        t.link.listen(() => {}, () => { if (hub === h) { hub = null; h.pingQueue?.dispose(); for (const s of [...h.sessions.values()]) closeSession(s); } });
        hub = h;
        return h;
      })();
      opening.catch(() => {});
      const guarded = new Promise((resolve, reject) => {
        const timer = timers.setTimeout(() => { abandoned = true; ac.abort(); reject(new TunnelError('timeout')); }, hubOpenMs);
        timer.unref?.();
        opening.then((h) => { timers.clearTimeout(timer); resolve(h); }, (e) => { timers.clearTimeout(timer); reject(e); });
      });
      hubOpening = guarded;
      const reset = () => { if (hubOpening === guarded) hubOpening = null; wakeHubWaiters(); };
      guarded.then(reset, reset);
    }
    return hubOpening;
  }
  const wayCaches = new Map();
  const wayChains = new Map();
  const logged = new Map();
  const staysForever = (r) => !!r && (r.reason === 'noExtended' || r.reason === 'notCoupler' || (r.reason === 'ok' && r.fromDevice !== true && r.apdu !== null && r.apdu !== undefined) || (r.connected === false && r.reason === 'noReply'));
  function wayCacheOf(key) {
    if (!wayCaches.has(key)) wayCaches.set(key, { forever: createApduCache({ ttlMs: Infinity, now }), short: createApduCache({ now }) });
    const c = wayCaches.get(key);
    return { get: (k) => c.forever.get(k) ?? c.short.get(k), set: (k, v) => { (staysForever(v) ? c.forever : c.short).set(k, v); return v; }, forget: (k) => { c.forever.forget(k); c.short.forget(k); } };
  }
  const abortError = () => Object.assign(new Error('Abgebrochen'), { name: 'AbortError' });
  const untilOrAbort = (promise, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => reject(abortError());
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, () => { signal?.removeEventListener('abort', onAbort); resolve(); });
  });
  function wayOf(h, { link: l, ia, signal = null, sess = null }) {
    let inProject = false;
    try { inProject = projectDeviceAt?.(iaText(ia)) === true; } catch { }
    const projectCouplers = inProject ? projectCouplersOf((_, address) => projectDeviceAt(address), 'selection', l) : null;
    const prev = wayChains.get(h.key) ?? Promise.resolve();
    const mine = (async () => {
      await untilOrAbort(prev, signal);
      const since = now();
      let timer = null;
      const keep = () => { if (sess && now() - since < wayMaxMs) { sess.seen = now(); timer = timers.setTimeout(keep, wayKeepMs); timer.unref?.(); } };
      keep();
      try {
        const path = await discoverWay({ link: l, ia, cache: wayCacheOf(h.key), timing: wayTiming, signal, projectCouplers });
        if (signal?.aborted) throw abortError();
        return path;
      } finally { timers.clearTimeout(timer); if (sess) sess.seen = now(); }
    })();
    wayChains.set(h.key, Promise.all([prev.catch(() => {}), mine.catch(() => {})]));
    return mine;
  }
  async function acquire(ia, opts) {
    if (closed) throw new ManagedError(503, 'closing', N_('Der Server wird beendet'));
    const h = await getHub(ia, opts);
    let sess = h.sessions.get(ia);
    if (!sess) {
      const quiet = (m) => { const k = `${h.key}|${ia}`; if (logged.get(k) !== m) { logged.set(k, m); log(m); } };
      const transport = createTransport({ link: h.link, ia, apduProbe, wayOf: (o) => wayOf(h, { ...o, signal: sess.signal, sess }), timing: sessionTiming, maxApdu, log: quiet });
      sess = { ia, hub: h, transport, client: null, timer: null, seen: now(), signal: null };
      const invoke = transport.invoke.bind(transport);
      transport.invoke = async (...a) => { sess.seen = now(); try { return await invoke(...a); } finally { sess.seen = now(); } };
      sess.client = createClient({ transport, timing: clientTiming, log: (m) => log(`${iaText(ia)}: ${m}`) });
      h.sessions.set(ia, sess);
    }
    sess.signal = opts?.signal ?? null;
    timers.clearTimeout(sess.timer);
    sess.timer = null;
    return sess;
  }
  function release(sess) {
    if (!sess?.hub) return;
    timers.clearTimeout(sess.timer);
    sess.timer = timers.setTimeout(async () => {
      const h = sess.hub;
      await closeSession(sess);
      if (h && hub === h && h.sessions.size === 0 && pinging === 0) await closeHub();
    }, idleMs);
    sess.timer.unref?.();
  }

  function ping(ia) {
    const run = async () => {
      if (closed) throw new ManagedError(503, 'closing', N_('Der Server wird beendet'));
      let job;
      try { job = begin(ia, 'ping', { quiet: true }); } catch (e) { if (e instanceof ManagedError && e.code === 'busy') return true; throw e; }
      pinging += 1;
      timers.clearTimeout(pingTimer);
      try {
        const h = await getHub(ia, { signal: job.ac.signal, forPing: true });
        const idle = h.sessions.get(ia);
        if (idle) await closeSession(idle);
        h.pingQueue ??= createPingQueue({ link: h.link, timing: pingTiming });
        return await pingDep({ link: h.link, ia, timing: pingTiming, signal: job.ac.signal, queue: h.pingQueue });
      } catch (e) {
        throw asManaged(e);
      } finally {
        pinging -= 1;
        end(job);
        if (pinging === 0) {
          pingTimer = timers.setTimeout(() => { if (pinging === 0 && hub && hub.sessions.size === 0 && jobs.size === 0) closeHub().catch(() => {}); }, idleMs);
          pingTimer.unref?.();
        }
      }
    };
    const running = pingRuns.get(ia);
    if (running) return running;
    const slot = () => (pingActive < pingSlots ? (pingActive += 1, Promise.resolve()) : new Promise((resolve) => pingWaiting.push(resolve)));
    const free = () => { const next = pingWaiting.shift(); if (next) next(); else pingActive -= 1; };
    const p = (async () => { await slot(); try { return await run(); } finally { free(); } })();
    pingRuns.set(ia, p);
    const forget = () => { if (pingRuns.get(ia) === p) pingRuns.delete(ia); };
    p.then(forget, forget);
    return p;
  }

  function begin(ia, op, { quiet = false } = {}) {
    if (jobs.has(ia)) throw new ManagedError(409, 'busy', N_('Auf dieses Gerät läuft gerade ein Dateivorgang'));
    runs += 1;
    busyUntil = now() + 1200;
    const job = { id: `f${runs}`, run: runs, ia, op, ac: new AbortController(), event: null, quiet };
    job.event = { id: job.id, run: job.run, target: iaText(ia), op, running: true, phase: 'connect' };
    jobs.set(ia, job);
    return job;
  }
  function end(job) {
    if (jobs.get(job.ia) === job) jobs.delete(job.ia);
    wakeHubWaiters();
    if (!job.quiet) last.set(job.event.target, job.event);
  }
  const emit = (job, patch) => { job.event = { ...job.event, ...patch }; send('files', job.event); };
  function progressOf(job) {
    let at = 0;
    return (p) => {
      const t = now();
      if (t - at < progressMs && p.done < p.total) return;
      at = t;
      emit(job, { phase: p.phase, done: p.done, total: p.total, rate: p.rate, etaS: p.etaS, retry: undefined });
    };
  }
  function finishOk(job, patch = {}) { emit(job, { running: false, ok: true, phase: 'done', ...patch }); end(job); }
  const failedLine = (job, e) => `${iaText(job.ia)}: ${job.op} failed: ${e?.code ?? asManaged(e)?.code ?? e?.name ?? 'error'}${e?.cause?.code ? ` (cause ${e.cause.code})` : ''}`;
  const QUESTIONS = new Set(['firmwareMismatch', 'firmwareUnchecked', 'versionIncompatible']);
  function finishError(job, e) {
    const m = asManaged(e);
    if (!job.quiet && m?.code !== 'aborted' && !QUESTIONS.has(m?.code)) log(failedLine(job, e));
    if (!(m instanceof ManagedError)) { emit(job, { running: false, ok: false, error: { code: 'internal', text: N_('Interner Fehler: {reason}'), params: { reason: e?.message ?? String(e) } } }); end(job); return m; }
    emit(job, { running: false, ok: false, error: errorOf(m) });
    end(job);
    return m;
  }

  const NOT_RETRYABLE_TUNNEL = new Set(['none', 'secureNoAccess', 'secureNeedsTcp', 'secureLogin', 'secureServer', 'routingKeyMissing', 'noFreeAddress']);
  const retryable = (e) => (e instanceof TunnelError ? !NOT_RETRYABLE_TUNNEL.has(e.code) : e instanceof FileTransferError && RETRYABLE.has(e.code));
  const pause = (ms, signal) => new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new FileTransferError('aborted'));
    const id = timers.setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { timers.clearTimeout(id); reject(new FileTransferError('aborted')); };
    signal.addEventListener('abort', onAbort, { once: true });
  });
  async function attempts(job, ia, run, { mayRetry = async () => true } = {}) {
    const waits = retryWaitsMs;
    for (let n = 0; ; n += 1) {
      let sess = null;
      let wait = null;
      let lastError = null;
      try {
        sess = await acquire(ia, { signal: job.ac.signal });
        return await run(sess, n);
      } catch (e) {
        lastError = e;
        if (n >= waits.length || job.ac.signal.aborted || !retryable(e) || !(await mayRetry(sess).catch(() => false))) throw e;
        wait = waits[n];
      } finally { release(sess); }
      log(`${failedLine(job, lastError)}, retry ${n + 1}/${waits.length} in ${wait / 1000} s`);
      emit(job, { phase: 'retry', retry: { n: n + 1, of: waits.length, waitS: wait / 1000 }, rate: undefined, etaS: undefined });
      await pause(wait, job.ac.signal);
    }
  }

  const targetOf = (v) => {
    const ia = parseAddress(v);
    if (ia === null || ia === 0) throw new ManagedError(400, 'badTarget', N_('Ungültige Physikalische Adresse des Geräts'));
    return ia;
  };
  const pathOf = (v) => (typeof v === 'string' ? v : '');

  async function short(ia, op, fn) {
    const job = begin(ia, op, { quiet: true });
    let sess = null;
    let timedOut = false;
    let timer = null;
    let fire = null;
    const limit = new Promise((_, reject) => { fire = reject; });
    limit.catch(() => {});
    const arm = () => {
      const lim = limitOf(op);
      timer = timers.setTimeout(() => {
        if (now() - sess.seen < lim) { arm(); return; }
        timedOut = true;
        job.ac.abort();
        fire(new ManagedError(504, 'timeout', N_('Zeitüberschreitung: Das Gerät hat nicht rechtzeitig geantwortet')));
      }, Math.max(1, sess.seen + lim - now()));
      timer.unref?.();
    };
    const work = (async () => {
      sess = await acquire(ia, { signal: job.ac.signal, budget: { ms: limitOf(op) } });
      sess.seen = now();
      arm();
      return fn(sess, job.ac.signal);
    })();
    work.catch(() => {});
    try {
      return await Promise.race([work, limit]);
    } catch (e) {
      throw asManaged(e);
    } finally {
      timers.clearTimeout(timer);
      if (timedOut) { if (sess) closeSession(sess).catch(() => {}); } else release(sess);
      end(job);
    }
  }

  function readOctets(req) {
    return new Promise((resolve, reject) => {
      if (!/^application\/octet-stream\b/i.test(req.headers['content-type'] ?? '')) { req.resume(); return reject(new ManagedError(415, 'contentType', N_('Die Datei muss als application/octet-stream gesendet werden'))); }
      const tooLarge = () => new ManagedError(413, 'tooLarge', N_('Die Datei ist zu groß (höchstens {mb} MiB)'), { mb: Math.round(maxBytes / 1048576) });
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) { req.resume(); return reject(tooLarge()); }
      const chunks = [];
      let size = 0;
      let over = false;
      req.on('data', (c) => {
        if (over) return;
        size += c.length;
        if (size > maxBytes) { over = true; chunks.length = 0; reject(tooLarge()); return; }
        chunks.push(c);
      });
      req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
      req.on('error', reject);
    });
  }

  async function bodyFile(req, q) {
    if (q.get('source') !== 'catalog') return readOctets(req);
    req.resume();
    if (!catalogFile) throw new ManagedError(404, 'unknownAsset', N_('Der Katalog ist hier nicht verfügbar'));
    const info = await catalogFile({ url: q.get('url') ?? '', sha256: q.get('sha256'), file: q.get('file') ?? '', import: q.get('import') });
    if (info.buffer.length > maxBytes) throw new ManagedError(413, 'tooLarge', N_('Die Datei ist zu groß (höchstens {mb} MiB)'), { mb: Math.round(maxBytes / 1048576) });
    return info.buffer;
  }

  async function handle(op, req, res, url, fail) {
    const q = url.searchParams;
    const body = req.method === 'POST' && op !== 'upload' && op !== 'fwupdate' ? await readJson(req) : {};
    const get = (k) => body?.[k] ?? q.get(k);
    const ia = targetOf(get('target'));
    const pkg = Number.isInteger(Number(get('pkg'))) && Number(get('pkg')) > 0 ? Number(get('pkg')) : undefined;

    if (op === 'version' || op === 'features') {
      return json(res, 200, await short(ia, op, async ({ client, transport }) => {
        const { version, features } = await client.probe();
        return { version, features, apdu: transport.info() };
      }));
    }
    if (op === 'list') return json(res, 200, await short(ia, op, async ({ client }, signal) => ({ entries: await client.list(pathOf(get('path')), { signal }) })));
    if (op === 'exists') return json(res, 200, await short(ia, op, async ({ client }) => ({ exists: await client.exists(pathOf(get('path'))) })));
    if (op === 'info') return json(res, 200, await short(ia, op, async ({ client }) => { const i = await client.info(pathOf(get('path'))); return { ...i, crc32Hex: hex32(i.crc32) }; }));
    if (op === 'delete') return json(res, 200, await short(ia, op, async ({ client }) => { await client.remove(pathOf(get('path'))); return { ok: true }; }));
    if (op === 'mkdir') return json(res, 200, await short(ia, op, async ({ client }) => { await client.mkdir(pathOf(get('path'))); return { ok: true }; }));
    if (op === 'rmdir') return json(res, 200, await short(ia, op, async ({ client }) => { await client.rmdir(pathOf(get('path'))); return { ok: true }; }));
    if (op === 'rmtree') return removeTree(ia, pathOf(get('path')), res);
    if (op === 'rename') return json(res, 200, await short(ia, op, async ({ client }) => { await client.rename(pathOf(get('from')), pathOf(get('to'))); return { ok: true }; }));
    if (op === 'format') {
      if (body?.confirm !== true) throw new ManagedError(400, 'confirmRequired', N_('Formatieren löscht alle Dateien im Gerät und braucht eine ausdrückliche Bestätigung'));
      return json(res, 200, await short(ia, op, async ({ client }) => { await client.format(); return { ok: true }; }));
    }
    if (op === 'cancel') {
      const job = jobs.get(ia);
      if (!job) return json(res, 200, { ok: true, running: false });
      job.ac.abort();
      return json(res, 200, { ok: true, running: true });
    }
    if (op === 'download') return download(ia, pathOf(get('path')), pkg, req, res, fail);
    if (op === 'upload') return upload(ia, pathOf(q.get('path')), pkg, q.get('resume') !== '0', req, res);
    if (op === 'upload-local') return uploadLocal(ia, pathOf(body?.path), pkg, body?.resume !== false && body?.resume !== 0 && body?.resume !== '0', pathOf(body?.localPath), res);
    if (op === 'download-local') return downloadLocal(ia, pathOf(body?.path), pkg, pathOf(body?.localPath), body?.overwrite === true, body?.resume === true, res);
    return fwupdate(ia, q, req, res);
  }

  async function download(ia, path, pkg, req, res, fail) {
    const job = begin(ia, 'download');
    emit(job, { path });
    let sess = null;
    const onClose = () => { if (!res.writableEnded) job.ac.abort(); };
    res.on('close', onClose);
    try {
      sess = await acquire(ia, { signal: job.ac.signal });
      const r = await sess.client.download(path, {
        pkg, signal: job.ac.signal, onProgress: progressOf(job),
        onStart: ({ size }) => {
          const name = encodeURIComponent(path.split('/').pop() || 'file');
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': size, 'Content-Disposition': `attachment; filename*=UTF-8''${name}`, 'Cache-Control': 'no-store' });
          emit(job, { total: size, done: 0 });
        },
        sink: async (chunk) => {
          if (res.destroyed) throw new FileTransferError('aborted');
          if (!res.write(Buffer.from(chunk))) await new Promise((resolve) => { res.once('drain', resolve); res.once('close', resolve); });
        },
      });
      res.end();
      finishOk(job, { bytes: r.bytes, path });
    } catch (e) {
      const m = finishError(job, e);
      if (res.headersSent) res.destroy(); else fail(res, m);
    } finally {
      res.off('close', onClose);
      release(sess);
    }
    return undefined;
  }

  function removeTree(ia, rawPath, res) {
    const path = normalizeTreePath(rawPath);
    if (path === null || path === '/') throw new ManagedError(400, 'pathInvalid', N_('Das Wurzelverzeichnis lässt sich nicht so löschen (dafür gibt es Formatieren)'));
    const job = begin(ia, 'rmtree');
    emit(job, { path });
    (async () => {
      let sess = null;
      try {
        sess = await acquire(ia, { signal: job.ac.signal });
        let at = 0;
        const r = await sess.client.removeTree(path, { signal: job.ac.signal, onProgress: (p) => { const t = now(); if (t - at < progressMs && p.done < p.total) return; at = t; emit(job, { phase: 'remove', done: p.done, total: p.total, path: p.path }); } });
        finishOk(job, { path, removed: r.removed, files: r.files, dirs: r.dirs });
      } catch (e) { finishError(job, e); } finally { release(sess); }
    })();
    return json(res, 202, { id: job.id, run: job.run, target: iaText(ia), path });
  }

  async function upload(ia, path, pkg, resume, req, res) {
    return startUpload(ia, path, pkg, resume, await readOctets(req), res, {});
  }

  async function uploadLocal(ia, path, pkg, resume, localPath, res) {
    if (!local) throw new ManagedError(404, 'noLocal', N_('Der Zugriff auf das Dateisystem des Rechners ist hier nicht verfügbar'));
    const file = await local.readFile(localPath, maxBytes);
    return startUpload(ia, path, pkg, resume, file.data, res, { localPath: file.path });
  }

  const onUploadStart = (job) => ({ from, total }) => emit(job, { phase: 'transfer', done: from, total, resumedFrom: from > 0 ? from : undefined, retry: undefined });

  function startUpload(ia, path, pkg, resume, data, res, extra) {
    const job = begin(ia, 'upload');
    emit(job, { path, total: data.length, ...extra });
    const t0 = now();
    (async () => {
      try {
        let canResume = false;
        const r = await attempts(job, ia, async (sess, n) => {
          canResume = (await sess.client.features()).resume === true;
          return sess.client.upload(path, data, { pkg, resume: n > 0 ? true : resume, signal: job.ac.signal, onProgress: progressOf(job), onStart: onUploadStart(job) });
        }, { mayRetry: async () => canResume });
        finishOk(job, { bytes: r.bytes, path, resumedFrom: r.resumedFrom, skipped: r.skipped, crcOk: r.crcOk, deviceSize: r.device?.size ?? null, deviceCrc32: r.device ? hex32(r.device.crc32) : null, seconds: Math.round((now() - t0) / 1000) });
      } catch (e) { finishError(job, e); }
    })();
    return json(res, 202, { id: job.id, run: job.run, target: iaText(ia), bytes: data.length, ...extra });
  }

  async function downloadLocal(ia, path, pkg, localPath, overwrite, resume, res) {
    if (!local) throw new ManagedError(404, 'noLocal', N_('Der Zugriff auf das Dateisystem des Rechners ist hier nicht verfügbar'));
    let target = await local.writer(localPath, { overwrite: overwrite || resume });
    let job;
    try { job = begin(ia, 'download'); } catch (e) { await target.abort(); throw e; }
    emit(job, { path, localPath: target.path });
    (async () => {
      try {
        let have = resume && target.size > 0 ? target.size : 0;
        let r;
        for (;;) {
          const start = have;
          r = await attempts(job, ia, (sess, n) => sess.client.download(path, {
            pkg, have: n > 0 && target.pos > 0 ? target.pos : start, signal: job.ac.signal, onProgress: progressOf(job),
            onStart: async ({ size, from }) => { await target.keep(from); emit(job, { total: size, done: from, retry: undefined, ...(from > 0 && { resumedFrom: from }) }); },
            sink: (chunk) => target.write(chunk),
          }));
          if (!(r.from > 0)) break;
          const sess = await acquire(ia, { signal: job.ac.signal });
          let dev;
          try { dev = await sess.client.info(path); } finally { release(sess); }
          const mine = await target.check();
          if (mine.size === dev.size && mine.crc32 === dev.crc32) break;
          await target.abort();
          target = await local.writer(localPath, { overwrite: true });
          have = 0;
          emit(job, { done: 0, resumedFrom: undefined });
        }
        await target.commit();
        finishOk(job, { bytes: r.bytes, path, localPath: target.path, ...(r.from > 0 && { resumedFrom: r.from }) });
      } catch (e) { await target.abort(); finishError(job, e); }
    })();
    return json(res, 202, { id: job.id, run: job.run, target: iaText(ia), localPath: target.path });
  }

  async function fwupdate(ia, q, req, res) {
    const file = await bodyFile(req, q);
    const name = String(q.get('name') ?? q.get('file') ?? '').replace(/[\u0000-\u001f\u007f]/g, '').split(/[\\/]/).pop().slice(0, 120);
    const confirmed = new Set(String(q.get('confirm') ?? '').split(',').filter(Boolean));
    const prep = prepareFirmware({ file, name });
    if (!prep.ok) throw new ManagedError(400, 'invalidFirmware', N_('Die Datei ist keine passende Firmware für den Update über den Bus: {reason}'), { reason: prep.message });
    const job = begin(ia, 'fwupdate');
    emit(job, { path: FIRMWARE_PATH, name, total: prep.payload.length, done: 0 });
    let sess = null;
    let device = null;
    let issues = [];
    let canResume = false;
    let versionOk = false;
    let checked = null;
    let key = null;
    try {
      sess = await acquire(ia, { signal: job.ac.signal });
      const feats = await sess.client.features();
      canResume = feats.resume === true;
      checked = feats;
      key = sess.hub?.key ?? null;
      if (!feats.update) throw new FileTransferError('noUpdateSupport');
      let version = null;
      try { version = await sess.client.version(); } catch (e) { if (!(e instanceof FileTransferError) || e.code !== 'noReply') throw e; }
      versionOk = !!version && (version.major > 0 || version.minor > 1 || (version.minor === 1 && version.revision >= 5));
      if (version && !version.compatible && q.get('force') !== '1') throw new FileTransferError('versionIncompatible', { params: { version: version.text } });
      device = await readDeviceFirmware((pid) => sess.transport.readProperty(pid));
      issues = compareFirmware(prep.knx, device);
      if (issues.length && !confirmed.has('mismatch')) throw new ManagedError(409, 'firmwareMismatch', N_('Die Firmware passt nicht zur Firmware im Gerät (anderes Gerät, ältere oder gleiche Version)'), { issues: issues.join(',') });
      if ((!prep.knx || !device) && !confirmed.has('unchecked')) throw new ManagedError(409, 'firmwareUnchecked', N_('Ob die Firmware zum Gerät passt, lässt sich nicht prüfen'), { issues: !prep.knx ? 'noTag' : 'noDevice' });
    } catch (e) {
      release(sess);
      throw finishError(job, e);
    }
    release(sess);
    const sameWay = (s) => { if (!s || s.hub?.key !== key) throw new ManagedError(409, 'connectionChanged', N_('Die KNX-Verbindung wurde gewechselt; das Gerät wird nicht mehr beschrieben und die Firmware nicht eingespielt. Bitte das Update erneut starten.')); };
    (async () => {
      let current = null;
      try {
        let used = null;
        const r = await attempts(job, ia, async (s) => {
          sameWay(s);
          const f = await s.client.features();
          if (f.legacy && !checked.legacy) { s.client.forgetFeatures(); throw new FileTransferError('noReply'); }
          sameWay(s);
          const res = await s.client.upload(FIRMWARE_PATH, prep.payload, { resume: versionOk, verify: true, signal: job.ac.signal, onProgress: progressOf(job), onStart: (x) => { sameWay(s); onUploadStart(job)(x); } });
          used = s;
          return res;
        }, { mayRetry: async () => canResume });
        current = await acquire(ia, { signal: job.ac.signal });
        sameWay(current);
        let crcOk = r.crcOk === true;
        if (crcOk && current !== used) {
          const dev = await current.client.info(FIRMWARE_PATH);
          crcOk = dev.size === prep.payload.length && dev.crc32 === fileCrc32(prep.payload);
        }
        if (!crcOk) {
          sameWay(current);
          try { await current.client.remove(FIRMWARE_PATH); } catch { }
          throw new FileTransferError('firmwareCrcMismatch');
        }
        emit(job, { phase: 'start' });
        sameWay(current);
        await current.client.fwUpdate(FIRMWARE_PATH, { signal: job.ac.signal });
        finishOk(job, { bytes: r.bytes, path: FIRMWARE_PATH, crcOk: true, restarting: true });
      } catch (e) { finishError(job, e); } finally {
        await closeSession(current ?? hub?.sessions.get(ia));
        if (hub && hub.sessions.size === 0 && pinging === 0) await closeHub();
      }
    })();
    return json(res, 202, { id: job.id, run: job.run, target: iaText(ia), bytes: prep.payload.length, issues, device, knx: prep.knx });
  }

  function route(req, res, url, fail) {
    const m = ROUTE.exec(url.pathname);
    if (!m) return false;
    const op = m[1];
    const run = async () => {
      const isGet = req.method === 'GET' && op === 'download';
      if (req.method !== 'POST' && !isGet) throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (network && !access?.required && MUTATING.has(op)) throw new ManagedError(403, 'noPassword', N_('Ohne Passwort im Netzbetrieb nicht erlaubt: Dateien auf dem Gerät ändern. Bitte OPENKNX_PASSWORD setzen.'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      return handle(op === 'features' ? 'version' : op, req, res, url, fail);
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  return {
    route,
    ping,
    linkState: () => (jobs.size > 0 || pinging > 0 || pingWaiting.length > 0 || hubOpening || now() < busyUntil ? 'busy' : hub ? 'open' : 'idle'),
    snapshot: () => [...[...jobs.values()].filter((j) => !j.quiet).map((j) => j.event), ...last.values()].filter((e, i, a) => a.findIndex((x) => x.target === e.target) === i),
    async close() {
      closed = true;
      wakeHubWaiters();
      for (const j of jobs.values()) j.ac.abort();
      await closeHub();
    },
  };
}
