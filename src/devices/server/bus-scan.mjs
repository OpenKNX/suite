import { N_ } from '../../shared/core/i18n.js';
import { parseAddress, parseLine } from '../../shared/core/line-scan.js';
import { ManagedError } from '../store/managed-store.mjs';
import { BUS_SCAN_TOTAL } from '../filetransfer/bus-scan.mjs';
import { normalizeKnxSerial } from '../core/identity.mjs';
import { crossSite } from './flash.mjs';
import { windowOf } from './window.mjs';

export function createBusScan({ files, send = () => {}, helpers, access = null, record = () => {}, managed = null, now = () => Date.now() } = {}) {
  const hits = new Map();
  let run = null;
  let ac = null;

  const snapshot = () => (run ? { ...run, devices: [...hits].sort((a, b) => a[0] - b[0]).map(([, h]) => ({ ...h })) } : null);
  const emit = () => { try { send('busscan', snapshot()); } catch { } };

  function remember({ address, serial, firmware, version }) {
    if (!managed) return;
    const sn = normalizeKnxSerial(serial);
    if (sn) { managed.observe({ serial: sn, address, firmware, version }); return; }
    const same = managed.list().filter((d) => d.pa === address);
    if (same.length === 1 && !same[0].serial) managed.observeFirmware(address, { firmware, version });
  }

  function take(line, d, seen) {
    if (!d.firmware) {
      const h = hits.get(parseAddress(d.address));
      if (h && h.line === line && h.serial === d.serial && h.at < run.startedAt) h.at = now();
      return;
    }
    const key = `${d.address}|${d.serial}|${d.firmware}|${d.version}`;
    if (seen.has(key)) return;
    seen.add(key);
    const ia = parseAddress(d.address);
    hits.set(ia, { address: d.address, serial: d.serial, firmware: d.firmware, version: d.version, line, at: now() });
    try { record(ia, { reachable: true, firmware: { firmware: d.firmware, version: d.version } }, { observe: false }); remember(d); } catch { }
  }

  function start(line, owner) {
    const own = { line, startedAt: now(), running: true, done: 0, total: BUS_SCAN_TOTAL, answered: 0, aborted: false, owner };
    run = own;
    const controller = new AbortController();
    ac = controller;
    const seen = new Set();
    const finish = () => { own.running = false; emit(); };
    const scanning = files.scan(line, {
      signal: controller.signal,
      progress: ({ done, devices }) => {
        own.done = done;
        own.answered = devices.length;
        for (const d of devices) take(line, d, seen);
        emit();
      },
    });
    emit();
    scanning.then((result) => {
      for (const d of result.devices) take(line, d, seen);
      const answered = new Map(result.devices.map((d) => [d.address, d]));
      for (const [ia, h] of hits) {
        if (h.line !== line) continue;
        const d = answered.get(h.address);
        if (!d) { hits.delete(ia); try { record(ia, { reachable: false }); } catch { } }
        else if (!d.firmware && d.serial && d.serial !== h.serial) hits.delete(ia);
        else if (h.at < own.startedAt) h.at = now();
      }
      own.answered = result.devices.length;
      own.done = own.total;
      finish();
    }, (e) => {
      if (controller.signal.aborted) own.aborted = true;
      else if (e instanceof ManagedError) own.error = { code: e.code, text: e.text, params: e.params };
      else own.error = { code: 'internal', text: N_('Interner Fehler: {reason}'), params: { reason: String(e?.message ?? e) } };
      finish();
    });
  }

  function route(req, res, url, fail) {
    const cancel = url.pathname === '/api/busscan/cancel';
    if (!cancel && url.pathname !== '/api/busscan') return false;
    const handle = async () => {
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      if (cancel) {
        req.resume();
        ac?.abort();
        return helpers.json(res, 200, { ok: true });
      }
      const body = await helpers.readJson(req);
      const ln = typeof body?.line === 'string' ? parseLine(body.line) : null;
      if (!ln) throw new ManagedError(400, 'badLine', N_('Ungültige Linie'));
      const line = `${ln.b}.${ln.l}`;
      const blocked = files.scanBlocker(line);
      if (blocked) throw blocked;
      start(line, windowOf(req));
      return helpers.json(res, 202, { line });
    };
    handle().catch((e) => fail(res, e));
    return true;
  }

  function found(serial) {
    let best = null;
    for (const h of hits.values()) if (serial && String(h.serial ?? '').toUpperCase() === serial && (!best || h.at >= best.at)) best = h;
    return best ? { serial: best.serial, name: null, hostname: null, firmware: best.firmware, version: best.version, address: best.address, addresses: null, origin: 'bus' } : null;
  }

  function observed(ia, { firmware, version } = {}) {
    const h = hits.get(ia);
    if (!h || !firmware || !version || (h.firmware === firmware && h.version === version)) return;
    hits.set(ia, { ...h, firmware, version });
    emit();
  }

  return { route, snapshot, found, observed, close: () => ac?.abort() };
}
