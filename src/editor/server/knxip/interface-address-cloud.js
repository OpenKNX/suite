import { CLOUD_ERROR_TEXT, CLOUD_FINAL } from '../../../shared/core/cloud-connect.js';
import { OBJECT_TYPE, PID } from '../../../shared/core/knxip-mgmt.js';
import { iaText } from '../../../shared/core/knxip.js';
import { N_ } from '../../../shared/core/i18n.js';
import { parseAddress, parseLData, scanLine } from '../../../shared/core/line-scan.js';
import { createBroadcast } from '../../../shared/core/mgmt-broadcast.js';
import { createDeviceSession } from '../../../shared/core/prog-mode.js';
import { InterfaceAddressError, NONE, orderChanges } from '../../../shared/server/knxip/interface-address.js';
import { withSecureIa } from './ia-secure.js';
import { secureLink } from './secure-link.js';
import { noteSync, secureGap } from '../../core/load-secure.js';

const err = (status, code, text, params, extra) => new InterfaceAddressError(status, code, text, params, extra);
const PID_SERIAL = 11;
const PID_OBJECT_TYPE = 1;
const MAX_OBJECTS = 32;
const CHUNK = 5;
export const CLOUD_IA_TIMING = Object.freeze({
  snWaitMs: 3000,
  session: { replyMs: 5000, ackMs: 3000 },
  connectTries: 3, connectDelayMs: 2000,
  tlWaitMs: 6500,
});

export async function checkAddressesOnLink(link, addresses, timing = {}) {
  const out = {};
  const heard = new Set();
  const stop = link.listen((raw) => { const f = parseLData(raw); if (f?.kind === 'ind') heard.add(f.src); });
  try {
    for (const ia of addresses) {
      const r = await scanLine({ line: '0.0', targets: [ia], link, status: false, application: false, details: false, progModeSearch: false, timing: { repeats: 1, ...timing } });
      const d = r.found?.[0];
      out[ia] = heard.has(ia) || d?.state === 'read' ? true : d?.state === 'inUse' ? null : false;
    }
  } finally { stop?.(); }
  return out;
}

function connectError(e) {
  if (e instanceof InterfaceAddressError || e?.name === 'AbortError') return e;
  if (Object.hasOwn(CLOUD_ERROR_TEXT, e?.code)) return err(502, e.code, CLOUD_ERROR_TEXT[e.code], { detail: e.detail || '?' });
  if (e?.code === 'status') return err(409, 'mgmtBusy', N_('Das Gerät hat die Verbindung über die KNX Cloud abgelehnt ({detail}).'), { detail: e.detail || '?' });
  return err(502, 'closed', N_('Die Verbindung über die KNX Cloud ist fehlgeschlagen ({detail}).'), { detail: e?.code ?? '?' });
}
const noReply = () => err(504, 'noReply', N_('Das Gerät antwortet über die KNX Cloud nicht.'));
const lostError = () => err(502, 'closed', N_('Die Verbindung über die KNX Cloud ist abgebrochen.'));
const denied = () => err(502, 'accessDenied', N_('Das Gerät hat den Zugriff auf seine Adressen verweigert.'));
const conflictError = (ia) => err(409, 'addressConflict', N_('Unter der Adresse {address} antwortet mehr als ein Gerät. Die Tunneladressen lassen sich so nicht lesen oder ändern.'), { address: iaText(ia) });
const changeText = (list) => list.map((c) => `${c.from === null ? '–' : iaText(c.from)} → ${iaText(c.to)}`).join(', ');
const unconfirmed = (list) => err(502, 'unconfirmed', N_('Gesendet, aber nicht bestätigt: {change}. Das Gerät ließ sich danach nicht lesen; im Projekt wurde nichts geändert. Bitte die Adressen prüfen, bevor erneut geändert wird.'), { change: changeText(list) });
const stateText = (s) => [s.own, ...s.slots.map((x) => x.address)].map((a) => (a === null ? '–' : iaText(a))).join(', ');
const applyPlan = (current, plan) => ({
  own: plan.find((c) => c.field === 'own')?.to ?? current.own,
  slots: current.slots.map((x) => ({ index: x.index, address: plan.find((c) => c.field === 'slot' && c.index === x.index)?.to ?? x.address })),
});

