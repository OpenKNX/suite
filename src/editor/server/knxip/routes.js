import express from 'express';
import { DiscoveryBusy, InvalidTargets } from '../../../shared/server/knxip/discovery.js';
import { BusError, sameLink } from './bus.js';
import { StoreError } from '../store/projects.js';
import { ConnectionError } from '../../../shared/server/knxip/connections.js';
import { sharedEventLog } from './connection-log.js';
import { createConnectionTester, accessCandidatesFor } from '../../../shared/server/knxip/connection-test.js';
import { connectionAvailable, isRouterTunnel, routingSecuredBySearch, CONNECTION_AUTO } from '../../../shared/core/knxip.js';
import { readKeyring, KeyringReadError } from '../../../shared/server/knx-secure/keyring.js';
import { createSecureAccessSessionApi, unlockKeyringFor } from '../../../shared/server/knxip/secure-access-session-api.js';
import { applyParams } from '../../../shared/core/memory.js';
import { LineScanError } from './line-scan.js';
import { DeviceError } from './device.js';
import { ProgModeError } from '../../../shared/core/prog-mode.js';
import { ProgramError } from '../../core/program-plan.js';
import { LoadRunError } from '../../core/load-run.js';
import { IaProgramError } from '../../../shared/core/ia-program.js';
import { DeviceResetError } from '../../../shared/core/device-reset.js';
import { GroupSendError } from './group-send.js';
import { onlineRoutes } from './online-routes.js';

export function busFailure(req, e) {
  switch (e.code) {
    case 'passive': return { status: 409, error: req.t('Im Busmonitor wird nichts gesendet.'), code: 'busmonitorActive' };
    case 'notConnected': case 'none': return { status: 409, error: req.t('Keine Verbindung zum Bus.'), code: e.code };
    case 'addressInUse': return { status: 409, error: req.t('Die Absenderadresse {address} wird von einem anderen Gerät oder Programm genutzt – bitte erneut starten, der Editor nimmt dann die nächste freie.', { address: e.detail || '?' }), code: e.code, detail: e.detail };
    case 'noFreeAddress': return { status: 409, error: req.t('Im Backbone 0.0.x ist keine freie Absenderadresse zu finden.'), code: e.code };
    case 'closed': return { status: 502, error: req.t('Die Verbindung wurde beendet.'), code: e.code };
    case 'ownAddress': return { status: 502, error: req.t('Die Absenderadresse im Backbone 0.0.x konnte nicht ermittelt werden.'), code: e.code };
    case 'frameNotAllowed': return { status: 409, error: req.t('Dieser Rahmen darf nicht gesendet werden.'), code: e.code };
    case 'routingKeyMissing': return { status: 409, error: req.t('Das Routing ist gesichert (KNX IP Secure), es fehlt der Backbone Key.'), code: e.code };
    case 'secureNoAccess': return { status: 409, error: req.t('Die Schnittstelle ist gesichert (KNX IP Secure) – für sie sind keine Zugangsdaten hinterlegt.'), code: e.code };
    case 'secureNeedsTcp': return { status: 409, error: req.t('Der Tunnel ist gesichert (KNX IP Secure) und geht nur über TCP – Protokoll auf TCP oder Automatisch stellen.'), code: e.code };
    case 'secureLogin': return { status: 409, error: req.t('Anmeldung an der gesicherten Schnittstelle fehlgeschlagen – Benutzer oder Passwort stimmen nicht.'), code: e.code };
    case 'secureServer': return { status: 409, error: req.t('Die Schnittstelle weist sich nicht mit dem hinterlegten Authentifizierungscode aus – der Code oder das Gerät stimmt nicht.'), code: e.code };
    case 'secureSession': return { status: 502, error: req.t('Die gesicherte Sitzung mit der Schnittstelle konnte nicht aufgebaut werden ({detail}).', { detail: e.detail || '?' }), code: e.code };
    default: return null;
  }
}

