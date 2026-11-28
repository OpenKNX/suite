import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { flashRp as defaultFlashRp } from '../flash/rp-flash.mjs';
import { uploadOta as defaultUploadOta, OTA_DEFAULT_PORT } from '../flash/esp-ota.mjs';
import { uf2ToBin, gzipBinAsync } from '../flash/uf2-bin.mjs';
import { flashEspLocal as defaultFlashEspLocal, readEspInfoLocal as defaultReadEspInfoLocal, canFlashLocally } from '../flash/esp-flash-node.mjs';
import { inspectFirmware } from '../flash/inspect.mjs';
import { parseUf2, checkUf2ForDevice, formatFirmwareNumber } from '../flash/uf2.mjs';
import { sanitizeChipInfo } from '../core/chip-info.mjs';
import { variantMatches, normalizeVariant } from '../catalog/model/variant.mjs';

export const MAX_FIRMWARE = 16 * 1024 * 1024;
const RP_CHIPS = new Set(['rp2040', 'rp2350']);
const OTA_CHIPS = new Set(['esp', ...RP_CHIPS]);
const RP_DONE_PHASES = new Set(['eject', 'done']);
const driveIdentityOf = (d) => `${d.id}|${d.since ?? ''}|${d.bootloader?.boardId ?? ''}`;
const identityOf = (d) => `${d.vendorId}:${d.productId}:${d.usbSerial ?? ''}`;

const chipsFit = (file, target) => file === null || (file === 'esp' ? target === 'esp' : target !== 'esp' && (file === 'rp' || target === 'rp' || file === target));

export function crossSite(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return true;
  const origin = req.headers.origin;
  if (origin === undefined) return false;
  if (origin === 'null') return true;
  try { return new URL(origin).host.toLowerCase() !== String(req.headers.host ?? '').toLowerCase(); } catch { return true; }
}

const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').split(/[\\/]/).pop().slice(0, 120);

