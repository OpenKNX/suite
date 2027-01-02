export const HARDWARE_ASK_MS = 8000;

export function createHardwareAsk({ netInfo = null, now = Date.now, sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }), waitMs = HARDWARE_ASK_MS } = {}) {
  const entry = (id) => netInfo?.snapshot().find((e) => e.device === id) ?? null;
  const idOf = (id) => { const e = entry(id); return e?.status === 'ok' ? e.info?.deviceId ?? null : null; };
  return async (id) => {
    if (!netInfo || !id) return null;
    const before = entry(id);
    if (before?.status === 'ok') return idOf(id);
    const until = now() + waitMs;
    if (before?.status !== 'asking') { try { netInfo.ask(id); } catch { return null; } }
    while (entry(id)?.status === 'asking' && now() < until) await sleep(100);
    return idOf(id);
  };
}
