import os from 'node:os';
import { connectionAvailable, iaText, KNXIP_MULTICAST } from '../../../shared/core/knxip.js';
import { buildRoutingIndication } from '../../../shared/core/knxip-tunnel.js';
import { parseCemi, buildGroupCemi, CEMI } from '../../../shared/core/cemi.js';
import { parseBusmon } from '../../core/busmonitor.js';
import { DEFAULT_MAX_TELEGRAMS } from '../../../shared/core/diagnostics-settings.js';
import { createRoutingSeen, ownOf } from '../../../shared/core/knxip-routing.js';
import { createTelegramRing } from './telegram-ring.js';
import { keyIdOf } from './routing-secure.js';
import { CLOUD_FINAL, cloudSerialOf } from '../../../shared/core/cloud-connect.js';
import { USB_FINAL, usbIdOf } from '../../../shared/core/usb-connect.js';
import { BusError } from './bus-util.js';
import { TAG, EVENTS, confirmFailed, createTelegramView } from './bus-telegrams.js';
import { targetFromSearch } from './bus-target.js';
import { routingCardKey } from './bus-routing.js';
import { createRoutingOwn } from './bus-routing-own.js';
import { createBusHub, BUS_TIMING } from './bus-hub.js';
import { connectionText, failReason, lostReason, targetText } from './connection-log.js';
import { transportControl, createTransportClaims, foreignFrame } from './transport-claims.js';

const ACCESS_REFUSED = new Set(['secureNoAccess', 'secureLogin', 'secureServer', 'usbAccess', 'cloudKey', 'cloudAccess', 'cloudLogin', 'cloudToken', 'cloudTokenRejected']);
const endEvent = (code) => (code === 'cloudAuto' || code === 'cloudClosed' ? code : ACCESS_REFUSED.has(code) ? 'accessStop' : 'lostStop');

let bindClock = Date.now();
const hasManual = (result, key) => { const m = /^tunnel:([\d.]+):(\d+)$/.exec(key ?? ''); return !m || (result?.devices ?? []).some((d) => !!d.connection && d.control?.ip === m[1] && d.control?.port === Number(m[2])); };

export { BusError };
const errorOfState = (x) => Object.assign(new BusError(x.code, x.detail), x.params ? { params: x.params } : {});
export { createRoutingSeen };
export { BUS_TIMING };
const FATAL = new Set(['busmonitorUnsupported', 'busmonitorRouter', 'busmonitorBusy', 'secureNoAccess', 'secureNeedsTcp', 'secureLogin', 'secureServer', 'autoNone', ...CLOUD_FINAL, ...USB_FINAL]);
const RECONNECT_FINAL = new Set(['busmonitorUnsupported', 'busmonitorRouter', 'secureNoAccess', 'secureNeedsTcp', 'secureLogin', 'secureServer', ...CLOUD_FINAL, 'usbAccess', 'usbUnsupported', 'usbNoEmi', 'usbNoBusmonitor']);

export const sameLink = (a, b, forIa = null) => typeof a?.key !== 'function' || typeof b?.key !== 'function' || a.key() === b.key(undefined, { forIa });

