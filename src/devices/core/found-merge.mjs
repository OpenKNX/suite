import { compareVersion } from '../../shared/core/openknx-catalog-model.js';
import { knxSerialFromHardware, normalizeKnxSerial } from './identity.mjs';

export const isBootPort = (p) => p?.kind === 'bootloader';
export const isBootDrive = (d) => d?.kind === 'bootloader';
const ORDER = ['mdns', 'port', 'usb', 'drive', 'bus', 'project'];
export const mergeAddress = (a) => { const m = /^(\d{1,2})\.(\d{1,2})\.(\d{1,3})$/.exec(String(a ?? '').trim()); if (!m) return null; const [x, y, z] = m.slice(1).map(Number); if (x > 15 || y > 15 || z > 255 || (x === 0 && y === 0 && z === 0) || (x === 15 && y === 15 && z === 255)) return null; return `${x}.${y}.${z}`; };
const INFO_FIELDS = ['serial', 'firmwareName', 'firmwareVersion', 'firmwareNumber', 'mask', 'knxType', 'individualAddress', 'configured', 'applicationVersion', 'applicationNumber', 'deviceId', 'deviceName'];
const REPLACEMENT_SERIAL = '00FA:01020304';
export const serialKey = (s) => (typeof s === 'string' && s ? s.toUpperCase() : null);
export const deviceKey = (id) => `dev:${id}`;

export const deviceLabel = (d) => d.hostname || d.serial || d.instance;

export function enrichPorts(ports = new Map(), info = new Map()) {
  const out = new Map();
  for (const p of ports.values()) {
    if (isBootPort(p)) { out.set(p.id, { ...p, ...Object.fromEntries(INFO_FIELDS.map((k) => [k, null])), state: 'bootloader', askedAt: null }); continue; }
    const entry = info.get(p.path) ?? null;
    const entryFields = Object.fromEntries(INFO_FIELDS.map((k) => [k, entry?.info?.[k] ?? null]));
    const derived = entryFields.serial ? null : p.usbSerialOf === 'chip' ? knxSerialFromHardware(p.chip, p.manufacturerSerialCandidate) : null;
    out.set(p.id, { ...p, ...entryFields, ...(derived ? { serial: derived, serialDerived: true } : {}), state: entry?.status ?? 'found', hint: entry?.hint ?? null, askedAt: entry?.at ?? null });
  }
  return out;
}

const idOf = (d) => `${d.vendorId ?? d.usb?.vendorId}:${d.productId ?? d.usb?.productId}`;

export function pairedPorts(usb = new Map(), ports = new Map(), { sameHost = false } = {}) {
  const byUsb = new Map();
  const web = new Set();
  if (!sameHost) return { byUsb, web };
  const list = [...ports.values()].filter((p) => p.path && !isBootPort(p));
  for (const d of usb.values()) {
    const hits = list.filter((p) => idOf(p) === idOf(d));
    if (!hits.length) continue;
    byUsb.set(d.id, hits.map((p) => p.path));
    for (const p of hits) web.add(p.id);
  }
  return { byUsb, web };
}

export function enrichDiscovered(discovered = new Map(), netInfo = new Map()) {
  if (!netInfo.size) return discovered;
  return new Map([...discovered].map(([id, d]) => {
    const entry = netInfo.get(d.id);
    return [id, entry ? { ...d, net: { state: entry.status, ...Object.fromEntries(INFO_FIELDS.map((k) => [k, entry.info?.[k] ?? null])) } } : d];
  }));
}

export const firmwareInfo = (found, key) => found?.port?.[key] ?? found?.usb?.[key] ?? found?.mdns?.net?.[key] ?? null;

export function busHits(busScan, catalogModel) {
  return (busScan?.devices ?? []).filter((d) => catalogModel?.appOf(d.firmware)).map((d) => ({ ...d, id: `bus:${d.address}` }));
}

export const HOLD_MS = 3000;