export function createFlash({ closeConsole = async () => {}, catalogFile = null, deviceIdOfPort = () => null, deviceIdOfSerial = () => null, discovery, drives = null, serialList = null, send = () => {}, network = false, access = null, helpers, firmwareOfPort = () => null, chipOfSerial = () => null, onDone = () => {}, onChipInfo = () => null, hasConsole = () => false, askBusy = () => false, deps = {} } = {}) {
  const {
    flashRp = defaultFlashRp, uploadOta = defaultUploadOta, inspect = inspectFirmware, maxBytes = MAX_FIRMWARE,
    flashEspLocal = defaultFlashEspLocal, readEspInfoLocal = defaultReadEspInfoLocal, espLocalAvailable: espLocalPlatform = () => canFlashLocally(),
  } = deps;
  const espLocalAvailable = () => espLocalPlatform();
  const { json, readJson } = helpers;
  const jobs = new Map();
  let runs = 0;
  const paths = new Set();

  const emit = (job, patch) => {
    job.event = { ...job.event, ...patch };
    send('flash', job.event);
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

  const confirmed = (confirm, what) => String(confirm ?? '').split(',').includes(what);

  function checkVariant(info, deviceId, confirm) {
    if (!info || info.variants.length < 2 || normalizeVariant(deviceId).length < 3 || confirmed(confirm, 'variant')) return;
    if (variantMatches(info.chosen, deviceId, info.variants)) return;
    throw new ManagedError(409, 'variantMismatch', N_('Die Datei gehört zur Variante „{variant}“, das Gerät meldet „{device}“'), { variant: info.variant, device: deviceId });
  }

  function checkMismatch(file, deviceFirmware, confirm) {
    if (confirmed(confirm, 'mismatch') || !deviceFirmware) return;
    const info = parseUf2(file);
    if (!info.ok) return;
    const c = checkUf2ForDevice(info, { firmwareNumber: deviceFirmware });
    if (c.result === 'mismatch') throw new ManagedError(409, 'mismatch', N_('Die Firmware-Nummer der Datei ({expected}) passt nicht zum Gerät ({actual})'), { expected: formatFirmwareNumber(c.expected), actual: formatFirmwareNumber(c.actual) });
  }

  function reserve(target, mode, checkOnly = false) {
    const old = jobs.get(target);
    if (old?.running) throw new ManagedError(409, 'busy', old.mode === 'esp-info' || mode === 'esp-info' ? N_('Am Anschluss läuft gerade ein Vorgang') : N_('Auf dieses Gerät wird gerade Firmware aufgespielt'));
    if (checkOnly) return null;
    runs += 1;
    const job = { id: `${mode}:${target}`, run: runs, mode, target, ac: null, running: true, event: { id: `${mode}:${target}`, run: runs, mode, target, running: true, phase: 'queued' } };
    jobs.set(target, job);
    return job;
  }
  const release = (job) => { if (jobs.get(job.target) === job) jobs.delete(job.target); };

  function start(job, work) {
    emit(job, { phase: 'queued' });
    Promise.resolve().then(work).then((r) => {
      job.running = false;
      emit(job, { running: false, phase: 'done', ok: r.ok, error: r.ok ? null : r.error, message: r.message ?? null, hint: r.hint ?? null, bytes: r.bytes ?? null });
    }, (e) => {
      job.running = false;
      emit(job, { running: false, phase: 'done', ok: false, error: e?.code ?? 'internal', message: e?.detail ?? e?.message ?? String(e), hint: null, bytes: null, ...(e?.trace ? { trace: e.trace, lastStep: e.lastStep ?? null } : {}) });
    }).finally(() => { paths.delete(job.port); job.port = null; onDone(job.event); });
  }

  const knownMounts = () => [...new Set([...(drives?.list() ?? []).map((d) => d.mount), ...(drives?.status()?.seen ?? []).map((s) => s.mount)].filter(Boolean))];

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
    const job = reserve(target, 'rp');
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
      checkMismatch(file, firmware, q.get('confirm'));
      checkVariant(variantInfo, path ? deviceIdOfPort(path) : null, q.get('confirm'));
      const seen = rebootSeen(path);
      start(job, async () => {
        if (path) await closeConsole(path);
        const r = await flashRp({ uf2: file, ...(path ? { port: path, knownMounts: knownMounts(), matchDrive: matchNew(path, boot) } : { driveRoot: drive }), confirmReboot: seen, fileName: nameOf(q) || 'firmware.uf2', onProgress: (p) => emit(job, { phase: p.phase, done: p.done ?? null, total: p.total ?? null }) });
        return { ok: r.ok, error: r.error, message: r.detail ?? null, bytes: r.bytes };
      });
    } catch (e) { release(job); if (path) paths.delete(path); throw e; }
    return json(res, 202, { id: job.id, run: job.run });
  }

  async function otaRoute(req, res, q) {
    const id = q.get('id') ?? '';
    const device = discovery.list().find((d) => d.id === id);
    if (!device) throw new ManagedError(404, 'unknownDevice', N_('Dieses Gerät wird im Netzwerk gerade nicht erkannt'));
    const given = q.get('deviceChip');
    if (given && !OTA_CHIPS.has(given)) throw new ManagedError(400, 'badRequest', N_('Ungültiger Chip'));
    const known = chipOfSerial(device.serial);
    const target = known === 'rp' ? (given === 'rp2040' || given === 'rp2350' ? given : 'rp') : known ?? given ?? null;
    if (!target) throw new ManagedError(409, 'chipUnknown', N_('Der Chip des Geräts ist unbekannt – bitte ESP32, RP2040 oder RP2350 angeben'));
    if (q.get('host') && q.get('host') !== device.addresses?.[0]) throw new ManagedError(409, 'deviceChanged', N_('Das Gerät hat inzwischen eine andere Adresse'));
    if (!device.otaPort) throw new ManagedError(409, 'noOta', N_('Das Gerät meldet keinen OTA-Port'));
    const host = device.addresses?.[0];
    if (!host) throw new ManagedError(409, 'noAddress', N_('Das Gerät meldet keine IPv4-Adresse'));
    const hostAddress = discovery.status().interfaces?.find((i) => i.name === device.interface)?.address;
    if (!hostAddress) throw new ManagedError(409, 'noInterface', N_('Die Netzwerkkarte, auf der das Gerät erkannt wurde, ist nicht mehr beigetreten'));
    let password = '';
    try { password = decodeURIComponent(String(req.headers['x-flash-password'] ?? '')); } catch { password = String(req.headers['x-flash-password'] ?? ''); }
    const job = reserve(id, 'ota');
    try {
      const { file, variantInfo } = await getFile(req, q);
      const name = nameOf(q);
      const fi = inspect(file, name);
      const fileChip = fi.kind === 'esp-app' ? 'esp' : fi.kind === 'uf2' ? fi.chip : fi.kind === 'bin' || fi.kind === 'gzip' ? 'rp' : null;
      if (!chipsFit(fileChip, target)) throw new ManagedError(409, 'chipMismatch', N_('Die Datei ({file}) passt nicht zum Chip des Geräts ({device})'), { file: fileChip.toUpperCase(), device: target.toUpperCase() });
      if (target === 'rp' && fi.kind === 'uf2') throw new ManagedError(409, 'chipUnknown', N_('Der Chip des Geräts ist unbekannt – bitte ESP32, RP2040 oder RP2350 angeben'));
      if (fi.kind === 'uf2') checkMismatch(file, device.firmware, q.get('confirm'));
      checkVariant(variantInfo, deviceIdOfSerial(device.serial), q.get('confirm'));
      const rpChip = target === 'esp' ? '' : RP_CHIPS.has(target) ? target : fi.chip ?? 'rp2040';
      job.ac = new AbortController();
      start(job, async () => {
        let firmware = file;
        let sendName = name;
        if (rpChip && fi.kind === 'uf2') { const b = uf2ToBin(file); if (b.ok) { firmware = await gzipBinAsync(b.bin); sendName = 'firmware.bin.gz'; } }
        else if (rpChip && fi.kind === 'bin') { firmware = await gzipBinAsync(file); sendName = 'firmware.bin.gz'; }
        const r = await uploadOta({
          host, port: device.otaPort ?? OTA_DEFAULT_PORT, firmware, name: sendName, chip: rpChip, password, hostAddress, signal: job.ac.signal,
          onProgress: (p) => emit(job, { phase: p.phase, done: p.sent ?? null, total: p.total ?? null }),
        });
        if (r.status === 'ok') { try { discovery.query?.(); } catch { } }
        return { ok: r.status === 'ok', error: r.status === 'ok' ? null : r.status, message: r.message, hint: r.hint, bytes: r.sent ?? null };
      });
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

  async function espInfoRoute(req, res) {
    const body = await readJson(req);
    const path = String(body?.path ?? '');
    const port = espPortOf(path, typeof body?.ident === 'string' ? body.ident : '');
    if (hasConsole(path)) throw new ManagedError(409, 'consoleOpen', N_('Konsole ist geöffnet – erst schließen'));
    if (askBusy(path)) throw new ManagedError(409, 'busy', N_('Dieser Anschluss wird gerade abgefragt'));
    const job = reserve(`port:${path}`, 'esp-info');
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
    const job = reserve(target, 'esp');
    job.port = path;
    paths.add(path);
    try {
      const { file, variantInfo } = await getFile(req, q);
      const now = serialList.list().find((d) => d.path === path);
      if (!now || identityOf(now) !== q.get('ident')) throw new ManagedError(409, 'deviceChanged', N_('Am Anschluss hängt inzwischen ein anderes Gerät'));
      checkVariant(variantInfo, deviceIdOfPort(path), q.get('confirm'));
      const fi = inspect(file, nameOf(q));
      const kind = fi.kind === 'esp-app' ? 'app' : fi.kind === 'esp-complete' ? 'factory' : null;
      if (!kind) throw new ManagedError(409, 'wrongImage', N_('Das ist kein ESP32-Image (erwartet: firmware.bin oder *.factory.bin)'));
      job.ac = new AbortController();
      start(job, async () => {
        await closeConsole(path);
        const r = await flashEspLocal({
          path, image: new Uint8Array(file.buffer, file.byteOffset, file.length), kind, usbInfo: { usbVendorId: port.vendorId, usbProductId: port.productId }, signal: job.ac.signal,
          onProgress: (p) => emit(job, { phase: p.phase, done: p.done ?? null, total: p.total ?? null }),
        });
        takeInfo(r?.info, path);
        return { ok: true, error: null, message: r?.md5 ?? null, bytes: r?.bytes ?? null };
      });
    } catch (e) { release(job); paths.delete(path); throw e; }
    return json(res, 202, { id: job.id, run: job.run });
  }

  function route(req, res, url, fail) {
    const m = /^\/api\/flash\/(inspect|rp|ota|esp-usb|esp-info|esp-info-report|cancel)$/.exec(url.pathname);
    if (!m) return false;
    const run = async () => {
      if (network && !access?.required) throw new ManagedError(403, 'noPassword', N_('Ohne Passwort im Netzbetrieb nicht erlaubt: Firmware aufspielen. Bitte OPENKNX_PASSWORD setzen.'));
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const q = url.searchParams;
      if (m[1] === 'cancel') {
        const body = await readJson(req);
        const job = [...jobs.values()].find((j) => j.id === body?.id && j.running);
        if (!job) throw new ManagedError(404, 'unknownJob', N_('Es läuft kein solcher Vorgang'));
        if (!job.ac) throw new ManagedError(409, 'notCancelable', N_('Dieser Vorgang lässt sich nicht abbrechen'));
        job.ac.abort();
        return json(res, 200, { ok: true });
      }
      if (m[1] === 'inspect') {
        const { file } = await getFile(req, q);
        return json(res, 200, inspect(file, nameOf(q), q.get('firmware')));
      }
      if (m[1] === 'esp-usb') return espRoute(req, res, q);
      if (m[1] === 'esp-info') return espInfoRoute(req, res);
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
    espLocalAvailable, route, busyPath: (path) => paths.has(path), snapshot: () => [...jobs.values()].map((j) => j.event),
    close: () => { for (const j of jobs.values()) j.ac?.abort(); },
  };
}
