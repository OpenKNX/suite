import dgram from 'node:dgram';
import os from 'node:os';
import { MDNS_PORT, MDNS_GROUP, SERVICE_NAME, TYPE, buildQueries, parseMessage, sameName, txtToDevice, isEncodableName } from './mdns-codec.mjs';

const SEEN_REFRESH_MS = 10000;
const SECOND = 1000;
const MAX_INTERVAL_MS = 60 * 60 * SECOND;
const FIRST_DELAY_MS = [20, 120];
const SEARCH_AGAIN_MS = 10 * SECOND;
const INTERFACES_MS = 30 * SECOND;
const ASLEEP_MS = 10 * SECOND;
const CARE_AT = [0.80, 0.85, 0.90, 0.95];
const CARE_JITTER = 0.02;
const MAX_ENTRIES = 256;
const MAX_ASK = 16;

const ipToInt = (ip) => String(ip).split('.').reduce((n, p) => ((n << 8) | (Number(p) & 255)) >>> 0, 0);

export const NO_MULTICAST_NAMES = /^(utun|awdl|llw|gif|stf|ipsec|ppp|anpi)\d*$/i;

export function listInterfaces({ networkInterfaces = os.networkInterfaces } = {}) {
  const out = [];
  for (const [name, list] of Object.entries(networkInterfaces() ?? {})) {
    if (NO_MULTICAST_NAMES.test(name)) continue;
    for (const a of list ?? []) {
      if (a.netmask === '255.255.255.255') continue;
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push({ name, address: a.address, netmask: a.netmask ?? '255.255.255.0' });
    }
  }
  return out;
}

const defaultSocket = () => dgram.createSocket({ type: 'udp4', reuseAddr: true });