export function mergeFound({ discovered = new Map(), drives = new Map(), ports = new Map(), usb = new Map(), bus = [], project = [], projectByPa = true, sameHost = false, driveSeen = null, now = Date.now() } = {}) {
  const out = [];
  const bySerial = new Map();
  const mergeable = (k) => Boolean(k) && k !== REPLACEMENT_SERIAL;
  const slot = (serial, { fresh = false } = {}) => {
    const k = serialKey(serial);
    let f = mergeable(k) && !fresh ? bySerial.get(k) : null;
    if (!f) {
      f = { key: '', id: '', serial: k, mergeable: mergeable(k), mdns: null, drive: null, port: null, usb: null, bus: null, project: null, sources: [] };
      out.push(f);
      if (mergeable(k) && !bySerial.has(k)) bySerial.set(k, f);
    }
    return f;
  };
  const put = (source, device) => { const f = slot(device.serial); if (!f[source]) f[source] = device; return f; };
  const paired = pairedPorts(usb, ports, { sameHost });
  const portSerials = new Set([...ports.values()].map((p) => serialKey(p.serial)).filter(Boolean));
  const age = (d) => now - (driveSeen?.get?.(d.id) ?? -Infinity);
  const lonelyDrive = Boolean(driveSeen) && [...drives.values()].some((d) => !isBootDrive(d) && age(d) < HOLD_MS && age(d) >= -1000 && !portSerials.has(serialKey(d.serial)));
  const driveSerials = new Set([...drives.values()].map((d) => serialKey(d.serial)).filter(Boolean));
  const held = (p) => lonelyDrive && !isBootPort(p) && (p.state === 'found' || p.state === 'asking') && !driveSerials.has(serialKey(p.serial));
  const bootPorts = [...ports.values()].filter(isBootPort);
  const bootDrives = [...drives.values()].filter(isBootDrive);
  const skipPorts = new Set();
  const skipDrives = new Set();
  let pair = null;
  if (bootPorts.length === 1 && bootDrives.length === 1) { pair = [bootPorts[0], bootDrives[0]]; skipPorts.add(bootPorts[0].id); skipDrives.add(bootDrives[0].id); }
  else if (bootPorts.length && bootDrives.length) { for (const d of (bootPorts.length >= bootDrives.length ? bootDrives : bootPorts)) (bootPorts.length >= bootDrives.length ? skipDrives : skipPorts).add(d.id); }
  for (const d of discovered.values()) put('mdns', d);
  for (const d of drives.values()) if (!skipDrives.has(d.id)) put('drive', d);
  for (const p of ports.values()) if (!skipPorts.has(p.id) && !held(p)) put('port', paired.web.has(p.id) ? { ...p, pairedWeb: true } : p);
  if (pair) { const f = slot(null); f.port = pair[0]; f.drive = pair[1]; }
  for (const d of usb.values()) {
    const k = serialKey(d.serial);
    const f = { key: '', id: '', serial: k, mergeable: false, webOwn: true, mdns: null, drive: null, port: null, usb: paired.byUsb.has(d.id) ? { ...d, pairedPaths: paired.byUsb.get(d.id) } : d, bus: null, project: null, sources: [] };
    out.push(f);
    if (mergeable(k) && !bySerial.has(k)) bySerial.set(k, f);
  }
  for (const b of [...bus].sort((a, c) => (c.at ?? 0) - (a.at ?? 0))) {
    const k = serialKey(b.serial);
    let f = null;
    if (mergeable(k)) {
      const known = bySerial.get(k);
      if (known && !known.webOwn) f = known;
      else { f = slot(k, { fresh: true }); bySerial.set(k, f); }
    } else {
      const pa = mergeAddress(b.address);
      const hits = pa ? out.filter((x) => !x.webOwn && !x.bus && mergeAddress(foundFields(x).address) === pa) : [];
      f = hits.length === 1 ? hits[0] : slot(k);
    }
    if (!f.bus) f.bus = b;
  }
  const projectSn = new Map();
  for (const p of project) { const k = normalizeKnxSerial(p.serial); if (k) projectSn.set(k, (projectSn.get(k) ?? 0) + 1); }
  for (const p of project) {
    const sn = normalizeKnxSerial(p.serial);
    if (sn && projectSn.get(sn) > 1) {
      const f = slot(null);
      f.serial = sn;
      f.project = p;
      continue;
    }
    const bySn = sn ? bySerial.get(sn) : null;
    if (bySn && !bySn.project) { bySn.project = p; continue; }
    const pa = projectByPa ? mergeAddress(p.address) : null;
    const host = pa ? out.find((f) => !f.project && mergeAddress(foundFields(f).address) === pa && (!sn || !normalizeKnxSerial(f.serial) || normalizeKnxSerial(f.serial) === sn)) : null;
    if (host) host.project = p;
    else { const f = slot(sn, { fresh: Boolean(bySn) }); f.project = p; }
  }
  for (const f of out) {
    f.sources = ORDER.filter((s) => f[s]);
    f.id = f[f.sources[0]].id;
    f.key = deviceKey(f.mergeable ? f.serial : f.id);
  }
  return out;
}

