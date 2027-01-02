const stores = new WeakMap();

export function createMcpLogStore({ api }) {
  let map = new Map();
  const subs = new Set();
  let buffer = null;
  let gen = 0;
  let access = null;
  let reading = null;
  const emit = () => { for (const fn of [...subs]) fn(); };

  const apply = (ev) => {
    if (ev.entry) map.set(ev.entry.id, ev.entry);
    for (const id of ev.removed ?? []) map.delete(id);
  };
  async function load() {
    const mine = ++gen;
    buffer = [];
    try {
      const { entries } = await api.mcpLog.list();
      if (mine !== gen) return;
      map = new Map(entries.map((e) => [e.id, e]));
    } catch { }
    if (mine !== gen) return;
    for (const ev of buffer) apply(ev);
    buffer = null;
    emit();
  }
  const readAccess = () => {
    reading ??= api.mcpAccess.get()
      .then((view) => { access = view; emit(); }, () => { })
      .finally(() => { reading = null; });
    return reading;
  };

  return {
    entries: () => [...map.values()],
    subscribe(fn) {
      const first = !subs.size;
      subs.add(fn);
      if (first) { load(); readAccess(); }
      return () => { subs.delete(fn); };
    },
    event(ev) {
      if (buffer) { buffer.push(ev); return; }
      apply(ev);
      emit();
    },
    reload() {
      if (!subs.size) return;
      load();
      readAccess();
    },
    accessView: () => access,
    readAccess,
  };
}

export function mcpLogStoreOf(ctx) {
  let store = stores.get(ctx);
  if (!store) {
    store = createMcpLogStore({ api: ctx.config.api });
    stores.set(ctx, store);
    ctx.onMcpLog = (data) => (data?.reload ? store.reload() : store.event(data ?? {}));
  }
  return store;
}