export function createInterfaceCloud({ deviceOf, open, timing = {} }) {
  const T = { ...CLOUD_IA_TIMING, ...timing, session: { ...CLOUD_IA_TIMING.session, ...(timing.session ?? {}) } };
  const secureTiming = { secureSyncMs: timing.secureSyncMs, secureSyncGapMs: timing.secureSyncGapMs };
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

  const lastIa = new Map();

  async function run({ key, serial, project }, fn) {
    const device = deviceOf(project, serial);
    const projectIa = device.address ? parseAddress(device.address) : null;
    let conn = null;
    let ia = null;
    let oldIa = null;
    let bySerial = false;

    async function drop() {
      const c = conn;
      conn = null;
      if (!c) return;
      c.off?.();
      try { await c.close(); } catch { }
    }
    async function connect({ tries = 1 } = {}) {
      if (conn && !conn.lost) return conn;
      await drop();
      for (let n = 1; ; n++) {
        try {
          const c = await open(key, project);
          c.off = c.link.listen(() => {}, () => { c.lost = true; });
          conn = c;
          return c;
        } catch (e) {
          if (n >= tries || e?.name === 'AbortError' || (e?.code !== 'status' && e?.code !== 'timeout' && e?.code !== 'connect' && e?.code !== 'closed')) throw connectError(e);
          await wait(T.connectDelayMs);
        }
      }
    }
    const reconnect = async () => { await drop(); return connect({ tries: T.connectTries }); };
    const connectionFailure = (e) => !!conn?.lost || e?.name === 'BusError' || ['noReply', 'closed', 'ownAddressChanged'].includes(e?.code) && !(e instanceof InterfaceAddressError);

    async function serialServices(fn2) {
      const { link } = await connect();
      if (!device.secure) {
        const bc = createBroadcast({ link });
        return fn2({ snRead: () => bc.snRead(serial, { waitMs: T.snWaitMs }), snWrite: (to) => bc.snWrite(serial, to) });
      }
      const a = device.access;
      const secure = { commissioning: 'toolKey', keys: () => ({ ...a.keys(), fdsk: null }), sequence: a.sequence(), onSecure: a.persist, serial };
      const known = ia ?? projectIa;
      await secureGap({ ia: lastIa.get(serial) ?? null, syncGapMs: timing.secureSyncGapMs });
      await secureGap({ ia: known, syncGapMs: timing.secureSyncGapMs });
      try {
        return await withSecureIa({ link, secure, timing: secureTiming, ia: known }, async (sec) => {
          await sec.prepare({ serial });
          return fn2({ snRead: () => sec.snRead(serial, { waitMs: T.snWaitMs }), snWrite: (to) => sec.snWrite(serial, to) });
        });
      } catch (e) {
        if (e?.code === 'secureNoSync') throw err(409, 'secureNoSync', N_('Das gesicherte Gerät antwortet nicht auf den Tool Key des Projekts. Es wurde nicht ungesichert zugegriffen.'));
        throw e;
      }
    }

    async function locate() {
      const found = await serialServices((s) => s.snRead());
      const sources = [...new Set((found ?? []).map((x) => x.ia))];
      if (sources.length > 1) throw err(409, 'serialAmbiguous', N_('Mehrere Geräte antworten auf die Seriennummer dieses Geräts.'));
      bySerial = sources.length === 1;
      const candidates = bySerial ? sources : [...new Set([ia, oldIa, projectIa].filter((x) => x !== null))];
      if (!candidates.length) throw noReply();
      for (let i = 0; i < candidates.length; i++) {
        await use(candidates[i]);
        if (candidates.length === 1) return;
        try { await withDevice(async () => {}); return; } catch (e) {
          const next = e?.code === 'serialMismatch' || (!(e instanceof InterfaceAddressError) && ['noReply', 'closed'].includes(e?.code));
          if (!next || conn?.lost) throw e;
          if (i === candidates.length - 1) { ia = candidates[0]; throw e; }
        }
      }
    }
    async function use(address) {
      ia = address;
      if (device.secure) lastIa.set(serial, ia);
      if (device.secure) noteSync(ia);
      const { link } = await connect();
      if (link.ia === ia) throw err(409, 'tunnelIsDevice', N_('Der Tunnel über die KNX Cloud benutzt die eigene Adresse des Geräts ({address}). So lässt sich das Gerät nicht verwalten.'), { address: iaText(ia) });
    }

    async function withDevice(fn2) {
      const { link } = await connect();
      const sec = device.secure ? secureLink(link, { ia, access: { ...device.access, keys: () => ({ ...device.access.keys(), fdsk: null }) }, timing: secureTiming }) : null;
      const session = createDeviceSession({ link: sec ? sec.link : link, ia, timing: T.session, maxApdu: 15 });
      try {
        await session.open();
        const sn = await session.readProp(PID_SERIAL, 0);
        if (!sn) throw denied();
        if ([...sn].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase() !== serial) {
          if (bySerial || session.hasConflict()) throw conflictError(ia);
          throw err(409, 'serialMismatch', N_('Das Gerät unter der Adresse {address} hat nicht die Seriennummer {serial} aus dem Projekt. Es wurde nichts geändert.'), { address: iaText(ia), serial });
        }
        let object = null;
        for (let i = 0; i < MAX_OBJECTS && object === null; i++) {
          const type = await session.readProp(PID_OBJECT_TYPE, i);
          if (!type) break;
          if (((type[0] << 8) | type[1]) === OBJECT_TYPE.KNXNETIP_PARAMETER) object = i;
        }
        if (session.hasConflict()) throw conflictError(ia);
        if (object === null) throw err(502, 'unreadable', N_('Die Adressen der Schnittstelle sind nicht lesbar.'));
        return await fn2(session, object);
      } catch (e) {
        if (e?.code === 'secureNoSync') throw err(409, 'secureNoSync', N_('Das gesicherte Gerät antwortet nicht auf den Tool Key des Projekts. Es wurde nicht ungesichert zugegriffen.'));
        throw e;
      } finally {
        try { await session.close(); } catch { }
        sec?.finish();
      }
    }

    async function readOnce() {
      await locate();
      return withDevice(async (session, object) => {
        const words = (r, n) => { if (!r || r.data.length < n * 2) throw denied(); return Array.from({ length: n }, (_, i) => (r.data[2 * i] << 8) | r.data[2 * i + 1]); };
        const [own] = words(await session.readPropRange(PID.KNX_INDIVIDUAL_ADDRESS, object, 1, 1), 1);
        const [n] = words(await session.readPropRange(PID.ADDITIONAL_INDIVIDUAL_ADDRESSES, object, 0, 1), 1);
        const list = [];
        for (let start = 1; start <= n; start += CHUNK) {
          const count = Math.min(CHUNK, n - start + 1);
          list.push(...words(await session.readPropRange(PID.ADDITIONAL_INDIVIDUAL_ADDRESSES, object, start, count), count));
        }
        if (session.hasConflict()) throw conflictError(ia);
        return { own: own === NONE ? null : own, slots: list.map((v, i) => ({ index: i + 1, address: v === NONE ? null : v })) };
      }).catch((e) => {
        if (e?.code === 'addressConflict' && bySerial) return { own: ia, slots: [], reason: 'addressConflict' };
        throw e;
      });
    }
    async function readAgain() {
      for (let n = 1; ; n++) {
        try { return await readOnce(); } catch (e) {
          if (!connectionFailure(e)) throw e;
          const dropped = !!conn?.lost || e?.name === 'BusError' || e?.code === 'closed';
          if (n >= (dropped ? T.connectTries : 2)) throw e;
          if (dropped) await wait(T.tlWaitMs);
          await reconnect();
        }
      }
    }
    async function readState() {
      try { return await readAgain(); } catch (e) {
        if (e instanceof InterfaceAddressError || e?.name === 'AbortError') throw e;
        if (conn?.lost || e?.name === 'BusError') throw lostError();
        if (e?.name === 'ProgModeError' || e?.name === 'IaProgramError') throw e.code === 'closed' ? lostError() : noReply();
        throw e;
      }
    }

    function locksOut(list, mine, current, tunnelIa) {
      let own = current.own;
      const slots = new Map(current.slots.map((x) => [x.index, x.address]));
      const before = new Set(current.slots.filter((x) => x.address === current.own).map((x) => x.index));
      return list.some((c, k) => {
        if (c.field === 'own') own = c.to; else slots.set(c.index, c.to);
        const reconnects = list.slice(k).includes(mine);
        if (!list.slice(0, k + 1).includes(mine) && own === tunnelIa) return true;
        return reconnects && [...slots].some(([i, a]) => a !== null && a === own && !(before.has(i) && own === current.own));
      });
    }
    function order(changes, mine, current, tunnelIa) {
      const rest = changes.filter((c) => c !== mine);
      const own = rest.find((c) => c.field === 'own');
      const others = rest.filter((c) => c !== own);
      const { cyclic } = orderChanges(changes);
      const fine = (list) => list.every((x, i) => list.slice(i + 1).every((y) => x.to !== y.from || (cyclic.includes(x) && cyclic.includes(y))));
      const candidates = (own ? [[...others, mine, own], [...rest, mine], [own, ...others, mine]] : [[...rest, mine]]).filter(fine);
      if (!candidates.length) {
        throw err(409, 'ownTunnelOrder', N_('Tunnel {n} trägt gerade die Verbindung über die KNX Cloud, und eine andere Änderung braucht seine jetzige Adresse. Bitte zuerst nur Tunnel {n} ändern, danach die übrigen.'), { n: mine.index });
      }
      const plan = candidates.find((list) => !locksOut(list, mine, current, tunnelIa));
      if (!plan) {
        throw err(409, 'ownTunnelOrder', N_('Bei dieser Änderung trüge zwischendurch ein Tunnel die eigene Adresse des Geräts, während sich die Verbindung über die KNX Cloud neu aufbauen muss. So wäre das Gerät nicht mehr erreichbar. Bitte in zwei Schritten ändern und dabei eine freie Adresse zwischenschalten.'));
      }
      return plan;
    }

    async function reread() {
      for (let n = 1; ; n++) {
        try {
          await reconnect();
          return await readState();
        } catch (e) {
          if (e?.name === 'AbortError') throw e;
          if (n >= T.connectTries || CLOUD_FINAL.has(e?.code)) return null;
          await wait(T.connectDelayMs);
        }
      }
    }

    let confirmed = null;
    async function read() {
      const s = confirmed;
      confirmed = null;
      return s ?? readState();
    }

    async function write(changes, current) {
      const tunnelIa = (await connect()).link.ia;
      const slot = current.slots.find((x) => x.address === tunnelIa)?.index;
      const mine = changes.find((c) => c.field === 'slot' && c.index === slot) ?? null;
      const plan = mine ? order(changes, mine, current, tunnelIa) : changes;
      const written = [];
      let fresh = null;
      let session = null;
      let release = null;
      const openSession = () => new Promise((ready, fail) => {
        let done;
        const held = new Promise((r) => { done = r; });
        const all = withDevice((s, object) => { ready({ s, object }); return held; });
        all.catch(fail);
        release = async () => { release = null; session = null; done(); await all.catch(() => {}); };
      });
      const closeSession = async () => { await release?.(); };
      const applied = (state, c) => (c.field === 'own' ? state.own : state.slots.find((x) => x.index === c.index)?.address) === c.to;
      const failWith = (failure, what) => {
        const e = failure instanceof InterfaceAddressError ? failure : lostError();
        e.extra = { ...e.extra, written: [...written], failed: what };
        throw e;
      };
      try {
        for (const c of plan) {
          const what = c.field === 'own' ? { field: 'own' } : { field: 'slot', index: c.index };
          let failure = null;
          let sent = false;
          let rejected = false;
          let unproven = false;
          fresh = null;
          try {
            if (c.field === 'own') {
              await closeSession();
              await serialServices((s) => { sent = true; oldIa = ia; return s.snWrite(c.to); });
              ia = c.to;
              if (device.secure) noteSync(ia);
              await locate();
              unproven = ia !== c.to;
            } else {
              session ??= await openSession();
              if (session.s.hasConflict()) throw conflictError(ia);
              sent = true;
              const r = await session.s.writeProp(PID.ADDITIONAL_INDIVIDUAL_ADDRESSES, [c.to >> 8, c.to & 0xff], { object: session.object, start: c.index, count: 1 });
              if (r === null) { rejected = true; failure = err(409, 'writeRefused', N_('Die Schnittstelle hat das Schreiben abgelehnt (Fehlercode {code}).'), { code: '–' }); }
              else unproven = ((r[0] << 8) | r[1]) !== c.to;
            }
          } catch (e) {
            if (e?.name === 'AbortError') throw e;
            failure = e;
          }
          if (sent && !rejected && (failure || unproven || c === mine)) {
            await closeSession();
            fresh = await reread();
            if (!fresh || (c.field === 'slot' && fresh.reason)) failWith(unconfirmed([c]), what);
            if (applied(fresh, c)) failure = null;
            else failure ??= err(502, 'verify', N_('Die Schnittstelle zeigt nach dem Schreiben nicht die neue Adresse; gelesen wurde: {state}.'), { state: stateText(fresh) });
          }
          if (failure) failWith(failure, what);
          written.push(what);
        }
        await closeSession();
        if (!fresh) {
          try { fresh = await readState(); } catch (e) {
            if (e?.name === 'AbortError') throw e;
            fresh = (await reread()) ?? applyPlan(current, plan);
          }
        }
        if (fresh.reason === 'addressConflict') fresh = { ...fresh, slots: applyPlan(current, plan).slots };
        confirmed = fresh;
      } finally { await closeSession(); }
    }

    const check = async (addresses) => checkAddressesOnLink((await connect()).link, addresses, T.check);

    try {
      await connect();
      return await fn({ device, read, write, check });
    } finally { await drop(); }
  }

  return { run };
}
