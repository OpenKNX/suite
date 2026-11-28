import { onDropMemory } from './derive.js';

export const PARSED_FACTOR = 25;
export const TEMPLATE_FACTOR = 18;
export const TEMPLATE_DISK_FACTOR = 25;
export const TEMPLATE_LOCALIZED_FACTOR = 11;
const DEFAULT_MB = 160;
const DEFAULT_IDLE_MS = 2 * 60_000;
const SWEEP_MS = 30_000;

export function modelCacheLimits(env = process.env) {
  const mb = Number(env.OPENKNX_MODEL_CACHE_MB);
  const idle = Number(env.OPENKNX_MODEL_CACHE_IDLE_S);
  return { maxBytes: (Number.isFinite(mb) && mb >= 0 ? mb : DEFAULT_MB) * 1048576, idleMs: Number.isFinite(idle) && idle > 0 ? idle * 1000 : DEFAULT_IDLE_MS };
}

export class ModelCache {
  constructor({ maxBytes, idleMs, clock = Date.now } = modelCacheLimits()) {
    this.maxBytes = maxBytes;
    this.idleMs = idleMs;
    this.clock = clock;
    this.map = new Map();
    this.bytes = 0;
    this.timer = null;
    this.stats = { hits: 0, misses: 0, evicted: 0 };
    const ref = new WeakRef(this);
    onDropMemory((prj) => { ref.deref()?.dropProject(prj); });
  }

  get size() { return this.map.size; }
  keys() { return this.map.keys(); }
  has(key) { return this.map.has(key); }
  peek(key) { return this.map.get(key)?.value; }

  get(key) {
    const e = this.map.get(key);
    if (!e) { this.stats.misses++; return undefined; }
    e.at = this.clock();
    this.map.delete(key);
    this.map.set(key, e);
    this.stats.hits++;
    return e.value;
  }

  set(key, value, bytes = 0) {
    this.delete(key, { children: false });
    this.map.set(key, { value, bytes, at: this.clock() });
    this.bytes += bytes;
    this.evict(key);
    this.arm();
    return this;
  }

  delete(key, { children = true } = {}) {
    const e = this.map.get(key);
    if (e) { this.bytes -= e.bytes; this.map.delete(key); }
    if (children && !key.includes('#')) for (const k of [...this.map.keys()]) if (k.startsWith(`${key}#`)) this.delete(k, { children: false });
    return !!e;
  }

  evict(keep) {
    for (const k of this.map.keys()) {
      if (this.bytes <= this.maxBytes) break;
      if (k === keep) continue;
      this.delete(k, { children: false });
      this.stats.evicted++;
    }
  }

  dropProject(prj) {
    for (const k of [...this.map.keys()]) if (k.startsWith(`${prj}/`)) this.delete(k, { children: false });
  }

  clear() { this.map.clear(); this.bytes = 0; }

  sweep(t = this.clock()) {
    for (const [k, e] of [...this.map]) if (t - e.at >= this.idleMs) this.delete(k, { children: false });
  }

  arm() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.sweep();
      if (this.map.size) this.arm();
    }, Math.min(SWEEP_MS, this.idleMs));
    this.timer.unref?.();
  }
}
