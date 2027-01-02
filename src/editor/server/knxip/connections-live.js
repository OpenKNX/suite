export { createConnectionsLive, stableText } from '../../../shared/server/knxip/connections-live.js';

export function createProjectReads({ markOf = () => '', now = Date.now } = {}) {
  const memo = new Map();
  let quiet = false;
  return {
    get quiet() { return quiet; },
    forget(prj) { for (const key of [...memo.keys()]) if (key.slice(key.indexOf('\n') + 1) === prj) memo.delete(key); },
    read(kind, prj, fn, ttlMs = 0, { retryNull = false } = {}) {
      const key = `${kind}\n${prj}`;
      const hit = memo.get(key);
      if (quiet) return hit?.value;
      const mark = markOf(prj);
      if (hit && ttlMs > 0 && hit.mark === mark && now() - hit.at <= ttlMs && !(retryNull && hit.value === null)) return hit.value;
      let value;
      try { value = fn(); } catch { value = hit?.value ?? null; }
      memo.set(key, { value, mark, at: now() });
      return value;
    },
    quietly(fn) {
      const outer = quiet;
      quiet = true;
      try { return fn(); } finally { quiet = outer; }
    },
  };
}
