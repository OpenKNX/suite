import http from 'node:http';
import { EventEmitter } from 'node:events';
import { N_ } from '../../shared/core/i18n.js';
import { randomUUID } from 'node:crypto';
import { createStatic, DEV_RELOAD_DIRS, DEV_RELOAD_ONLY } from './static.mjs';
import { watchDirs } from '../../shared/server/dev-reload.js';
import { applySecurityHeaders } from '../../shared/server/security-headers.js';
import { createBuiltUi } from '../../shared/server/static-files.js';
import { ManagedError } from '../store/managed-store.mjs';
import { normalizeVariant } from '../catalog/model/variant.mjs';
import { chipKnxSerial } from '../core/chip-info.mjs';
import { normalizeKnxSerial, knxSerialFromHardware } from '../core/identity.mjs';
import { readInfoNode } from '../serial/serial-node.mjs';
import { isAutoAskOn, posixResetRisk, resetRisk, serialHint } from '../usb/usb-ids.mjs';
import { ConnectionError } from '../../shared/server/knxip/connections.js';
import { createConnectionTester, accessCandidatesFor } from '../../shared/server/knxip/connection-test.js';
import { createFlash, crossSite, driveIdentityOf } from './flash.mjs';
import { createConsoleHub } from '../serial/console-session.mjs';
import { createConsoleRoutes } from './console.mjs';
import { createLoaderRoutes } from './loader-control.mjs';
import { createConsoleProbe } from './console-probe.mjs';
import { createNetInfo } from './console-info-net.mjs';
import { createFiles } from './files.mjs';
import { createFlashLog, createFlashSettings } from './flash-log.mjs';
import { createFlashLogRoutes } from './flash-log-routes.mjs';
import { createPing } from './ping.mjs';
import { isCanonicalIpv4 } from '../system/ip-ping.mjs';
import { createBusScan } from './bus-scan.mjs';
import { createInterfaceAddress, createInterfaceAddressRoutes } from './interface-address.mjs';
import { createConnectionsLive } from '../../shared/server/knxip/connections-live.js';
import { routingKeysWithoutKey } from '../filetransfer/routing-link.mjs';
import { createKeyringRoutes } from './keyring.mjs';
import { isLanguage } from '../../shared/core/ui-language.js';
import { createLocalFiles } from './local-files.mjs';
import { SETTINGS_BACKUP_BODY_LIMIT, settingsBackupSub, nestedFailure } from '../../shared/server/settings-backup/http.js';
import { fromNetwork } from '../../shared/server/access/gateway.js';
import { loopbackNameRefusal } from '../../shared/server/access/host-guard.js';
import { createCatalogRoutes } from './catalog.mjs';
import { createViewRoutes, VIEW_BODY_LIMIT } from './view.mjs';
import { createProjectRoutes } from './projects.mjs';
import { createProjectWatch } from '../projects/project-watch.mjs';
import { createBackbone } from './backbone.mjs';
import { scrubPaths } from '../../shared/server/path-scrub.js';
import { createPasswordGate, refusal } from '../../shared/server/access/password-gate.js';
import { isApiRequest } from '../../shared/server/access/api-path.js';
import { createCatalogAssets } from './catalog-asset.mjs';
import { createCatalogKnxprod } from './catalog-knxprod.mjs';
import { createCatalogImports } from './catalog-import.mjs';
import { createCatalogImages } from './catalog-image.mjs';
import { trackRequests } from '../../shared/server/request-tracker.js';
import { createAssetCache } from '../../shared/server/openknx-catalog/asset-cache.mjs';
import { suiteUserAgent } from '../../shared/server/user-agent.mjs';
import { buildCatalog } from '../../shared/core/openknx-catalog-model.js';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDevHash, aboutVersion } from '../../shared/server/dev-version.js';
import { createSettingsStore } from '../store/settings-store.mjs';
import { createDevicesMcp } from './mcp/index.mjs';
import { createHardwareAsk } from './hardware-ask.mjs';
import { inspectFirmware } from '../flash/inspect.mjs';
import { internalRequest } from './mcp/internal-request.mjs';
import { createMcpPolicy } from './mcp/policy.mjs';
import { createMcpRoutes } from './mcp/routes.mjs';
import { checkMcpRequest, createMcpRestConfirm } from './mcp/rest-guard.mjs';
import { MCP_HEADER } from '../../shared/server/access/gateway.js';

const MAX_BODY = 64 * 1024;

const json = (res, status, body) => {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
};

const failure = (res, status, code, text, params = null, msg = text, field = null) => json(res, status, { error: { code, text, params, msg, ...(field && { field }) } });

export function hostAllowed(hostHeader, port) {
  const h = String(hostHeader ?? '').toLowerCase();
  return h === `127.0.0.1:${port}` || h === `localhost:${port}` || h === `[::1]:${port}`;
}

const driveSeen = (d) => ({ serial: d.serial, hostname: null, firmware: d.firmwareNumber, version: d.firmwareVersion, address: d.individualAddress, addresses: null, origin: 'usb' });
const text = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null);
const SN_FORM = /^00FA:[0-9A-F]{8}$/;
const pick = (v, re) => (typeof v === 'string' && re.test(v.trim()) ? v.trim() : null);
const webSerialSeen = (serial, seen) => (SN_FORM.test(serial) ? {
  serial, name: text(seen?.name), hostname: null, firmware: pick(seen?.firmware, /^[$0-9A-Za-z.\-]{1,16}$/), version: pick(seen?.version, /^[0-9A-Za-z.+\-]{1,32}$/),
  address: pick(seen?.address, /^\d{1,2}\.\d{1,2}\.\d{1,3}$/), addresses: null, origin: 'webserial',
} : null);

const SAME_HOST = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;
const LOOPBACK_ADDR = /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/i;
const forwardedHops = (v) => (Array.isArray(v) ? v.join(',') : String(v ?? '')).split(',').map((x) => x.trim()).filter(Boolean);
export function sameHostOf(req, { viaGateway = false } = {}) {
  if (!SAME_HOST.test(String(req.headers.host ?? '').replace(/:\d+$/, ''))) return false;
  if (!LOOPBACK_ADDR.test(String(req.socket?.remoteAddress ?? ''))) return false;
  if (req.headers.forwarded !== undefined) return false;
  const xff = req.headers['x-forwarded-for'];
  if (!viaGateway) return xff === undefined;
  const hops = forwardedHops(xff);
  return hops.length === 1 && LOOPBACK_ADDR.test(hops[0]);
}

const LOCAL_FS_ROUTE = /^\/api\/(local\/[a-z]+|files\/(upload-local|download-local))$/;

