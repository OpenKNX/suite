import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import zlib from 'node:zlib';
import { renameSync } from '../../fs-retry.js';
import { parserSourceSum } from '../../../../shared/repo/parser-sum.mjs';

export const MODEL_DISK_FORMAT = 1;
const DEFAULT_MB = 512;
const NAME_RE = /^[0-9a-f]{40}\.([0-9a-f]{10})\.mdl$/;
const TMP_RE = /^[0-9a-f]{40}\.[0-9a-f]{10}\.mdl\.\d+-[0-9a-f]{8}\.tmp$/;
const STRAY_TMP_MS = 10 * 60_000;
const FOREIGN_MS = 24 * 3600_000;
export const PRUNE_AFTER_START_MS = 60_000;
export const MAX_PENDING = 4;
const STOP_CODES = new Set(['EROFS', 'ENOSPC', 'EDQUOT', 'EACCES', 'EPERM']);
const DISK_FULL = new Set(['EROFS', 'ENOSPC', 'EDQUOT']);
const MISSING = new Set(['ENOENT', 'ENOTDIR']);
const RENAME_MAX_MS = 250;

export function readLimits(size) {
  const s = Number.isFinite(size) && size > 0 ? size : 64 * 1048576;
  return { file: 16 * 1048576 + 8 * s, raw: 64 * 1048576 + 40 * s };
}

export function modelDiskLimits(env = process.env) {
  const mb = Number(env.OPENKNX_MODEL_DISK_MB);
  return { maxBytes: (Number.isFinite(mb) && mb >= 0 ? mb : DEFAULT_MB) * 1048576 };
}

export function parserSum({ built = typeof OPENKNX_PARSER_SUM === 'string' ? OPENKNX_PARSER_SUM : null, compute = () => parserSourceSum().sum, log = () => {} } = {}) {
  if (typeof built === 'string' && built) return built;
  try { return compute() || null; } catch (e) { log(e); return null; }
}

export function modelDiskTag({ reader = 0, parser = '' } = {}, v8Version = process.versions.v8) {
  return crypto.createHash('sha1').update(JSON.stringify([MODEL_DISK_FORMAT, v8Version, reader, parser])).digest('hex').slice(0, 10);
}

export const modelDiskHash = (buffer) => crypto.createHash('sha1').update(buffer).digest('hex');

const LEAF_PROTOS = new Set([Buffer.prototype, Uint8Array.prototype, Int8Array.prototype, Uint8ClampedArray.prototype, Int16Array.prototype, Uint16Array.prototype,
  Int32Array.prototype, Uint32Array.prototype, Float32Array.prototype, Float64Array.prototype, BigInt64Array.prototype, BigUint64Array.prototype, DataView.prototype,
  ArrayBuffer.prototype, Date.prototype, RegExp.prototype]);
const ALLOWED_PROTOS = new Set([Object.prototype, Array.prototype, Map.prototype, Set.prototype]);
const refuse = (why) => new Error(`Modell nicht ablegbar: ${why}`);

function childrenOf(o, proto) {
  if (proto === Map.prototype) { const out = []; let j = 0; for (const [k, v] of o) { out.push([{ m: j, k: 1 }, k], [{ m: j }, v]); j++; } return out; }
  if (proto === Set.prototype) { const out = []; let j = 0; for (const v of o) out.push([{ s: j++ }, v]); return out; }
  return null;
}

export function protoPlan(value) {
  const plan = [];
  const seen = new Set();
  const path = [];
  const frames = [];
  const enter = (o, step) => {
    if (typeof o !== 'object' || o === null || seen.has(o)) return;
    seen.add(o);
    const proto = Object.getPrototypeOf(o);
    if (LEAF_PROTOS.has(proto)) return;
    if (proto !== null && !ALLOWED_PROTOS.has(proto)) throw refuse(`Objekt mit Prototyp ${proto?.constructor?.name ?? '?'}`);
    if (Object.getOwnPropertySymbols(o).length) throw refuse('Symbol-Schlüssel');
    const list = childrenOf(o, proto);
    const array = Array.isArray(o);
    const keys = list ? null : Object.keys(o);
    if (keys) {
      if (array && keys.length !== o.length) throw refuse('Array mit Lücken oder Zusatzeigenschaften');
      if (Object.getOwnPropertyNames(o).length !== keys.length + (array ? 1 : 0)) throw refuse('nicht aufzählbare Eigenschaft');
    }
    if (step !== undefined) path.push(step);
    if (proto === null) plan.push([...path]);
    frames.push({ o, list, keys: array ? null : keys, n: list ? list.length : keys.length, i: 0, step });
  };
  enter(value);
  while (frames.length) {
    const f = frames[frames.length - 1];
    if (f.i < f.n) {
      const i = f.i++;
      if (f.list) enter(f.list[i][1], f.list[i][0]);
      else if (f.keys) { const k = f.keys[i]; enter(f.o[k], k); }
      else enter(f.o[i], i);
      continue;
    }
    frames.pop();
    if (f.step !== undefined) path.pop();
  }
  return plan;
}

