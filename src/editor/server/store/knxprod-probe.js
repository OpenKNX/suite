import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { ConvertError } from '../../../shared/knx-convert/src/index.js';
import { N_ } from '../../../shared/core/i18n.js';
import { StoreError } from './projects/base.js';

export const DEFAULT_WORKER = fileURLToPath(new URL('./knxprod-probe-worker.mjs', String(import.meta.url)));
export const PROBE_TIMEOUT_MS = 15 * 60 * 1000;
export const PROBE_IDLE_MS = 30 * 1000;
export const workerHeapMb = (totalBytes = os.totalmem()) => Math.max(2048, Math.min(8192, Math.floor((totalBytes * 0.75) / 1048576)));

export const defaultPoolSize = () => Math.max(1, Math.min(2, os.availableParallelism() - 1));

export function createProbePool({ workerFile = DEFAULT_WORKER, size = defaultPoolSize(), timeoutMs = PROBE_TIMEOUT_MS, idleMs = PROBE_IDLE_MS, WorkerClass = Worker, heapMb = workerHeapMb() } = {}) {
  const slots = [];
  const queue = [];
  let closed = false;
  let nextId = 1;

  const failure = (code, text, params) => new StoreError(500, text, { code }, params);

  function finish(slot, fn) {
    const task = slot.task;
    if (!task) return;
    slot.task = null;
    clearTimeout(task.timer);
    task.signal?.removeEventListener('abort', task.onAbort);
    fn(task);
    if (slots.includes(slot)) {
      slot.idleTimer = setTimeout(() => retire(slot), idleMs);
      slot.idleTimer.unref?.();
    }
    pump();
  }

  function retire(slot) {
    clearTimeout(slot.idleTimer);
    const i = slots.indexOf(slot);
    if (i >= 0) slots.splice(i, 1);
    slot.worker.removeAllListeners();
    slot.worker.on('error', () => {});
    slot.worker.terminate().catch(() => {});
  }

  function start(slot, task) {
    clearTimeout(slot.idleTimer);
    slot.task = task;
    task.timer = setTimeout(() => {
      retire(slot);
      finish(slot, (t) => t.reject(failure('probeTimeout', N_('Die Prüfung der Datei „{file}“ dauerte zu lange und wurde abgebrochen – nichts wurde gespeichert.'), { file: t.file })));
    }, timeoutMs);
    task.timer.unref?.();
    task.onAbort = () => {
      retire(slot);
      finish(slot, (t) => t.reject(Object.assign(new Error('Abgebrochen'), { name: 'AbortError', code: 'ABORT_ERR' })));
    };
    task.signal?.addEventListener('abort', task.onAbort, { once: true });
    const copy = new Uint8Array(task.buffer.byteLength);
    copy.set(task.buffer);
    slot.worker.postMessage({ id: task.id, buffer: copy.buffer, to: task.to }, [copy.buffer]);
  }

  function startWorker() {
    const slot = { worker: null, task: null, idleTimer: null };
    slot.worker = new WorkerClass(workerFile, { resourceLimits: { maxOldGenerationSizeMb: heapMb } });
    slot.worker.on('message', (m) => {
      const task = slot.task;
      if (!task || m?.id !== task.id) return;
      if (m.progress) { try { task.onProgress?.(m.progress); } catch { } return; }
      if (m.error) {
        const e = m.error;
        const err = e.name === 'ConvertError' ? new ConvertError(e.code, e.message, e.details ?? {}) : Object.assign(new Error(e.message), { code: e.code ?? undefined });
        return finish(slot, (t) => t.reject(err));
      }
      finish(slot, (t) => t.resolve({ buffer: t.buffer, changed: false, notes: [], from: null, files: [], removed: [], appIdMap: {}, newer: 0, ...m.result }));
    });
    const died = (why) => {
      retire(slot);
      if (why === 'ERR_WORKER_OUT_OF_MEMORY') return finish(slot, (t) => t.reject(failure('probeMemory', N_('Die Prüfung der Datei „{file}“ braucht mehr Arbeitsspeicher, als dafür vorgesehen ist ({mb} MB) – nichts wurde gespeichert. Die Datei lässt sich auf diesem Rechner nicht prüfen.'), { file: t.file, mb: heapMb })));
      finish(slot, (t) => t.reject(failure('probeFailed', N_('Die Prüfung der Datei „{file}“ ist abgebrochen ({reason}) – nichts wurde gespeichert.'), { file: t.file, reason: why })));
    };
    slot.worker.on('error', (e) => died(e?.code ?? e?.message ?? 'error'));
    slot.worker.on('exit', (code) => died(`exit ${code}`));
    slots.push(slot);
    return slot;
  }

  function pump() {
    while (queue.length && !closed) {
      let slot = slots.find((s) => !s.task);
      if (!slot && slots.length < size) slot = startWorker();
      if (!slot) return;
      start(slot, queue.shift());
    }
  }

  function run(buffer, to, { onProgress, signal, file = '' } = {}) {
    if (closed) return Promise.reject(failure('probeFailed', N_('Die Prüfung der Datei „{file}“ ist abgebrochen ({reason}) – nichts wurde gespeichert.'), { file, reason: 'closed' }));
    if (signal?.aborted) return Promise.reject(Object.assign(new Error('Abgebrochen'), { name: 'AbortError', code: 'ABORT_ERR' }));
    return new Promise((resolve, reject) => {
      const task = { id: nextId++, buffer, to, file, onProgress, signal, resolve, reject, timer: null, onAbort: null };
      queue.push(task);
      signal?.addEventListener('abort', () => {
        const i = queue.indexOf(task);
        if (i >= 0) { queue.splice(i, 1); reject(Object.assign(new Error('Abgebrochen'), { name: 'AbortError', code: 'ABORT_ERR' })); }
      }, { once: true });
      pump();
    });
  }

  async function close() {
    closed = true;
    for (const t of queue.splice(0)) t.reject(failure('probeFailed', N_('Die Prüfung der Datei „{file}“ ist abgebrochen ({reason}) – nichts wurde gespeichert.'), { file: t.file, reason: 'closed' }));
    await Promise.all([...slots].map(async (slot) => {
      const task = slot.task;
      slot.task = null;
      if (task) { clearTimeout(task.timer); task.signal?.removeEventListener('abort', task.onAbort); task.reject(failure('probeFailed', N_('Die Prüfung der Datei „{file}“ ist abgebrochen ({reason}) – nichts wurde gespeichert.'), { file: task.file, reason: 'closed' })); }
      clearTimeout(slot.idleTimer);
      slots.splice(slots.indexOf(slot), 1);
      slot.worker.removeAllListeners();
      slot.worker.on('error', () => {});
      await slot.worker.terminate().catch(() => {});
    }));
  }

  return { run, close, size, stats: () => ({ size, workers: slots.length, busy: slots.filter((s) => s.task).length, queued: queue.length }) };
}