export async function startServer({ discovery, knx = null, language = null, settingsBackup = null, view = null, keyring = null, secureAccess = null, managed = null, hardware = null, drives = null, serialList = null, serialSpawn = null, serialRead = readInfoNode, serialRetryMs = [2500, 6000], flashDeps = {}, flashLogDeps = {}, consoleDeps = {}, netConsole = null, filesDeps = {}, pingDeps = {}, interfaceAddressDeps = null, connectionsLiveDeps = {}, backbone: sharedBackbone = null, loaderDeps = {}, localDeps = {}, projectWatchDeps = {}, mcpToken = null, tempfiles = null, editorCatalog = null, tunnelShare = null, dataDir = null, flashLogFile = dataDir ? nodePath.join(dataDir, 'flash.log') : null, catalog = null, projects = null, assetCache = undefined, importDeps = {}, imageDeps = {}, masterOf = null, knxprodSigner = undefined, port = 0, host = '127.0.0.1', access = null, network = false, password = '', throttle = true, staticRoot, uiDir = null, about = null, behindGateway = false, heartbeatMs = 20000, localOnly = false, log = null, dev = false, boot = randomUUID(), watchUi = watchDirs, listen = true } = {}) {
  const devHash = about?.version ? null : createDevHash({ cwd: nodePath.dirname(fileURLToPath(import.meta.url)), live: dev });
  const files = uiDir ? createBuiltUi(uiDir) : createStatic(staticRoot ? { root: staticRoot } : undefined);
  const local = !access;
  const localGate = local && password ? createPasswordGate({ password, throttle }) : null;
  const streams = new Set();
  let rev = 0;
  let boundPort = port;

  const serialInfo = new Map();
  const asking = new Map();
  const retryTimers = new Map();
  const generations = new Map();
  const chipInfos = new Map();
  const identities = new Map();
  const imports = createCatalogImports({ dir: catalog?.dir ?? null, favoriteKeys: (names) => { const s = catalog?.state?.() ?? {}; const m = buildCatalog({ applications: s.applications, devices: s.devices, releases: s.releases }); return names.map((name) => (m.appOfKey(name) ? name : m.appOfRepository(name)?.key ?? name)); }, json, readJson: (req, o) => readBody(req, o), ...importDeps });
  const assets = createCatalogAssets({ source: catalog, imports, cache: assetCache === undefined ? (catalog?.dir ? createAssetCache({ dir: nodePath.join(catalog.dir, 'assets'), userAgent: suiteUserAgent(about?.version) }) : null) : assetCache, send, json, access });
  const images = catalog?.dir ? createCatalogImages({ source: catalog, dir: nodePath.join(catalog.dir, 'images'), access, userAgent: suiteUserAgent(about?.version), log: (t) => log?.(t), ...imageDeps }) : null;
  const knxprod = createCatalogKnxprod({ source: catalog, assets, imports, masterOf, ...(knxprodSigner && { signer: knxprodSigner }), json, readJson: (req) => readBody(req) });
  const flashSettings = createFlashSettings({ file: dataDir ? nodePath.join(dataDir, 'settings.json') : null, bakFile: dataDir ? nodePath.join(dataDir, 'settings.bak.json') : null, log: (t) => log?.(t) });
  const flashLog = flashLogFile ? createFlashLog({ file: flashLogFile, telegrams: flashSettings.get, info: () => ({ version: about?.version || null, buildTime: about?.buildTime ?? null, platform: process.platform, node: process.version }), warn: (t) => log?.(t), ...flashLogDeps }) : null;
  let loaderRoutes = null;
  let consoles = null;
  const askHardware = (id) => createHardwareAsk({ netInfo })(id);
  const flash = createFlash({ askHardware,
    closeConsole: async (path) => { await consoles?.closeByPath(path, 'flash'); },
    catalogFile: assets.catalogFile,
    exportRefOf: assets.exportRefOf,
    discovery, managed, drives, serialList, send, network, access, deps: flashDeps, flashLog,
    usbProbe: async (match, { query = true } = {}) => {
      const port = serialList?.list().find((d) => d.path && d.kind !== 'bootloader' && match(d));
      if (!port) return { present: false };
      if (!query || !isAutoAskOn(port, platformOf()) || consoles?.has(port.path)) return { present: true, port: port.path, asked: false };
      if (asking.has(port.path)) return { present: true, port: port.path, asked: false, busy: true };
      const gen = generation(port.path);
      asking.set(port.path, gen);
      let r = null;
      try { r = await serialRead({ path: port.path, chip: port.chip ?? null, kind: port.kind ?? null, platform: serialList.status().platform, ...(serialSpawn ? { spawnReader: serialSpawn } : {}) }); } catch { r = null; } finally { if (asking.get(port.path) === gen) asking.delete(port.path); }
      const here = serialList.list().find((d) => d.path === port.path);
      const read = Boolean(r?.status === 'ok' && r.info && here && identityOf(here) === identityOf(port));
      if (read) adoptRead(port.path, port, r);
      return { present: true, port: port.path, asked: true, read, version: r?.info?.firmwareVersion ?? null, firmware: r?.info?.firmwareNumber ?? null, sn: r?.info?.serial ?? null };
    },
    usbDone: ({ path, read }) => {
      if (read) return;
      if (!path) { askMissing(); return; }
      if (serialInfo.delete(path)) send('serialinfo', { path, forget: true });
      const here = serialList?.list().find((d) => d.path === path);
      if (here && isAutoAskOn(here, platformOf())) autoAsk(path);
    },
    helpers: { json, readJson: (req) => readBody(req) },
    onChipInfo: ({ path, info }) => {
      const at = Date.now();
      const serial = chipKnxSerial(info);
      const reportedSerial = (path && normalizeKnxSerial(serialInfo.get(path)?.info?.serial)) || null;
      const key = serial ?? (path ? `path:${path}` : null);
      if (!key) return null;
      for (const [k, e] of chipInfos) if (k !== key && path && e.path === path) chipInfos.delete(k);
      const entry = { key, path: path ?? null, serial, reportedSerial, info, at };
      chipInfos.set(key, entry);
      send('chipinfo', entry);
      managed?.recordChip({ serials: [reportedSerial, serial], info, at });
      return entry;
    },
    hasConsole: (path) => consoles?.has(path) === true,
    webConsoleState: (id) => consoleProbe?.state(id) ?? null,
    releaseConsole: async (id) => { netInfo?.abort(id); await consoles?.closeByPath(`net:${id}`, 'flash'); },
    netOptions: netConsole ?? {},
    loaderBusy: (target) => loaderRoutes?.busy(target) === true,
    askBusy: (path) => asking.has(path),
    firmwareOfPort: (path) => serialInfo.get(path)?.info?.firmwareNumber ?? null,
    versionOfPort: (path) => serialInfo.get(path)?.info?.firmwareVersion ?? null,
    deviceIdOfPort: (path) => serialInfo.get(path)?.info?.deviceId ?? null,
    deviceIdOfSerial,
    chipOfSerial: (serial) => {
      const s = String(serial ?? '').toUpperCase();
      if (!s) return null;
      const c = String(drives?.list().find((d) => String(d.serial ?? '').toUpperCase() === s && d.chip)?.chip ?? '').toLowerCase();
      if (c === 'rp2040' || c === 'rp2350') return c;
      if (c.startsWith('esp')) return 'esp';
      const m = portOfSerial(s);
      return m ? (m.port.chip === 'esp32' ? 'esp' : m.port.chip === 'rp2040' ? 'rp' : null) : null;
    },
  });
  const flashLogRoutes = flashLog ? createFlashLogRoutes({ log: flashLog, settings: flashSettings, helpers: { json, readJson: (req) => readBody(req) }, network, access, crossSite }) : null;
  const projectRoutes = createProjectRoutes({ projects, send, json, readJson: (req) => readBody(req), network, access });
  const projectWatch = projects?.fingerprints ? createProjectWatch({ read: () => projects.fingerprints(), onChange: (ids) => send('projects', { changed: ids }), ...projectWatchDeps }) : null;
  const catalogRoutes = createCatalogRoutes({ source: catalog, send, json, readJson: (req) => readBody(req) });
  const { idleMs = 10000, ...hubOptions } = consoleDeps;
  let netInfo = null;
  consoles = createConsoleHub({
    serialList, ...hubOptions, beforeNet: (id) => { netInfo?.abort(id); return () => netInfo?.resume(id); },
    send: (name, data) => { send(name, data); if (data.kind === 'net' && data.state === 'closed') netInfo?.resume(data.device); },
    ...(netConsole ? { discovery, netOptions: netConsole, ...(netConsole.openLink ? { openNet: netConsole.openLink } : {}) } : {}),
    conflict: (path) => (asking.has(path) ? { code: 'busy', text: N_('Dieser Anschluss wird gerade abgefragt') } : flash.busyPath(path) ? { code: 'busy', text: N_('Auf dieses Gerät wird gerade Firmware aufgespielt') } : null),
  });
  let fileTransfer = null;
  const updatingDevice = (device) => flash.updating(device) || Boolean(fileTransfer?.snapshot().some((e) => e.running && e.op === 'fwupdate' && e.target === device.address));
  const switchingDevice = (device) => loaderRoutes?.busy({ id: device.id, host: device.addresses?.[0], serial: device.serial }) === true;
  const confirmDevice = (id) => {
    const device = discovery.list().find((d) => d.id === id);
    if (!device || !discovery.confirm || updatingDevice(device) || switchingDevice(device)) return null;
    return discovery.confirm(id);
  };
  const consoleProbe = netConsole ? createConsoleProbe({ ...netConsole, discovery, send: (name, data) => { send(name, data); netInfo?.probed(data); }, busy: (id) => consoles.hasDevice(id) || loaderRoutes?.busy({ id }) === true, confirm: confirmDevice }) : null;
  if (consoleProbe && !(network && !access?.required)) {
    netInfo = createNetInfo({
      ...netConsole, discovery, send, probeState: (id) => consoleProbe.state(id), busy: (id) => consoles.hasDevice(id) || loaderRoutes?.busy({ id }) === true,
      usbCovered: (serial) => Boolean(serial && portOfSerial(String(serial).toUpperCase())),
      onInfo: (info, d) => { hardware?.note(info.serial, info.deviceId); managed?.observe({ serial: info.serial, firmware: d.firmware ?? info.firmwareNumber ?? null, version: d.version ?? info.firmwareVersion ?? null, address: d.address ?? info.individualAddress ?? null, hostname: null, addresses: null, reportedName: info.deviceName ?? null }); },
    });
  }
  const consoleRoutes = createConsoleRoutes({ hub: consoles, probe: consoleProbe, info: netInfo, json, readJson: (req) => readBody(req), network, access });
  loaderRoutes = createLoaderRoutes({
    discovery, json, readJson: (req) => readBody(req), network, access, netOptions: netConsole ?? {},
    webConsoleState: (id) => consoleProbe?.state(id) ?? null, consoleOpen: (id) => consoles.hasDevice(id), releaseInfo: (id) => netInfo?.abort(id),
    updateRunning: (device) => updatingDevice(device),
    ...loaderDeps,
  });
  const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  const localOptions = { helpers: { json, readJson: (req) => readBody(req) }, network, access, dataDir, deps: localDeps };
  const localFiles = createLocalFiles({ ...localOptions, restricted: !localOnly && (network || Boolean(access) || !loopback) });
  const viaNetwork = (req) => behindGateway && Boolean(access) && fromNetwork(req.headers);
  const backbone = sharedBackbone ?? createBackbone({ projects, keyring });
  const backboneKey = () => backbone.key();
  const reservedAddresses = () => {
    const out = [];
    const add = (v) => { if (typeof v === 'string' && v) out.push(v); };
    try {
      for (const d of knx?.monitor?.state?.()?.result?.devices ?? []) {
        add(d.individualAddress);
        for (const x of d.tunnelling?.slots ?? []) add(x.individualAddress);
        for (const x of Array.isArray(d.addresses) ? d.addresses : []) add(x);
      }
    } catch { }
    try { for (const d of discovery?.list?.() ?? []) add(d.address); } catch { }
    try { for (const d of managed?.list?.() ?? []) { add(d.pa); add(d.address); } } catch { }
    try { for (const d of projects?.selection?.()?.devices ?? []) add(d.address); } catch { }
    return out;
  };
  fileTransfer = createFiles({ deviceIdOfSerial, onFirmware: (ia, firmware) => pingRoutes.recordKnx(ia, { reachable: true, firmware }), knx, maxApdu: knx?.connections?.wayCap ? () => knx.connections.wayCap() : null, send, helpers: { json, readJson: (req) => readBody(req) }, network, access, catalogFile: assets.catalogFile, exportRefOf: assets.exportRefOf, local: localFiles, secureAccess, flashLog, routingKey: backboneKey, routingOpen: backbone.open, reserved: reservedAddresses, tunnelShare, multicast: () => projects?.selection?.()?.ipMulticast ?? null, projectDeviceAt: projects?.deviceAt ? (address) => projects.deviceAt(address) : null, projectHasLine: projects?.hasLine ? (line) => projects.hasLine(line) : null, log: (text) => log?.(text), deps: filesDeps });
  const viewRoutes = createViewRoutes({ view, json, readJson: (req) => readBody(req, { limit: VIEW_BODY_LIMIT }), onChange: (c) => send('view', c) });
  const interfaceAddressRoute = knx ? createInterfaceAddressRoutes({ service: createInterfaceAddress({ knx, files: fileTransfer, secureAccess, keyring, log: (name, fields) => log?.(`${name} ${JSON.stringify(fields)}`), refresh: () => knx.monitor.run?.({}, {}), ...(interfaceAddressDeps ?? {}) }), json, readBody: (req) => readBody(req), fail }) : () => false;
  const settingsStore = dataDir ? createSettingsStore({ file: nodePath.join(dataDir, 'settings.json'), bakFile: nodePath.join(dataDir, 'settings.bak.json') }) : null;
  const mcpPolicy = createMcpPolicy({ store: settingsStore, access: mcpToken?.access ?? null });
  const keyringRoutes = createKeyringRoutes({ keyring, secureAccess, readJson: (req) => readBody(req) });
  let idleTimer = null;
  const checkIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = null;
    if (streams.size === 0 && consoles.snapshot().length) { idleTimer = setTimeout(() => { idleTimer = null; if (streams.size === 0) consoles.closeAll('noClient'); }, idleMs); idleTimer.unref?.(); }
  };
  const generation = (path) => generations.get(path) ?? 0;
  const platformOf = () => serialList?.status().platform ?? process.platform;
  const setInfo = (entry) => { serialInfo.set(entry.path, entry); send('serialinfo', entry); };
  const clearRetry = (path) => { clearTimeout(retryTimers.get(path)); retryTimers.delete(path); };
  const identityOf = (d) => `${d.vendorId}:${d.productId}:${d.usbSerial ?? ''}`;
  function newGeneration(path) {
    generations.set(path, generation(path) + 1);
    asking.delete(path);
    clearRetry(path);
    if (serialInfo.delete(path)) send('serialinfo', { path, forget: true });
    netInfo?.resume();
  }

  function adoptRead(path, port, r) {
    const hint = serialHint(r.status, r.reason, platformOf());
    const entry = { path, status: r.status, info: r.info ?? null, at: Date.now(), ...(r.reason ? { reason: String(r.reason).slice(0, 40) } : {}), ...(hint ? { hint } : {}) };
    setInfo(entry);
    hardware?.note(entry.info?.serial, entry.info?.deviceId);
    if (managed && entry.info?.serial) managed.observe({ serial: entry.info.serial, firmware: entry.info.firmwareNumber ?? null, version: entry.info.firmwareVersion ?? null, address: entry.info.individualAddress ?? null, hostname: null, addresses: null, chip: port.chip ?? null, reportedName: entry.info.deviceName ?? null, ...(port.usbSerialOf === 'chip' && text(port.manufacturerSerialCandidate) ? { vendorSerial: text(port.manufacturerSerialCandidate) } : {}) });
    return entry;
  }

  async function askPort(path, { auto = false } = {}) {
    const port = serialList?.list().find((d) => d.path === path);
    if (!port) throw new ManagedError(404, 'unknownPort', N_('Dieser Anschluss ist nicht in der USB-Liste'));
    if (flash.busyPath(path)) { if (auto) return null; throw new ManagedError(409, 'busy', N_('Auf dieses Gerät wird gerade Firmware aufgespielt')); }
    if (consoles.has(path)) { if (auto) return null; throw new ManagedError(409, 'consoleOpen', N_('Konsole ist geöffnet – erst schließen')); }
    if (port.kind === 'bootloader' || !port.path) { if (auto) return null; throw new ManagedError(409, 'bootloader', N_('Ein Gerät im Bootloader hat keine Firmware zum Abfragen')); }
    if (network && !access?.required && !auto && resetRisk(port)) throw new ManagedError(403, 'noPassword', N_('Ohne Passwort im Netzbetrieb nicht erlaubt: Ein ESP32 kann beim Abfragen neu starten. Bitte OPENKNX_PASSWORD setzen.'));
    if (auto && !isAutoAskOn(port, platformOf())) return null;
    if (asking.has(path)) throw new ManagedError(409, 'busy', N_('Dieser Anschluss wird gerade abgefragt'));
    const gen = generation(path);
    asking.set(path, gen);
    clearRetry(path);
    setInfo({ path, status: 'asking', info: null, at: Date.now() });
    let r;
    try { r = await serialRead({ path, chip: port.chip ?? null, kind: port.kind ?? null, platform: serialList.status().platform, ...(serialSpawn ? { spawnReader: serialSpawn } : {}) }); } catch (e) { r = { status: 'open-failed', info: null, reason: e?.message ?? String(e) }; }
    if (asking.get(path) === gen) asking.delete(path);
    const here = serialList.list().find((d) => d.path === path);
    if (generation(path) !== gen || !here || identityOf(here) !== identityOf(port)) throw new ManagedError(409, 'changed', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
    return adoptRead(path, port, r);
  }

  function autoAsk(path, attempt = 0, gen = generation(path)) {
    askPort(path, { auto: true }).then((entry) => {
      const here0 = serialList.list().find((d) => d.path === path);
      const maxRetries = posixResetRisk(here0, platformOf()) ? Math.min(1, serialRetryMs.length) : serialRetryMs.length;
      if (!entry || generation(path) !== gen || !['no-answer', 'open-failed'].includes(entry.status) || attempt >= maxRetries) return;
      const t = setTimeout(() => {
        retryTimers.delete(path);
        const here = serialList.list().find((d) => d.path === path);
        if (generation(path) === gen && here && isAutoAskOn(here, platformOf())) autoAsk(path, attempt + 1, gen);
      }, serialRetryMs[attempt]);
      t.unref?.();
      retryTimers.set(path, t);
    }, () => {});
  }

  function askMissing() {
    if (!serialList || (network && !access?.required)) return;
    for (const d of serialList.list()) {
      if (!d.path || !isAutoAskOn(d, platformOf()) || serialInfo.has(d.path) || asking.has(d.path) || retryTimers.has(d.path)) continue;
      autoAsk(d.path);
    }
  }

  function deviceIdOfSerial(serial) {
    const s = String(serial ?? '').toUpperCase();
    return (s && portOfSerial(s)?.entry.info?.deviceId) || (s && netInfo?.snapshot().find((e) => e.status === 'ok' && String(e.info?.serial ?? '').toUpperCase() === s)?.info.deviceId)
      || (s && drives?.list().find((d) => d.kind === 'openknx' && String(d.serial ?? '').toUpperCase() === s)?.board) || null;
  }
  function portOfSerial(serial) {
    for (const e of serialInfo.values()) {
      if (e.status !== 'ok' || String(e.info?.serial ?? '').toUpperCase() !== serial) continue;
      const port = serialList?.list().find((d) => d.path === e.path);
      if (port) return { entry: e, port };
    }
    return null;
  }
  function portSeen(serial) {
    const m = portOfSerial(serial);
    if (!m) return null;
    const i = m.entry.info;
    return { serial, name: text(i.deviceName), hostname: null, firmware: text(i.firmwareNumber), version: text(i.firmwareVersion), address: text(i.individualAddress), addresses: null, chip: m.port.chip ?? null, origin: 'usb' };
  }
  function derivedPortSeen(serial) {
    for (const port of serialList?.list() ?? []) {
      if (port.kind === 'bootloader' || port.usbSerialOf !== 'chip' || !port.path) continue;
      if (serialInfo.get(port.path)?.info?.serial) continue;
      if (knxSerialFromHardware(port.chip, port.manufacturerSerialCandidate) !== serial) continue;
      return { serial, name: null, hostname: null, firmware: null, version: null, address: null, addresses: null, chip: port.chip ?? null, origin: 'usb', ...(text(port.manufacturerSerialCandidate) ? { vendorSerial: text(port.manufacturerSerialCandidate) } : {}) };
    }
    return null;
  }
  const vendorSerialOf = (serial) => { const m = portOfSerial(serial); return m?.port.usbSerialOf === 'chip' ? text(m.port.manufacturerSerialCandidate) : null; };

  const pingFailed = new Set();
  const onIpSilent = (ip) => {
    for (const d of discovery.list().filter((x) => x.addresses?.includes(ip))) {
      const asked = confirmDevice(d.id);
      if (!asked) continue;
      pingFailed.add(d.id);
      asked.catch(() => {}).finally(() => pingFailed.delete(d.id));
    }
  };
  const pingRoutes = createPing({ onIpSilent, files: fileTransfer, send, helpers: { json, readJson: (req, o) => readBody(req, o) }, access, managed, onFirmware: (ia, fw) => busScan.observed(ia, fw), ...pingDeps });
  const busScan = createBusScan({ files: fileTransfer, send, helpers: { json, readJson: (req, o) => readBody(req, o) }, access, record: pingRoutes.recordKnx, managed });
  const snapshot = () => ({ devices: discovery.list(), status: discovery.status(), ...(projects ? { project: projectRoutes.snapshot() } : {}), ...(managed ? { managed: managed.list(), storage: managed.status() } : {}), ...(hardware?.list().length ? { hardware: hardware.list() } : {}), ...(drives ? { drives: drives.list(), driveStatus: drives.status() } : {}), ...(serialList ? { serialPorts: serialList.list(), serialStatus: serialList.status(), serialInfo: [...serialInfo.values()] } : {}), ...(flash.snapshot().length ? { flash: flash.snapshot() } : {}), ...(chipInfos.size ? { chipInfo: [...chipInfos.values()] } : {}), ...(consoles.snapshot().length ? { consoles: consoles.snapshot() } : {}), ...(consoleProbe?.snapshot().length ? { consoleNet: consoleProbe.snapshot() } : {}), ...(netInfo?.snapshot().length ? { netInfo: netInfo.snapshot() } : {}), ...(fileTransfer.snapshot().length ? { files: fileTransfer.snapshot() } : {}), ...(pingRoutes.snapshot().length ? { reachability: pingRoutes.snapshot() } : {}), ...(pingRoutes.runs().length ? { pingRuns: pingRoutes.runs() } : {}), ...(assets.snapshot().length ? { assetLoads: assets.snapshot() } : {}), ...(busScan.snapshot() ? { busScan: busScan.snapshot() } : {}) });
  const actionRoutes = (req, res, url) => managedRoute(req, res, url.pathname) || serialRoute(req, res, url.pathname) || flash.route(req, res, url, fail)
    || loaderRoutes.route(req, res, url, fail)
    || consoleRoutes.route(req, res, url, fail)
    || (/^\/api\/catalog\/imports?(\/|$)/.test(url.pathname) && imports.route(req, res, url, fail))
    || fileTransfer.route(req, res, url, fail) || pingRoutes.route(req, res, url, fail);
  const usbPort = (path) => {
    const port = serialList?.list().find((d) => d.path === path);
    if (!port?.path || port.kind === 'bootloader') return null;
    return { chip: port.chip ?? null, ident: identityOf(port), resetRisk: posixResetRisk(port, platformOf()), consoleOpen: consoles.has(path) };
  };
  const mcp = createDevicesMcp({ policy: mcpPolicy, language: () => language?.get() ?? '', services: {
    request: (path, opts) => internalRequest(actionRoutes, path, opts),
    fileState: (address) => fileTransfer.snapshot().find((e) => e.target === address) ?? null,
    readFile: (...args) => fileTransfer.readFile(...args),
    consoleRecent: (path) => {
      const log = consoles.recent(path);
      const port = serialList?.list().find((d) => d.path === path);
      return log && (!port || log.identity === null || log.identity === identityOf(port)) ? log : null;
    },
    usbPort,
    consoleSessions: () => consoles.snapshot(),
    loadPackage: (url) => assets.loadFiles(url),
    loadImport: (id) => assets.loadImport(id),
    firmwareImports: () => assets.firmwareImports(),
    importedFiles: (id) => assets.importedFiles(id),
    firmwareArchs: (urls, appId, exceptImport) => assets.firmwareArchs(urls, appId, exceptImport),
    loaderWay: (query) => flash.loaderWayOf(query),
    netInfo: (id) => netInfo?.snapshot().find((e) => e.device === id) ?? null,
    askHardware: (id) => askHardware(id),
    driveOf: (mount) => { const d = drives?.list().find((x) => x.mount === mount && x.kind === 'bootloader'); return d ? { mount: d.mount, ident: driveIdentityOf(d) } : null; },
    ...(editorCatalog && { editorCatalog }),
    buildKnxprod: (body) => knxprod.assemble(body),
    releaseApplication: (body) => knxprod.application(body),
    loaderCheck: (kind, id) => {
      loaderRoutes.check(kind, id);
      if (kind === 'start' && consoleProbe && consoleProbe.state(id) !== 'yes') throw new ManagedError(409, 'noWebConsole', N_('Die Webkonsole des Geräts steht nicht zur Verfügung'));
    },
    loaderImage: async (url, sha256, file, importId = null) => {
      const { buffer, chosen } = await assets.catalogFile({ url, sha256, file, import: importId });
      return Boolean(inspectFirmware(buffer, chosen.base).loader);
    },
    flashBusy: () => flashRunning() > 0,
    ...(tempfiles && { tempfiles }),
    mcpMayRead: () => { const p = mcpPolicy.current(); return p.enabled && p.allowed.has('devices_file_download'); },
    flashState: (id, run) => flash.snapshot().find((e) => e.id === id && e.run === run) ?? null,
    flashLogId: (id, run) => flash.snapshot().find((e) => e.id === id && e.run === run)?.logId ?? null,
    deviceSources: () => ({ discovered: discovery.list(), netInfo: netInfo?.snapshot() ?? [], drives: drives?.list() ?? [], ports: serialList?.list() ?? [], serialInfo: [...serialInfo.values()], chipInfo: [...chipInfos.values()], managed: managed?.list() ?? [], selection: projects?.selection() ?? null, busScan: busScan.snapshot(), reachability: pingRoutes.snapshot() }),
    catalogState: () => catalog?.state() ?? null,
    cachedFiles: (url) => assets.cachedFiles(url),
    flashLog,
  } });
  const flashRunning = () => flash.snapshot().filter((e) => e.running).length + fileTransfer.snapshot().filter((e) => e.running && e.op === 'fwupdate').length;
  const mcpRoutes = createMcpRoutes({ store: settingsStore, tokenStore: mcpToken, json, readJson: (req) => readBody(req), failure, crossSite: (req) => !access && crossSite(req), onChange: () => tempfiles?.prune() });
  const lastIp = new Map();
  const noteIp = (d) => { const ip = d.addresses?.find(isCanonicalIpv4); if (ip) lastIp.set(d.id, ip); };
  for (const d of discovery.list()) noteIp(d);
  const pingGone = (device) => {
    const ip = lastIp.get(device.id);
    lastIp.delete(device.id);
    if (!ip || pingFailed.has(device.id) || discovery.status()?.running === false) return;
    const gone = { ...device, addresses: [ip] };
    pingRoutes.autoPing(ip, () => !discovery.list().some((d) => d.addresses?.includes(ip)) && !updatingDevice(gone) && !switchingDevice(gone));
  };
  const offChange = discovery.on('change', (ev) => {
    send('change', ev);
    if (ev.type === 'removed') pingGone(ev.device); else noteIp(ev.device);
    if (managed && ev.type !== 'removed') managed.observe(ev.device);
  });
  const noteDrive = (d) => { if (d.kind === 'openknx') hardware?.note(d.serial, d.board); };
  const offHardware = hardware ? hardware.on((ev) => send('hardware', ev)) : () => {};
  for (const d of drives?.list() ?? []) noteDrive(d);
  const offDrive = drives ? drives.on('change', (ev) => { send('drive', ev); if (ev.type !== 'removed') noteDrive(ev.device); if (managed && ev.type !== 'removed') managed.observe(driveSeen(ev.device)); }) : () => {};
  const offDriveStatus = drives ? drives.on('status', (st) => send('drivestatus', st)) : () => {};
  const offSerial = serialList ? serialList.on('change', (ev) => {
    send('serial', ev);
    const path = ev.device?.path;
    if (!path) return;
    if (ev.type === 'removed') { identities.delete(path); newGeneration(path); return; }
    if (ev.type === 'added' || identities.get(path) !== identityOf(ev.device)) {
      identities.set(path, identityOf(ev.device));
      newGeneration(path);
      if (isAutoAskOn(ev.device, platformOf())) autoAsk(path);
    }
  }) : () => {};
  const offSerialStatus = serialList ? serialList.on('status', (st) => send('serialstatus', st)) : () => {};
  const offStatus = discovery.on('status', (st) => send('status', st));
  const offBackup = settingsBackup ? settingsBackup.onChange(() => send('settingsbackup', {})) : () => {};
  const offManaged = managed ? managed.on((ev) => send('managed', { ...ev, storage: managed.status() })) : () => {};

  function readBody(req, { limit = MAX_BODY } = {}) {
    return new Promise((resolve, reject) => {
      if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reject(new ManagedError(415, 'contentType', N_('Der Körper muss JSON sein (Content-Type application/json)')));
      const chunks = [];
      let size = 0;
      let over = false;
      req.on('data', (c) => {
        if (over) return;
        size += c.length;
        if (size > limit) { over = true; chunks.length = 0; reject(new ManagedError(413, 'tooLarge', N_('Die Anfrage ist zu groß'))); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new ManagedError(400, 'badJson', N_('Der Körper ist kein gültiges JSON'))); }
      });
      req.on('error', reject);
    });
  }

  function fail(res, e) {
    if (res.headersSent) return;
    if (e instanceof ManagedError || e instanceof ConnectionError) {
      if (e.status === 413) res.setHeader('Connection', 'close');
      failure(res, e.status, e.code ?? e.extra?.code ?? (e.status === 404 ? 'notFound' : 'invalid'), e.text, e.params, e.message, e.extra?.field ?? null);
    } else { log?.(e); const reason = scrubPaths(e?.message ?? String(e)); failure(res, 500, 'internal', N_('Interner Fehler: {reason}'), { reason }, reason); }
  }

  function managedRoute(req, res, route) {
    const m = /^\/api\/managed(?:\/([^/]+))?$/.exec(route);
    if (!m || !managed) return false;
    let id = null;
    try { id = m[1] ? decodeURIComponent(m[1]) : null; } catch { failure(res, 400, 'badAddress', N_('Ungültige Adresse')); return true; }
    const run = async () => {
      if (!id && req.method === 'GET') return json(res, 200, { devices: managed.list(), storage: req.headers[MCP_HEADER] ? {} : managed.status() });
      if (!id && req.method === 'POST') return json(res, 201, managed.create(await readBody(req)));
      if (id === 'adopt' && req.method === 'POST') {
        const sent = await readBody(req);
        const body = req.headers[MCP_HEADER] === undefined ? sent : { serial: sent?.serial };
        const serial = typeof body?.serial === 'string' ? body.serial.trim().toUpperCase() : '';
        const same = (d) => serial && String(d.serial ?? '').toUpperCase() === serial;
        let found = discovery.list().find(same) ?? drives?.list().filter(same).map(driveSeen)[0] ?? portSeen(serial) ?? derivedPortSeen(serial) ?? null;
        const net = found && !portOfSerial(serial) ? netInfo?.snapshot().find((e) => e.device === found.id && e.status === 'ok')?.info : null;
        if (net) found = { ...found, firmware: found.firmware ?? net.firmwareNumber, version: found.version ?? net.firmwareVersion, address: found.address ?? net.individualAddress, reportedName: net.deviceName };
        const vendorSerial = found ? vendorSerialOf(serial) : null;
        if (found && vendorSerial && !found.vendorSerial) found = { ...found, vendorSerial };
        if (!found && body?.source === 'webserial') found = webSerialSeen(serial, body.seen);
        found ??= busScan.found(serial);
        if (!found) throw new ManagedError(404, 'notDiscovered', N_('Das Gerät wird gerade nicht erkannt'));
        return json(res, 201, managed.adopt(found));
      }
      if (id && id !== 'adopt' && req.method === 'PATCH') return json(res, 200, managed.update(id, await readBody(req)));
      if (id && id !== 'adopt' && req.method === 'DELETE') { managed.remove(id); return json(res, 200, { ok: true }); }
      throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  function serialRoute(req, res, route) {
    if (route !== '/api/serial/ask' || !serialList) return false;
    const run = async () => {
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      const body = await readBody(req);
      const path = typeof body?.path === 'string' ? body.path : '';
      const entry = await askPort(path);
      return entry ? json(res, 200, entry) : failure(res, 404, 'unknownPort', N_('Dieser Anschluss ist nicht in der USB-Liste'));
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  function hardwareRoute(req, res, route) {
    if (route !== '/api/hardware-report') return false;
    const run = async () => {
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const body = await readBody(req);
      const serial = normalizeKnxSerial(body?.serial);
      const deviceId = typeof body?.deviceId === 'string' ? body.deviceId.trim() : '';
      if (!serial || deviceId.length > 120 || !normalizeVariant(deviceId)) throw new ManagedError(400, 'badRequest', N_('Ungültige Anfrage'));
      hardware?.note(serial, deviceId);
      return json(res, 200, { ok: true });
    };
    run().catch((e) => { req.resume(); fail(res, e); });
    return true;
  }

  function searchRoute(req, res, route) {
    if (route !== '/api/discovered/search') return false;
    const run = async () => {
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      await readBody(req);
      return json(res, 200, { started: discovery.search?.() === true });
    };
    run().catch((e) => { req.resume(); fail(res, e); });
    return true;
  }

  function apduMaxRoute(req, res, route) {
    if (route !== '/api/apdu-max' || !knx?.connections?.setApduMax) return false;
    const run = async () => {
      if (req.method === 'GET') return json(res, 200, { apduMax: knx.connections.apduMax() });
      if (req.method === 'PUT') return json(res, 200, { apduMax: knx.connections.setApduMax((await readBody(req))?.apduMax) });
      throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  function settingsBackupRoute(req, res, route) {
    const sub = settingsBackup ? settingsBackupSub(route) : null;
    if (sub === null) return false;
    const run = async () => {
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const r = await settingsBackup.http.handle({ method: req.method, sub, headers: req.headers, network: viaNetwork(req), body: () => readBody(req, { limit: SETTINGS_BACKUP_BODY_LIMIT }) });
      for (const [name, value] of Object.entries(r.headers)) res.setHeader(name, value);
      json(res, r.status, r.error ? nestedFailure(r.error) : r.body);
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  function languageRoute(req, res, route) {
    if (route !== '/api/language' || !language) return false;
    const run = async () => {
      const both = (lang) => ({ lang, descriptionInName: language.getDescription?.() === true });
      if (req.method === 'GET') return json(res, 200, both(language.get()));
      if (req.method === 'PUT') {
        const body = await readBody(req);
        const lang = body?.lang;
        const hasDesc = body?.descriptionInName !== undefined;
        if (!hasDesc || lang !== undefined) { if (!isLanguage(lang)) throw new ManagedError(400, 'invalid', N_('Ungültige Sprache.')); }
        if (hasDesc && typeof body.descriptionInName !== 'boolean') throw new ManagedError(400, 'invalid', N_('Ungültiger Wert.'));
        try {
          if (lang !== undefined) language.set(lang);
          if (hasDesc) language.setDescription(body.descriptionInName);
          return json(res, 200, both(language.get()));
        } catch (e) { if (e?.name === 'LanguageError') throw new ManagedError(e.status, 'invalid', e.text, e.params); throw e; }
      }
      throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  function keyringLocked() {
    try { const k = keyring?.state(); return Boolean(k?.exists && k.protected && k.locked && !k.damaged); } catch { return false; }
  }

  function knxState() {
    const st = knx.monitor.state();
    const routingKeyMissing = routingKeysWithoutKey(st.result, backboneKey, backbone.open);
    const uses = { ...tunnelShare?.()?.uses?.() };
    for (const [key, users] of Object.entries(fileTransfer.uses?.() ?? {})) uses[key] = [...(uses[key] ?? []), ...users];
    return { ...st, busmonitorKey: null, links: {}, uses, link: fileTransfer.linkState?.() ?? 'idle', routingKeyMissing, routingKeyLocked: routingKeyMissing.length > 0 && keyringLocked() };
  }

  const connectionsLive = knx ? createConnectionsLive({
    topics: { topics: () => (streams.size ? ['connections'] : []), note: () => send('connections', {}) },
    stateOf: () => backbone.quietly(() => ({ state: knxState(), mark: JSON.stringify(knx.connections.snapshot?.()?.connections ?? knx.connections.list?.()) })),
    log: (text) => log?.(text), label: 'Connection notifications',
    ...connectionsLiveDeps,
  }) : null;

  let connectionTester = null;
  function knxRoute(req, res, route) {
    const m = /^\/api\/diagnostics\/(state|active|connections)(?:\/([^/]+))?$/.exec(route);
    if (!m || !knx) return false;
    const [, what, rawId] = m;
    const { connections } = knx;
    const changed = (status, answer) => { json(res, status, answer); connectionsLive?.check(); };
    const run = async () => {
      if (what === 'state' && !rawId && req.method === 'GET') return json(res, 200, knxState());
      if (what === 'active' && !rawId && req.method === 'PUT') {
        const body = await readBody(req);
        return changed(200, { active: connections.setActive(body?.key ?? null) });
      }
      if (what === 'connections') {
        let id = null;
        try { id = rawId ? decodeURIComponent(rawId) : null; } catch { throw new ManagedError(400, 'badAddress', N_('Ungültige Adresse')); }
        if (id === 'test' && req.method === 'POST') return json(res, 200, await (knx.connectionTest ?? (connectionTester ??= createConnectionTester({ tunnels: { reserve: (ip, port) => fileTransfer.reserve(ip, port) }, accessCandidates: accessCandidatesFor({ secureAccess, getResult: () => knx.monitor?.state().result ?? null }) }))).test(await readBody(req)));
        if (!id && req.method === 'GET') return json(res, 200, connections.list());
        if (!id && req.method === 'POST') return changed(201, connections.add(await readBody(req)));
        if (id && req.method === 'PUT') return changed(200, connections.update(id, await readBody(req)));
        if (id && req.method === 'DELETE') return changed(200, connections.remove(id));
      }
      throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  function send(event, data) {
    const text = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of [...streams]) { if (res.writableNeedDrain) { streams.delete(res); res.end(); } else res.write(text); }
  }

  function events(req, res) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    res.write(`event: hello\ndata: ${JSON.stringify({ boot, dev: Boolean(dev), rev })}\n\n`);
    res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot())}\n\n`);
    streams.add(res);
    if (streams.size === 1) connectionsLive?.check();
    projectWatch?.start();
    askMissing();
    discovery.search?.();
    clearTimeout(idleTimer);
    const beat = setInterval(() => { if (!res.writableNeedDrain) res.write(': keepalive\n\n'); }, heartbeatMs);
    beat.unref();
    req.on('close', () => { clearInterval(beat); streams.delete(res); if (streams.size === 0) projectWatch?.stop(); connectionsLive?.check(); checkIdle(); });
  }

  const mcpConfirmed = createMcpRestConfirm({ entryOf: (id) => managed?.list().find((d) => d.id === id) ?? null });
  const handle = (req, res) => {
    applySecurityHeaders(req, res);
    try {
      if (access) {
        const r = access.check(req);
        if (r?.auth) return json(res, 200, r.auth);
        if (r) {
          if (r.retryAfter) res.setHeader('Retry-After', String(r.retryAfter));
          if (r.status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
          return failure(res, r.status, r.code, r.text, r.params ?? null, r.text);
        }
      } else if (!hostAllowed(req.headers.host, boundPort)) return failure(res, 403, 'forbiddenHost', N_('Unzulässiger Host-Kopf: Der Zugriff ist nur über 127.0.0.1 erlaubt'));
      const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
      const route = url.pathname;
      const mcpRefused = checkMcpRequest(req, route, { policy: mcpPolicy, trusted: behindGateway && Boolean(access) });
      if (mcpRefused) { req.resume(); return json(res, mcpRefused.status, mcpRefused.body); }
      const foreign = LOCAL_FS_ROUTE.test(route) ? loopbackNameRefusal(req.headers, { localOnly, network: viaNetwork(req) }) : null;
      if (foreign) return failure(res, foreign.status, foreign.code, foreign.text);
      if (localGate && isApiRequest(req.url, route)) {
        const r = localGate.state(req.socket?.remoteAddress ?? '', req.headers);
        if ((req.method === 'GET' || req.method === 'HEAD') && route === '/api/auth' && r.state !== 'blocked') return json(res, 200, { required: true, ok: r.state === 'ok' });
        if (r.state !== 'ok') {
          const d = refusal(r);
          if (d.retryAfter) res.setHeader('Retry-After', String(d.retryAfter));
          if (d.status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
          return failure(res, d.status, d.code, d.text, d.params ?? null, d.text);
        }
      }
      const confirming = mcpConfirmed(req, res, url);
      if (confirming) { confirming.then((r) => (r.refused ? json(res, r.refused.status, r.refused.body) : serve(r.req, res, url, route))).catch((e) => fail(res, e)); return undefined; }
      return serve(req, res, url, route);
    } catch (e) { return crashed(res, e); }
  };
  const crashed = (res, e) => {
    log?.(e);
    if (!res.headersSent) { const reason = scrubPaths(e?.message ?? String(e)); failure(res, 500, 'internal', N_('Interner Fehler: {reason}'), { reason }, reason); }
    return undefined;
  };
  function serve(req, res, url, route) {
    try {
      if (route.startsWith('/api/')) {
        if (network && !access?.required && !(route === '/api/about' && (req.method === 'GET' || req.method === 'HEAD'))) return failure(res, 403, 'noPassword', N_('Ohne Passwort im Netzbetrieb nicht erlaubt: Zugriff auf den OpenKNX Gerätemanager. Bitte OPENKNX_PASSWORD setzen.'));
        if (mcpRoutes(req, res, route, fail) || managedRoute(req, res, route) || serialRoute(req, res, route) || hardwareRoute(req, res, route) || searchRoute(req, res, route) || interfaceAddressRoute(req, res, route, url) || knxRoute(req, res, route) || apduMaxRoute(req, res, route) || languageRoute(req, res, route) || settingsBackupRoute(req, res, route) || viewRoutes.route(req, res, route, fail) || projectRoutes.route(req, res, route, fail) || flashLogRoutes?.route(req, res, url, fail) || flash.route(req, res, url, fail) || consoleRoutes.route(req, res, url, fail) || loaderRoutes.route(req, res, url, fail) || fileTransfer.route(req, res, url, fail) || pingRoutes.route(req, res, url, fail) || busScan.route(req, res, url, fail) || keyringRoutes.route(req, res, url, fail) || localFiles.route(req, res, url, fail) || imports.route(req, res, url, fail) || assets.route(req, res, url, fail) || images?.route(req, res, url, fail) || knxprod.route(req, res, url, fail) || catalogRoutes.route(req, res, route, fail)) return undefined;
        if (settingsBackupSub(route) !== null) return failure(res, 404, 'notFound', N_('Unbekannte Adresse {path}'), { path: route }, `Unknown address ${route}`);
        if (local && route === '/api/auth' && (req.method === 'GET' || req.method === 'HEAD')) return json(res, 200, { required: false, ok: true });
        if (req.method !== 'GET' && req.method !== 'HEAD') return failure(res, 405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
        if (route === '/api/discovered') return json(res, 200, snapshot());
        if (route === '/api/events') {
          if (local && crossSite(req)) return failure(res, 403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
          return events(req, res);
        }
        if (route === '/api/about') return json(res, 200, { ...aboutVersion(about?.version, devHash, about?.shownVersion), buildTime: about?.buildTime ?? null, desktop: Boolean(staticRoot), localUsb: about?.localUsb !== false, sameHost: sameHostOf(req, { viaGateway: behindGateway && Boolean(access) }), askLocked: Boolean(network && !access?.required), espLocal: flash.espLocalAvailable(), suite: about?.suite === true, boot });
        return failure(res, 404, 'notFound', N_('Unbekannte Adresse {path}'), { path: route }, `Unknown address ${route}`);
      }
      if (files.serve(req, res, route)) return undefined;
      return failure(res, 404, 'notFound', N_('Unbekannte Adresse {path}'), { path: route }, `Unknown address ${route}`);
    } catch (e) { return crashed(res, e); }
  }

  const server = listen ? http.createServer(handle) : null;
  const requests = server ?? new EventEmitter();
  const tracker = trackRequests(requests);
  if (server) {
    try {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => { server.removeListener('error', reject); resolve(); }); });
    } catch (e) {
      offChange(); offStatus(); offBackup(); offManaged(); offHardware(); offDrive(); offDriveStatus(); offSerial(); offSerialStatus(); for (const t of retryTimers.values()) clearTimeout(t); consoles.destroy(); consoleProbe?.close(); netInfo?.close();
      throw e;
    }
    boundPort = server.address().port;
  } else boundPort = null;
  let uiWatch = null;
  if (dev && !uiDir && !staticRoot) {
    uiWatch = watchUi({ root: files.root, dirs: DEV_RELOAD_DIRS, only: DEV_RELOAD_ONLY, send: (type) => { if (type === 'reload') rev++; send(type, {}); }, log: (text) => log?.(text) });
  }
  const url = server ? `http://${host}:${boundPort}/` : null;

  return {
    host, port: boundPort, url,
    mcp: behindGateway ? mcp : null,
    handler: server ? null : (req, res) => { requests.emit('request', req, res); handle(req, res); },
    flashing: () => flashRunning(),
    get active() { return tracker.active; },
    idle: (opts) => tracker.idle(opts),
    close: () => new Promise((resolve) => {
      offChange(); offStatus(); offBackup(); offManaged(); offHardware(); offDrive(); offDriveStatus(); offSerial(); offSerialStatus(); for (const t of retryTimers.values()) clearTimeout(t);
      pingRoutes.close();
      uiWatch?.close();
      flash.close();
      loaderRoutes.close();
      busScan.close();
      fileTransfer.close().catch(() => {});
      clearTimeout(idleTimer);
      connectionsLive?.close();
      projectWatch?.stop();
      consoles.destroy();
      consoleProbe?.close();
      netInfo?.close();
      catalogRoutes.close();
      for (const res of streams) res.end();
      streams.clear();
      if (!server) { resolve(); return; }
      server.close(() => resolve());
      server.closeAllConnections?.();
    }),
  };
}
