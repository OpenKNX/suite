import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { isDeviceAddress } from '../serial/console-net-link.mjs';
import { normalizeKnxSerial } from '../core/identity.mjs';
import { loaderLacksFirmware } from '../core/loader-firmware.mjs';
import { crossSite } from './flash.mjs';
import { switchToLoader, LOADER_TIMEOUT_MS } from './loader-switch.mjs';

const MAX_REPLY = 4096;
const SWITCHING = N_('Für dieses Gerät läuft bereits ein Wechsel zwischen Firmware und Loader');

async function replyOf(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_REPLY) return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

export function createLoaderRoutes({
  discovery, json, readJson, network = false, access = null, netOptions = {}, webConsoleState = () => null, consoleOpen = () => false, updateRunning = () => false, releaseInfo = () => {},
  openLink = null, fetchImpl = globalThis.fetch, timeoutMs = LOADER_TIMEOUT_MS, pollMs = 500, replyTimeoutMs = 5000, now = () => Date.now(), timers = { setTimeout, clearTimeout },
}) {
  const running = new Map();
  const addressOk = netOptions.addressOk ?? isDeviceAddress;

  const same = (a, b) => Boolean(a && b && a === b);
  const find = ({ id, host, serial, address } = {}) => [...running.values()].find((r) => same(r.id, id) || same(r.host, host) || same(r.serial, normalizeKnxSerial(serial)) || same(r.address, address)) ?? null;

  async function stop(device, host, signal) {
    const since = now();
    let res;
    let reply;
    try {
      res = await fetchImpl(`http://${host}/api/boot-app`, { method: 'POST', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(replyTimeoutMs)]) });
      reply = await replyOf(res);
    } catch { throw new ManagedError(502, 'loaderUnreachable', N_('Der Loader des Geräts ist nicht erreichbar')); }
    if ((res.status === 200 || res.status === 400) && reply?.ok === false) {
      const reason = typeof reply.message === 'string' ? reply.message.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 200) : '';
      if (reason) throw new ManagedError(409, 'loaderRejected', N_('Der Loader hat den Start der Firmware abgelehnt: {reason}'), { reason });
      throw new ManagedError(409, 'loaderRejected', N_('Der Loader hat den Start der Firmware abgelehnt'));
    }
    if (res.status !== 200 || reply?.ok !== true) throw new ManagedError(502, 'loaderReply', N_('Unerwartete Antwort des Loaders (HTTP {status})'), { status: res.status });

    const serial = normalizeKnxSerial(device.serial);
    const back = () => {
      const seen = discovery.list().filter((d) => !d.loader && d.lastSeen > since && d.addresses?.length);
      return seen.find((d) => serial && normalizeKnxSerial(d.serial) === serial) ?? seen.find((d) => d.addresses.includes(host)) ?? null;
    };
    const release = discovery.query?.(device.id);
    try {
      while (!signal.aborted) {
        if (back()) return;
        if (now() - since >= timeoutMs) throw new ManagedError(504, 'bootTimeout', N_('Das Gerät hat sich nicht mit seiner Firmware zurückgemeldet. Es steht möglicherweise noch im Loader.'));
        await new Promise((resolve) => {
          const done = () => { timers.clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
          const timer = timers.setTimeout(done, pollMs);
          signal.addEventListener('abort', done, { once: true });
        });
      }
    } finally { release?.(); }
  }

  async function start(device, host, signal) {
    try {
      await switchToLoader({ discovery, device, host, openLink, netOptions, signal, timeoutMs, pollMs, now, timers });
    } catch (e) {
      if (e?.code === 'loaderConsole') throw new ManagedError(502, 'loaderConsole', N_('Die Webkonsole des Geräts ist nicht erreichbar, der Befehl „loader“ wurde nicht gesendet.'));
      if (e?.code === 'loaderTimeout') throw new ManagedError(504, 'loaderTimeout', N_('Der OpenKNX-Firmware-Loader hat sich nicht gemeldet. Das Gerät kann schon im Loader stehen und ist ohne WLAN dann nur über dessen Access Point erreichbar.'));
      if (e?.code !== 'aborted') throw e;
    }
  }

  function check(kind, id) {
    const device = discovery.list().find((d) => d.id === id);
    if (!device) throw new ManagedError(404, 'unknownDevice', N_('Dieses Gerät wird im Netzwerk gerade nicht erkannt'));
    if (kind === 'start' && (!device.otaLoader || device.loader)) throw new ManagedError(409, 'noLoader', N_('Das Gerät kann nicht in den OpenKNX-Firmware-Loader wechseln'));
    if (kind === 'stop' && !device.loader) throw new ManagedError(409, 'notInLoader', N_('Das Gerät ist nicht im Loader'));
    if (kind === 'stop' && loaderLacksFirmware(device)) throw new ManagedError(409, 'noFirmware', N_('Im Loader ist keine Firmware hinterlegt'));
    const host = device.addresses?.[0];
    if (!host || !addressOk(host)) throw new ManagedError(409, 'noAddress', N_('Das Gerät meldet keine IPv4-Adresse'));
    if (find({ id, host, serial: device.serial })) throw new ManagedError(409, 'switching', SWITCHING);
    if (updateRunning(device, host)) throw new ManagedError(409, 'busy', N_('Auf dieses Gerät wird gerade Firmware aufgespielt'));
    if (consoleOpen(id)) throw new ManagedError(409, 'consoleOpen', N_('Die Konsole dieses Geräts ist geöffnet – erst schließen'));
    if (kind === 'start' && webConsoleState(id) === 'no') throw new ManagedError(409, 'noWebConsole', N_('Die Webkonsole des Geräts steht nicht zur Verfügung'));
    return { device, host };
  }

  async function change(kind, id, signal) {
    const { device, host } = check(kind, id);
    const ac = new AbortController();
    const off = () => ac.abort();
    signal.addEventListener('abort', off, { once: true });
    running.set(id, { id, host, serial: normalizeKnxSerial(device.serial), address: device.address ?? null, ac });
    try {
      if (kind === 'start') { releaseInfo(id); await start(device, host, ac.signal); } else await stop(device, host, ac.signal);
    } finally { running.delete(id); signal.removeEventListener('abort', off); }
  }

  function route(req, res, url, fail) {
    if (url.pathname === '/api/files/fwupdate' && find({ address: url.searchParams.get('target') })) {
      req.resume();
      fail(res, new ManagedError(409, 'switching', SWITCHING));
      return true;
    }
    const m = /^\/api\/loader\/(start|stop)$/.exec(url.pathname);
    if (!m) return false;
    const gone = new AbortController();
    res.on('close', () => { if (!res.writableFinished) gone.abort(); });
    const run = async () => {
      if (network && !access?.required) throw new ManagedError(403, 'noPassword', N_('Ohne Passwort im Netzbetrieb nicht erlaubt: Loader starten oder beenden. Bitte OPENKNX_PASSWORD setzen.'));
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const body = await readJson(req);
      await change(m[1], typeof body?.device === 'string' ? body.device : '', gone.signal);
      return json(res, 200, { ok: true });
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  return { route, check, busy: (of) => Boolean(find(of)), close: () => { for (const r of running.values()) r.ac.abort(); } };
}
