import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { flashRp as defaultFlashRp } from '../flash/rp-flash.mjs';
import { uploadOta as defaultUploadOta, localAddressFor as defaultLocalAddressFor, OTA_DEFAULT_PORT, OTA_DEFAULT_PORT_RP } from '../flash/esp-ota.mjs';
import { uf2ToBin, gzipBinAsync } from '../flash/uf2-bin.mjs';
import { flashEspLocal as defaultFlashEspLocal, readEspInfoLocal as defaultReadEspInfoLocal, canFlashLocally } from '../flash/esp-flash-node.mjs';
import { inspectFirmware } from '../flash/inspect.mjs';
import { otaAppSlice } from '../flash/esp-image.mjs';
import { parseUf2, checkKnxForDevice, formatFirmwareNumber } from '../flash/uf2.mjs';
import { sanitizeChipInfo } from '../core/chip-info.mjs';
import { normalizeKnxSerial } from '../core/identity.mjs';
import { waitRestart, targetOfKnx, RESTART_TIMEOUT_MS, RESTART_POLL_MS } from './restart-wait.mjs';
import { sha256Of } from './flash-log.mjs';
import { windowOf } from './window.mjs';
import { checkVariant } from './variant-check.mjs';
import { switchToLoader, LOADER_TIMEOUT_MS } from './loader-switch.mjs';

export const MAX_FIRMWARE = 16 * 1024 * 1024;
const RP_CHIPS = new Set(['rp2040', 'rp2350']);
const LOADER_AP = N_('Das Gerät kann schon im Loader stehen und ist ohne WLAN dann nur über dessen Access Point erreichbar.');
const LOADER_ERRORS = {
  loaderConsole: N_('Die Webkonsole des Geräts ist nicht erreichbar, der Befehl „loader“ wurde nicht gesendet. Es wurde nichts aufgespielt.'),
  loaderTimeout: N_('Der OpenKNX-Firmware-Loader hat sich nicht gemeldet, es wurde nichts aufgespielt. Das Gerät kann schon im Loader stehen und ist ohne WLAN dann nur über dessen Access Point erreichbar.'),
};
const IN_LOADER = N_('Das Gerät steht jetzt im OpenKNX-Firmware-Loader und kann erneut bespielt werden.');
export const ACK_KEEP_MS = 600000;
const OTA_CHIPS = new Set(['esp', 'rp', ...RP_CHIPS]);
const RP_DONE_PHASES = new Set(['eject', 'restart-wait', 'done']);
export const driveIdentityOf = (d) => `${d.id}|${d.since ?? ''}|${d.bootloader?.boardId ?? ''}`;
const identityOf = (d) => `${d.vendorId}:${d.productId}:${d.usbSerial ?? ''}`;

const chipsFit = (file, target) => file === null || target === null || (file === 'esp' ? target === 'esp' : target !== 'esp' && (file === 'rp' || target === 'rp' || file === target));

const storedChipOf = (entry) => { const c = String(entry?.chipInfo?.chip || entry?.chip || '').toLowerCase(); return c.startsWith('esp32') ? 'esp' : c === 'rp2040' || c === 'rp2350' ? 'rp' : null; };

export function crossSite(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return true;
  const origin = req.headers.origin;
  if (origin === undefined) return false;
  if (origin === 'null') return true;
  try { return new URL(origin).host.toLowerCase() !== String(req.headers.host ?? '').toLowerCase(); } catch { return true; }
}

const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').split(/[\\/]/).pop().slice(0, 120);