function stepInto(o, st) {
  if (typeof o !== 'object' || o === null) return undefined;
  if (typeof st === 'string') return Object.hasOwn(o, st) ? o[st] : undefined;
  if (typeof st === 'number') return Array.isArray(o) && st < o.length ? o[st] : undefined;
  const nth = (it, j) => { let n = 0; for (const x of it) if (n++ === j) return x; return undefined; };
  if (st && Number.isInteger(st.m) && o instanceof Map) { const e = nth(o, st.m); return e && (st.k ? e[0] : e[1]); }
  if (st && Number.isInteger(st.s) && o instanceof Set) return nth(o, st.s);
  return undefined;
}

export function restorePlan(value, plan) {
  if (!Array.isArray(plan)) throw new Error('Prototyp-Plan fehlt');
  for (const steps of plan) {
    if (!Array.isArray(steps)) throw new Error('Prototyp-Plan passt nicht zum Modell');
    let o = value;
    for (const st of steps) o = stepInto(o, st);
    const proto = typeof o === 'object' && o !== null ? Object.getPrototypeOf(o) : undefined;
    if (proto !== Object.prototype && proto !== null) throw new Error('Prototyp-Plan passt nicht zum Modell');
    Object.setPrototypeOf(o, null);
  }
  return value;
}

export function internTexts(value) {
  const pool = new Map();
  const same = (s) => { const p = pool.get(s); if (p !== undefined) return p; pool.set(s, s); return s; };
  const seen = new Set();
  const stack = [value];
  while (stack.length) {
    const o = stack.pop();
    if (typeof o !== 'object' || o === null || seen.has(o)) continue;
    seen.add(o);
    const proto = Object.getPrototypeOf(o);
    if (LEAF_PROTOS.has(proto)) continue;
    if (proto === Map.prototype) { for (const [k, v] of o) stack.push(k, v); continue; }
    if (proto === Set.prototype) { for (const v of o) stack.push(v); continue; }
    if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { const v = o[i]; if (typeof v === 'string') o[i] = same(v); else stack.push(v); } continue; }
    for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === 'string') { if (k !== '__proto__') o[k] = same(v); } else stack.push(v); }
  }
  return value;
}

