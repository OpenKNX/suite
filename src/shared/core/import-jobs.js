
export const JOB_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

export function createImportJobs({ newId, keepMs = 10 * 60 * 1000, setTimer = (fn, ms) => setTimeout(fn, ms) } = {}) {
  if (typeof newId !== 'function') throw new Error('createImportJobs: newId fehlt');
  const jobs = new Map();

  function start(run) {
    let id;
    do id = newId(); while (jobs.has(id));
    const controller = new AbortController();
    const job = { id, state: 'running', step: null, steps: {}, cancellable: true, result: null, error: null, signal: controller.signal, abort: () => controller.abort() };
    const progress = ({ step, done, total, info, cancellable } = {}) => {
      if (job.state !== 'running') return;
      if (step) {
        job.step = step;
        const s = (job.steps[step] ??= {});
        if (Number.isFinite(done)) s.done = done;
        if (Number.isFinite(total)) s.total = total;
        if (info && typeof info === 'object') s.info = { ...s.info, ...info };
      }
      if (cancellable === false) job.cancellable = false;
    };
    jobs.set(id, job);
    job.settled = Promise.resolve()
      .then(() => run({ progress, signal: controller.signal }))
      .then((result) => { job.state = 'done'; job.result = result; },
        (error) => { job.state = controller.signal.aborted ? 'cancelled' : 'error'; job.error = error; })
      .finally(() => {
        job.abort = () => {};
        const timer = setTimer(() => jobs.delete(id), keepMs);
        timer?.unref?.();
      });
    return job;
  }

  const get = (id) => (typeof id === 'string' && JOB_ID_RE.test(id) ? jobs.get(id) ?? null : null);

  function cancel(id) {
    const job = get(id);
    if (!job) return null;
    if (job.state === 'running' && job.cancellable) job.abort();
    return job;
  }

  function cancelAll() {
    const list = [...jobs.values()];
    for (const job of list) if (job.state === 'running' && job.cancellable) job.abort();
    return Promise.all(list.map((j) => j.settled));
  }

  const view = (job) => ({
    id: job.id, state: job.state, step: job.step, cancellable: job.state === 'running' && job.cancellable,
    steps: Object.fromEntries(Object.entries(job.steps).map(([k, v]) => [k, { ...v, ...(v.info && { info: { ...v.info } }) }])),
  });

  return { start, get, cancel, cancelAll, view, size: () => jobs.size };
}