export function createFlash({ closeConsole = async () => {}, catalogFile = null, exportRefOf = () => null, deviceIdOfPort = () => null, deviceIdOfSerial = () => null, askHardware = async () => null, discovery, managed = null, drives = null, serialList = null, send = () => {}, network = false, access = null, helpers, firmwareOfPort = () => null, chipOfSerial = () => null, onDone = () => {}, onChipInfo = () => null, flashLog = null, usbProbe = null, usbDone = null, versionOfPort = () => null, hasConsole = () => false, askBusy = () => false, webConsoleState = () => null, releaseConsole = async () => {}, netOptions = {}, loaderBusy = () => false, deps = {} } = {}) {
  const {
    flashRp = defaultFlashRp, uploadOta = defaultUploadOta, localAddressFor = defaultLocalAddressFor, inspect = inspectFirmware, maxBytes = MAX_FIRMWARE,
    flashEspLocal = defaultFlashEspLocal, readEspInfoLocal = defaultReadEspInfoLocal, espLocalAvailable: espLocalPlatform = () => canFlashLocally(),
    openLink = null, loaderTimeoutMs = LOADER_TIMEOUT_MS, loaderPollMs = 500,
    restartTimeoutMs = RESTART_TIMEOUT_MS, restartPollMs = RESTART_POLL_MS, restartSettleMs = 3000, restartAskMs = 5000, restartSilentMs = 30000, ackKeepMs = ACK_KEEP_MS, now = () => Date.now(), timers = { setTimeout, clearTimeout },
  } = deps;
  const espLocalAvailable = () => espLocalPlatform();
  const { json, readJson } = helpers;
  const jobs = new Map();
  let runs = 0;
  const paths = new Set();

  const short = (v, n = 200) => String(v ?? '').slice(0, n) || null;
  const infoOf = (req, q, way, { seen = false } = {}) => {
    const owner = windowOf(req);
    const chip = q.get('chip');
    return {
      tile: short(q.get('tile')), sn: short(q.get('deviceSn')), device: short(q.get('deviceName')), way, file: nameOf(q) || null,
      source: q.get('source') === 'catalog' ? (q.get('import') ? 'import' : 'catalog') : 'local', release: cleanName(q.get('release')) || null,
      exportRef: q.get('source') === 'catalog' ? exportRefOf({ url: q.get('url'), import: q.get('import') }) : null,
      targetVersion: short(q.get('targetVersion')), targetFirmware: short(q.get('targetFirmware')), chip: chip && /^[A-Za-z0-9-]{1,32}$/.test(chip) ? chip : null,
      owner, seen: seen || owner === null,
    };
  };
  const armAck = (job) => {
    if (job.event.seen !== false) return;
    job.ackTimer = timers.setTimeout(() => { job.ackTimer = null; emit(job, { seen: true }); }, ackKeepMs);
    job.ackTimer?.unref?.();
  };
  const clearAck = (job) => { if (job?.ackTimer) { timers.clearTimeout(job.ackTimer); job.ackTimer = null; } };

  const emit = (job, patch) => {
    job.event = { ...job.event, ...patch };
    send('flash', job.event);
    if (job.entry && patch.phase && patch.phase !== 'queued' && patch.phase !== 'done') job.entry.step(patch.phase, { done: patch.done, total: patch.total });
  };

  function readFile(req) {
    return new Promise((resolve, reject) => {
      if (!/^application\/octet-stream\b/i.test(req.headers['content-type'] ?? '')) { req.resume(); return reject(new ManagedError(415, 'contentType', N_('Die Datei muss als application/octet-stream gesendet werden'))); }
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) { req.resume(); return reject(new ManagedError(413, 'tooLarge', N_('Die Datei ist zu groß (höchstens {mb} MiB)'), { mb: Math.round(maxBytes / 1048576) })); }
      const chunks = [];
      let size = 0;
      let over = false;
      req.on('data', (c) => {
        if (over) return;
        size += c.length;
        if (size > maxBytes) { over = true; chunks.length = 0; reject(new ManagedError(413, 'tooLarge', N_('Die Datei ist zu groß (höchstens {mb} MiB)'), { mb: Math.round(maxBytes / 1048576) })); return; }
        chunks.push(c);
      });
      req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
      req.on('error', reject);
    });
  }

  const nameOf = (q) => cleanName(q.get('name')) || cleanName(q.get('file'));

  async function getFile(req, q) {
    if (q.get('source') !== 'catalog') return { file: await readFile(req), variantInfo: null };
    req.resume();
    if (!catalogFile) throw new ManagedError(404, 'unknownAsset', N_('Der Katalog ist hier nicht verfügbar'));
    const info = await catalogFile({ url: q.get('url') ?? '', sha256: q.get('sha256'), file: q.get('file') ?? '', import: q.get('import') });
    if (info.buffer.length > maxBytes) throw new ManagedError(413, 'tooLarge', N_('Die Datei ist zu groß (höchstens {mb} MiB)'), { mb: Math.round(maxBytes / 1048576) });
    return { file: info.buffer, variantInfo: info };
  }

  const inspectFor = (q, file, deviceFirmware) => {
    const fi = inspect(file, nameOf(q), deviceFirmware);
    return q.get('source') === 'catalog' && fi.kind !== 'uf2' ? { ...fi, knx: null, check: null } : fi;
  };

  const confirmed = (confirm, what) => String(confirm ?? '').split(',').includes(what);

  function checkMismatch(knx, deviceFirmware, confirm) {
    if (confirmed(confirm, 'mismatch') || !deviceFirmware || !knx) return;
    const c = checkKnxForDevice(knx, { firmwareNumber: deviceFirmware });
    if (c.result === 'mismatch') throw new ManagedError(409, 'mismatch', N_('Die Firmware-Nummer der Datei ({expected}) passt nicht zum Gerät ({actual})'), { expected: formatFirmwareNumber(c.expected), actual: formatFirmwareNumber(c.actual) });
  }

  function reserve(target, mode, checkOnly = false, info = {}) {
    const old = jobs.get(target);
    if (old?.running) throw new ManagedError(409, 'busy', old.mode === 'esp-info' || mode === 'esp-info' ? N_('Am Anschluss läuft gerade ein Vorgang') : N_('Auf dieses Gerät wird gerade Firmware aufgespielt'));
    if (checkOnly) return null;
    clearAck(old);
    runs += 1;
    const job = { id: `${mode}:${target}`, run: runs, mode, target, ac: null, running: true, replaced: old ?? null, event: { id: `${mode}:${target}`, run: runs, mode, target, running: true, phase: 'queued', ...info } };
    jobs.set(target, job);
    return job;
  }
  const release = (job) => {
    if (jobs.get(job.target) !== job) return;
    const old = job.replaced;
    job.replaced = null;
    if (old) { jobs.set(job.target, old); armAck(old); } else jobs.delete(job.target);
  };

  const beginLog = (job) => {
    if (!flashLog || !job.meta) return;
    try { job.entry = flashLog.begin({ way: job.mode === 'ota' ? 'network' : 'usb', mode: job.mode, ...job.meta }); job.event = { ...job.event, logId: job.entry.id }; } catch { job.entry = null; }
  };
  const verifyOf = (job, v) => { job.entry?.note('verify', v); return v; };
  async function runVerify(job, verify) {
    const skipped = { state: 'skipped', version: null, firmware: null, ...job.loaderMark };
    if (!verify || verify === 'skip') return verifyOf(job, skipped);
    job.waitAc = new AbortController();
    emit(job, { phase: 'restart-wait', done: null, total: null });
    try {
      const signal = job.ac ? AbortSignal.any([job.waitAc.signal, job.ac.signal]) : job.waitAc.signal;
      return verifyOf(job, { ...await verify({ signal, job }), ...job.loaderMark });
    } catch { return verifyOf(job, skipped); } finally { job.waitAc = null; }
  }
  function endLog(job, r, v) {
    if (!job.entry) return;
    const warn = v && (v.state === 'other' || v.state === 'timeout');
    if (Array.isArray(r?.trace)) for (const t of r.trace) job.entry.note('trace', { line: typeof t === 'string' ? t : JSON.stringify(t) });
    if (r?.ok) job.entry.end({ result: warn ? 'warning' : 'ok', bytes: r.bytes ?? null, verify: v?.state ?? null, version: v?.version ?? null, firmware: v?.firmware ?? null });
    else {
      const loader = r.extra?.inLoader === true ? 'yes' : r.extra?.loaderHint || r.error === 'loaderTimeout' ? 'possible' : null;
      job.entry.end({ result: r.error === 'aborted' ? 'cancelled' : 'error', code: r.error, error: { message: r.message ?? r.error }, bytes: r.bytes ?? null, ...(loader && { loader }) });
    }
  }

  function start(job, work, { verify = null, loader = false } = {}) {
    job.loaderMark = loader ? { loader: true } : {};
    job.replaced = null;
    beginLog(job);
    emit(job, { phase: 'queued' });
    Promise.resolve().then(work).then(async (r) => {
      const noReboot = r.ok && r.rebooted === false;
      const v = noReboot && job.meta ? verifyOf(job, { state: 'timeout', version: null, firmware: null, ...job.loaderMark }) : r.ok && job.meta ? await runVerify(job, verify) : null;
      job.running = false;
      emit(job, { running: false, phase: 'done', ok: r.ok, error: r.ok ? null : r.error, message: r.message ?? null, hint: r.hint ?? null, bytes: r.bytes ?? null, ...(noReboot && { needsRestart: true }), ...(v && { verify: v }), ...r.extra });
      endLog(job, r, v);
    }, (e) => {
      job.running = false;
      emit(job, { running: false, phase: 'done', ok: false, error: e?.code ?? 'internal', message: e?.detail ?? e?.message ?? String(e), hint: null, bytes: null, ...(e?.trace ? { trace: e.trace, lastStep: e.lastStep ?? null } : {}), ...e?.extra });
      endLog(job, { ok: false, error: e?.code ?? 'internal', message: e?.detail ?? e?.message ?? String(e), trace: e?.trace, extra: e?.extra }, null);
    }).finally(() => {
      const port = job.port;
      armAck(job);
      paths.delete(port);
      job.port = null;
      if (job.meta && (job.mode === 'rp' || job.mode === 'esp')) { try { usbDone?.({ path: job.usbPath ?? port ?? null, read: job.usbRead === true }); } catch { } }
      onDone(job.event);
    });
  }

  const fileMeta = (q, file) => ({ file: nameOf(q) || null, size: file.length, sha256: sha256Of(file), source: q.get('source') === 'catalog' ? (q.get('import') ? 'import' : 'catalog') : 'local', release: cleanName(q.get('release')) || null, version: q.get('targetVersion') || null, firmware: q.get('targetFirmware') || null });
  const targetOf = (q, knx) => { const k = targetOfKnx(knx); return { version: q.get('targetVersion') || k.version || null, firmware: q.get('targetFirmware') || k.firmware || null }; };
  const usbRestartProbe = (job, matchOf) => {
    const t0 = now();
    let lastAsk = null;
    let firstAsk = null;
    let pending = false;
    return async () => {
      const match = matchOf();
      const due = now() - t0 >= restartSettleMs && (lastAsk === null || now() - lastAsk >= restartAskMs);
      const r = await usbProbe?.(match, { query: due });
      if (r?.present) { job.usbPath = r.port ?? job.usbPath; if (r.read) job.usbRead = true; }
      if (!r) return null;
      if (!r.present) return { present: false };
      if (now() - t0 < restartSettleMs) return null;
      if (r.asked) lastAsk = now();
      if (r.asked || r.busy) {
        if (r.version || r.firmware) return { present: true, version: r.version ?? null, firmware: r.firmware ?? null, fresh: true };
        firstAsk ??= now();
        if (now() - firstAsk >= restartSilentMs) return { present: true, version: null, firmware: null, fresh: true };
        pending = true;
        return { present: true, pending: true };
      }
      if (!due) return pending ? { present: true, pending: true } : null;
      return { present: true, version: null, firmware: null, fresh: true };
    };
  };

  const usbVerify = (ident, prev, target) => ({ signal, job }) => {
    return waitRestart({
      signal, prev, target, timeoutMs: restartTimeoutMs, pollMs: restartPollMs, now, timers,
      probe: usbRestartProbe(job, () => (d) => identityOf(d) === ident),
    });
  };

  const driveVerify = (before, target) => ({ signal, job }) => {
    const own = new AbortController();
    const any = AbortSignal.any([signal, own.signal]);
    let ident = null;
    const inner = usbRestartProbe(job, () => (d) => identityOf(d) === ident);
    return waitRestart({
      signal: any, prev: {}, target, timeoutMs: restartTimeoutMs, pollMs: restartPollMs, now, timers,
      probe: async () => {
        if (!ident) {
          const fresh = (serialList?.list() ?? []).filter((p) => p.chip === 'rp2040' && p.kind !== 'bootloader' && p.path && !before.has(p.id));
          if (fresh.length === 0) return null;
          if (fresh.length > 1) { own.abort(); return null; }
          ident = identityOf(fresh[0]);
        }
        return inner();
      },
    });
  };

  const otaVerify = (device, target, loader = null) => ({ signal, job }) => {
    const t0 = now();
    const same = device.serial ? (d) => d.serial === device.serial : (d) => d.id === device.id;
    const find = () => {
      if (!loader) return discovery.list().find(same);
      const seen = discovery.list().filter((d) => d.loader && d.lastSeen > t0 + restartSettleMs);
      return seen.find(same) ?? seen.find((d) => d.addresses?.includes(job.host));
    };
    let release = null;
    return waitRestart({
      signal, prev: loader ? {} : { version: device.version ?? null, firmware: device.firmware ?? null }, target: loader ? { version: loader.version } : target,
      timeoutMs: restartTimeoutMs, pollMs: restartPollMs, now, timers,
      probe: async () => {
        if (!release && now() >= t0 + restartSettleMs) release = discovery.query?.(device.id) ?? (() => {});
        const d = find();
        if (!d || !(d.lastSeen > t0 + restartSettleMs)) return null;
        if (loader) return { present: true, version: d.loaderVersion ?? null, firmware: null, fresh: true };
        if (d.loader) return null;
        return { present: true, version: d.version ?? null, firmware: d.firmware ?? null, fresh: true };
      },
    }).finally(() => release?.());
  };

  const knownMounts = () => [...new Map([...(drives?.status()?.seen ?? []).map((s) => [s.mount, s.result]), ...(drives?.list() ?? []).map((d) => [d.mount, d.kind])].filter(([m]) => m)).entries()].map(([mount, result]) => ({ mount, result }));

  const matchNew = (path, boot) => () => {
    const now = serialList.list();
    if (now.some((p) => p.path === path)) return false;
    const fresh = now.filter((p) => p.kind === 'bootloader' && !boot.has(p.id));
    return fresh.length === 1 && fresh[0].chip === 'rp2040';
  };

  const rebootSeen = (own) => {
    if (!serialList || serialList.status?.().ok === false) return null;
    const isRun = (p) => p.chip === 'rp2040' && p.kind !== 'bootloader';
    const before = new Set(serialList.list().filter(isRun).map((p) => p.id));
    return () => serialList.list().some((p) => isRun(p) && ((own && p.path === own) || !before.has(p.id)));
  };

  async function rpRoute(req, res, q) {
    const path = q.get('path');
    const drive = q.get('drive');
    if (Boolean(path) === Boolean(drive)) throw new ManagedError(400, 'badRequest', N_('Es wird genau ein Anschluss oder ein Laufwerk erwartet'));
    let firmware = null;
    let boot = null;
    if (path) {
      const port = serialList?.list().find((d) => d.path === path);
      if (!port) throw new ManagedError(404, 'unknownPort', N_('Dieser Anschluss ist nicht in der USB-Liste'));
      if (port.chip !== 'rp2040' || port.kind === 'bootloader') throw new ManagedError(409, 'notRp', N_('Dieser Anschluss gehört nicht zu einem RP2040/RP2350 mit laufender Firmware'));
      if (askBusy(path)) throw new ManagedError(409, 'busy', N_('Dieser Anschluss wird gerade abgefragt'));
      if (!q.get('ident')) throw new ManagedError(400, 'badRequest', N_('Die Kennung des Geräts fehlt'));
      if (q.get('ident') !== identityOf(port)) throw new ManagedError(409, 'deviceChanged', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
      if (!serialList || serialList.status?.().ok === false) throw new ManagedError(409, 'noUsbList', N_('Ohne die USB-Liste dieses Rechners lässt sich nicht prüfen, welches Laufwerk zum Gerät gehört – bitte das Gerät von Hand in den Bootloader versetzen und das Laufwerk wählen'));
      const bootEntries = serialList.list().filter((p) => p.kind === 'bootloader');
      const bootDrives = (drives?.list() ?? []).filter((x) => x.kind === 'bootloader');
      if (bootEntries.length > bootDrives.length) throw new ManagedError(409, 'ambiguous-drive', N_('Ein anderes Gerät steht schon im Bootloader, ohne dass sein Laufwerk bekannt ist – bitte erst dieses Gerät abziehen'));
      boot = new Set(bootEntries.map((p) => p.id));
    } else {
      const d = drives?.list().find((x) => x.mount === drive && x.kind === 'bootloader');
      if (!d) throw new ManagedError(404, 'unknownDrive', N_('Dieses Laufwerk ist kein Bootloader-Laufwerk in der Liste'));
      if (!q.get('ident')) throw new ManagedError(400, 'badRequest', N_('Die Kennung des Geräts fehlt'));
      if (q.get('ident') !== driveIdentityOf(d)) throw new ManagedError(409, 'deviceChanged', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
    }
    const target = path ? `port:${path}` : `drive:${drive}`;
    reserve(target, 'rp', true);
    if ([...jobs.values()].some((j) => j.mode === 'rp' && j.running && !RP_DONE_PHASES.has(j.event.phase))) throw new ManagedError(409, 'rpBusy', N_('Es wird bereits Firmware auf einen RP2040/RP2350 aufgespielt – bitte warten, bis der Vorgang beendet ist'));
    const job = reserve(target, 'rp', false, infoOf(req, q, path ? 'rp-usb' : 'rp-drive'));
    if (path) { job.port = path; paths.add(path); }
    try {
      const { file, variantInfo } = await getFile(req, q);
      if (path) {
        const now = serialList.list().find((d) => d.path === path);
        if (!now || now.kind === 'bootloader' || identityOf(now) !== q.get('ident')) throw new ManagedError(409, 'deviceChanged', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
        firmware = firmwareOfPort(path);
      } else {
        const now = drives?.list().find((x) => x.mount === drive && x.kind === 'bootloader');
        if (!now || driveIdentityOf(now) !== q.get('ident')) throw new ManagedError(409, 'deviceChanged', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
      }
      const rpFile = parseUf2(file);
      checkMismatch(rpFile.ok ? rpFile.knx : null, firmware, q.get('confirm'));
      checkVariant(variantInfo, path ? deviceIdOfPort(path) : null, q.get('confirm'));
      const seen = rebootSeen(path);
      const u = parseUf2(file);
      const runningRp = () => new Set((serialList?.list() ?? []).filter((p) => p.chip === 'rp2040' && p.kind !== 'bootloader').map((p) => p.id));

      job.meta = { ...fileMeta(q, file), device: q.get('deviceName') || null, sn: q.get('deviceSn') || null, target: path ? `port:${path}` : `drive:${drive}`, deviceId: path ? deviceIdOfPort(path) : null, deviceFirmware: firmware };
      start(job, async () => {
        if (path) await closeConsole(path);
        if (path) await Promise.resolve(drives?.scan?.()).catch(() => {});
        const r = await flashRp({ uf2: file, ...(path ? { port: path, knownMounts: knownMounts(), matchDrive: matchNew(path, boot) } : { driveRoot: drive }), confirmReboot: seen, fileName: nameOf(q) || 'firmware.uf2', onProgress: (p) => emit(job, { phase: p.phase, done: p.done ?? null, total: p.total ?? null }) });
        return { ok: r.ok, error: r.error, message: r.detail ?? null, bytes: r.bytes, ...(r.ok ? {} : { trace: r.steps }) };
      }, { verify: path ? usbVerify(q.get('ident'), { version: versionOfPort(path), firmware }, targetOf(q, u.ok ? u.knx : null)) : driveVerify(runningRp(), targetOf(q, u.ok ? u.knx : null)) });
    } catch (e) { release(job); if (path) paths.delete(path); throw e; }
    return json(res, 202, { id: job.id, run: job.run });
  }

  function checkShownHost(q, host) {
    if (q.get('host') && q.get('host') !== host) throw new ManagedError(409, 'deviceChanged', N_('Das Gerät hat inzwischen eine andere Adresse'));
  }

  const needsLoader = (device) => Boolean(device.otaLoader) && !device.otaPort && !device.loader;
  const seenOfManaged = (entry, list) => {
    const serial = normalizeKnxSerial(entry.serial);
    return (serial ? list.find((d) => normalizeKnxSerial(d.serial) === serial) : undefined) ?? (entry.ip ? list.find((d) => d.addresses?.includes(entry.ip)) : undefined);
  };
  function loaderWayOf({ id = null, managed: managedId = null } = {}) {
    const entry = managedId ? managed?.get(managedId) : null;
    const list = discovery.list();
    const device = id ? list.find((d) => d.id === id) : entry ? seenOfManaged(entry, list) : undefined;
    return device && needsLoader(device) ? { webConsole: webConsoleState(device.id) } : null;
  }

  function mdnsTarget(device, q) {
    const host = device.addresses?.[0];
    checkShownHost(q, host);
    const otaLoader = needsLoader(device);
    if (!device.otaPort && !otaLoader) throw new ManagedError(409, 'noOta', N_('Das Gerät meldet keinen OTA-Port'));
    if (!host) throw new ManagedError(409, 'noAddress', N_('Das Gerät meldet keine IPv4-Adresse'));
    const hostAddress = discovery.status().interfaces?.find((i) => i.name === device.interface)?.address;
    if (!hostAddress) throw new ManagedError(409, 'noInterface', N_('Die Netzwerkkarte, auf der das Gerät erkannt wurde, ist nicht mehr beigetreten'));
    return {
      key: device.id, host, port: device.otaPort, otaLoader, hostAddress, serial: device.serial, firmware: device.firmware ?? null, version: device.version ?? null, loader: device.loader ?? null, loaderVersion: device.loaderVersion ?? null,
      name: device.hostname || device.instance || null, seen: device,
    };
  }

  async function managedTarget(entry, q) {
    const serial = normalizeKnxSerial(entry.serial);
    const list = discovery.list();
    let device = serial ? list.find((d) => normalizeKnxSerial(d.serial) === serial) : undefined;
    if (!device) {
      if (!entry.ip) throw new ManagedError(409, 'noAddress', N_('Für dieses Gerät ist keine IP-Adresse eingetragen'));
      const there = list.filter((d) => d.addresses?.includes(entry.ip));
      if (serial && there.some((d) => normalizeKnxSerial(d.serial))) throw new ManagedError(409, 'deviceChanged', N_('Unter {ip} meldet sich inzwischen ein anderes Gerät'), { ip: entry.ip });
      [device] = there;
    }
    const stored = { storedChip: storedChipOf(entry), serial: entry.serial ?? device?.serial ?? null };
    if (device) return { ...mdnsTarget(device, q), ...stored };
    checkShownHost(q, entry.ip);
    if (!confirmed(q.get('confirm'), 'address')) throw new ManagedError(409, 'addressUnchecked', N_('Das Gerät wird im Netzwerk nicht erkannt. Ob unter {ip} das richtige Gerät antwortet, lässt sich nicht prüfen.'), { ip: entry.ip });
    let hostAddress;
    try { hostAddress = await localAddressFor(entry.ip, OTA_DEFAULT_PORT); } catch { hostAddress = null; }
    if (!hostAddress) throw new ManagedError(409, 'noRoute', N_('Zu {ip} führt von diesem Rechner kein Netzwerkweg'), { ip: entry.ip });
    return { ...stored, key: `managed:${entry.id}`, host: entry.ip, port: null, hostAddress, firmware: entry.firmware ?? null, version: entry.version ?? null, name: entry.name || entry.hostname || entry.reported || null, seen: null };
  }

  function otaTargetOf(q) {
    const id = q.get('id');
    const managedId = q.get('managed');
    if (Boolean(id) === Boolean(managedId)) throw new ManagedError(400, 'badRequest', N_('Es wird genau ein erkanntes oder ein gepflegtes Gerät erwartet'));
    if (id) {
      const device = discovery.list().find((d) => d.id === id);
      if (!device) throw new ManagedError(404, 'unknownDevice', N_('Dieses Gerät wird im Netzwerk gerade nicht erkannt'));
      return mdnsTarget(device, q);
    }
    const entry = managed?.get(managedId);
    if (!entry) throw new ManagedError(404, 'unknownDevice', N_('Dieses gepflegte Gerät gibt es nicht'));
    return managedTarget(entry, q);
  }

  async function enterLoader(job, dest) {
    emit(job, { phase: 'loader-switch', done: null, total: null });
    await releaseConsole(dest.seen.id);
    const found = await switchToLoader({
      discovery, device: dest.seen, host: dest.host, openLink, netOptions, signal: job.ac.signal,
      timeoutMs: loaderTimeoutMs, pollMs: loaderPollMs, now, timers,
    });
    const hostAddress = discovery.status().interfaces?.find((i) => i.name === found.device.interface)?.address ?? dest.hostAddress;
    job.host = found.host;
    job.entry?.note('loader', { host: found.host, port: found.device.otaPort, sn: found.device.serial, loaderVersion: found.device.loaderVersion });
    return { host: found.host, port: found.device.otaPort, hostAddress };
  }

  async function otaRoute(req, res, q) {
    const given = q.get('deviceChip');
    if (given && !OTA_CHIPS.has(given)) throw new ManagedError(400, 'badRequest', N_('Ungültiger Chip'));
    const dest = await otaTargetOf(q);
    const { host, hostAddress } = dest;
    if (dest.otaLoader && webConsoleState(dest.seen.id) === 'no') throw new ManagedError(409, 'noWebConsole', N_('Die Webkonsole des Geräts steht nicht zur Verfügung'));
    const known = chipOfSerial(dest.serial) ?? dest.storedChip ?? null;
    const target = known === 'rp' ? (RP_CHIPS.has(given) ? given : 'rp') : known ?? given ?? null;
    let password = '';
    try { password = decodeURIComponent(String(req.headers['x-flash-password'] ?? '')); } catch { password = String(req.headers['x-flash-password'] ?? ''); }
    if ([...jobs.values()].some((j) => j.mode === 'ota' && j.running && j.host === host)) throw new ManagedError(409, 'busy', N_('Auf dieses Gerät wird gerade Firmware aufgespielt'));
    if (loaderBusy({ id: dest.seen?.id, host, serial: dest.serial })) throw new ManagedError(409, 'switching', N_('Für dieses Gerät läuft bereits ein Wechsel zwischen Firmware und Loader'));
    const job = reserve(dest.key, 'ota', false, infoOf(req, q, 'ota'));
    job.host = host;
    try {
      const { file, variantInfo } = await getFile(req, q);
      const name = nameOf(q);
      const fi = inspectFor(q, file);
      if (fi.kind === 'esp-complete' && !fi.otaApp) throw new ManagedError(409, 'completeForOta', N_('Dieses Factory-Image lässt sich nicht per Netzwerk aufspielen (keine Partition ota_0 ohne factory-Partition) – es geht nur über USB'));
      const fileChip = fi.kind === 'esp-app' || fi.kind === 'esp-complete' ? 'esp' : fi.kind === 'uf2' ? fi.chip : fi.kind === 'bin' || fi.kind === 'gzip' ? 'rp' : null;
      if (!chipsFit(fileChip, target)) throw new ManagedError(409, 'chipMismatch', N_('Die Datei ({file}) passt nicht zum Chip des Geräts ({device})'), { file: fileChip.toUpperCase(), device: target.toUpperCase() });
      if (!target && !fileChip) throw new ManagedError(409, 'unknownFile', N_('Diese Datei ist keine Firmware, die Devices kennt (erwartet: .uf2, .bin oder .bin.gz).'));
      checkMismatch(fi.knx, dest.firmware, q.get('confirm'));
      const answered = variantInfo ? deviceIdOfSerial(dest.serial) ?? (dest.seen && !dest.loader ? await askHardware(dest.seen.id) : null) : null;
      checkVariant(variantInfo, answered ?? dest.seen?.hardware ?? null, q.get('confirm'));
      const chip = target && target !== 'rp' ? target : fileChip;
      const rpChip = chip === 'esp' ? '' : RP_CHIPS.has(chip) ? chip : fi.chip ?? 'rp2040';
      const port = dest.port ?? (rpChip ? OTA_DEFAULT_PORT_RP : OTA_DEFAULT_PORT);
      job.meta = { ...fileMeta(q, file), device: q.get('deviceName') || dest.name, sn: q.get('deviceSn') || dest.serial || null, target: dest.otaLoader ? host : `${host}:${port}`, ...(dest.otaLoader ? { via: 'loader' } : {}), deviceFirmware: dest.firmware, ...(dest.loader ? { loaderVersion: dest.loaderVersion, ...(dest.version ? { deviceVersion: dest.version } : {}) } : { deviceVersion: dest.version }), chip: target ?? fileChip };
      job.ac = new AbortController();
      start(job, async () => {
        let firmware = fi.kind === 'esp-complete' ? otaAppSlice(file, fi.otaApp) : file;
        let sendName = name;
        if (rpChip && fi.kind === 'uf2') { const b = uf2ToBin(file); if (b.ok) { firmware = await gzipBinAsync(b.bin); sendName = 'firmware.bin.gz'; } }
        else if (rpChip && fi.kind === 'bin') { firmware = await gzipBinAsync(file); sendName = 'firmware.bin.gz'; }
        let to = { host, port, hostAddress };
        if (dest.otaLoader) {
          try { to = await enterLoader(job, dest); } catch (e) {
            const text = LOADER_ERRORS[e?.code];
            return { ok: false, error: e?.code ?? 'internal', message: e?.detail ?? e?.message ?? String(e), bytes: null, extra: { inLoader: false, ...(text ? { text } : e?.sent ? { loaderHint: LOADER_AP } : {}) } };
          }
        }
        const failed = dest.otaLoader ? { inLoader: true, loaderHint: IN_LOADER } : {};
        let r;
        try {
          r = await uploadOta({
            ...to, firmware, name: sendName, chip: rpChip, password, signal: job.ac.signal,
            onProgress: (p) => emit(job, { phase: p.phase, done: p.sent ?? null, total: p.total ?? null }),
          });
        } catch (e) { if (dest.otaLoader && e) e.extra = failed; throw e; }
        if (r.status === 'ok') discovery.query?.();
        return { ok: r.status === 'ok', error: r.status === 'ok' ? null : r.status, message: r.message, hint: r.hint, bytes: r.sent ?? null, ...(dest.otaLoader ? { extra: r.status === 'ok' ? { inLoader: false } : failed } : {}) };
      }, { verify: dest.seen ? otaVerify(dest.seen, targetOf(q, fi.knx), fi.loader) : null, loader: Boolean(fi.loader) });
    } catch (e) { release(job); throw e; }
    return json(res, 202, { id: job.id, run: job.run });
  }

  function espPortOf(path, ident) {
    const port = serialList?.list().find((d) => d.path === path);
    if (!port) throw new ManagedError(404, 'unknownPort', N_('Dieser Anschluss ist nicht in der USB-Liste'));
    if (port.chip !== 'esp32') throw new ManagedError(409, 'notEsp', N_('Dieser Anschluss gehört nicht zu einem ESP32'));
    if (!espLocalAvailable()) throw new ManagedError(409, 'unsupportedPlatform', N_('Das Aufspielen direkt vom Server wird auf diesem Betriebssystem nicht unterstützt'));
    if (!ident) throw new ManagedError(400, 'badRequest', N_('Die Kennung des Geräts fehlt'));
    if (ident !== identityOf(port)) throw new ManagedError(409, 'deviceChanged', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
    return port;
  }

  function takeInfo(raw, path = null, { strict = false } = {}) {
    const info = sanitizeChipInfo(raw);
    if (!info) { if (strict) throw new ManagedError(400, 'badRequest', N_('Ungültige Gerätedaten')); return null; }
    try { return onChipInfo({ path, info }); } catch { return null; }
  }

  async function espInfoRoute(req, res, q) {
    const body = await readJson(req);
    const path = String(body?.path ?? '');
    const port = espPortOf(path, typeof body?.ident === 'string' ? body.ident : '');
    if (hasConsole(path)) throw new ManagedError(409, 'consoleOpen', N_('Konsole ist geöffnet – erst schließen'));
    if (askBusy(path)) throw new ManagedError(409, 'busy', N_('Dieser Anschluss wird gerade abgefragt'));
    const job = reserve(`port:${path}`, 'esp-info', false, infoOf(req, q, 'esp-usb', { seen: true }));
    job.port = path;
    paths.add(path);
    try {
      job.ac = new AbortController();
      start(job, async () => {
        const r = await readEspInfoLocal({
          path, usbInfo: { usbVendorId: port.vendorId, usbProductId: port.productId }, signal: job.ac.signal,
          onProgress: (p) => emit(job, { phase: p.phase, done: p.done ?? null, total: p.total ?? null }),
        });
        takeInfo(r?.info, path);
        return { ok: true, error: null, message: null, bytes: null };
      });
    } catch (e) { release(job); paths.delete(path); throw e; }
    return json(res, 202, { id: job.id, run: job.run });
  }

  async function espRoute(req, res, q) {
    const path = q.get('path') ?? '';
    const port = espPortOf(path, q.get('ident'));
    if (askBusy(path)) throw new ManagedError(409, 'busy', N_('Dieser Anschluss wird gerade abgefragt'));
    const target = `port:${path}`;
    const job = reserve(target, 'esp', false, infoOf(req, q, 'esp-usb'));
    job.port = path;
    paths.add(path);
    try {
      const { file, variantInfo } = await getFile(req, q);
      const now = serialList.list().find((d) => d.path === path);
      if (!now || identityOf(now) !== q.get('ident')) throw new ManagedError(409, 'deviceChanged', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
      checkVariant(variantInfo, deviceIdOfPort(path), q.get('confirm'));
      const fi = inspectFor(q, file);
      const kind = fi.kind === 'esp-app' ? 'app' : fi.kind === 'esp-complete' ? 'factory' : null;
      if (!kind) throw new ManagedError(409, 'wrongImage', N_('Das ist kein ESP32-Image (erwartet: firmware.bin oder *.factory.bin)'));
      checkMismatch(fi.knx, firmwareOfPort(path), q.get('confirm'));
      job.ac = new AbortController();
      job.meta = { ...fileMeta(q, file), device: q.get('deviceName') || null, sn: q.get('deviceSn') || null, target: `port:${path}`, deviceId: deviceIdOfPort(path), kind };
      start(job, async () => {
        await closeConsole(path);
        const r = await flashEspLocal({
          path, image: new Uint8Array(file.buffer, file.byteOffset, file.length), kind, usbInfo: { usbVendorId: port.vendorId, usbProductId: port.productId }, signal: job.ac.signal,
          onProgress: (p) => emit(job, { phase: p.phase, done: p.done ?? null, total: p.total ?? null }),
        });
        takeInfo(r?.info, path);
        return { ok: true, error: null, message: r?.md5 ?? null, bytes: r?.bytes ?? null, trace: r?.trace ?? null, rebooted: r?.rebooted };
      }, { verify: usbVerify(q.get('ident'), { version: versionOfPort(path), firmware: firmwareOfPort(path) }, targetOf(q, fi.knx)), loader: Boolean(fi.loader) });
    } catch (e) { release(job); paths.delete(path); throw e; }
    return json(res, 202, { id: job.id, run: job.run });
  }

  function route(req, res, url, fail) {
    const m = /^\/api\/flash\/(inspect|rp|ota|esp-usb|esp-info|esp-info-report|cancel|ack)$/.exec(url.pathname);
    if (!m) return false;
    const run = async () => {
      if (network && !access?.required) throw new ManagedError(403, 'noPassword', N_('Ohne Passwort im Netzbetrieb nicht erlaubt: Firmware aufspielen. Bitte OPENKNX_PASSWORD setzen.'));
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const q = url.searchParams;
      if (m[1] === 'cancel') {
        const body = await readJson(req);
        const job = [...jobs.values()].find((j) => j.id === body?.id && j.running && (body?.run === undefined || j.run === body.run));
        if (!job) throw new ManagedError(404, 'unknownJob', N_('Es läuft kein solcher Vorgang'));
        if (job.waitAc) { job.waitAc.abort(); return json(res, 200, { ok: true }); }
        if (!job.ac) throw new ManagedError(409, 'notCancelable', N_('Dieser Vorgang lässt sich nicht abbrechen'));
        job.ac.abort();
        return json(res, 200, { ok: true });
      }
      if (m[1] === 'ack') {
        const body = await readJson(req);
        const job = [...jobs.values()].find((j) => j.id === body?.id && j.run === body?.run);
        if (!job) throw new ManagedError(404, 'unknownJob', N_('Es läuft kein solcher Vorgang'));
        if (job.running) throw new ManagedError(409, 'running', N_('Der Vorgang läuft noch'));
        if (job.event.owner !== null && windowOf(req) !== job.event.owner) throw new ManagedError(403, 'notOwner', N_('Das Ergebnis gehört dem Fenster, das den Vorgang gestartet hat'));
        if (job.event.seen !== true) { clearAck(job); emit(job, { seen: true }); }
        res.writeHead(204);
        return res.end();
      }
      if (m[1] === 'inspect') {
        const { file } = await getFile(req, q);
        return json(res, 200, inspectFor(q, file, q.get('firmware')));
      }
      if (m[1] === 'esp-usb') return espRoute(req, res, q);
      if (m[1] === 'esp-info') return espInfoRoute(req, res, q);
      if (m[1] === 'esp-info-report') {
        const body = await readJson(req);
        const path = typeof body?.path === 'string' && serialList?.list().some((d) => d.path === body.path) ? body.path : null;
        takeInfo(body?.info, path, { strict: true });
        return json(res, 200, { ok: true });
      }
      return m[1] === 'rp' ? rpRoute(req, res, q) : otaRoute(req, res, q);
    };
    run().catch((e) => { req.resume(); fail(res, e); });
    return true;
  }

  return {
    updating: (device) => { const sn = normalizeKnxSerial(device?.serial); return [...jobs.values()].some((j) => j.running && (device?.addresses?.includes(j.host) || j.target === device?.id || Boolean(sn && normalizeKnxSerial(j.event.sn) === sn))); },
    espLocalAvailable, route, loaderWayOf, busyPath: (path) => paths.has(path), snapshot: () => [...jobs.values()].map((j) => j.event),
    close: () => { for (const j of jobs.values()) { j.ac?.abort(); clearAck(j); } },
  };
}
