import { calcJob, sameOutput, acceptValue } from './inline.js';

const INDEX = Symbol('calcIndex');
const DERIVE = Symbol('calcDerive');
const DERIVE_RUN = Symbol('calcDeriveRunnable');
const memo = (model, key, make) => {
  if (!Object.hasOwn(model, key)) Object.defineProperty(model, key, { value: make() });
  return model[key];
};

export function calcIndex(model) {
  return memo(model, INDEX, () => {
    const idx = new Map();
    for (const c of model.calcs ?? []) {
      for (const side of ['L', 'R']) {
        for (const r of c[side] ?? []) {
          if (!model.params?.[r.ref]) continue;
          const list = idx.get(r.ref) ?? idx.set(r.ref, []).get(r.ref);
          if (!list.some((x) => x.calc === c)) list.push({ calc: c, side });
        }
      }
    }
    return idx;
  });
}

const dirOfSide = (side) => (side === 'L' ? 'lr' : 'rl');
const outputsOf = (calc, dir) => (dir === 'lr' ? calc.R : calc.L) ?? [];

function topo(model, nodes) {
  const idx = calcIndex(model);
  const byCalc = new Map(nodes.map((n, i) => [n.calc, i]));
  const succ = nodes.map(() => new Set());
  const indeg = nodes.map(() => 0);
  nodes.forEach((n, i) => {
    for (const r of outputsOf(n.calc, n.dir)) {
      for (const hit of idx.get(r.ref) ?? []) {
        const j = hit.calc !== n.calc ? byCalc.get(hit.calc) : undefined;
        if (j === undefined || nodes[j].dir !== dirOfSide(hit.side) || succ[i].has(j)) continue;
        succ[i].add(j);
        indeg[j]++;
      }
    }
  });
  const order = [];
  const ready = nodes.map((_, i) => i).filter((i) => !indeg[i]);
  while (ready.length) {
    ready.sort((a, b) => a - b);
    const i = ready.shift();
    order.push(nodes[i]);
    for (const j of succ[i]) if (!--indeg[j]) ready.push(j);
  }
  const cyclic = nodes.filter((_, i) => indeg[i] > 0).map((n) => n.calc);
  return { order, cyclic };
}

export function planCalcs(model, triggers, skip = new Set()) {
  const idx = calcIndex(model);
  const nodes = [];
  const seen = new Map();
  const add = (calc, dir) => {
    if (skip.has(calc) || seen.has(calc) || !calc[dir]) return;
    seen.set(calc, dir);
    nodes.push({ calc, dir });
  };
  for (const ref of triggers) for (const hit of idx.get(ref) ?? []) add(hit.calc, dirOfSide(hit.side));
  for (let i = 0; i < nodes.length; i++) {
    for (const r of outputsOf(nodes[i].calc, nodes[i].dir)) for (const hit of idx.get(r.ref) ?? []) if (hit.calc !== nodes[i].calc) add(hit.calc, dirOfSide(hit.side));
  }
  return topo(model, nodes);
}

export function derivePlan(model, { runnable = false } = {}) {
  return memo(model, runnable ? DERIVE_RUN : DERIVE, () => {
    const stored = (r) => !!model.memParams?.[model.params?.[r.ref]?.pid];
    const known = new Set();
    for (const c of model.calcs ?? []) for (const r of [...(c.L ?? []), ...(c.R ?? [])]) if (model.params?.[r.ref] && stored(r)) known.add(r.ref);
    const dirs = new Map();
    const blocked = new Set();
    for (let changed = true; changed;) {
      changed = false;
      for (const c of model.calcs ?? []) {
        if (dirs.has(c) || blocked.has(c)) continue;
        const L = c.L ?? [], R = c.R ?? [];
        const sL = L.some(stored), sR = R.some(stored);
        if (sL && sR) { blocked.add(c); continue; }
        const kL = L.some((r) => known.has(r.ref)), kR = R.some((r) => known.has(r.ref));
        const dir = kL && !sR ? 'lr' : kR && !sL ? 'rl' : null;
        if (!dir) continue;
        if (!c[dir] || (runnable && !isRunnable(model, c[dir]))) { blocked.add(c); continue; }
        dirs.set(c, dir);
        for (const r of outputsOf(c, dir)) if (model.params?.[r.ref]) known.add(r.ref);
        changed = true;
      }
    }
    const nodes = (model.calcs ?? []).filter((c) => dirs.has(c)).map((calc) => ({ calc, dir: dirs.get(calc) }));
    const { order, cyclic } = topo(model, nodes);
    const derived = new Set(order.flatMap((n) => outputsOf(n.calc, n.dir).map((r) => r.ref)).filter((r) => model.params?.[r]));
    return { order, cyclic, derived, skipped: (model.calcs ?? []).filter((c) => !dirs.has(c)) };
  });
}

export const isRunnable = (model, t) => typeof t?.code === 'string' || (typeof t?.fn === 'string' && !!t.fn && typeof model.script === 'string' && !!model.script);

export const hasRunnableCalcs = (model) => (model.calcs ?? []).some((c) => isRunnable(model, c.rl) || isRunnable(model, c.lr));

export const hasInlineCalcs = (model) => (model.calcs ?? []).some((c) => typeof c.rl?.code === 'string' || typeof c.lr?.code === 'string');

export function calcSnapshot(model, values) {
  const out = new Map();
  for (const ref of calcIndex(model).keys()) out.set(ref, values[ref]);
  return out;
}
export const changedSince = (before, values) => [...before].filter(([ref, v]) => values[ref] !== v).map(([ref]) => ref);

export function runDerived(model, values, exec) {
  const out = new Map();
  if (!exec || !model.calcs?.length) return out;
  for (const { calc, dir } of derivePlan(model, { runnable: true }).order) {
    const job = calcJob(model, calc, dir, values);
    if (!job) continue;
    const res = exec(job);
    if (!Array.isArray(res) || res.length !== job.outRefs.length) continue;
    job.outRefs.forEach((ref, i) => {
      const nv = acceptValue(res[i]);
      if (nv === null || sameOutput(model, ref, values[ref], nv)) return;
      values[ref] = nv;
      out.set(ref, nv);
    });
  }
  return out;
}
