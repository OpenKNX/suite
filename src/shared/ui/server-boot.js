export function serverBoot(ctx) {
  ctx.bootRun ??= (async () => {
    const api = ctx.config?.api;
    if (typeof api?.about !== 'function') return { boot: null, dev: false, suite: false, reachable: true, hasApi: false, about: null };
    try {
      const about = await api.about();
      const boot = about?.boot;
      const dev = about?.dev === true;
      const suite = about?.suite === true;
      if (typeof boot === 'string') { ctx.boot = boot; return { boot, dev, suite, reachable: true, hasApi: true, about }; }
      return { boot: null, dev, suite, reachable: true, hasApi: true, about };
    } catch { return { boot: null, dev: false, suite: false, reachable: false, hasApi: true, about: null }; }
  })();
  return ctx.bootRun;
}