function groupSendFailure(req, res, e, { read = false } = {}) {
  if (e instanceof GroupSendError) {
    const x = e.extra;
    const text = {
      busy: () => req.t('Es läuft bereits ein Scan oder eine Geräteaktion.'),
      none: () => req.t('Keine Verbindung gewählt oder gefunden – siehe Auswahl rechts in der Werkzeugleiste.'),
      busmonitorActive: () => req.t('Im Busmonitor wird nichts gesendet.'),
      noDevice: () => (read ? req.t('Für die gesicherte Gruppenadresse {ga} gibt es kein Gerät, das im Namen des Editors lesen kann (sicher geladen, mit Gruppenschlüssel). Es wurde nichts gesendet.', { ga: x.ga }) : req.t('Für die gesicherte Gruppenadresse {ga} gibt es kein Gerät, das im Namen des Editors senden kann (sicher geladen, mit Gruppenschlüssel). Es wurde nichts gesendet.', { ga: x.ga })),
      secureApduTooSmall: () => req.t('Der Weg zum Gerät erlaubt zu kleine Telegramme für die gesicherte Übertragung (APDU {apdu}, nötig {minimum}). Es wurde nichts gesendet.', { apdu: x.apdu, minimum: x.minimum }),
      unreachable: () => (read ? req.t('Kein Gerät hat die gesicherte Gruppenadresse {ga} gelesen: {devices} antworten nicht oder der Tool Key passt nicht. Es wurde nichts gesendet.', { ga: x.ga, devices: (x.devices ?? []).join(', ') }) : req.t('Kein Gerät hat die gesicherte Gruppenadresse {ga} gesendet: {devices} antworten nicht oder der Tool Key passt nicht. Es wurde nichts gesendet.', { ga: x.ga, devices: (x.devices ?? []).join(', ') })),
      rejected: () => (read ? req.t('Das Gerät {device} hat den Auftrag, die Gruppenadresse {ga} zu lesen, abgelehnt: {name}. Es wurde nichts gesendet.', { device: x.device, ga: x.ga, name: x.returnName }) : req.t('Das Gerät {device} hat den Auftrag, auf die Gruppenadresse {ga} zu senden, abgelehnt: {name}. Es wurde nichts gesendet.', { device: x.device, ga: x.ga, name: x.returnName })),
    }[e.code] ?? (() => e.message);
    return res.status(e.status).json({ error: text(), code: e.code, ...(x.returnCode !== undefined && { returnCode: x.returnCode }), ...(x.device !== undefined && { device: x.device }) });
  }
  if (e instanceof BusError) {
    const known = busFailure(req, e);
    if (known) return res.status(known.status).json({ error: known.error, code: known.code, ...(known.detail !== undefined && { detail: known.detail }) });
    return res.status(e.code === 'timeout' ? 504 : 502).json({ error: req.t('Fehler bei der Verbindung zum Bus ({detail}).', { detail: e.detail || e.code }), code: e.code });
  }
  return res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) });
}

const PAGE_DEFAULT = 5000;
const PAGE_MAX = 20000;
function telegramPage(monitor, req) {
  const since = Number(req.query.since) || 0;
  const limit = Math.min(PAGE_MAX, Math.max(1, Math.floor(Number(req.query.limit)) || PAGE_DEFAULT));
  const status = monitor.status();
  const telegrams = monitor.telegrams(since, limit);
  return { ...status, telegrams, more: telegrams.length > 0 && telegrams.at(-1).id < status.lastId };
}

