import { openNetLink, isDeviceAddress, netAddressOf, NET_PORT } from '../serial/console-net-link.mjs';
import { parseConsoleInfo } from '../usb/console-info.mjs';
import { normalizeKnxSerial } from '../core/identity.mjs';
import { ManagedError } from '../store/managed-store.mjs';
import { N_ } from '../../shared/core/i18n.js';
import { signatureOf } from './console-probe.mjs';

const ACTIVE = ['queued', 'running', 'pause'];

export function createNetInfo({
  discovery, send = () => {}, probeState = () => null, busy = () => false, usbCovered = () => false, onInfo = () => {},
  openLink = openNetLink, port = NET_PORT, timeoutMs = 4000, readMs = 5000, retryMs = 2000, maxText = 64 * 1024, slots = 2, addressOk = isDeviceAddress,
  now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, ...linkOptions
} = {}) {
  const jobs = new Map();
  const entries = new Map();
  const queue = [];
  const later = new Set();
  let running = 0;
  let closed = false;
  const shutdown = new AbortController();

  const timer = (fn, ms) => { const h = setTimer(fn, ms); h?.unref?.(); return h; };
  const deviceOf = (id) => discovery.list().find((d) => d.id === id && netAddressOf(d, addressOk)) ?? null;
  function setEntry(device, status, info = null) {
    const entry = { device, status, info, at: now() };
    entries.set(device, entry);
    send('netinfo', entry);
  }
  const forget = (id) => { if (entries.delete(id)) send('netinfo', { device: id, forget: true }); };
  const unqueue = (id) => { const at = queue.indexOf(id); if (at >= 0) queue.splice(at, 1); };

  function cancel(job, id) {
    clearTimer(job.timer);
    unqueue(id);
    job.stop?.();
  }
  function drop(id) {
    const job = jobs.get(id);
    if (job) { jobs.delete(id); cancel(job, id); }
    forget(id);
  }
  function park(job, id) {
    job.phase = 'waiting';
    if (job.previous) { entries.set(id, job.previous); send('netinfo', job.previous); } else forget(id);
  }

  function start(device) {
    const before = entries.get(device.id);
    jobs.set(device.id, { signature: signatureOf(device), phase: 'queued', attempt: 0, previous: before?.status === 'asking' ? null : before ?? null, stop: null, timer: null });
    setEntry(device.id, 'asking');
    queue.push(device.id);
    pump();
  }

  function want(id) {
    const device = deviceOf(id);
    if (!device) return;
    const signature = signatureOf(device);
    const job = jobs.get(id);
    if (job && job.signature === signature && job.phase !== 'waiting') return;
    if (job && job.signature !== signature) drop(id);
    if (busy(id) || usbCovered(device.serial)) { jobs.set(id, { signature, phase: 'waiting', attempt: 0, previous: null, stop: null, timer: null }); return; }
    start(device);
  }

  function read(job, address) {
    return new Promise((resolve) => {
      const decoder = new TextDecoder();
      let text = '';
      let link = null;
      let deadline = null;
      let done = false;
      const finish = (info = null) => {
        if (done) return;
        done = true;
        clearTimer(deadline);
        job.stop = null;
        Promise.resolve(link?.close()).catch(() => {});
        resolve(info);
      };
      job.stop = () => finish();
      const onData = (bytes) => {
        if (done) return;
        const chunk = decoder.decode(bytes, { stream: true });
        text += chunk;
        if (chunk.includes('----------')) {
          const info = parseConsoleInfo(text);
          if (info.complete) { finish(info); return; }
        }
        if (text.length > maxText) finish();
      };
      Promise.resolve()
        .then(() => openLink({ ...linkOptions, address, port, timeoutMs, signal: shutdown.signal, onData, onEnd: () => finish(), now, setTimer, clearTimer }))
        .then(async (opened) => {
          if (done) { await opened.close(); return; }
          link = opened;
          deadline = timer(() => finish(), readMs);
          await link.write('info');
        })
        .catch(() => finish());
    });
  }

  async function run(id, job) {
    const device = deviceOf(id);
    if (!device) { drop(id); return; }
    job.phase = 'running';
    const info = await read(job, netAddressOf(device, addressOk));
    if (closed || jobs.get(id) !== job || job.phase !== 'running') return;
    if (!info) {
      if (job.attempt === 0) {
        job.attempt = 1;
        job.phase = 'pause';
        job.timer = timer(() => { job.phase = 'queued'; queue.push(id); pump(); }, retryMs);
      } else {
        job.phase = 'done';
        setEntry(id, 'no-answer');
      }
      return;
    }
    job.phase = 'done';
    const current = deviceOf(id) ?? device;
    const serial = normalizeKnxSerial(info.serial);
    if (!serial || serial !== normalizeKnxSerial(current.serial)) { setEntry(id, 'mismatch'); return; }
    setEntry(id, 'ok', info);
    onInfo(info, current);
  }

  function pump() {
    while (!closed && running < slots && queue.length) {
      const id = queue.shift();
      const job = jobs.get(id);
      if (!job || job.phase !== 'queued') continue;
      if (busy(id)) { park(job, id); continue; }
      running += 1;
      run(id, job).catch(() => {}).finally(() => { running -= 1; pump(); });
    }
  }

  const off = discovery.on('change', (ev) => {
    if (closed) return;
    const id = ev.device.id;
    if (ev.type === 'removed') { jobs.delete(id) && unqueue(id); forget(id); return; }
    const job = jobs.get(id);
    if (job && ev.device.addresses?.[0] && job.signature !== signatureOf(ev.device)) drop(id);
  });

  return {
    probed(ev) { if (!closed && ev?.state === 'yes') want(ev.device); },
    ask(id) {
      const device = id ? deviceOf(id) : null;
      if (!device) throw new ManagedError(404, 'unknownDevice', N_('Dieses Gerät wird im Netzwerk nicht erkannt'));
      if (probeState(id) !== 'yes') throw new ManagedError(409, 'noWebConsole', N_('Die Webkonsole des Geräts steht nicht zur Verfügung'));
      if (busy(id)) throw new ManagedError(409, 'consoleOpen', N_('Konsole ist geöffnet – erst schließen'));
      if (ACTIVE.includes(jobs.get(id)?.phase)) throw new ManagedError(409, 'busy', N_('Dieses Gerät wird gerade abgefragt'));
      start(device);
    },
    abort(id) {
      const job = jobs.get(id);
      if (!job || !ACTIVE.includes(job.phase)) return;
      cancel(job, id);
      park(job, id);
    },
    resume(id = null) {
      const go = () => {
        if (closed) return;
        for (const [key, job] of [...jobs]) if (job.phase === 'waiting' && (id === null || key === id) && probeState(key) === 'yes') want(key);
      };
      if (id === null) { go(); return; }
      const h = timer(() => { later.delete(h); go(); }, retryMs);
      later.add(h);
    },
    snapshot: () => [...entries.values()],
    close() {
      closed = true;
      shutdown.abort();
      off();
      for (const [id, job] of jobs) cancel(job, id);
      for (const h of later) clearTimer(h);
      later.clear();
      jobs.clear();
    },
  };
}
