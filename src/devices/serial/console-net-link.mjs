
import { openWs } from './ws-client.mjs';

export const NET_PORT = 80;
export const NET_PATH = '/openknx/ws';

export function isDeviceAddress(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip ?? ''));
  if (!m || m.slice(1).some((x) => Number(x) > 255)) return false;
  const first = Number(m[1]);
  return first !== 0 && first !== 127 && !(first >= 224 && first <= 239) && ip !== '255.255.255.255';
}
export const netAddressOf = (device, addressOk = isDeviceAddress) => device?.addresses?.find((a) => addressOk(a)) ?? null;

export function openNetLink({
  address, port = NET_PORT, onData = () => {}, onEnd = () => {}, connect = openWs, signal = null,
  timeoutMs = 4000, checkMs = 500, idleMs = 1500, pongMs = 3000, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
} = {}) {
  return new Promise((resolve, reject) => {
    const encoder = new TextEncoder();
    let ws = null;
    let opened = false;
    let done = false;
    let beatTimer = null;
    let connectTimer = null;
    let lastRx = 0;
    let lastTick = 0;
    let pingAt = 0;

    const timer = (fn, ms) => { const h = setTimer(fn, ms); h?.unref?.(); return h; };

    function teardown() {
      done = true;
      clearTimer(beatTimer);
      clearTimer(connectTimer);
      beatTimer = connectTimer = null;
      signal?.removeEventListener('abort', abort);
    }
    function end(code, reason) {
      if (done) return;
      teardown();
      ws?.destroy();
      if (opened) onEnd(reason);
      else reject(Object.assign(new Error(reason), { code }));
    }

    function beat() {
      if (done) return;
      const t = now();
      const slept = t - lastTick;
      lastTick = t;
      if (slept > checkMs * 4) { lastRx = t; pingAt = 0; }
      else if (pingAt) {
        if (t - pingAt > pongMs) { end('ETIMEDOUT', 'noPong'); return; }
      } else if (t - lastRx > idleMs) {
        pingAt = t;
        try { ws.send('ping:'); } catch { pingAt = 0; }
      }
      beatTimer = timer(beat, checkMs);
    }

    function abort() {
      if (done) return;
      teardown();
      ws?.destroy();
      if (!opened) reject(Object.assign(new Error('aborted'), { code: 'ABORT_ERR' }));
    }

    const link = {
      async write(command) {
        if (done) throw Object.assign(new Error('closed'), { code: 'ECONNRESET' });
        ws.send(`cmd:${command}`);
      },
      async close() {
        if (done) return;
        teardown();
        const destroyNow = () => ws.destroy();
        signal?.addEventListener('abort', destroyNow);
        try { await ws.close(); } finally { signal?.removeEventListener('abort', destroyNow); }
      },
    };

    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort);
    connectTimer = timer(() => end('ETIMEDOUT', 'timeout'), timeoutMs);
    ws = connect({
      address, port, path: NET_PATH, setTimer, clearTimer,
      onOpen: () => {
        if (done) return;
        opened = true;
        clearTimer(connectTimer);
        lastRx = lastTick = now();
        beatTimer = timer(beat, checkMs);
        resolve(link);
      },
      onText: (text) => {
        if (done) return;
        lastRx = now();
        pingAt = 0;
        if (text.startsWith('log:')) onData(encoder.encode(text.slice(4)));
      },
      onError: (code) => end(code, 'error'),
      onClose: () => end('EHANDSHAKE', 'closed'),
    });
  });
}
