function overlay(view, changes) {
  if (!view || !changes.length) return view;
  const next = structuredClone(view);
  const walk = (list, fn) => { for (const x of list) { x.actions?.forEach(fn); walk(x.topics ?? [], fn); } };
  for (const change of changes) {
    if (change.active !== undefined) next.active = change.active;
    for (const area of next.areas) walk(area.topics, (a) => { if (change.actions && Object.hasOwn(change.actions, a.name)) a.allowed = change.actions[a.name] ?? a.default; });
  }
  return next;
}

export function createMcpAccessStore(client) {
  let server = null;
  let error = '';
  let pending = [];
  let queue = Promise.resolve();
  const subs = new Set();
  const emit = () => { for (const fn of subs) fn(); };
  const enqueue = (task) => {
    const run = queue.then(task);
    queue = run.catch(() => {});
    return run;
  };
  return {
    view: () => overlay(server, pending),
    error: () => error,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    read({ quiet = false } = {}) {
      return enqueue(() => client.get()).then((next) => { server = next; error = ''; emit(); }, (e) => { if (!quiet) { error = e.message; emit(); } });
    },
    patch(change) {
      if (!server) return Promise.resolve();
      pending.push(change);
      emit();
      const done = () => { pending = pending.filter((x) => x !== change); emit(); };
      return enqueue(() => client.patch(change)).then((next) => { server = next; done(); }, (e) => { done(); throw e; });
    },
  };
}
