import os from 'node:os';

export const ALL_CARDS = '*';
export const NETWORK_POLL_MS = 5000;
const PROBLEM_OF = { EADDRINUSE: 'port-in-use', EADDRNOTAVAIL: 'no-card' };
const PRIORITY = ['port-in-use', 'failed', 'no-card'];

const copyOf = (selected) => (Array.isArray(selected) ? [...selected] : selected);

export function cardSelection(selected, enabled) {
  if (selected === ALL_CARDS) return selected;
  if (!Array.isArray(selected) || (enabled && selected.length === 0)) return null;
  const names = [...new Set(selected)];
  return names.every((n) => typeof n === 'string' && n !== '' && n !== ALL_CARDS) ? names : null;
}

export function createNetworkListener({ createServer, port, interfaces = os.networkInterfaces, pollMs = NETWORK_POLL_MS, log = () => {} }) {
  let wanted = { enabled: false, selected: ALL_CARDS };
  let missing = new Set();
  let none = false;
  let stopped = false;
  let timer = null;
  let waiting = 0;
  let chain = Promise.resolve();
  const servers = new Map();
  const failures = new Map();

  function cards() {
    try {
      return Object.entries(interfaces())
        .map(([name, list]) => ({ name, addresses: [...new Set((list ?? []).filter((a) => !a.internal && (a.family === 'IPv4' || a.family === 4)).map((a) => a.address))] }))
        .filter((c) => c.addresses.length > 0);
    } catch { return null; }
  }

  async function start(address) {
    try {
      const server = createServer();
      await new Promise((ok, fail) => {
        server.once('error', fail);
        server.listen(port, address, () => { server.off('error', fail); ok(); });
      });
      server.on('error', (e) => log(`Error: network access: ${address}:${port}: ${e?.message ?? e}`));
      servers.set(address, server);
      failures.delete(address);
      log(`Network access: listening on ${address}:${port}`);
    } catch (e) {
      const code = e?.code ?? 'failed';
      if (failures.get(address) !== code) log(`Warning: network access: cannot listen on ${address}:${port} (${code})`);
      failures.set(address, code);
    }
  }

  function end(address) {
    const server = servers.get(address);
    servers.delete(address);
    log(`Network access: no longer listening on ${address}:${port}`);
    return new Promise((done) => { server.close(() => done()); server.closeAllConnections(); });
  }

  async function reconcile() {
    if (stopped) return;
    const { enabled, selected } = wanted;
    const found = enabled ? cards() : [];
    if (!found) return;
    const all = selected === ALL_CARDS;
    const target = new Set(found.filter((c) => all || selected.includes(c.name)).flatMap((c) => c.addresses));
    none = enabled && target.size === 0;
    const gone = new Set(all ? (none ? [ALL_CARDS] : []) : selected.filter((name) => enabled && !found.some((c) => c.name === name)));
    for (const name of gone) if (!missing.has(name)) log(`Warning: network access: ${all ? 'no network card is connected' : `network card ${JSON.stringify(name)} is not connected`}`);
    missing = gone;
    for (const a of failures.keys()) if (!target.has(a)) failures.delete(a);
    await Promise.all([...servers.keys()].filter((a) => !target.has(a)).map(end));
    for (const a of target) if (!stopped && !servers.has(a)) await start(a);
  }
  const run = () => {
    waiting++;
    chain = chain.then(reconcile).catch((e) => log(`Error: network access: ${e?.message ?? e}`)).finally(() => { waiting--; });
    return chain;
  };

  function set({ enabled, selected }) {
    if (stopped) return chain;
    wanted = { enabled, selected: copyOf(selected) };
    clearInterval(timer);
    timer = null;
    if (enabled) { timer = setInterval(() => { if (waiting === 0) run(); }, pollMs); timer.unref?.(); }
    return run();
  }

  function problem() {
    if (!wanted.enabled) return null;
    const all = new Set([...failures.values()].map((code) => PROBLEM_OF[code] ?? 'failed'));
    if (none) all.add('no-card');
    else if (servers.size > 0) all.delete('no-card');
    return PRIORITY.find((p) => all.has(p)) ?? null;
  }

  function state() {
    const list = cards() ?? [];
    const order = list.flatMap((c) => c.addresses);
    return { enabled: wanted.enabled, selected: copyOf(wanted.selected), port, cards: list, addresses: [...servers.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b)), problem: problem() };
  }

  function stop() {
    stopped = true;
    clearInterval(timer);
    return chain;
  }

  return {
    set,
    state,
    stop,
    async close() { await stop(); await Promise.all([...servers.keys()].map(end)); },
  };
}