export function diagnosticsRoutes(app, { discovery, connections, monitor, bus, busmonitor, toolBus = null, toolsBus = null, lineScan, device = null, deviceTarget = null, infoTarget = null, program = null, programHooks = null, lastValues = null, projectExists = null, groupSend = null, groupSendTargets = null, groupObjects = null, connectionTest = null, routingSecure = null, secureAccess = null, online = null, onlineTarget = null, editGuard = null, log = null }) {
  const json = express.json({ limit: '16kb', type: 'application/json' });
  app.get('/api/diagnostics/interfaces', (req, res) => {
    try { res.json(discovery.interfaces()); } catch (e) { res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) }); }
  });
  if (lastValues) {
    app.put('/api/diagnostics/project', json, (req, res) => {
      const id = req.body?.id ?? null;
      if (id !== null && (typeof id !== 'string' || !id || id.length > 200)) return res.status(400).json({ error: req.t('Ungültige Angabe „id“.') });
      if (id !== null && projectExists && !projectExists(id)) return res.status(404).json({ error: req.t('Projekt nicht gefunden.') });
      res.json({ id: lastValues.select(id) });
    });
  }
  app.post('/api/diagnostics/search', json, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.interfaces != null && !(Array.isArray(body.interfaces) && body.interfaces.every((x) => typeof x === 'string'))) {
      return res.status(400).json({ error: req.t('Ungültige Angabe „interfaces“.') });
    }
    if (body.addresses != null && (typeof body.addresses !== 'string' || body.addresses.length > 4000)) return res.status(400).json({ error: req.t('Ungültige Angabe „addresses“.') });
    try {
      const o = { timeoutMs: body.timeoutMs, interfaces: body.interfaces ?? null, addresses: body.addresses ?? null };
      res.json(monitor ? await monitor.run(o, { manual: true }) : await discovery.search({ ...o, connections: connections?.list() ?? [] }));
    } catch (e) {
      if (e instanceof InvalidTargets) {
        const msg = e.code === 'limit' ? req.t('Zu viele Adressen ({n}): höchstens {max} sind erlaubt (entspricht einem /22-Netz).', { n: e.detail, max: e.max })
          : e.code === 'forbidden' ? req.t('Adresse nicht erlaubt: {detail} (keine Multicast-, Broadcast-, Loopback- oder 0.x-Ziele).', { detail: e.detail })
            : req.t('Ungültige Adresse: {detail}', { detail: e.detail });
        return res.status(400).json({ error: msg, code: `targets-${e.code}` });
      }
      if (e instanceof DiscoveryBusy) return res.status(409).json({ error: req.t('Die Suche läuft bereits.'), code: 'busy' });
      res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) });
    }
  });
  const guard = (fn) => (req, res) => {
    try { fn(req, res); } catch (e) {
      if (e?.status) { if (e.extra?.retryAfter) res.set('Retry-After', String(e.extra.retryAfter)); return res.status(e.status).json({ error: e.translate(req.t), ...e.extra }); }
      res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) });
    }
  };
  const linksOf = (sts) => {
    const links = {};
    for (const x of sts) if (x.connected && x.connection?.key) links[x.connection.key] = 'open';
    for (const x of sts) if (x.inUse && x.linkKey) links[x.linkKey] = 'busy';
    for (const x of sts) {
      const k = x.target?.key;
      if (k && links[k] !== 'open' && links[k] !== 'busy' && x.error && x.error.code !== 'none' && x.error.code !== 'occupied') links[k] = 'error';
    }
    return links;
  };
  const toolsOf = () => (toolsBus ? toolsBus() : bus) ?? null;
  const noChoice = { chosen: null, active: null, auto: false };
  const missing = (st, bound) => {
    if (!routingSecure) return {};
    const out = {};
    if (routingSecure.rememberFailed?.()) out.routingKeyRememberFailed = true;
    const keys = [bound, st.monitors?.group?.active, st.monitors?.busmon?.active, st.active].filter((k) => typeof k === 'string' && k.startsWith('routing:'));
    for (const k of keys) {
      const card = k.slice('routing:'.length);
      const iface = (st.result?.interfaces ?? []).find((i) => i.name === card);
      if (!iface || !routingSecuredBySearch(st.result, iface)) continue;
      if (routingSecure.key()) {
        const u = routingSecure.unconfirmed?.();
        if (u) out.routingKeyUnconfirmed = u;
        return out;
      }
      if (routingSecure.offByProject?.()) return out;
      let ring = null;
      try { const x = secureAccess?.keyring?.state(); if (x) ring = { exists: x.exists, protected: x.protected, locked: x.locked, damaged: x.damaged }; } catch { }
      const locked = routingSecure.lockedProject?.();
      out.routingKeyMissing = { card, keyring: ring, ...(locked && { reason: 'projectLocked', project: locked }) };
      return out;
    }
    return out;
  };
  app.get('/api/diagnostics/state', (req, res) => {
    const noMonitor = () => {
      const saved = connections?.getActive() ?? null;
      return { result: null, running: false, error: null, active: null, auto: true, ...(!saved || saved === CONNECTION_AUTO ? { automatic: true } : {}), chosen: saved === CONNECTION_AUTO ? null : saved };
    };
    const st = monitor ? monitor.state() : noMonitor();
    const snap = monitor ? st : undefined;
    const stOf = new Map();
    const statusOf = (b) => { if (!stOf.has(b)) stOf.set(b, b.status(snap)); return stOf.get(b); };
    const tools = toolBus ? (bus && bus.key(snap) === toolBus.key(snap) ? bus : toolBus) : toolsOf();
    const insts = [...new Set([bus, busmonitor, toolBus, tools, ...(app.locals.toolsPool?.all() ?? [])].filter(Boolean))];
    const sts = insts.map(statusOf);
    const links = linksOf(sts);
    const bm = busmonitor ? statusOf(busmonitor) : null;
    const bound = [toolBus, bus, ...(app.locals.toolsPool?.all() ?? [])].filter(Boolean).map((b) => statusOf(b).jobKey).find(Boolean) ?? null;
    const busmonitorKey = bm?.running ? (bm.connection?.key ?? bm.target?.key ?? null) : null;
    const mBound = (b) => { try { const k = b?.bound?.(); return typeof k === 'string' ? k : null; } catch { return null; } };
    const monitorsOut = st.monitors ? { group: { ...st.monitors.group, ...(mBound(bus) && { bound: mBound(bus) }) }, busmon: { ...st.monitors.busmon, ...(mBound(busmonitor) && { bound: mBound(busmonitor) }) } } : undefined;
    res.json({ ...st, ...(monitorsOut && { monitors: monitorsOut }), busmonitorKey: busmonitorKey?.startsWith('tunnel:') ? busmonitorKey : null, ...(!monitor && { monitors: { group: noChoice, busmon: noChoice } }),
      ...missing(st, bound),
      tools: { target: tools ? statusOf(tools).target ?? null : null, ...(bound && { bound }) }, links, link: links[st.active ?? st.chosen] ?? 'idle' });
  });
  if (connections) {
    const jobRunning = () => !!(lineScan?.busy() || device?.busy());
    app.put('/api/diagnostics/active', json, guard((req, res) => {
      res.json({ active: connections.setActive(req.body?.key ?? null) });
    }));
    const monitorChoice = (mode, inst) => guard((req, res) => {
      const key = req.body?.key === CONNECTION_AUTO ? null : req.body?.key ?? null;
      const st = monitor?.state();
      if (mode === 'busmon' && st && isRouterTunnel(st.result, key)) throw new StoreError(400, 'Ein Router unterstützt keinen Busmonitor – bitte ein Interface oder Routing wählen.', { code: 'busmonitorRouter' });
      if (jobRunning() && st) {
        const next = monitor.effectiveKey?.(mode, key) ?? (key && connectionAvailable(st.result, key) ? key : st.monitors[mode].active);
        const jobs = [bus, toolBus, toolsOf()].filter((b, i, a) => b && a.indexOf(b) === i).filter((b) => b.status?.(st)?.inUse);
        const held = jobs.map((b) => b.status(st).linkKey);
        if (next && !next.startsWith('routing:') && held.includes(next) && !jobs.includes(inst) && st.monitors[mode].active !== next) return occupied(req, res, 'tools');
      }
      connections.setMonitorChoice(mode, key);
      const after = monitor?.state().monitors[mode] ?? noChoice;
      inst?.reconcile();
      res.json({ chosen: after.chosen, active: after.active });
    });
    app.put('/api/diagnostics/monitor/connection', json, monitorChoice('group', bus));
    app.put('/api/diagnostics/busmonitor/connection', json, monitorChoice('busmon', busmonitor));
    app.get('/api/diagnostics/connections', guard((req, res) => res.json(connections.list())));
    const tester = connectionTest ?? createConnectionTester({ accessCandidates: accessCandidatesFor({ secureAccess, getResult: () => monitor?.state().result ?? null }), onEvent: sharedEventLog(log, 'Verbindungstest', 'Tunnel') });
    app.post('/api/diagnostics/connections/test', json, async (req, res) => {
      try { res.json(await tester.test(req.body)); } catch (e) { res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) }); }
    });
    app.post('/api/diagnostics/connections', json, guard((req, res) => res.status(201).json(connections.add(req.body))));
    app.put('/api/diagnostics/connections/:id', json, guard((req, res) => res.json(connections.update(req.params.id, req.body))));
    app.delete('/api/diagnostics/connections/:id', guard((req, res) => res.json(connections.remove(req.params.id))));
  }
  const keyring = secureAccess?.keyring ?? null;
  const unlockKeyring = (password) => unlockKeyringFor(keyring, password);
  if (routingSecure) {
    const reconcileAll = () => { for (const b of [bus, busmonitor, toolBus, ...(app.locals.toolsPool?.all() ?? [])]) b?.reconcile?.(); };
    const keyOfBody = (b) => {
      if (typeof b.knxkeys === 'string' && b.knxkeys !== '') {
        let ring;
        try { ring = readKeyring(Buffer.from(b.knxkeys, 'base64'), typeof b.password === 'string' ? b.password : ''); } catch (e) {
          if (!(e instanceof KeyringReadError)) throw e;
          throw e.code === 'password' ? new ConnectionError(400, 'Das Passwort der importierten Datei ist falsch.', { code: 'foreignPassword' }) : new ConnectionError(400, 'Die Datei ist kein Schlüsselbund (.knxkeys).', { code: 'format' });
        }
        if (!ring.backbone?.key) throw new ConnectionError(400, 'Die Datei enthält keinen Backbone Key.', { code: 'noBackbone' });
        return Uint8Array.from(Buffer.from(ring.backbone.key, 'base64'));
      }
      if (typeof b.key === 'string' && /^[0-9a-fA-F]{32}$/.test(b.key.trim())) return Uint8Array.from(Buffer.from(b.key.trim(), 'hex'));
      throw new ConnectionError(400, 'Der Backbone Key ist ungültig (32 Hexadezimalzeichen oder 16 Byte).', { code: 'invalid', field: 'key' });
    };
    app.put('/api/diagnostics/routing-secure/session', express.json({ limit: '1mb', type: 'application/json' }), guard((req, res) => {
      const b = req.body && typeof req.body === 'object' ? req.body : {};
      const key = keyOfBody(b);
      const remember = b.remember === true && !!keyring;
      if (remember) unlockKeyring(b.keyringPassword);
      routingSecure.setSessionKey(key, { remember: remember ? () => keyring.setBackbone({ key }) : null });
      reconcileAll();
      res.json({ remember });
    }));
    app.delete('/api/diagnostics/routing-secure/session', guard((req, res) => {
      routingSecure.setSessionKey(null);
      reconcileAll();
      res.json({ ok: true });
    }));
  }
  if (secureAccess?.ram) {
    const session = createSecureAccessSessionApi({ ram: secureAccess.ram, keyring });
    app.get('/api/diagnostics/secure-access/session/pending', guard((req, res) => res.json(session.pending())));
    app.get('/api/diagnostics/secure-access/session', guard((req, res) => res.json(session.list())));
    app.put('/api/diagnostics/secure-access/session', json, guard((req, res) => res.json(session.put(req.body))));
    app.delete('/api/diagnostics/secure-access/session', guard((req, res) => res.json(session.remove(req.query))));
  }
  const HOLDER_TEXT = {
    group: (req) => req.t('Die Schnittstelle wird gerade vom Gruppenmonitor genutzt.'),
    busmon: (req) => req.t('Die Schnittstelle wird gerade vom Busmonitor genutzt.'),
    tools: (req) => req.t('Die Schnittstelle wird gerade vom Linien-Scan oder einer Geräteaktion genutzt.'),
  };
  const occupied = (req, res, holder) => res.status(409).json({ error: (HOLDER_TEXT[holder] ?? HOLDER_TEXT.tools)(req), code: 'occupied', detail: holder });
  if (bus) {
    app.get('/api/diagnostics/monitor', (req, res) => res.json(telegramPage(bus, req)));
    app.post('/api/diagnostics/monitor/start', async (req, res) => {
      try { res.json(await bus.start()); } catch (e) {
        if (e instanceof BusError && e.code === 'occupied') return occupied(req, res, e.detail);
        throw e;
      }
    });
    app.post('/api/diagnostics/monitor/stop', (req, res) => res.json(bus.stop()));
    app.post('/api/diagnostics/monitor/clear', (req, res) => res.json(bus.clear()));
    app.post('/api/diagnostics/monitor/send', json, async (req, res) => {
      if (busmonitor?.status().running && sameLink(busmonitor, bus) && !bus.key?.()?.startsWith('routing:')) return res.status(409).json({ error: req.t('Im Busmonitor wird nichts gesendet.'), code: 'busmonitorActive' });
      const b = req.body && typeof req.body === 'object' ? req.body : {};
      const data = b.data ?? [];
      const okData = Array.isArray(data) && data.length <= 14 && data.every((x) => Number.isInteger(x) && x >= 0 && x <= 255);
      if (!Number.isInteger(b.ga) || b.ga < 1 || b.ga > 0xffff || !['write', 'read'].includes(b.service) || !okData
        || (b.small && (data.length !== 1 || data[0] > 0x3f)) || (b.service === 'write' && !data.length)) {
        return res.status(400).json({ error: req.t('Ungültiges Telegramm.'), code: 'invalid' });
      }
      const readFor = b.service === 'read' && b.readFor !== undefined && b.readFor !== null ? b.readFor : null;
      if (readFor !== null && (typeof readFor !== 'string' || !readFor || readFor.length > 200)) return res.status(400).json({ error: req.t('Ungültige Angabe „readFor“.'), code: 'invalid' });
      if (readFor !== null && projectExists && !projectExists(readFor)) return res.status(404).json({ error: req.t('Projekt nicht gefunden.') });
      const writeFor = b.service === 'write' && b.writeFor !== undefined && b.writeFor !== null ? b.writeFor : null;
      if (writeFor !== null && (typeof writeFor !== 'string' || !writeFor || writeFor.length > 200)) return res.status(400).json({ error: req.t('Ungültige Angabe „writeFor“.'), code: 'invalid' });
      if (writeFor !== null && projectExists && !projectExists(writeFor)) return res.status(404).json({ error: req.t('Projekt nicht gefunden.') });
      const wrote = () => { if (writeFor !== null) lastValues?.setFor(writeFor, { dst: b.ga, data, small: !!b.small }); };
      if (b.service === 'read' && groupSend && groupSendTargets && typeof b.project === 'string' && b.project && b.project.length <= 200) {
        let found = null;
        try { found = groupSendTargets(b.project, b.ga); } catch { return res.status(409).json({ error: req.t('Projekt nicht lesbar – es wurde nichts gesendet.'), code: 'projectUnreadable' }); }
        if (found?.secure) {
          if (readFor !== null) lastValues?.expectRead(readFor, b.ga);
          try {
            const objectsOf = (t) => { try { return groupObjects ? groupObjects(b.project, t.id, b.ga) : []; } catch { return []; } };
            const r = await groupSend.read({ project: b.project, ga: b.ga, text: found.text, targets: found.targets, objectsOf });
            if (r.value) lastValues?.record({ group: true, dst: b.ga, service: 'response', data: r.value.data, small: r.value.small, src: r.ia }, 'in');
            else if (readFor !== null) lastValues?.cancelRead(readFor, b.ga);
            return res.json({ ok: true, secure: true, device: r.device, answered: !!r.value });
          } catch (e) {
            if (readFor !== null) lastValues?.cancelRead(readFor, b.ga);
            return groupSendFailure(req, res, e, { read: true });
          }
        }
      }
      if (b.service === 'write' && groupSend && groupSendTargets && typeof b.project === 'string' && b.project && b.project.length <= 200) {
        let found = null;
        try { found = groupSendTargets(b.project, b.ga); } catch { return res.status(409).json({ error: req.t('Projekt nicht lesbar – es wurde nichts gesendet.'), code: 'projectUnreadable' }); }
        if (found?.secure) {
          try {
            const r = await groupSend.send({ project: b.project, ga: b.ga, text: found.text, data, small: !!b.small, targets: found.targets });
            wrote();
            return res.json({ ok: true, secure: true, device: r.device });
          } catch (e) { return groupSendFailure(req, res, e); }
        }
      }
      if (readFor !== null) lastValues?.expectRead(readFor, b.ga);
      try {
        await bus.send({ ga: b.ga, service: b.service, data: b.service === 'read' ? [] : data, small: !!b.small, ...(typeof b.project === 'string' && b.project.length <= 200 && { project: b.project }) });
        wrote();
        res.json({ ok: true });
      } catch (e) {
        if (readFor !== null) lastValues?.cancelRead(readFor, b.ga);
        if (!(e instanceof BusError)) return res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) });
        const known = busFailure(req, e);
        if (known) return res.status(known.status).json({ error: known.error, code: known.code, ...(known.detail !== undefined && { detail: known.detail }) });
        if (e.code === 'timeout') return res.status(504).json({ error: req.t('Das Gerät hat das Telegramm nicht bestätigt.'), code: e.code });
        res.status(502).json({ error: req.t('Das Gerät hat das Telegramm abgelehnt ({detail}).', { detail: e.detail }), code: e.code });
      }
    });
  }
  if (busmonitor) {
    app.get('/api/diagnostics/busmonitor', (req, res) => res.json(telegramPage(busmonitor, req)));
    app.post('/api/diagnostics/busmonitor/start', async (req, res) => {
      if (sameLink(busmonitor, toolsOf()) && !toolsOf()?.key?.()?.startsWith('routing:')) {
        if (lineScan?.busy()) return res.status(409).json({ error: req.t('Der Linien-Scan läuft – erst abbrechen oder abwarten.'), code: 'lineScanActive' });
        if (device?.busy()) return res.status(409).json({ error: req.t('Eine Geräteaktion läuft – erst beenden oder abwarten.'), code: 'deviceActive' });
      }
      try { res.json(await busmonitor.start()); } catch (e) {
        if (e instanceof BusError && e.code === 'occupied') return occupied(req, res, e.detail);
        throw e;
      }
    });
    app.post('/api/diagnostics/busmonitor/stop', (req, res) => res.json(busmonitor.stop()));
    app.post('/api/diagnostics/busmonitor/clear', (req, res) => res.json(busmonitor.clear()));
  }
  if (lineScan) {
    const refusal = {
      invalid: (req) => req.t('Ungültige Linie – erwartet wird „Bereich.Linie“, z. B. 1.1.'),
      busy: (req) => req.t('Es läuft bereits ein Linien-Scan.'),
      busmonitorActive: (req) => req.t('Der Busmonitor läuft – bitte erst anhalten.'),
      rfSemiUnreachable: (req) => req.t('Das semi-direktionale RF-Gerät ist nicht erreichbar – bitte die Programmiertaste drücken und erneut versuchen.'),
      none: (req) => req.t('Keine Verbindung gewählt oder gefunden – siehe Auswahl rechts in der Werkzeugleiste.'),
    };
    const scanJson = express.json({ limit: '8kb', type: 'application/json' });
    app.post('/api/diagnostics/linescan/jobs', scanJson, (req, res) => {
      const b = req.body && typeof req.body === 'object' ? req.body : {};
      try {
        const job = lineScan.start({ line: b.line, details: b.details !== false, application: b.application !== false, status: b.status === true, apdu: b.apdu === true, project: typeof b.project === 'string' ? b.project : null, expect: Array.isArray(b.expect) ? b.expect : null, page: typeof b.page === 'string' ? b.page : null });
        res.status(202).json(lineScan.view(job));
      } catch (e) {
        if (!(e instanceof LineScanError)) return res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) });
        res.status(e.status).json({ error: (refusal[e.code] ?? (() => e.message))(req), code: e.code });
      }
    });
    app.post('/api/diagnostics/linescan/recheck', express.json({ limit: '1kb', type: 'application/json' }), async (req, res) => {
      const b = req.body && typeof req.body === 'object' ? req.body : {};
      try {
        res.json(await lineScan.recheck(b.address, { project: typeof b.project === 'string' ? b.project : null }));
      } catch (e) {
        if (e instanceof LineScanError) {
          const text = { ...refusal, invalid: (r) => r.t('Ungültige physikalische Adresse – erwartet wird „Bereich.Linie.Gerät“, z. B. 1.1.5.'), busy: (r) => r.t('Es läuft bereits ein Scan oder eine Geräteaktion.') };
          return res.status(e.status).json({ error: (text[e.code] ?? (() => e.message))(req), code: e.code });
        }
        if (e instanceof BusError) {
          const known = busFailure(req, e);
          if (known) return res.status(known.status).json({ error: known.error, code: known.code, ...(known.detail !== undefined && { detail: known.detail }) });
          return res.status(e.code === 'timeout' ? 504 : 502).json({ error: req.t('Fehler bei der Verbindung zum Bus ({detail}).', { detail: e.detail || e.code }), code: e.code });
        }
        res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) });
      }
    });
    app.get('/api/diagnostics/linescan', (req, res) => {
      const job = lineScan.latest();
      res.json(job ? lineScan.view(job) : { state: 'idle' });
    });
    const notFound = (req, res) => res.status(404).json({ error: req.t('Scan nicht gefunden.'), code: 'notFound' });
    app.get('/api/diagnostics/linescan/jobs/:job', (req, res) => {
      const job = lineScan.get(req.params.job);
      if (!job) return notFound(req, res);
      res.json(lineScan.view(job));
    });
    app.delete('/api/diagnostics/linescan/jobs/:job', (req, res) => {
      const job = lineScan.cancel(req.params.job);
      if (!job) return notFound(req, res);
      res.json(lineScan.view(job));
    });
  }
  if (online && onlineTarget) onlineRoutes(app, { online, onlineTarget, busFailure, editGuard });
  if (device) {
    const refusal = {
      invalid: (req) => req.t('Ungültige physikalische Adresse – erwartet wird „Bereich.Linie.Gerät“, z. B. 1.1.5.'),
      busy: (req) => req.t('Es läuft bereits ein Scan oder eine Geräteaktion.'),
      busmonitorActive: (req) => req.t('Der Busmonitor läuft – bitte erst anhalten.'),
      none: (req) => req.t('Keine Verbindung gewählt oder gefunden – siehe Auswahl rechts in der Werkzeugleiste.'),
      secureUnsupported: (req) => req.t('Das Gerät arbeitet im sicheren Modus (KNX Secure), im Projekt ist die sichere Inbetriebnahme aber nicht aktiviert – bitte im Eigenschaften-Panel des Geräts aktivieren (mit dem Gerätezertifikat) oder das Gerät zurücksetzen.'),
    };
    const fail = (req, res, e) => {
      if (typeof e?.translate === 'function' && Number.isInteger(e.status)) return res.status(e.status).json({ error: e.translate(req.t), ...e.extra });
      if (e instanceof ProgramError || e instanceof LoadRunError || e instanceof IaProgramError || e instanceof DeviceResetError) {
        const status = ['masterResetUnsupported', 'invalidDevices', 'invalidMode', 'badKind'].includes(e.code) ? 400 : 409;
        return res.status(status).json({ error: req.t('Die Programmierung ist nicht möglich ({code}).', { code: e.code }), code: e.code, params: e.params });
      }
      if (e instanceof DeviceError) return res.status(e.status).json({ error: (refusal[e.code] ?? (() => e.message))(req), code: e.code });
      if (e instanceof ProgModeError) {
        const text = {
          unsupported: () => req.t('Dieses Gerät unterstützt das Schalten des Programmiermodus nicht (Maskenversion {mask}).', { mask: e.detail || '?' }),
          noReply: () => req.t('Das Gerät antwortet nicht.'), closed: () => req.t('Das Gerät hat die Verbindung beendet.'),
          refused: () => req.t('Das Gerät hat den Programmiermodus nicht übernommen.'), verify: () => req.t('Das Gerät hat den Programmiermodus nicht übernommen.'),
          secureNoSync: () => req.t('Das Gerät antwortet nicht auf den gesicherten Zugriff – der Tool Key des Projekts passt nicht. Bitte das Gerät in den Werkszustand zurücksetzen oder das Projekt prüfen.'),
          secureApduTooSmall: () => req.t('Der Weg zum Gerät erlaubt nur {apdu} Oktette je Telegramm; für KNX Secure sind mindestens {minimum} nötig.', e.params ?? {}),
        }[e.code] ?? (() => e.message);
        return res.status(e.code === 'noReply' ? 504 : e.code === 'closed' ? 502 : 409).json({ error: text(), code: e.code, detail: e.detail, ...(e.params && { params: e.params }), ...(e.restored !== undefined && { restored: e.restored }) });
      }
      if (e instanceof BusError) {
        const known = busFailure(req, e);
        if (known) return res.status(known.status).json({ error: known.error, code: known.code, ...(known.detail !== undefined && { detail: known.detail }) });
        return res.status(e.code === 'timeout' ? 504 : 502).json({ error: req.t('Fehler bei der Verbindung zum Bus ({detail}).', { detail: e.detail || e.code }), code: e.code });
      }
      return res.status(500).json({ error: req.t('Interner Fehler: {detail}', { detail: String(e?.message ?? e) }) });
    };
    const deviceJson = express.json({ limit: '1kb', type: 'application/json' });
    const bodyOf = (req) => (req.body && typeof req.body === 'object' ? req.body : {});
    const projectOf = (b) => (typeof b.project === 'string' && b.project.length <= 200 ? b.project : null);
    app.post('/api/diagnostics/device/check', deviceJson, async (req, res) => {
      try { const b = bodyOf(req); res.json(await device.check(b.address, { application: b.application === true, project: projectOf(b) })); } catch (e) { fail(req, res, e); }
    });
    app.post('/api/diagnostics/device/ip', deviceJson, async (req, res) => {
      try { const b = bodyOf(req); res.json(await device.readIp(b.address, { project: projectOf(b) })); } catch (e) { fail(req, res, e); }
    });
    app.post('/api/diagnostics/device/progmode', deviceJson, async (req, res) => {
      const b = bodyOf(req);
      if (typeof b.on !== 'boolean') return res.status(400).json({ error: req.t('Ungültige Angabe „on“.'), code: 'invalid' });
      try { res.json(await device.setProgMode(b.address, b.on, { project: projectOf(b) })); } catch (e) { fail(req, res, e); }
    });
    app.post('/api/diagnostics/device/blink/jobs', deviceJson, (req, res) => {
      try { res.status(202).json(device.view(device.startBlink(bodyOf(req).address, { project: projectOf(bodyOf(req)) }))); } catch (e) { fail(req, res, e); }
    });
    app.get('/api/diagnostics/device/blink', (req, res) => {
      const job = device.latest();
      res.json(job ? device.view(job) : { state: 'idle' });
    });
    const gone = (req, res) => res.status(404).json({ error: req.t('Auftrag nicht gefunden.'), code: 'notFound' });
    if (deviceTarget) {
      app.post('/api/diagnostics/device/memory/jobs', deviceJson, (req, res) => {
        const b = bodyOf(req);
        try {
          const target = deviceTarget(String(b.project ?? ''), String(b.device ?? ''));
          const params = applyParams(target.model, typeof b.params === 'boolean' ? b.params : undefined);
          res.status(202).json(device.readView(device.startRead(target.address, target.model, { params, project: projectOf(b) })));
        } catch (e) { fail(req, res, e); }
      });
      app.get('/api/diagnostics/device/memory', (req, res) => {
        const job = device.latestRead();
        res.json(job ? device.readView(job) : { state: 'idle' });
      });
      app.get('/api/diagnostics/device/memory/jobs/:job', (req, res) => {
        const job = device.get(req.params.job);
        if (!job?.meta || !('appId' in job.meta)) return gone(req, res);
        res.json(device.readView(job));
      });
      app.delete('/api/diagnostics/device/memory/jobs/:job', (req, res) => {
        const job = device.cancel(req.params.job);
        if (!job?.meta || !('appId' in job.meta)) return gone(req, res);
        res.json(device.readView(job));
      });
    }
    if (infoTarget) {
      const isInfo = (job) => !!job?.meta?.info;
      app.post('/api/diagnostics/device/info/jobs', deviceJson, (req, res) => {
        const b = bodyOf(req);
        try {
          const target = infoTarget(String(b.project ?? ''), String(b.device ?? ''));
          res.status(202).json(device.infoView(device.startInfo(target.address, { model: target.model, groups: b.groups === true, groupsOnly: b.groupsOnly === true, projectGroups: target.projectGroups, describe: target.describe, project: projectOf(b) })));
        } catch (e) { fail(req, res, e); }
      });
      app.get('/api/diagnostics/device/info', (req, res) => {
        const job = device.latestInfo();
        res.json(job ? device.infoView(job) : { state: 'idle' });
      });
      app.get('/api/diagnostics/device/info/jobs/:job', (req, res) => {
        const job = device.get(req.params.job);
        if (!isInfo(job)) return gone(req, res);
        res.json(device.infoView(job));
      });
      app.delete('/api/diagnostics/device/info/jobs/:job', (req, res) => {
        const job = device.get(req.params.job);
        if (!isInfo(job)) return gone(req, res);
        res.json(device.infoView(device.cancel(req.params.job)));
      });
    }
    if (program && programHooks) {
      const programJson = express.json({ limit: '64kb', type: 'application/json' });
      const isProgram = (job) => !!job?.meta?.items;
      app.post('/api/diagnostics/device/program/jobs', programJson, async (req, res) => {
        const b = bodyOf(req);
        try {
          const project = String(b.project ?? '');
          const kind = String(b.kind ?? '');
          const mode = b.mode === undefined ? 'button' : b.mode;
          editGuard?.(req, project);
          const batch = typeof b.batch === 'string' ? b.batch.slice(0, 64) : null;
          const items = await programHooks.targets({ project, kind, devices: b.devices, mode, oldIas: b.oldIas, batch });
          const job = program.start({ kind, project, items, mode, keepIa: b.keepIa === true, batch, onDevice: programHooks.onDevice({ project, keepIa: b.keepIa === true }) });
          res.status(202).json(program.view(job));
        } catch (e) { fail(req, res, e); }
      });
      app.get('/api/diagnostics/device/program', (req, res) => {
        const job = program.latest();
        res.json(job ? program.view(job) : { state: 'idle' });
      });
      app.get('/api/diagnostics/device/program/written', (req, res) => {
        try {
          const state = programHooks.written(String(req.query.project ?? ''), String(req.query.device ?? ''));
          if (!state) return res.status(404).json({ error: req.t('Für dieses Gerät ist kein geladenes Abbild bekannt.'), code: 'noWrittenState' });
          res.json(state);
        } catch (e) { fail(req, res, e); }
      });
      app.get('/api/diagnostics/device/program/jobs/:job', (req, res) => {
        const job = program.get(req.params.job);
        if (!isProgram(job)) return gone(req, res);
        res.json(program.view(job));
      });
      app.post('/api/diagnostics/device/program/jobs/:job/answer', programJson, (req, res) => {
        const job = program.get(req.params.job);
        if (!isProgram(job)) return gone(req, res);
        const answer = req.body?.answer;
        if (answer !== 'yes' && answer !== 'no') return res.status(400).json({ error: req.t('Ungültige Angabe „answer“.'), code: 'invalid' });
        if (!program.answer(req.params.job, answer === 'yes')) return res.status(409).json({ error: req.t('Der Auftrag stellt gerade keine Frage.'), code: 'noQuestion' });
        res.json(program.view(job));
      });
      app.delete('/api/diagnostics/device/program/jobs/:job', (req, res) => {
        const job = program.get(req.params.job);
        if (!isProgram(job)) return gone(req, res);
        program.cancel(req.params.job);
        res.json(program.view(job));
      });
    }
    app.get('/api/diagnostics/device/blink/jobs/:job', (req, res) => {
      const job = device.get(req.params.job);
      if (!job) return gone(req, res);
      res.json(device.view(job));
    });
    app.delete('/api/diagnostics/device/blink/jobs/:job', (req, res) => {
      const job = device.cancel(req.params.job);
      if (!job) return gone(req, res);
      res.json(device.view(job));
    });
  }
}