export function createMdnsBrowser({
  createSocket = defaultSocket, interfaces = listInterfaces, now = Date.now, random = Math.random, setTimer = setTimeout, clearTimer = clearTimeout,
  maxTtlSeconds = 120, confirmRepeatsMs = [1000, 3000], confirmTimeoutMs = 5000, service = SERVICE_NAME, port = MDNS_PORT, group = MDNS_GROUP,
} = {}) {
  const instances = new Map();
  const hosts = new Map();
  const known = new Map();
  const asked = new Map();
  const confirms = new Map();
  const doubts = new Set();
  const listeners = { change: new Set(), status: new Set() };
  let socket = null;
  let generation = 0;
  let joined = [];
  let errors = [];
  let careTimer = null;
  let ifaceTimer = null;
  let searchTimer = null;
  let searchBegan = -Infinity;
  let searched = -Infinity;

  const status = () => ({ running: !!socket, interfaces: joined.map(({ name, address }) => ({ name, address })), errors: errors.map(({ interface: i, message }) => ({ interface: i, message })) });
  const emit = (type, payload) => { for (const fn of [...listeners[type]]) { try { fn(payload); } catch { } } };
  const noteError = (iface, e, kind = 'other') => {
    const message = e?.message ?? String(e);
    if (errors.some((x) => x.interface === iface && x.message === message)) return false;
    errors.push({ interface: iface, message, kind });
    if (errors.length > 20) errors.shift();
    return true;
  };
  const clearErrors = (iface, kind) => { const n = errors.length; errors = errors.filter((x) => !(x.interface === iface && x.kind === kind)); return errors.length !== n; };
  const timer = (fn, ms) => { const h = setTimer(fn, ms); h?.unref?.(); return h; };
  const lifeMs = maxTtlSeconds * SECOND;
  const stamp = (ttl, t, jitter) => ({ expires: t + ttl, ttl, checks: CARE_AT.map((part, i) => t + ttl * (part + jitter[i])).filter((at) => at >= t + SECOND) });

  const suffix = `.${service}`.toLowerCase();
  const labelOf = (fqdn) => (fqdn.toLowerCase().endsWith(suffix) ? fqdn.slice(0, fqdn.length - suffix.length) : fqdn).replace(/\\(.)/g, '$1');

  const idOf = (inst) => txtToDevice(inst.txt?.entries ?? {}).serial ?? labelOf(inst.fqdn);

  function derive(inst) {
    if (!inst.ptr) return null;
    const f = txtToDevice(inst.txt?.entries ?? {});
    const instance = labelOf(inst.fqdn);
    const targetHost = inst.srv?.host ?? null;
    const addresses = targetHost ? [...(hosts.get(targetHost.toLowerCase())?.keys() ?? [])].sort((a, b) => ipToInt(a) - ipToInt(b)) : [];
    const iface = addresses.map(ifaceOf).find(Boolean) ?? inst.iface;
    return {
      id: f.serial ?? instance, instance, hostname: targetHost ? targetHost.replace(/\.local$/i, '') : null, addresses, interface: iface,
      serial: f.serial, firmware: f.firmware, version: f.version, address: f.address, otaPort: f.otaPort, otaLoader: f.otaLoader, configured: f.configured, product: f.product,
      loader: f.loader, loaderVersion: f.loaderVersion, vendor: f.vendor, hardware: f.hardware, chip: f.chip, lastSeen: inst.seen,
    };
  }

  function devices() {
    const out = new Map();
    for (const inst of instances.values()) {
      const d = derive(inst);
      if (d && (!out.has(d.id) || out.get(d.id).lastSeen < d.lastSeen)) out.set(d.id, d);
    }
    return out;
  }

  const fingerprint = (d) => JSON.stringify({ ...d, lastSeen: 0 });

  function drop(keys) {
    const gone = new Set();
    for (const key of keys) {
      const host = instances.get(key)?.srv?.host.toLowerCase();
      if (host) gone.add(host);
      instances.delete(key);
    }
    for (const inst of instances.values()) if (inst.srv) gone.delete(inst.srv.host.toLowerCase());
    for (const host of gone) hosts.delete(host);
  }

  function expire(t) {
    const lapsed = new Set();
    for (const [host, addrs] of hosts) {
      let any = false;
      for (const [a, v] of addrs) if (v.expires <= t) { addrs.delete(a); any = true; }
      if (addrs.size) continue;
      hosts.delete(host);
      if (any) lapsed.add(host);
    }
    const gone = [];
    let lost = false;
    for (const [key, inst] of instances) {
      const dead = inst.srv && (inst.srv.expires <= t || lapsed.has(inst.srv.host.toLowerCase()));
      if (dead && inst.ptr) lost = true;
      if (inst.ptr && inst.ptr.expires <= t) inst.ptr = null;
      if (inst.txt && inst.txt.expires <= t) inst.txt = null;
      if (dead || (!inst.srv && (inst.bare + lifeMs <= t || (!inst.ptr && !inst.txt)))) gone.push(key);
    }
    drop(gone);
    return lost;
  }

  function refresh() {
    const t = now();
    const lost = expire(t);
    const current = devices();
    for (const [id, d] of known) {
      if (!current.has(id)) { known.delete(id); emit('change', { type: 'removed', device: d.device }); }
    }
    for (const [id, d] of current) {
      const before = known.get(id);
      if (!before) { known.set(id, { json: fingerprint(d), emitted: d.lastSeen, device: d }); emit('change', { type: 'added', device: d }); continue; }
      const changed = before.json !== fingerprint(d);
      if (changed || d.lastSeen - before.emitted >= SEEN_REFRESH_MS) {
        known.set(id, { json: fingerprint(d), emitted: d.lastSeen, device: d });
        emit('change', { type: 'updated', device: d });
      }
    }
    if (!socket) return;
    if (lost) search();
    const { questions, more } = missingQuestions(t);
    sendQuestions([...careQuestions(t), ...questions]);
    schedule(more ? t + SECOND : Infinity);
  }

  function careQuestions(t) {
    const out = [];
    const due = (rec) => { let hit = false; while (rec?.checks.length && rec.checks[0] <= t) { rec.checks.shift(); hit = true; } return hit; };
    for (const inst of instances.values()) {
      if (!inst.ptr) continue;
      if (due(inst.ptr)) out.push({ name: service, type: TYPE.PTR });
      if (due(inst.srv)) out.push({ name: inst.fqdn, type: TYPE.SRV });
      if (due(inst.txt)) out.push({ name: inst.fqdn, type: TYPE.TXT });
      for (const v of addressesOf(inst)) if (due(v)) out.push({ name: inst.srv.host, type: TYPE.A });
    }
    return out;
  }

  function missingQuestions(t) {
    const need = new Map();
    const add = (key, q) => { if (isEncodableName(q.name)) need.set(key, q); };
    for (const [key, inst] of [...instances].sort((a, b) => b[1].seen - a[1].seen)) {
      if (!inst.ptr) { add(`${TYPE.PTR}:${key}`, { name: service, type: TYPE.PTR }); continue; }
      if (!inst.srv) add(`${TYPE.SRV}:${key}`, { name: inst.fqdn, type: TYPE.SRV });
      if (!inst.txt) add(`${TYPE.TXT}:${key}`, { name: inst.fqdn, type: TYPE.TXT });
      if (inst.srv && !hosts.has(inst.srv.host.toLowerCase())) add(`${TYPE.A}:${inst.srv.host.toLowerCase()}`, { name: inst.srv.host, type: TYPE.A });
    }
    for (const key of asked.keys()) if (!need.has(key)) asked.delete(key);
    const questions = [];
    for (const [key, q] of need) {
      const before = asked.get(key);
      if (before && before.at + before.wait > t) continue;
      if (questions.length >= MAX_ASK) return { questions, more: true };
      asked.set(key, { at: t, wait: before ? Math.min(before.wait * 2, MAX_INTERVAL_MS) : SECOND });
      questions.push(q);
    }
    return { questions, more: false };
  }

  const addressesOf = (inst) => (inst.srv ? [...(hosts.get(inst.srv.host.toLowerCase())?.values() ?? [])] : []);

  function schedule(next) {
    if (careTimer) clearTimer(careTimer);
    careTimer = null;
    for (const inst of instances.values()) {
      next = Math.min(next, inst.srv ? inst.srv.expires : inst.bare + lifeMs);
      for (const rec of [inst.ptr, inst.txt]) if (rec) next = Math.min(next, rec.expires);
      if (inst.ptr) for (const rec of [inst.ptr, inst.srv, inst.txt, ...addressesOf(inst)]) if (rec?.checks.length) next = Math.min(next, rec.checks[0]);
    }
    for (const addrs of hosts.values()) for (const v of addrs.values()) next = Math.min(next, v.expires);
    for (const { at, wait } of asked.values()) next = Math.min(next, at + wait);
    if (next === Infinity) return;
    careTimer = timer(() => { careTimer = null; refresh(); }, Math.min(Math.max(Math.ceil(next - now()), 1), 2 ** 31 - 1));
  }

  const ifaceOf = (address) => {
    const a = ipToInt(address);
    const hit = joined.find((i) => (ipToInt(i.address) & ipToInt(i.netmask)) === (a & ipToInt(i.netmask)));
    return hit?.name ?? null;
  };

  function instanceFor(name, t, iface) {
    const key = name.toLowerCase();
    let inst = instances.get(key);
    if (!inst) {
      if (instances.size >= MAX_ENTRIES) instances.delete(instances.keys().next().value);
      inst = { fqdn: name, ptr: null, srv: null, txt: null, seen: t, iface, bare: t }; instances.set(key, inst);
    }
    return inst;
  }

  function handle(buffer, rinfo) {
    try { processMessage(buffer, rinfo); } catch (e) { if (noteError(null, e)) emit('status', status()); }
  }

  function processMessage(buffer, rinfo) {
    let msg;
    try { msg = parseMessage(buffer); } catch { return; }
    if (!msg.response || msg.rcode !== 0) return;
    const t = now();
    const iface = rinfo?.address ? ifaceOf(rinfo.address) : null;
    const records = [...msg.answers, ...msg.additionals];
    const seenAddrs = new Map();
    const answered = new Set();
    const jitter = CARE_AT.map(() => random() * CARE_JITTER);
    const full = (r) => stamp(r.ttl * SECOND, t, jitter);
    const capped = (r) => stamp(Math.min(r.ttl * SECOND, lifeMs), t, jitter);
    for (const r of records) {
      if (r.type === TYPE.PTR && sameName(r.name, service)) {
        const target = r.data.target;
        if (!target.toLowerCase().endsWith(suffix)) continue;
        if (r.ttl === 0) { instances.delete(target.toLowerCase()); continue; }
        const inst = instanceFor(target, t, iface);
        answered.add(target.toLowerCase());
        inst.ptr = full(r);
        inst.seen = t;
        if (iface) inst.iface = iface;
      } else if ((r.type === TYPE.SRV || r.type === TYPE.TXT) && r.name.toLowerCase().endsWith(suffix)) {
        if (r.ttl === 0) { const inst = instances.get(r.name.toLowerCase()); if (inst && r.type === TYPE.TXT) inst.txt = null; else if (inst?.srv) { inst.srv = null; inst.bare = t; } continue; }
        const inst = instanceFor(r.name, t, iface);
        answered.add(r.name.toLowerCase());
        if (r.type === TYPE.SRV) inst.srv = { host: r.data.target, port: r.data.port, ...capped(r) };
        else inst.txt = { entries: r.data.entries, ...full(r) };
        if (inst.ptr) { inst.seen = t; if (iface) inst.iface = iface; }
      } else if (r.type === TYPE.A) {
        const key = r.name.toLowerCase();
        let addrs = hosts.get(key);
        if (r.ttl === 0) { addrs?.delete(r.data.address); continue; }
        if (!addrs) {
          if (hosts.size >= MAX_ENTRIES) hosts.delete(hosts.keys().next().value);
          addrs = new Map(); hosts.set(key, addrs);
        }
        addrs.set(r.data.address, { ...capped(r), seen: t });
        if (!seenAddrs.has(key)) seenAddrs.set(key, new Set());
        seenAddrs.get(key).add(r.data.address);
        if (r.cacheFlush) {
          for (const [a, v] of addrs) if (!seenAddrs.get(key).has(a) && v.seen <= t - 1000) addrs.delete(a);
        }
      }
    }
    refresh();
    settleConfirms(answered, seenAddrs);
  }

  function settleConfirms(answered, addressed) {
    if (!confirms.size) return;
    for (const [key, inst] of instances) {
      if (!answered.has(key) && !(inst.srv && addressed.has(inst.srv.host.toLowerCase()))) continue;
      confirms.get(idOf(inst))?.finish(true);
    }
  }

  function forget(id) {
    drop([...instances].filter(([, inst]) => idOf(inst) === id).map(([key]) => key));
    search();
    refresh();
  }

  function askDevice(id) {
    const questions = [];
    for (const inst of instances.values()) {
      if (idOf(inst) !== id) continue;
      questions.push({ name: inst.fqdn, type: TYPE.SRV });
      if (inst.srv) questions.push({ name: inst.srv.host, type: TYPE.A });
    }
    const askable = questions.filter((q) => isEncodableName(q.name));
    sendQuestions(askable.length ? askable : [{ name: service, type: TYPE.PTR }]);
  }

  function confirm(id) {
    const open = confirms.get(id);
    if (open) return open.promise;
    if (!socket || !devices().has(id)) return Promise.resolve(false);
    const timers = [];
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    const finish = (ok) => { for (const h of timers) clearTimer(h); confirms.delete(id); resolve(ok); };
    confirms.set(id, { promise, finish });
    for (const ms of confirmRepeatsMs) timers.push(timer(() => askDevice(id), ms));
    timers.push(timer(() => { forget(id); finish(false); }, confirmTimeoutMs));
    askDevice(id);
    return promise;
  }

  const sendQueue = [];
  let sending = false;

  function pump() {
    if (sending) return;
    const job = sendQueue.shift();
    if (!job) return;
    if (job.gen !== generation || !socket) { pump(); return; }
    sending = true;
    let done = false;
    const name = job.iface?.name ?? null;
    const next = () => { if (done) return; done = true; if (job.gen !== generation) return; sending = false; pump(); };
    const fail = (e) => { if (job.gen === generation && noteError(name, e, 'send')) emit('status', status()); };
    try {
      if (job.iface) socket.setMulticastInterface(job.iface.address);
      socket.send(job.packet, 0, job.packet.length, port, group, (err) => {
        if (job.gen !== generation) return;
        if (err) fail(err); else if (clearErrors(name, 'send')) emit('status', status());
        next();
      });
    } catch (e) { fail(e); next(); }
  }

  function sendAll(packets) {
    if (!socket || !packets.length) return;
    for (const iface of joined.length ? joined : [null]) for (const packet of packets) sendQueue.push({ packet, iface, gen: generation });
    pump();
  }

  function knownAnswers() {
    const t = now();
    const out = [];
    for (const [key, inst] of instances) {
      if (!inst.ptr || !inst.srv || !isEncodableName(inst.fqdn)) continue;
      const id = idOf(inst);
      if (confirms.has(id) || [...doubts].some((d) => d.id === id || d.keys.has(key))) continue;
      const rest = inst.ptr.expires - t;
      if (rest * 2 >= inst.ptr.ttl) out.push({ name: service, type: TYPE.PTR, ttl: Math.floor(rest / SECOND), data: { target: inst.fqdn } });
    }
    return out;
  }

  function sendQuestions(questions) {
    const unique = new Map(questions.map((q) => [`${q.type}:${q.name.toLowerCase()}`, q]));
    const list = [...unique.values()].sort((a, b) => (b.type === TYPE.PTR) - (a.type === TYPE.PTR));
    if (list.length) sendAll(buildQueries({ questions: list, known: list[0].type === TYPE.PTR ? knownAnswers() : [] }));
  }

  function beginSearch() {
    if (!socket) return;
    if (searchTimer) clearTimer(searchTimer);
    const t = now();
    searchBegan = t;
    let wait = SECOND;
    const ask = () => {
      searched = now();
      searchTimer = timer(ask, wait);
      wait = Math.min(wait * 2, MAX_INTERVAL_MS);
      sendQuestions([{ name: service, type: TYPE.PTR }]);
    };
    const [min, max] = FIRST_DELAY_MS;
    searchTimer = timer(ask, Math.max(min + random() * (max - min), searched + SECOND - t));
  }

  function search() {
    if (!socket || now() - searchBegan < SEARCH_AGAIN_MS) return false;
    beginSearch();
    return true;
  }

  function query(id = null) {
    const doubt = { id, keys: new Set([...instances].filter(([, inst]) => idOf(inst) === id).map(([key]) => key)) };
    if (id !== null && socket) doubts.add(doubt);
    beginSearch();
    return () => { doubts.delete(doubt); };
  }

  function syncInterfaces() {
    const s = socket;
    let changed = false;
    let added = false;
    let wanted;
    try {
      wanted = typeof interfaces === 'function' ? interfaces() : interfaces;
      changed = clearErrors(null, 'iface');
    } catch (e) {
      return { changed: noteError(null, e, 'iface'), added };
    }
    const byAddress = new Map(wanted.map((i) => [i.address, i]));
    for (const i of [...joined]) {
      if (byAddress.has(i.address)) continue;
      try { s.dropMembership?.(group, i.address); } catch { }
      joined = joined.filter((j) => j !== i);
      clearErrors(i.name, 'send');
      changed = true;
    }
    for (const i of wanted) {
      if (joined.some((j) => j.address === i.address)) continue;
      try { s.addMembership(group, i.address); joined.push(i); clearErrors(i.name, 'join'); changed = added = true; } catch (e) { changed = noteError(i.name, e, 'join') || changed; }
    }
    const names = new Set(wanted.map((i) => i.name));
    const before = errors.length;
    errors = errors.filter((x) => !(x.kind === 'join' && !names.has(x.interface)));
    const renewed = joined.map((j) => byAddress.get(j.address) ?? j);
    if (renewed.some((j, k) => j.name !== joined[k].name)) changed = true;
    joined = renewed;
    return { changed: changed || errors.length !== before, added };
  }

  function watchInterfaces() {
    const expected = now() + INTERFACES_MS;
    ifaceTimer = timer(() => {
      if (!socket) return;
      const asleep = now() - expected > ASLEEP_MS;
      const { changed, added } = syncInterfaces();
      watchInterfaces();
      if (added || asleep) beginSearch();
      if (changed) emit('status', status());
    }, INTERFACES_MS);
  }

  async function start() {
    if (socket) return status();
    errors = [];
    joined = [];
    const s = createSocket();
    socket = s;
    s.on('message', handle);
    try {
      await new Promise((resolve, reject) => { s.once('error', reject); s.bind(port, () => { s.removeListener('error', reject); resolve(); }); });
    } catch (e) {
      socket = null;
      try { s.close(); } catch { }
      noteError(null, e);
      emit('status', status());
      throw e;
    }
    s.on('error', (e) => { if (socket === s && noteError(null, e)) emit('status', status()); });
    try { s.setMulticastTTL(255); } catch (e) { noteError(null, e); }
    syncInterfaces();
    beginSearch();
    watchInterfaces();
    emit('status', status());
    return status();
  }

  function stop() {
    for (const h of [careTimer, ifaceTimer, searchTimer]) if (h) clearTimer(h);
    careTimer = ifaceTimer = searchTimer = null;
    searchBegan = searched = -Infinity;
    doubts.clear();
    for (const c of [...confirms.values()]) c.finish(false);
    const s = socket;
    socket = null;
    generation += 1;
    sendQueue.length = 0;
    sending = false;
    joined = [];
    if (s) { try { s.close(); } catch { } }
    for (const [id, d] of known) { known.delete(id); emit('change', { type: 'removed', device: d.device }); }
    instances.clear();
    hosts.clear();
    asked.clear();
    emit('status', status());
  }

  const on = (type, fn) => { if (!listeners[type]) throw new Error(`Unbekanntes Ereignis: ${type}`); listeners[type].add(fn); return () => listeners[type].delete(fn); };
  const list = () => [...devices().values()].sort((a, b) => (a.hostname ?? a.instance).localeCompare(b.hostname ?? b.instance) || a.id.localeCompare(b.id));

  return { start, stop, search, query, confirm, list, status, on };
}
