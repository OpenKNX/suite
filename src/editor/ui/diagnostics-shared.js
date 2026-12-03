import { viewStorage } from '../../shared/platform/view-storage.js';
import { createDiagTabs, TABS_KEY, areaOf, isMonitorArea } from './diagnostics-tabs.js';
import { createMonitorCore } from './diagnostics-core.js';

function createShared(ctx, store) {
  const storage = store ?? viewStorage();
  const tabs = createDiagTabs({ storage });
  const core = createMonitorCore({ api: () => ctx.config.api.diagnostics });
  const life = new AbortController();
  const offTabs = tabs.onChange((info) => { for (const id of info.removed ?? []) if (!tabs.get(id)) core.forget(id); });
  const offStore = storage.onChange?.((keys) => { if (keys.includes(TABS_KEY)) tabs.reload(); }) ?? null;
  globalThis.addEventListener?.('storage', (e) => { if (e.key === TABS_KEY || e.key === null) tabs.reload(); }, { signal: life.signal });
  let restored = null;
  const closedFns = new Set();
  return {
    tabs, core, users: 0, closedFns,
    restore() {
      if (restored) return Promise.resolve([]);
      const list = tabs.list().filter((x) => isMonitorArea(x.area));
      restored = Promise.all(list.map((x) => core.ensure(x.id, areaOf(x.area).mode).then(() => null, (error) => ({ tab: x, error }))))
        .then((r) => r.filter(Boolean));
      for (const x of list) core.kick(x.id);
      return restored;
    },
    destroy() { offTabs(); offStore?.(); life.abort(); core.destroy(); },
  };
}

export function acquireDiag(ctx, { storage = null } = {}) {
  const memo = (ctx.memo ??= {});
  const s = (memo.diag ??= createShared(ctx, storage));
  s.users++;
  let done = false;
  return {
    tabs: s.tabs, core: s.core, restore: () => s.restore(),
    onProjectClosed(fn) { s.closedFns.add(fn); return () => s.closedFns.delete(fn); },
    projectClosed(id) { for (const fn of [...s.closedFns]) { try { fn(id); } catch { } } },
    release() {
      if (done) return;
      done = true;
      if (--s.users > 0) return;
      s.destroy();
      if (memo.diag === s) delete memo.diag;
    },
  };
}
