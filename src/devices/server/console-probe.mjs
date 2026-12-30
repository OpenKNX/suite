import http from 'node:http';
import { openNetLink, isDeviceAddress, netAddressOf, NET_PORT } from '../serial/console-net-link.mjs';

const MARKER = 'console-wrap';
const RETRY_AFTER_MS = 60000;

export const signatureOf = (d) => `${d.addresses?.[0]}|${d.firmware ?? ''}|${d.version ?? ''}`;

function httpGet(url, { signal, headers } = {}) {
  return new Promise((resolve, reject) => {
    let socket = null;
    const req = http.get(url, { agent: false, signal, headers }, (res) => {
      res.on('error', () => {});
      const cancel = async () => { socket?.destroy(); req.destroy(); };
      const getReader = () => {
        const chunks = res[Symbol.asyncIterator]();
        return { read: () => chunks.next(), cancel };
      };
      resolve({ status: res.statusCode, body: { getReader, cancel } });
    });
    req.on('socket', (s) => { socket = s; });
    req.on('error', reject);
  });
}

export function createConsoleProbe({
  discovery, send = () => {}, busy = () => false, confirm = () => null, fetchImpl = httpGet, openLink = openNetLink, port = NET_PORT, timeoutMs = 4000,
  maxHtml = 64 * 1024, slots = 2, addressOk = isDeviceAddress, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, ...linkOptions
} = {}) {
  const entries = new Map();
  const queue = [];
  const running = new Set();
  const confirming = new Set();
  const aborts = new Set();
  const retries = new Map();
  let closed = false;
  const shutdown = new AbortController();

  const outOf = (device, e) => ({ device, state: e.state, at: e.at });
  const emit = (device) => { const e = entries.get(device); send('consoleNet', e ? outOf(device, e) : { device, forget: true }); };

  async function hasPage(ip) {
    const ac = new AbortController();
    aborts.add(ac);
    const t = setTimer(() => ac.abort(), timeoutMs);
    t?.unref?.();
    try {
      const res = await fetchImpl(`http://${ip}:${port}/console`, { redirect: 'manual', signal: ac.signal, headers: { Connection: 'close' } });
      if (res.status !== 200) { res.body?.cancel().catch(() => {}); return false; }
      const reader = res.body?.getReader();
      if (!reader) return false;
      const decoder = new TextDecoder();
      let text = '';
      let size = 0;
      try {
        while (size < maxHtml) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          text += decoder.decode(value, { stream: true });
          if (text.includes(MARKER)) return true;
        }
        return false;
      } finally { reader.cancel().catch(() => {}); }
    } finally { clearTimer(t); aborts.delete(ac); }
  }

  async function probe(ip) {
    try {
      if (!await hasPage(ip)) return 'no';
    } catch (e) { return (e?.cause?.code ?? e?.code) === 'ECONNREFUSED' ? 'refused' : 'unreachable'; }
    try {
      const link = await openLink({ ...linkOptions, address: ip, port, timeoutMs, signal: shutdown.signal, setTimer, clearTimer, now });
      await link.close();
      return 'yes';
    } catch (e) { return e?.code === 'EHANDSHAKE' ? 'no' : e?.code === 'ECONNREFUSED' ? 'refused' : 'unreachable'; }
  }

  function pump() {
    while (!closed && running.size < slots && queue.length) {
      const id = queue.shift();
      const entry = entries.get(id);
      if (!entry || running.has(id) || confirming.has(id)) continue;
      if (busy(id)) {
        if (entry.silent) { entry.silent = false; continue; }
        if (entry.previous) entries.set(id, entry.previous); else entries.delete(id);
        emit(id);
        continue;
      }
      running.add(id);
      probe(entry.ip).then((state) => {
        running.delete(id);
        if (closed) return;
        const asked = state === 'unreachable' && entries.get(id) === entry ? confirm(id) : null;
        if (!asked) { finish(id, entry, state); return; }
        confirming.add(id);
        pump();
        asked.catch(() => null).then((answered) => {
          confirming.delete(id);
          if (closed) return;
          finish(id, entry, answered === true ? 'refused' : state);
        });
      });
    }
  }

  function finish(id, entry, state) {
    if (entries.get(id) === entry) {
      Object.assign(entry, { state, at: now(), previous: null, silent: false });
      emit(id);
      retryLater(id);
    } else if (entries.get(id)?.state === 'checking') queue.push(id);
    pump();
  }

  function retryLater(id) {
    clearTimer(retries.get(id));
    retries.delete(id);
    if (!['unreachable', 'refused'].includes(entries.get(id)?.state)) return;
    const h = setTimer(() => {
      retries.delete(id);
      const device = closed ? null : discovery.list().find((d) => d.id === id);
      if (device) seen(device);
    }, RETRY_AFTER_MS + 1);
    h?.unref?.();
    retries.set(id, h);
  }

  function request(id, ip, signature) {
    const before = entries.get(id);
    entries.set(id, { ip, signature, state: 'checking', at: now(), previous: before?.state === 'checking' ? before.previous : before ?? null });
    emit(id);
    if (!queue.includes(id) && !running.has(id) && !confirming.has(id)) queue.push(id);
    pump();
  }

  function seen(device) {
    const ip = netAddressOf(device, addressOk);
    if (!ip) { if (entries.delete(device.id)) emit(device.id); return; }
    if (busy(device.id)) return;
    const signature = signatureOf(device);
    const entry = entries.get(device.id);
    if (entry?.signature !== signature) { request(device.id, ip, signature); return; }
    if (['unreachable', 'refused'].includes(entry.state) && now() - entry.at > RETRY_AFTER_MS && !running.has(device.id) && !confirming.has(device.id) && !queue.includes(device.id)) {
      entry.silent = true;
      queue.push(device.id);
      pump();
    }
  }

  const off = discovery.on('change', (ev) => {
    if (closed) return;
    if (ev.type !== 'removed') { seen(ev.device); return; }
    if (entries.delete(ev.device.id)) emit(ev.device.id);
  });
  for (const d of discovery.list()) seen(d);

  return {
    check(id) {
      const device = discovery.list().find((d) => d.id === id);
      const ip = netAddressOf(device, addressOk);
      if (!ip) return false;
      if (!closed && !busy(id)) request(id, ip, signatureOf(device));
      return true;
    },
    state: (id) => entries.get(id)?.state ?? null,
    snapshot: () => [...entries].map(([device, e]) => outOf(device, e)),
    close() {
      closed = true;
      off();
      queue.length = 0;
      for (const h of retries.values()) clearTimer(h);
      for (const ac of aborts) ac.abort();
      shutdown.abort();
    },
  };
}
