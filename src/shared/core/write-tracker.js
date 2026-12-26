export const WRITE_WAIT_MS = 15000;

export function createWriteTracker() {
  const open = new Set();
  let failures = 0;
  async function idle(timeoutMs) {
    let timer;
    const limit = new Promise((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); });
    try {
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!open.size) return true;
        if (!(await Promise.race([Promise.all([...open]).then(() => true), limit]))) return false;
      }
    } finally { clearTimeout(timer); }
  }
  return {
    track(promise) {
      const done = Promise.resolve(promise)
        .then((r) => { if (typeof r?.status === 'number' && r.ok === false) failures++; }, () => { failures++; })
        .finally(() => { open.delete(done); });
      open.add(done);
      return promise;
    },
    watch(timeoutMs = WRITE_WAIT_MS) {
      const before = failures;
      return async () => (await idle(timeoutMs)) && failures === before;
    },
  };
}
