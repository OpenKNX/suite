import { N_ } from '../../shared/core/i18n.js';
import { createRunner, errorKeyOf, eventRequest, acceptHandlerOutput, coded } from '../../shared/platform/sandbox.js';
import { SANDBOX_ONLINE_WORKER_SOURCE } from './sandbox-worker-online.js';

export const ONLINE_WORKER_URL = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(SANDBOX_ONLINE_WORKER_SOURCE);
export const ONLINE_CANCEL_GRACE_MS = 3000;
const MAX_PROGRESS_TEXT = 200;
const MAX_PROGRESS_PER_SECOND = 50;

const CODES = {
  ended: () => coded(N_('Die Online-Sitzung wurde beendet.')),
  reply: () => coded(N_('Ungültige Antwort der Online-Sitzung.')),
  args: (m) => coded(N_('Ungültige Argumente für {name}()'), { name: String(typeof m.name === 'string' ? m.name : '').slice(0, 80) }),
  cfgSet: () => coded(N_('Die Online-Konfiguration des Skript-Workers ist bereits gesetzt.')),
  cfgInvalid: () => coded(N_('Die Online-Konfiguration des Skript-Workers ist ungültig.')),
  cfgMissing: () => coded(N_('Die Online-Konfiguration des Skript-Workers fehlt.')),
};
export const codeError = (m) => (Object.hasOwn(CODES, m.code) ? CODES[m.code](m) : null);

export function acceptProgress(m) {
  const out = {};
  if (typeof m.text === 'string' && m.text.length <= MAX_PROGRESS_TEXT) out.text = m.text;
  if (typeof m.value === 'number' && Number.isFinite(m.value)) out.value = m.value;
  return 'text' in out || 'value' in out ? out : null;
}

export async function runOnlineEventHandler(model, values, btn, setRef, activeRefs, session = {}) {
  const { endpoint, token, lang = 'de', onProgress, signal, onCancel, graceMs = ONLINE_CANCEL_GRACE_MS } = session;
  const result = (extra) => ({ changed: [], updates: [], error: null, canceled: false, partial: false, ...extra });
  if (!model.script || !btn.handler) return result();
  if (signal?.aborted) return result({ canceled: true });
  let canceled = false;
  let graceTimer = null;
  let windowStart = 0;
  let inWindow = 0;
  let queued = null;
  let queueTimer = null;
  const deliver = (p) => { try { onProgress?.(p); } catch (e) { console.warn('Fortschrittsanzeige:', e); } };
  const flushQueued = () => {
    clearTimeout(queueTimer); queueTimer = null;
    if (queued) { const q = queued; queued = null; windowStart = Date.now(); inWindow = 1; deliver(q); }
  };
  const progress = (m) => {
    const p = acceptProgress(m);
    if (!p) { console.warn('Skript der Applikation: Fortschrittsmeldung des Workers verworfen'); return; }
    queued = { ...queued, ...p };
    const now = Date.now();
    if (now - windowStart >= 1000) { windowStart = now; inWindow = 0; }
    if (inWindow < MAX_PROGRESS_PER_SECOND) { inWindow++; const q = queued; queued = null; deliver(q); return; }
    queueTimer ??= setTimeout(flushQueued, Math.max(0, windowStart + 1000 - now));
  };
  const runner = createRunner(model.script, { url: ONLINE_WORKER_URL, init: false, onProgress: progress, codeError });
  const onAbort = () => {
    canceled = true;
    Promise.resolve().then(() => onCancel?.()).catch(() => { });
    graceTimer = setTimeout(() => runner.dispose(), graceMs);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    if (runner.error) return result({ error: runner.error.message });
    await runner.call({ type: 'online-config', endpoint, token, lang }, { expect: 'ready', timeout: null });
    await runner.call({ type: 'init', script: model.script });
    const res = await runner.call(eventRequest(model, values, btn, activeRefs), { timeout: null });
    const updates = acceptHandlerOutput(model, values, res.output);
    if (canceled) return result({ canceled: true, partial: true, changed: updates.map((u) => u[0]), updates });
    const changed = [];
    for (const [ref, nv] of updates) { setRef?.(ref, nv); changed.push(ref); }
    return result({ changed, updates });
  } catch (e) {
    const updates = e?.partialOutput !== undefined ? acceptHandlerOutput(model, values, e.partialOutput) : [];
    const part = { partial: true, updates, changed: updates.map((u) => u[0]) };
    if (canceled) return result({ ...part, canceled: true, ...(e?.timeout ? {} : { scriptError: String(e?.message ?? e).slice(0, 500) }) });
    return result({ ...part, error: String(e?.message ?? e).slice(0, 500), ...errorKeyOf(e) });
  } finally {
    flushQueued();
    clearTimeout(graceTimer);
    signal?.removeEventListener('abort', onAbort);
    runner.dispose();
  }
}
