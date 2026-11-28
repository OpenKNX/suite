export function serverBoot(ctx) {
  ctx.bootRun ??= (async () => {
    const api = ctx.config?.api;
    if (typeof api?.about !== 'function') return { boot: null, dev: false, suite: false, reachable: true, hasApi: false };
    try {
      const about = await api.about();
      const boot = about?.boot;
      const dev = about?.dev === true;
      const suite = about?.suite === true;
      if (typeof boot === 'string') { ctx.boot = boot; return { boot, dev, suite, reachable: true, hasApi: true }; }
      return { boot: null, dev, suite, reachable: true, hasApi: true };
    } catch { return { boot: null, dev: false, suite: false, reachable: false, hasApi: true }; }
  })();
  return ctx.bootRun;
}
