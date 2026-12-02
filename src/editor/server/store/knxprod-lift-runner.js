import { Worker } from 'node:worker_threads';
import { ConvertError } from '../../../shared/knx-convert/src/index.js';
import { N_ } from '../../../shared/core/i18n.js';
import { StoreError } from './projects/base.js';
import { DEFAULT_WORKER, workerHeapMb } from './knxprod-probe.js';
import { runLiftJob } from './knxprod-lift-jobs.js';

export const LIFT_HEAP_MB = 768;
export const LIFT_TIMEOUT_MS = 30 * 60 * 1000;

export function createLiftRunner({ workerFile = DEFAULT_WORKER, heapMb = LIFT_HEAP_MB, bigHeapMb = workerHeapMb(), timeoutMs = LIFT_TIMEOUT_MS, inline = false, WorkerClass = Worker } = {}) {
  let nextId = 1;
  const memory = (job, mb) => new StoreError(409, N_('Das Umwandeln der Produktdaten braucht mehr Arbeitsspeicher, als dafür vorgesehen ist ({mb} MB) – das Schema wurde nicht angehoben.'), { code: 'liftMemory' }, { mb });
  const failed = (reason) => new StoreError(500, N_('Das Umwandeln der Produktdaten ist abgebrochen ({reason}) – das Schema wurde nicht angehoben.'), { code: 'liftFailed' }, { reason });

  function once(job, mb) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const worker = new WorkerClass(workerFile, { resourceLimits: { maxOldGenerationSizeMb: mb } });
      let over = false;
      const end = (fn) => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        worker.removeAllListeners();
        worker.on('error', () => {});
        worker.terminate().catch(() => {});
        fn();
      };
      const timer = setTimeout(() => end(() => reject(failed('timeout'))), timeoutMs);
      timer.unref?.();
      worker.on('message', (m) => {
        if (m?.id !== id) return;
        if (m.error) {
          const e = m.error;
          return end(() => reject(e.name === 'ConvertError' ? new ConvertError(e.code, e.message, e.details ?? {}) : Object.assign(new Error(e.message), { code: e.code ?? undefined })));
        }
        end(() => resolve(m.result));
      });
      const died = (why) => end(() => reject(why === 'ERR_WORKER_OUT_OF_MEMORY' ? Object.assign(new Error('Speichergrenze'), { oom: true }) : failed(why)));
      worker.on('error', (e) => died(e?.code ?? e?.message ?? 'error'));
      worker.on('exit', (code) => died(`exit ${code}`));
      const { load, ...plain } = job;
      const payload = typeof load === 'function' ? load() : null;
      worker.postMessage({ id, job: { ...plain, ...payload?.fields } }, payload?.transfer ?? []);
    });
  }

  async function run(job) {
    if (inline) return runLiftJob(job);
    try { return await once(job, heapMb); } catch (e) {
      if (!e?.oom) throw e;
    }
    try { return await once(job, Math.max(bigHeapMb, heapMb)); } catch (e) {
      if (e?.oom) throw memory(job, Math.max(bigHeapMb, heapMb));
      throw e;
    }
  }
  return { run };
}