export function createBus({ monitor, createSocket, timing = {}, mode = 'group', capacity = DEFAULT_MAX_TELEGRAMS, onGroupValue = null, targetKey = null, chosenKey = null, choiceKey = null, holder = mode, lane = null, routingSeen = createRoutingSeen(), reserved = null, telegramLog = null, routingKey = null, routingGroup = null, routingConfirmed = null, routingMissing = null, secureAccess = null, secureKeys = null, log = null, hub = null, autoKeys = null, probe = null, reconnect = true, onChange = null } = {}) {
  const T = { ...BUS_TIMING, ...timing };
  const busmon = mode === 'busmon';
  const H = hub ?? createBusHub({ timing, ...(createSocket && { createSocket }), secureAccess, routingSeen, routingKey, routingConfirmed, telegramLog, log });
  let running = false;
  let lostUnseen = false;
  let bindSeq = ++bindClock;
  let boundProject;
  let boundAt = 0;
  const setBound = (v) => { if (v !== boundProject) boundAt = Date.now(); boundProject = v; bindSeq = ++bindClock; };
  const bindFrom = (project) => setBound(project === undefined ? undefined : (typeof project === 'string' && project ? project : null));
  let startProject = null;
  const linkPrj = () => (running && !leased ? startProject : null);
  let closed = false;
  let startedAt = null;
  let lastLink = null;
  let stoppedAt = null;
  let leased = false;
  const job = { count: 0, ia: null, pinKey: null, group: null, project: null };
  const wantedGroup = (forIa = null) => forIa?.group ?? (job.count > 0 ? job.group : null) ?? (rec.key && running && !leased ? rec.group : null) ?? (typeof routingGroup === 'function' ? routingGroup() : null) ?? KNXIP_MULTICAST;
  const rec = { key: null, choice: null, group: null, manual: false, unsure: false };
  const unbind = () => { rec.key = null; rec.choice = null; rec.group = null; rec.manual = false; rec.unsure = false; };
  let absentSince = null;
  let recon = null;
  let ended = false;
  let upSince = 0;
  let lastDelay = 0;
  const known = new Map();
  let lease = null;
  let opening = null;
  let error = null;
  let check = null;
  let starting = null;
  let runSeq = 0;
  let tail = false;
  const cur = () => lease?.conn ?? null;
  const readyConn = () => { const c = cur(); return c?.ready && !c.closing ? c : null; };
  const tlogOn = () => !!telegramLog && !busmon && (holder === 'tools' || job.count > 0 || tail) && telegramLog.enabled();
  const userName = () => (holder === 'tools' ? (lane ? `Werkzeuge (${lane})` : 'Werkzeuge') : busmon || holder === 'busmon' ? 'Busmonitor' : job.count > 0 || tail ? 'Werkzeuge (Gruppenmonitor-Verbindung)' : 'Gruppenmonitor');
  let haltReason = null;
  const ring = createTelegramRing({ capacity, slotBytes: busmon ? 48 : 32 });

  const changed = () => { if (!onChange) return; try { onChange(); } catch { } };
  const keep = (tag, data) => { ring.push(Date.now(), tag, data); changed(); };
  function record(t, dir) {
    if (leased || !running) return;
    keep(dir === 'out' ? TAG.out : TAG.in, t.raw);
    if (onGroupValue && !busmon && t.group && !confirmFailed(t)) { try { onGroupValue(t, dir); } catch { } }
  }
  function recordEvent(event) { keep(TAG.event + EVENTS.indexOf(event), []); }
  const view = createTelegramView({ ring, busmon });

  const sub = {
    busmon,
    lastFail: null,
    user: () => userName(),
    logs: () => tlogOn(),
    role: () => ({ kind: holder === 'tools' || job.count > 0 || tail ? 'tools' : busmon || holder === 'busmon' ? 'busMonitor' : 'groupMonitor', lane: lane ?? null }),
    onFrame(cemi) {
      if (busmon) { if (running && !leased && parseBusmon(cemi)) keep(TAG.in, cemi); return; }
      const t = parseCemi(cemi);
      if (t && (t.kind === 'ind' || t.kind === 'con')) record(t, t.kind === 'con' ? 'out' : 'in');
    },
    onRouting(t, dir) { record(t, dir); },
    onBusmonRaw(cemi) { if (running && !leased) keep(TAG.in, cemi); },
    quiet: (code, last) => ended || (!!recon && !!last) || (!!rec.key && running && !leased && job.count === 0 && (!recon || RECONNECT_FINAL.has(code))),
    onLoss(code, detail, soft = false) {
      if (soft && (job.count > 0 || leased || !running)) return;
      if (!soft) { lease = null; releaseClaims(); }
      lost(code, detail);
    },
  };

  function lost(code, detail) {
    const again = reconnect && running && !leased && !!rec.key;
    if (!again || job.count > 0) error = { code, detail };
    if (!again) { endRun(); return; }
    if (job.count === 0) { error = null; if (lease) leave(); }
    if (recon) return;
    const now = Date.now();
    const flapping = lastDelay > 0 && now - upSince < T.reconnectStableMs;
    recordEvent('lost');
    recon = { since: now, until: now + T.reconnectForMs, reason: { code, detail }, delay: flapping ? Math.min(lastDelay * 2, T.reconnectMaxMs) : T.reconnectFirstMs, next: null, end: null };
    recon.end = setTimeout(() => expire(), T.reconnectForMs);
    recon.end.unref?.();
    schedule();
  }
  function clearRecon() {
    if (!recon) return;
    clearTimeout(recon.next);
    clearTimeout(recon.end);
    recon = null;
  }
  function expire() { if (recon && job.count === 0) endRun(recon.reason); }
  function schedule() {
    if (!recon) return;
    clearTimeout(recon.next);
    lastDelay = recon.delay;
    recon.next = setTimeout(() => { attempt().catch(tickFailed); }, recon.delay);
    recon.next.unref?.();
  }
  async function attempt() {
    const r = recon;
    if (!r || !running || closed) return;
    if (job.count === 0) {
      if (opening) await opening;
      else {
        r.delay = Math.min(r.delay * 2, T.reconnectMaxMs);
        try { await ensure(true); } finally { if (recon === r) schedule(); }
        return;
      }
    }
    if (recon === r) schedule();
  }

  const targetKeyOf = (st, forIa = null) => (targetKey ? targetKey(st, { forIa }) : st.active) ?? null;
  const choiceOf = (st) => (choiceKey ? choiceKey(st) ?? null : targetKeyOf(st));
  const isChosen = (st, key) => st.chosen === key || [...Object.values(st.monitors ?? {}), ...Object.values(st.projects ?? {})].some((m) => m?.chosen === key);
  const routingChoiceGone = (st, key) => !!key?.startsWith('routing:') && !!st.result?.interfaces && !st.result.interfaces.some((i) => i.name === key.slice(8)) && isChosen(st, key);
  function wantKey(st, forIa = null, peek = false) {
    if (job.count > 0 && job.pinKey) return job.pinKey;
    if (recon && rec.key) return rec.key;
    if (rec.key && running && !leased) {
      if (choiceOf(st) === rec.choice) return rec.key;
      if (!peek) unbind();
    }
    return targetKeyOf(st, forIa ?? (job.count > 0 ? job.ia : null));
  }
  const holdsKey = () => lease?.key ?? null;
  const waiting = () => !!rec.key && running && !leased && !readyConn();
  const snapFor = (forIa = null) => monitor?.state?.(forIa?.project ?? (job.count > 0 ? job.project : null) ?? linkPrj()) ?? {};
  function target(st = snapFor(), forceKey = null, forIa = null, peek = false) {
    const key = forceKey ?? wantKey(st, forIa, peek);
    if (!key) return null;
    const project = forIa?.project ?? (job.count > 0 ? job.project : null) ?? null;
    const tg = targetFromSearch(st, key, known, project ?? linkPrj());
    if (tg?.kind === 'usb') { const u = H.usbInfo?.(key); return u ? { ...tg, medium: u.medium, deviceIa: u.ia, apdu: u.maxApdu } : tg; }
    return tg?.kind === 'routing' ? { ...tg, group: wantedGroup(forIa), ...(project && { project }) } : tg;
  }
  const routingAddress = createRoutingOwn({ T, routingSend: H.routing.send });
  const secureChanged = (c, tg) => { const k = typeof routingKey === 'function' ? routingKey(tg) : null; return (k ? keyIdOf(k) : null) !== (c.keyId ?? null); };

  const claimScopes = new Set();
  const claimsOf = (c) => {
    const scope = c.kind === 'routing' ? (c.card ?? c.hubEntry ?? c) : (c.hubEntry ?? c);
    scope.transportClaims ??= createTransportClaims();
    return scope.transportClaims;
  };
  const ownFrames = (c, fn) => { const claims = claimsOf(c); return (cemi) => { if (!foreignFrame(cemi, claims, sub)) fn(cemi); }; };
  function releaseClaims() { for (const cl of claimScopes) cl.releaseAll(sub); claimScopes.clear(); }
  function beforeSend(c, cemi) {
    if (telegramLog) { try { telegramLog.note?.(cemi); } catch { } }
    let t = null;
    try { t = transportControl(cemi); } catch { t = null; }
    if (!t) return null;
    const claims = claimsOf(c);
    if (t.kind === 'disconnect') { claims.release(t.ia, sub); return null; }
    if (!claims.claim(t.ia, sub)) {
      if (tlogOn()) { try { telegramLog.conn('target-in-use', c.key, { ia: iaText(t.ia) }); } catch { } }
      return new BusError('targetInUse', iaText(t.ia));
    }
    claimScopes.add(claims);
    return null;
  }

  function leave(reason = 'switch') {
    const l = lease;
    lease = null;
    releaseClaims();
    if (l) { l.left = true; l.release(reason, { logs: tlogOn() }); }
  }

  function endRun(why = null) {
    if (!running || leased || job.count > 0) return false;
    if (why) error = why;
    markEnd(error);
    clearRecon();
    runSeq++;
    stoppedAt = Date.now();
    running = false;
    setBound(undefined);
    unbind();
    clearInterval(check);
    check = null;
    if (lease) leave('stop');
    return true;
  }
  function markEnd(why) {
    ended = true;
    if (!rec.key) return;
    recordEvent(endEvent(why?.code));
    lostUnseen = true;
    if (!log) return;
    const expired = !!recon && why === recon.reason;
    const reason = expired ? `${lostReason(null, why.code, why.detail)}, nicht neu verbunden` : failReason(why?.code, why?.detail);
    try { log(connectionText('ended', { user: userName(), target: targetText(target(undefined, rec.key) ?? { name: rec.key }), reason })); } catch { }
  }
  function setError(e) {
    if (waiting() && error && !FATAL.has(e.code)) return;
    error = e;
  }
  function tickFailed(e) {
    if (recon && job.count === 0) return;
    try { if (!readyConn()) setError(e instanceof BusError ? { code: e.code, detail: e.detail } : { code: 'connect', detail: '' }); } catch { }
  }

  function settleCloud(st) {
    if (!rec.unsure || !running || leased || job.count > 0 || boundProject !== startProject) return false;
    const p = st.projects?.[startProject];
    if (!p || p.cloudUnknown) return false;
    rec.unsure = false;
    const now = p.cloud ? targetKeyOf(st) : null;
    return !!now && !!cloudSerialOf(now) && endRun({ code: 'cloudAuto', detail: '' });
  }

  async function ensure(retry = false) {
    if (!running || closed) return;
    if (opening && !recon) return;
    const st = snapFor();
    if (settleCloud(st)) return;
    const c = readyConn();
    if (running && !leased && job.count === 0 && rec.key && choiceKey) {
      if (choiceOf(st) !== rec.choice) { endRun({ code: 'none', detail: '' }); return; }
      const deleted = rec.manual && !!st.result && !hasManual(st.result, rec.key);
      const absent = deleted || (c?.kind === 'routing' && !!st.result?.interfaces && !target(st, rec.key));
      if (!absent) absentSince = null;
      else {
        absentSince ??= Date.now();
        if (Date.now() - absentSince >= T.missingMs) {
          absentSince = null;
          if (deleted || !reconnect) endRun({ code: 'closed', detail: 'interface' }); else lost('closed', 'interface');
          return;
        }
      }
      if (deleted && recon) return;
    }
    if (opening || (recon && !retry && job.count === 0)) return;
    if (job.count > 0 && c) return;
    if (c && chosenKey && chosenKey(st) === c.key && !(c.kind === 'routing' && secureChanged(c, c))) return;
    const decided = choiceOf(st);
    const want = wantKey(st);
    if (c && rec.key && want === rec.key && c.key === rec.key && !(c.kind === 'routing' && secureChanged(c, c))) return;
    const tg = target(st, want);
    if (!tg && routingChoiceGone(st, want) && !(recon && job.count === 0)) { if (lease) leave(); failed(null, { code: 'localGone', detail: want.slice(8) }); return; }
    if (!tg) { if (lease) leave(); if (recon && job.count === 0) return; setError({ code: 'none', detail: '' }); return; }
    if (c && c.key === tg.key && !(c.kind === 'routing' && (secureChanged(c, tg) || c.group !== tg.group))) return;
    if (lease && !c && lease.key === tg.key && lease.opening) return;
    if (lease) leave();
    const auto = recon ? null : autoListFor(st, tg);
    if (!auto && job.count > 0 && job.pinKey === null) job.pinKey = tg.key;
    const prj = job.count > 0 ? job.project : linkPrj();
    const missing = !tg.cloud && tg.kind === 'tunnel' && (!!st.projects?.[prj]?.cloud || (!!st.result && isChosen(st, tg.key))) && !connectionAvailable(st.result, tg.key);
    let h = null;
    const seq = runSeq;
    const run = auto ? openAuto(st, auto, decided, (x) => { h = x; }, seq) : (async () => {
      h = H.attach(tg, sub);
      lease = h;
      try { await h.ready; } catch (e) { failed(h, failureOf(e, tg, missing)); return; }
      done(h, tg, st, decided);
    })();
    opening = run
      .catch(() => { })
      .finally(() => {
        opening = null;
        if ((!running || closed) && lease) leave('stop');
        else if (running && lease && (target()?.key ?? null) !== lease.key) ensure().catch(() => {});
        else if (running && !closed && !lease && h?.left) ensure().catch(() => {});
        else if (running && !closed && !lease && seq !== runSeq) ensure().catch(() => {});
      });
    await opening;
  }
  function done(h, tg, st, decided) {
    if (lease !== h) return;
    if (closed) { leave('stop'); return; }
    error = null;
    upSince = Date.now();
    if (recon && tg.key === rec.key) { clearRecon(); recordEvent('reconnected'); }
    if (job.count > 0 && job.pinKey === null) job.pinKey = tg.key;
    if (job.count > 0 && tg.kind === 'routing' && job.group === null) job.group = tg.group;
    if (running && !leased && !rec.key) { rec.key = tg.key; rec.choice = decided; rec.group = tg.kind === 'routing' ? tg.group : null; rec.manual = !!tg.manual; rec.unsure = !!st.projects?.[startProject]?.cloudUnknown; }
    const conn = h.conn;
    if (conn?.ready) lastLink = linkOf(conn);
  }
  const failureOf = (e, tg, missing = false) => (missing && ['timeout', 'connect', 'closed'].includes(e?.code ?? 'connect') ? { code: 'localGone', detail: tg.name ?? tg.key }
    : { code: e?.code ?? 'connect', detail: e?.detail ?? String(e?.message ?? e), ...(e?.params && { params: e.params }) });
  function failed(h, f) {
    if (h?.left) return;
    if (h && lease === h) lease = null;
    if (recon && job.count === 0) { if (RECONNECT_FINAL.has(f.code)) endRun(f); return; }
    setError(f);
    if ((recon ? RECONNECT_FINAL : FATAL).has(f.code) || (running && !leased && job.count === 0)) {
      if (running && !leased) { stoppedAt = Date.now(); markEnd(f); }
      clearRecon(); running = false; setBound(undefined); unbind(); clearInterval(check); check = null;
    }
  }

  function autoListFor(st, tg) {
    if (typeof autoKeys !== 'function' || tg?.cloud || tg?.kind === 'usb') return null;
    const forJob = job.count > 0 && job.pinKey === null;
    const forRec = job.count === 0 && running && !leased && !rec.key;
    if (!forJob && !forRec) return null;
    let list = null;
    try { list = autoKeys(st, { forIa: forJob ? job.ia : null }); } catch { list = null; }
    if (!Array.isArray(list) || !list.length) return null;
    const out = [...new Set([tg.key, ...list.filter((k) => typeof k === 'string' && !cloudSerialOf(k) && !usbIdOf(k))])];
    return out.length > 1 ? out : null;
  }
  const NEXT = new Set(['timeout', 'connect', 'bind', 'secureLogin', 'secureServer', 'secureSession', 'secureNoAccess', 'secureNeedsTcp', 'busmonitorBusy', 'busmonitorUnsupported', 'busmonitorRouter', 'routingKeyMissing']);
  const nextable = (e) => e?.code === 'status' || NEXT.has(e?.code);
  const logAuto = (event, key, fields) => { if (tlogOn()) { try { telegramLog.conn(event, key, fields); } catch { } } };

  async function openAuto(st, list, decided, track, seq) {
    const tried = [];
    const stale = () => !running || closed || seq !== runSeq;
    for (let i = 0; i < list.length; i++) {
      if (stale()) return;
      const key = list[i];
      const last = i === list.length - 1;
      const tg = target(st, key);
      if (!tg) { tried.push({ key, name: key, code: 'none', detail: '' }); continue; }
      if (!last && tg.kind === 'tunnel' && typeof probe === 'function' && H.releasing?.(tg.key)) {
        try { await H.settled?.(); } catch { }
        if (stale()) return;
      }
      let fresh;
      if (!last && tg.kind === 'tunnel' && typeof probe === 'function' && !H.holds?.(tg.key)) {
        let v = null;
        try { v = await probe(tg); } catch { v = null; }
        if (stale()) return;
        if (v?.slots !== undefined || v?.source === 'description') fresh = v.slots ?? null;
        logAuto('auto-probe', key, { state: v?.state ?? 'unknown', ...(v?.source && { source: v.source }) });
        if (v?.state === 'busy' || v?.state === 'unreachable') {
          tried.push({ key, name: tg.name ?? key, code: v.state === 'busy' ? 'probeBusy' : 'probeSilent', detail: '' });
          logAuto('auto-next', key, { reason: v.state });
          continue;
        }
      }
      const h = H.attach(fresh === undefined ? tg : { ...tg, occupancy: fresh }, sub);
      lease = h;
      track(h);
      try { await h.ready; } catch (e) {
        if (h.left) return;
        if (seq !== runSeq) { if (lease === h) leave('stop'); return; }
        if (!last && nextable(e)) {
          if (lease === h) lease = null;
          tried.push({ key, name: tg.name ?? key, code: e?.code ?? 'connect', detail: e?.detail ?? '', ...(e?.params?.tunnels && { tunnels: e.params.tunnels }), ...(e?.params?.users && { users: e.params.users }) });
          logAuto('auto-next', key, { reason: e?.code ?? 'connect', ...(e?.detail && { detail: e.detail }) });
          continue;
        }
        const f = failureOf(e, tg);
        if (nextable(e) && tried.length) { tried.push({ key, name: tg.name ?? key, code: f.code, detail: f.detail, ...(e?.params?.tunnels && { tunnels: e.params.tunnels }), ...(e?.params?.users && { users: e.params.users }) }); failed(h, { code: 'autoNone', detail: '', params: { tried } }); return; }
        if (job.count > 0 && job.pinKey === null) job.pinKey = tg.key;
        failed(h, f);
        return;
      }
      if (seq !== runSeq) { if (lease === h) leave('stop'); return; }
      if (tried.length) logAuto('auto-taken', key, { skipped: tried.length });
      done(h, tg, st, decided);
      return;
    }
    failed(null, tried.length > 1 ? { code: 'autoNone', detail: '', params: { tried } } : { code: 'none', detail: '' });
  }
  const linkOf = (c) => ({ kind: c.kind, name: c.name, ...(c.kind === 'tunnel' && { ip: c.ip, port: c.port, transport: c.tcp ? 'tcp' : 'udp', nat: !!c.nat, ...(c.serial && { serial: c.serial }), ...(c.mac && { mac: c.mac }) }), ...(c.kind === 'usb' && c.usb?.serial && { serial: c.usb.serial }) });

  const self = {
    async start({ project } = {}) {
      if (closed) throw new BusError('closed');
      if (running) {
        if (leased) bindFrom(project);
        const c = readyConn();
        const st = monitor?.state?.(boundProject ?? null) ?? {};
        if (leased && c && !rec.key && targetKeyOf(st) === c.key) { rec.key = c.key; rec.choice = choiceOf(st); rec.group = c.kind === 'routing' ? c.group : null; rec.unsure = !!st.projects?.[boundProject]?.cloudUnknown; }
        if (leased) { startedAt = Date.now(); startProject = boundProject ?? null; }
        stoppedAt = null;
        leased = false;
        if (!rec.key) ensure().catch(() => {});
        return this.status();
      }
      while (!running && starting) { await starting; if (closed) throw new BusError('closed'); }
      if (running) return this.start({ project });
      error = null;
      sub.lastFail = null;
      running = true;
      runSeq++;
      bindFrom(project);
      startProject = boundProject ?? null;
      startedAt = Date.now(); stoppedAt = null; lastLink = null;
      unbind();
      clearRecon();
      upSince = 0; lastDelay = 0; ended = false;
      check = setInterval(() => { ensure().catch(tickFailed); }, T.checkMs);
      check.unref?.();
      let done; starting = new Promise((r) => { done = r; });
      try { await ensure(); } finally { starting = null; done(); }
      if (closed) { this.stop(); throw new BusError('closed'); }
      return this.status();
    },
    setProject(project) { if (running && !leased) bindFrom(project ?? null); return this.status(); },
    dropProject(prj) {
      if (prj && linkPrj() === prj && String(holdsKey() ?? rec.key ?? '').startsWith('cloud:')) endRun({ code: 'cloudClosed', detail: '' });
      if (boundProject && boundProject === prj) setBound(null);
    },
    linkProject() { return running && !leased ? startProject : undefined; },
    checkCloud(project = null) {
      if (settleCloud(snapFor())) throw new BusError('cloudAuto');
      if (rec.unsure && running && !leased && (project || boundProject) === startProject) throw new BusError('cloudProject');
    },
    cloudProject() { return String(holdsKey() ?? '').startsWith('cloud:') ? linkPrj() : null; },
    lostUnseen: () => lostUnseen,
    seen() { lostUnseen = false; },
    stop() {
      lostUnseen = false;
      if (running && !leased) { recordEvent('stop'); stoppedAt = Date.now(); }
      running = false;
      clearRecon();
      runSeq++;
      leased = false;
      setBound(undefined);
      unbind();
      clearInterval(check);
      check = null;
      const why = haltReason ?? 'stop'; haltReason = null;
      leave(why);
      error = null;
      return this.status();
    },
    clear() { ring.clear(); changed(); return this.status(); },
    setCapacity(n) { ring.resize(n); },
    holderId() { return holder; },
    laneName() { return lane; },
    claims() { return [...claimScopes].flatMap((cl) => cl.list().filter((x) => x.owner === sub).map((x) => x.ia)); },
    settled() { return H.settled(); },
    status(snap, { forIa = null, peek = false } = {}) {
      const st = snap ?? snapFor(forIa);
      const tg = target(st, null, forIa, peek);
      const conn = cur();
      if (conn?.ready && !leased && !peek) lastLink = linkOf(conn);
      const run = { link: lastLink, startedAt: startedAt === null ? null : new Date(startedAt).toISOString(), stoppedAt: stoppedAt === null || running ? null : new Date(stoppedAt).toISOString(), host: os.hostname() };
      const buffer = { bindSeq, lastId: ring.lastId, count: ring.length, capacity: ring.capacity, received: ring.received, dropped: ring.dropped };
      const rc = readyConn();
      const own = tg?.kind === 'routing' ? ownOf(rc && rc.kind === 'routing' && rc.key === tg.key ? rc.card : routingSeen.card(routingCardKey(tg))) : null;
      const targetOf = () => (!tg ? null : tg.kind === 'routing' ? { key: tg.key, kind: tg.kind, group: rc && rc.key === tg.key && rc.group ? rc.group : tg.group, ia: own !== null ? iaText(own) : null, addresses: own !== null ? [iaText(own)] : [] }
        : tg.kind !== 'tunnel' && tg.kind !== 'usb' ? { key: tg.key, kind: tg.kind }
        : { key: tg.key, kind: tg.kind, name: tg.name, tunnels: tg.tunnels ?? [], addresses: tg.addresses ?? [], interfaceIa: Number.isInteger(tg.deviceIa) ? iaText(tg.deviceIa) : null, medium: tg.medium ?? null,
          ia: conn?.ready && conn.key === tg.key && Number.isInteger(conn.ia) ? iaText(conn.ia) : null });
      const re = recon && running && !leased ? { since: new Date(recon.since).toISOString(), until: new Date(recon.until).toISOString(), reason: { ...recon.reason } } : null;
      const use = { inUse: job.count > 0 && !!rc, linkKey: rc ? rc.key : null, jobKey: job.count > 0 ? (job.pinKey ?? holdsKey()) : null, jobProject: job.count > 0 ? job.project : null };
      const bound = running && !leased && boundProject !== undefined ? { projectBound: true, project: boundProject } : {};
      if (leased) return { mode, running: false, connected: false, connection: null, target: targetOf(), error: null, waiting: false, reconnect: null, ...use, ...buffer, ...run, link: null, startedAt: null, stoppedAt: null };
      const others = lease?.entry ? lease.entry.subs.size - 1 : 0;
      return { mode, running, connected: !!conn?.ready, waiting: waiting(), reconnect: re, ...use, ...bound, ...(others > 0 && { shared: others }),
        connection: conn ? { key: conn.key, kind: conn.kind, name: conn.name, ia: !busmon && conn.kind === 'routing' ? (ownOf(conn.card) !== null ? iaText(ownOf(conn.card)) : null) : conn.ia !== null && conn.ia !== undefined && !busmon ? iaText(conn.ia) : null,
          ...(conn.usb && { usb: conn.usb }),
          ...(conn.secure ? { secure: { synced: conn.synced, ...conn.secureStats } } : {}) } : null,
        target: targetOf(), error: re ? null : error, ...buffer, ...run };
    },
    telegrams(since = 0, limit = Infinity, { project = null } = {}) {
      let keys = null;
      let have = false;
      const pinned = running && !leased && boundProject !== undefined;
      const keysOf = () => { if (!have) { keys = (pinned ? secureKeys?.(boundProject, { exact: true }) : secureKeys?.(project)) ?? null; have = true; } return keys; };
      return ring.since(since, limit).map((e) => view.telegramOf(e, keysOf)).filter(Boolean);
    },
    async send({ ga, service, data = [], small = false, project = null }) {
      if (busmon) throw new BusError('passive');
      const c = readyConn();
      if (!c) throw new BusError('notConnected');
      if (c.kind === 'routing') {
        const src = await routingAddress.own(c, { reserved: typeof reserved === 'function' ? reserved(project) : reserved, signal: null });
        const cemi = buildGroupCemi({ code: CEMI.L_DATA_IND, src, dst: ga, service, data, small });
        await H.routing.datagram(c, buildRoutingIndication(cemi), H.routing.conflictGuard(c, src));
        const t = parseCemi(cemi);
        for (const s of [...(c.hubEntry?.subs ?? [sub])]) if (!s.busmon) { try { s.onRouting?.(t, 'out'); } catch { } }
        return;
      }
      await H.tunnelSend(c, buildGroupCemi({ code: CEMI.L_DATA_REQ, src: 0, dst: ga, service, data, small }));
    },
    close(reason = 'exit') { haltReason = reason; this.stop(); },
    dispose(reason = 'stop') { closed = true; haltReason = reason; this.stop(); },
    disposed() { return closed; },
    active() { return running; },
    recording() { return running && !leased; },
    reconcile() { if (running) ensure().catch(() => {}); },
    autoFor({ forIa = null } = {}) {
      if (typeof autoKeys !== 'function') return false;
      try { const l = autoKeys(snapFor(forIa), { forIa }); return Array.isArray(l) && l.length > 1; } catch { return false; }
    },
    key(snap, { forIa = null } = {}) { return target(snap ?? snapFor(forIa), null, forIa)?.key ?? null; },
    targetFor(key) { const tg = key ? target(undefined, key) : null; return tg ? { key: tg.key, kind: tg.kind, ...((tg.kind === 'tunnel' || tg.kind === 'usb') && { medium: tg.medium ?? null, interfaceIa: Number.isInteger(tg.deviceIa) ? iaText(tg.deviceIa) : null }) } : null; },
    requireChoice({ key = null, forIa = null } = {}) {
      const st = snapFor(forIa);
      const want = key ?? wantKey(st, forIa, true);
      if (routingChoiceGone(st, want)) throw new BusError('localGone', want.slice(8));
    },
    bound() {
      if (job.count > 0) return job.pinKey ?? holdsKey();
      return rec.key && running && !leased ? rec.key : null;
    },
    recordingSince() { return running && !leased ? Math.max(startedAt ?? 0, boundAt) : null; },
    boundProjectId() { return running && !leased && typeof boundProject === 'string' && boundProject ? boundProject : null; },
    connId() { return lease?.id ?? null; },
    hub() { return H; },
    renew() { const c = readyConn(); if (c?.kind === 'tunnel') H.drop(c); },
    holds() { return holdsKey(); },
    jobProject() { return job.count > 0 ? job.project : null; },
    jobs() { return job.count; },
    routingGroup() { const c = readyConn(); return c?.kind === 'routing' ? c.group : wantedGroup(); },
    releasing(key) { return H.releasing(key); },
    async acquire({ key = null, forIa = null, signal = null } = {}) {
      if (busmon) throw new BusError('passive');
      if (closed) throw new BusError('closed');
      const foreign = (used) => key && used && used !== key;
      if (job.count > 0 && foreign(job.pinKey)) throw new BusError('busy', job.pinKey);
      if (recon && foreign(rec.key)) throw new BusError('busy', rec.key);
      job.count++;
      if (job.count === 1) { job.ia = forIa ?? null; job.group = forIa?.group ?? null; job.project = forIa?.project ?? null; }
      if (key && job.count === 1) job.pinKey = key;
      const onAbort = () => { if (job.count === 1 && leased && !readyConn() && (cloudSerialOf(holdsKey()) || usbIdOf(holdsKey()))) this.stop(); };
      signal?.addEventListener('abort', onAbort, { once: true });
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        if (--job.count > 0) return;
        job.pinKey = null; job.ia = null; job.group = null; job.project = null;
        releaseClaims();
        if (leased) { tail = true; haltReason = 'job'; try { this.stop(); } finally { tail = false; } }
        else if (running) {
          if (recon && Date.now() >= recon.until) endRun(recon.reason);
          else if (recon) { error = null; recon.delay = T.reconnectFirstMs; schedule(); }
          ensure().catch(() => {});
        }
      };
      try {
        while (!running && starting) await starting;
        if (!running) {
          leased = true;
          await this.start();
          if (!running && error) throw errorOfState(error);
        }
        if (recon && !readyConn()) await ensure();
        await opening;
        if (!readyConn() && opening) await opening;
        if (signal?.aborted && !readyConn()) throw Object.assign(new Error('Abgebrochen'), { name: 'AbortError' });
        const c = cur();
        if (foreign(c?.key)) throw new BusError('busy', c.key);
        if (job.pinKey === null && job.count > 0) job.pinKey = c && !c.closing ? c.key : null;
        if (c?.kind === 'routing' && !c.closing && routingMissing?.(c)) throw new BusError('routingKeyMissing');
        if (c && tlogOn()) { try { telegramLog.conn('acquired', c.key, { sharedWithGroupMonitor: !leased && holder === 'group' ? 1 : null }); } catch { } }
      } catch (e) { release(); throw e; } finally { signal?.removeEventListener('abort', onAbort); }
      return { release };
    },
    async ownAddress({ reserved: res = reserved, signal = null } = {}) {
      if (busmon) throw new BusError('passive');
      const c = readyConn();
      if (!c) throw error ? errorOfState(error) : new BusError('notConnected');
      if (c.kind !== 'routing') return c.ia;
      const own = await routingAddress.own(c, { reserved: typeof res === 'function' ? res() : res, signal });
      if (tlogOn()) { try { telegramLog.conn('own-address', c.key, { ia: iaText(own) }); } catch { } }
      return own;
    },
    link() {
      if (busmon) throw new BusError('passive');
      const c = readyConn();
      if (!c) throw error ? errorOfState(error) : new BusError('notConnected');
      if (c.kind === 'routing') {
        const own = ownOf(c.card);
        if (own === null) throw new BusError('ownAddress');
        c.card.own.ts = Date.now();
        const tg = target();
        const guard = H.routing.conflictGuard(c, own);
        return {
          ia: own, confirms: false, routing: true, maxApdu: 254, maxApduVia: 'ip', interfaceIa: null, endpoint: null,
          routers: (tg && tg.key === c.key ? tg.routers : c.routers) ?? [],
          send: (cemi) => {
            if (c.card.own?.ia === own) c.card.own.ts = Date.now();
            if (!c.ready) return Promise.reject(new BusError('closed'));
            const refused = beforeSend(c, cemi);
            return refused ? Promise.reject(refused) : H.routing.send(c, cemi, own, guard, true);
          },
          listen: (fn, onError) => {
            const heard = ownFrames(c, fn);
            c.listeners.add(heard);
            const e = typeof onError === 'function' ? { ia: own, fn: onError } : null;
            if (e) { c.errListeners.add(e); const x = !c.ready ? { err: new BusError('closed') } : c.card.conflicts.get(own); if (x) setImmediate(() => { if (!c.errListeners.delete(e)) return; try { onError(x.err); } catch { } }); }
            return () => { c.listeners.delete(heard); if (e) c.errListeners.delete(e); };
          },
          stats: () => ({ lost: c.lost }),
        };
      }
      const tg = target();
      const fresh = tg && tg.key === c.key ? tg : c;
      return {
        ia: c.ia,
        maxApdu: fresh.apdu ?? null,
        ...(c.kind === 'usb' && { maxApduVia: 'usb' }),
        interfaceIa: fresh.deviceIa ?? null,
        medium: c.medium ?? null,
        tunnelVersion: fresh.tunnelVersion ?? null,
        feature: (id, ms) => (c.ready && c.engine ? c.engine.featureGet(id, ms) : Promise.resolve(null)),
        endpoint: c.kind === 'usb' ? null : { key: c.key, ...(c.cloud && { cloud: true }), ip: c.ip, port: c.port, local: c.local ?? null, nat: !!c.nat, serial: fresh.serial ?? c.serial ?? null, hostIa: fresh.hostIa ?? c.hostIa ?? null, securedMgmt: !!(fresh.securedMgmt ?? c.securedMgmt) },
        send: (cemi) => {
          if (!c.ready) return Promise.reject(new BusError('closed'));
          const refused = beforeSend(c, cemi);
          return refused ? Promise.reject(refused) : H.tunnelSend(c, cemi, true);
        },
        listen: (fn, onError) => {
          const heard = ownFrames(c, fn);
          c.listeners.add(heard);
          const e = typeof onError === 'function' ? { ia: null, fn: onError } : null;
          if (e) { c.errListeners.add(e); if (!c.ready) setImmediate(() => { if (c.errListeners.delete(e)) { try { onError(new BusError('closed')); } catch { } } }); }
          return () => { c.listeners.delete(heard); if (e) c.errListeners.delete(e); };
        },
      };
    },
  };
  return self;
}