export function createModelDiskCache({ dir, versions, maxBytes = modelDiskLimits().maxBytes, clock = Date.now, log = () => {}, v8Version = process.versions.v8, fsImpl = fs,
  maxPending = MAX_PENDING, intern = false, pruneAfterMs = PRUNE_AFTER_START_MS, limits = readLimits } = {}) {
  if (!dir) throw new Error('createModelDiskCache: dir fehlt');
  const reason = !(maxBytes > 0) ? 'off' : !versions?.parser ? 'noParserSum' : null;
  const enabled = reason === null;
  const tag = modelDiskTag(versions, v8Version);
  const fileOf = (sha) => path.join(dir, `${sha}.${tag}.mdl`);
  const queue = [];
  let running = null;
  let scheduled = false;
  let gen = 0;
  let waiters = [];
  let stopped = null;
  const stats = { hits: 0, misses: 0, writes: 0, evicted: 0, broken: 0, skipped: 0, tooLarge: 0 };

  const touch = (file) => { try { const s = clock() / 1000; fs.utimesSync(file, s, s); } catch { } };
  const remove = (file) => { try { fs.rmSync(file, { force: true }); return true; } catch { return false; } };
  const drop = (file, e) => {
    stats.broken++; stats.misses++;
    log(e);
    remove(file);
    return null;
  };

  function read(sha, { size } = {}) {
    if (!enabled) return null;
    const file = fileOf(sha);
    const lim = limits(size);
    let raw;
    try {
      const st = fsImpl.statSync(file);
      if (st.size > lim.file) return drop(file, new Error(`Datei zu groß (${st.size} Bytes): ${file}`));
      raw = fsImpl.readFileSync(file);
    } catch (e) {
      stats.misses++;
      if (!MISSING.has(e?.code)) log(e);
      return null;
    }
    try {
      const o = v8.deserialize(zlib.gunzipSync(raw, { maxOutputLength: lim.raw }));
      raw = null;
      if (o?.f !== MODEL_DISK_FORMAT || o.tag !== tag || o.sha !== sha || o.value === undefined) throw new Error(`Kopf passt nicht: ${file}`);
      restorePlan(o.value, o.plan);
      if (intern) internTexts(o.value);
      touch(file);
      stats.hits++;
      return o.value;
    } catch (e) {
      return drop(file, e);
    }
  }

  function store(sha, value, { size } = {}) {
    if (!enabled || stopped) return false;
    const file = fileOf(sha);
    if (running?.file === file || queue.some((j) => j.file === file)) return false;
    if (queue.length >= maxPending) { stats.skipped++; return false; }
    queue.push({ file, sha, value, size });
    schedule();
    return true;
  }

  function schedule() {
    if (scheduled || running) return;
    scheduled = true;
    setImmediate(pump);
  }
  function wake() { const w = waiters; waiters = []; for (const r of w) r(); }
  function done() {
    running = null;
    if (queue.length) schedule(); else wake();
  }

  function pump() {
    scheduled = false;
    if (running) return;
    const job = queue.shift();
    if (!job) { wake(); return; }
    running = job;
    const mine = gen;
    let raw;
    try {
      const plan = protoPlan(job.value);
      raw = v8.serialize({ f: MODEL_DISK_FORMAT, tag, sha: job.sha, plan, value: job.value });
    } catch (e) { log(e); done(); return; }
    job.value = null;
    if (raw.length > limits(job.size).raw) {
      stats.tooLarge++;
      log(new Error(`Modell zu groß zum Ablegen (${raw.length} Bytes serialisiert): ${job.file}`));
      done();
      return;
    }
    zlib.gzip(raw, { level: 1 }, (err, gz) => {
      raw = null;
      if (err) log(err);
      else if (mine === gen && !stopped) write(job.file, gz);
      done();
    });
  }

  function stop(e) {
    stopped = e.code;
    queue.length = 0;
    log(new Error(`Schreiben bis zum Neustart abgeschaltet (${e.code}): ${e.message}`));
  }

  function write(file, gz) {
    const tmp = `${file}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      fsImpl.mkdirSync(dir, { recursive: true });
      fsImpl.writeFileSync(tmp, gz);
    } catch (e) {
      remove(tmp);
      if (STOP_CODES.has(e?.code)) stop(e); else log(e);
      return;
    }
    try {
      renameSync(tmp, file, { maxMs: RENAME_MAX_MS, log });
    } catch (e) {
      remove(tmp);
      if (DISK_FULL.has(e?.code)) stop(e); else log(e);
      return;
    }
    touch(file);
    stats.writes++;
    prune(file);
  }

  function settle() {
    if (!running && !queue.length) return Promise.resolve();
    return new Promise((resolve) => { waiters.push(resolve); });
  }

  function prune(keep = null) {
    let names;
    try { names = fs.readdirSync(dir); } catch { return; }
    const own = [];
    const foreign = [];
    const t = clock();
    for (const name of names) {
      const tmp = TMP_RE.test(name);
      const m = tmp ? null : NAME_RE.exec(name);
      if (!tmp && !m) continue;
      const file = path.join(dir, name);
      let st;
      try { st = fs.statSync(file); } catch { continue; }
      if (tmp) { if (t - st.mtimeMs > STRAY_TMP_MS) remove(file); continue; }
      const x = { file, size: st.size, at: st.mtimeMs };
      if (m[1] === tag) own.push(x);
      else if (t - st.mtimeMs > FOREIGN_MS) remove(file);
      else foreign.push(x);
    }
    let total = [...own, ...foreign].reduce((a, x) => a + x.size, 0);
    const byAge = (a, b) => a.at - b.at;
    for (const x of [...foreign.sort(byAge), ...own.sort(byAge)]) {
      if (total <= maxBytes) break;
      if (x.file === keep) continue;
      if (remove(x.file)) { total -= x.size; stats.evicted++; }
    }
  }

  function usage() {
    let files = 0; let bytes = 0;
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!NAME_RE.test(name)) continue;
        try { bytes += fs.statSync(path.join(dir, name)).size; files++; } catch { }
      }
    } catch { }
    return { files, bytes, maxBytes, enabled, ...(reason && { reason }) };
  }

  function clear() {
    gen++;
    queue.length = 0;
    let files = 0; let bytes = 0;
    let names = [];
    try { names = fs.readdirSync(dir); } catch { }
    for (const name of names) {
      const model = NAME_RE.test(name);
      if (!model && !TMP_RE.test(name)) continue;
      const file = path.join(dir, name);
      try { const st = fs.statSync(file); fs.rmSync(file, { force: true }); if (model) { files++; bytes += st.size; } } catch { }
    }
    return { files, bytes };
  }

  if (enabled && pruneAfterMs > 0) setTimeout(() => { try { prune(); } catch (e) { log(e); } }, pruneAfterMs).unref?.();

  return { enabled, reason, tag, dir, hashOf: modelDiskHash, fileOf, read, store, settle, prune, usage, clear, stats, get stopped() { return stopped; }, get pending() { return queue.length + (running ? 1 : 0); } };
}
