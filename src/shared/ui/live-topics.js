const MAX_TOPICS = 50;

export function createLiveTopics({ put, safetyMs = 30000, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (h) => clearTimeout(h) }) {
  const channels = new Map();
  let client = null;
  let generation = 0;
  let registered = new Set();
  let sent = '[]';
  let sending = false;
  let planned = false;

  const fallbackOf = (s) => {
    try { return typeof s.fallbackMs === 'function' ? s.fallbackMs() : s.fallbackMs; } catch { return safetyMs; }
  };
  const delayOf = (c) => (registered.has(c.topic) && !c.failed ? safetyMs : Math.min(...[...c.subs].map(fallbackOf)));
  function disarm(c) {
    if (c.timer !== null) { clearTimer(c.timer); c.timer = null; }
  }
  function arm(c) {
    disarm(c);
    c.timer = setTimer(() => { c.timer = null; run(c); }, delayOf(c));
  }
  const fetchFor = (s, get) => new Promise((resolve) => { resolve(s.fetch(get)); });

  async function run(c) {
    if (!c.subs.size) return;
    if (c.busy) { c.again = true; return; }
    disarm(c);
    c.busy = true;
    let answer = null;
    let failed = false;
    const get = (request) => {
      if (!answer) { answer = new Promise((resolve) => { resolve(request()); }); answer.catch(() => { failed = true; }); }
      return answer;
    };
    const wave = { get, pending: [] };
    c.wave = wave;
    queueMicrotask(() => { if (c.wave === wave) c.wave = null; });
    for (const s of [...c.subs]) wave.pending.push(fetchFor(s, get));
    for (let n = 0; n < wave.pending.length;) {
      const batch = wave.pending.slice(n);
      n = wave.pending.length;
      if ((await Promise.allSettled(batch)).some((r) => r.status === 'rejected')) failed = true;
    }
    c.failed = failed;
    c.busy = false;
    c.wave = null;
    if (!c.subs.size) return;
    if (c.again) { c.again = false; run(c); return; }
    arm(c);
  }

  function plan() {
    if (planned) return;
    planned = true;
    queueMicrotask(() => { planned = false; register(); });
  }

  function register() {
    if (client === null || sending) return;
    const topics = [...new Set([...channels.values()].map((c) => c.topic))].sort().slice(0, MAX_TOPICS);
    const key = JSON.stringify(topics);
    if (key === sent) return;
    sent = key;
    sending = true;
    registered = new Set(topics.filter((x) => registered.has(x)));
    const mine = generation;
    new Promise((resolve) => { resolve(put({ client, topics })); }).then(() => {
      if (mine !== generation) return;
      sending = false;
      const added = new Set(topics.filter((x) => !registered.has(x)));
      registered = new Set(topics);
      for (const c of [...channels.values()]) if (added.has(c.topic)) run(c);
      register();
    }, () => {
      if (mine === generation) reset(null);
    });
  }

  function reset(next) {
    if (next === null && client === null && !registered.size) return;
    generation++;
    client = next;
    registered = new Set();
    sent = '[]';
    sending = false;
    for (const c of channels.values()) if (!c.busy) arm(c);
  }

  return {
    watch(topic, fetch, { fallbackMs, key = null }) {
      const id = key === null ? Symbol(topic) : `${topic}\n${key}`;
      let c = channels.get(id);
      if (!c) { c = { topic, subs: new Set(), timer: null, busy: false, again: false, failed: false, wave: null }; channels.set(id, c); }
      const s = { fetch, fallbackMs };
      c.subs.add(s);
      plan();
      if (c.wave) c.wave.pending.push(fetchFor(s, c.wave.get));
      else run(c);
      return {
        now: () => { if (c.subs.has(s) && !c.wave) run(c); },
        stop() {
          if (!c.subs.delete(s)) return;
          if (!c.subs.size) { disarm(c); channels.delete(id); }
          plan();
        },
      };
    },
    hello(id) {
      reset(typeof id === 'string' && id ? id : null);
      plan();
    },
    changed(topic) {
      for (const c of [...channels.values()]) if (c.topic === topic) run(c);
    },
    lost() {
      reset(null);
    },
  };
}

export function followTopic(live, channel, fetch, { fallbackMs, checkMs = 500 }) {
  let handle = null;
  let current = '';
  let timer = null;
  let alive = true;
  const idOf = (c) => (c ? `${c.topic}\n${c.key}` : '');

  function sync() {
    if (!alive) return false;
    const c = channel();
    const id = idOf(c);
    if (id === current) return false;
    handle?.stop();
    handle = null;
    current = id;
    if (!c) return false;
    const h = live.watch(c.topic, (get) => {
      if (idOf(channel()) !== id) { sync(); return undefined; }
      return fetch(get);
    }, { fallbackMs, key: c.key });
    if (alive && current === id) handle = h; else h.stop();
    return true;
  }
  function tick() {
    timer = setTimeout(() => { sync(); if (alive) tick(); }, checkMs);
  }
  return {
    start() { sync(); if (alive && timer === null) tick(); },
    now() { if (!sync()) handle?.now(); },
    sync,
    stop() { alive = false; clearTimeout(timer); timer = null; handle?.stop(); handle = null; },
  };
}
