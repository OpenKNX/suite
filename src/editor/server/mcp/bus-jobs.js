export const BUS_JOBS_MAX = 200;

export function createMcpBusJobs({ tokens = null } = {}) {
  const jobs = new Map();
  const running = (job) => { try { return job.running() === true; } catch { return false; } };
  const stop = (id, job) => {
    try { job.stop(); } catch (e) { console.warn(`MCP: Vorgang ${id} ließ sich nicht beenden (${e?.message ?? e}).`); }
  };
  const stopWhere = (match) => { for (const [id, job] of jobs) if (match(job)) stop(id, job); };
  tokens?.onRevoke?.((tokenId) => stopWhere((job) => job.tokenId === tokenId));
  tokens?.access?.onChange(({ active }) => { if (!active) stopWhere(() => true); });
  return {
    add(id, job) {
      jobs.set(id, job);
      for (const [key, j] of jobs) { if (jobs.size <= BUS_JOBS_MAX) break; if (key !== id && !running(j)) jobs.delete(key); }
      while (jobs.size > BUS_JOBS_MAX) jobs.delete(jobs.keys().next().value);
      if (job.tokenId !== null && ((tokens?.has && !tokens.has(job.tokenId)) || tokens?.access?.active() === false)) stop(id, job);
    },
    get: (id) => jobs.get(id) ?? null,
  };
}