const first = (...values) => values.find((v) => v !== null && v !== undefined) ?? null;

export function foundFields(found) {
  const { mdns, port, usb, drive, bus } = found;
  return {
    serial: first(mdns?.serial, port?.serial, usb?.serial, drive?.serial, bus?.serial, found.project?.serial),
    hostname: mdns?.hostname ?? null,
    addresses: mdns?.addresses ?? [],
    firmware: first(mdns?.firmware, port?.firmwareNumber, usb?.firmwareNumber, mdns?.net?.firmwareNumber, drive?.firmwareNumber, bus?.firmware),
    version: first(mdns?.version, port?.firmwareVersion, usb?.firmwareVersion, mdns?.net?.firmwareVersion, drive?.firmwareVersion, bus?.version),
    address: first(mdns?.address, port?.individualAddress, usb?.individualAddress, mdns?.net?.individualAddress, drive?.individualAddress, bus?.address),
    projectAddress: found.project?.address ?? null,
    configured: first(mdns?.configured, port?.configured, usb?.configured, mdns?.net?.configured, drive?.configured),
  };
}

export const reportedFields = (found) => foundFields(found.bus ? { ...found, bus: null } : found);

export const scanOnly = (live) => Boolean(live?.bus) && live.sources.every((s) => s === 'bus' || s === 'project');

export const isPresent = (live) => Boolean(live?.sources?.some((s) => s !== 'project')) && !scanOnly(live);

export const firmwareOfProject = (project) => { const m = /_A-([0-9A-F]{4})(?![0-9A-F])/i.exec(project?.appId ?? project?.app ?? ''); return m ? `$${m[1].toUpperCase()}` : null; };

export const appVersionOfProject = (project) => { const m = /_A-[0-9A-F]{4}-([0-9A-F]{2})(?![0-9A-F])/i.exec(project?.appId ?? ''); if (!m) return null; const v = Number.parseInt(m[1], 16); return `${v >> 4}.${v & 15}`; };

export function updateFor(catalog, firmware, version) {
  if (!catalog || !firmware || !version) return null;
  const hit = catalog.appOf(firmware);
  const latest = hit ? catalog.latestFor(firmware) : null;
  if (!hit || !latest || compareVersion(version, latest.parts) !== -1) return null;
  return { version: latest.version, tag: latest.tag, label: hit.label, prerelease: latest.prerelease, url: latest.url, key: hit.app.key, supersededBy: hit.app.supersededBy ?? null };
}

export function successorFor(catalog, firmware) {
  const hit = catalog && firmware ? catalog.appOf(firmware) : null;
  const key = hit?.app.supersededBy ?? null;
  return key ? { key, name: catalog.labelOf?.(key) ?? key, from: hit.app.key, known: Boolean(catalog.appOfKey(key)) } : null;
}

export const isReal = (f) => Boolean(f) && f.sources.some((s) => s !== 'project');
const keySerialOf = (f) => normalizeKnxSerial(f?.serial) ?? normalizeKnxSerial(f?.project?.serial);
const firstIp = (list) => (list ?? []).find((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a)) ?? null;
const paOfFound = (f) => mergeAddress(f ? foundFields(f).address : null) ?? mergeAddress(f?.project?.address);
const ipOfFound = (f) => firstIp(f?.mdns?.addresses);

export function matchManaged(managedList, all, { projectByPa = true } = {}) {
  const claimed = new Set();
  const out = new Map();
  const pick = (hits) => {
    if (hits.length === 1) return hits[0];
    const rest = hits.filter((f) => !f.webOwn);
    return rest.length === 1 ? rest[0] : null;
  };
  const pickSerial = (hits) => pick(hits) ?? pick(hits.filter(isReal));
  for (const m of managedList) {
    const sn = normalizeKnxSerial(m.serial);
    const hit = sn ? pickSerial(all.filter((f) => !claimed.has(f) && keySerialOf(f) === sn)) : null;
    if (hit) { claimed.add(hit); out.set(m.id, hit); }
  }
  const only = (value, of) => {
    if (!value) return null;
    return pick(all.filter((f) => !claimed.has(f) && (projectByPa || isReal(f)) && of(f) === value));
  };
  for (const m of managedList) {
    if (out.has(m.id) || normalizeKnxSerial(m.serial)) continue;
    const hit = only(mergeAddress(m.pa), paOfFound) ?? only(m.ip, ipOfFound);
    if (hit) { claimed.add(hit); out.set(m.id, hit); }
  }
  for (const m of managedList) if (!out.has(m.id)) out.set(m.id, null);
  return out;
}
