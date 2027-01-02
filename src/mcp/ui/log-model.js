export function createLogModel({ api, onAccess = () => {}, onInstructions = () => {} }) {
  const map = new Map();
  const subs = new Set();
  let loaded = false;
  let buffer = null;
  const emit = () => { for (const fn of subs) fn(); };
  const apply = (ev) => {
    if (ev.kind === 'entry' && ev.entry) map.set(ev.entry.id, ev.entry);
    else if (ev.kind === 'removed') for (const id of ev.ids ?? []) map.delete(id);
  };
  async function load() {
    buffer = [];
    try {
      const { entries } = await api.log.list();
      map.clear();
      for (const e of entries) map.set(e.id, e);
      loaded = true;
    } catch { }
    for (const ev of buffer) apply(ev);
    buffer = null;
    emit();
  }
  const watchers = new Set();
  const connection = { state: { connection: 'open' }, on(fn) { watchers.add(fn); return () => watchers.delete(fn); } };
  const stream = api.logEvents({
    onState: (state) => { connection.state.connection = state; for (const fn of watchers) fn({ kind: 'connection' }); },
    onOpen: () => { load(); onAccess(); onInstructions(); },
    onEvent: (ev) => {
      if (ev.kind === 'access') { onAccess(); return; }
      if (ev.kind === 'instructions') { onInstructions(ev.part, ev.revision); return; }
      if (buffer) { buffer.push(ev); return; }
      apply(ev);
      emit();
    },
  });
  return {
    connection,
    entries: () => [...map.values()],
    get: (id) => map.get(id) ?? null,
    loaded: () => loaded,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    destroy() { stream.close(); },
  };
}
