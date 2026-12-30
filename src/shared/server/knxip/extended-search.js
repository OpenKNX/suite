import { parseResponse, buildSearchRequestExtended, DIB } from '../../core/knxip.js';

export const SEARCH_DIBS = [DIB.DEVICE_INFO, DIB.SUPP_SVC_FAMILIES, DIB.SECURED_SERVICES, DIB.TUNNELLING_INFO, DIB.EXTENDED_DEVICE_INFO];
const HPAI_TCP = 0x02;

export function extendedSearchBytes() {
  const udp = buildSearchRequestExtended('0.0.0.0', 0, { dibs: SEARCH_DIBS });
  const tcp = Uint8Array.from(udp);
  tcp[7] = HPAI_TCP;
  return { udp, tcp };
}

export async function askFrame({ open, bytes, wanted, ip, port, timeoutMs, signal = null }) {
  let socket;
  let timer = null;
  let onAbort = null;
  const aborted = new Promise((resolve) => {
    onAbort = () => resolve(null);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
  try {
    if (signal?.aborted) return null;
    const opening = Promise.resolve(open());
    opening.then((s) => { if (signal?.aborted) { try { s.close(); } catch { } } }, () => {});
    socket = await Promise.race([opening, aborted]);
    if (!socket || signal?.aborted) return null;
    socket.on('error', () => {});
    const answered = new Promise((resolve) => {
      socket.on('message', (msg) => {
        const r = parseResponse(new Uint8Array(msg));
        if (r?.service === wanted) resolve(r);
      });
      socket.on('lost', () => resolve(null));
      timer = setTimeout(() => resolve(null), timeoutMs);
      timer.unref?.();
      aborted.then(resolve);
    });
    await new Promise((resolve, reject) => { socket.send(Buffer.from(bytes), port, ip, (e) => (e ? reject(e) : resolve())); });
    return await answered;
  } catch { return null; } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    try { socket?.close(); } catch { }
  }
}
