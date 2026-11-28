import { fmt, expand, renamedText, atStandard, evalMemo, requireDeviceModel } from './logic.js';

export const nodeText = (model, values, n, memo) => fmt(model, values, renamedText(model, values, n, memo), n.tpr);

export const realCount = (obj, key) => new Set(Object.values(obj).map((x) => x[key])).size;

export const isBareChannel = (model, values, n) => n.t === 'ch' && !!model?.preEts4
  && n.name === 'Generic' && !n.text && String(n.number ?? '') === '0';

export function textRefsOf(model) {
  if (model._textRefs) return model._textRefs;
  const refs = new Set();
  const add = (r) => { if (r) refs.add(r); };
  for (const p of Object.values(model.params ?? {})) add(p.tpr);
  for (const c of Object.values(model.coms ?? {})) add(c.tpr);
  (function walk(nodes) {
    for (const n of nodes ?? []) {
      add(n.tpr);
      if (n.t === 'choose') add(n.ref);
      if (n.t === 'as') add(n.source);
      for (const k of ['rows', 'cols']) for (const x of n[k] ?? []) add(x?.tpr);
      walk(n.children);
      for (const w of n.whens ?? []) walk(w.children);
    }
  })(model.dynamic);
  Object.defineProperty(model, '_textRefs', { value: refs, configurable: true, enumerable: false });
  return refs;
}

const isPageNode = (n) => n.t === 'ch' || (n.t === 'pb' && !n.inline && n.access !== 'None');

export function menuPaths(model) {
  if (model._menuPaths) return model._menuPaths;
  const out = new Map();
  let seq = 0;
  const place = (ref, pages, hidden, order, label) => {
    if (!ref) return;
    const e = out.get(ref);
    if (!e) { out.set(ref, { pages, count: 1, hidden, ...(order !== undefined ? { order } : {}), ...(label ? { label } : {}) }); return; }
    e.count++;
    if (e.order === undefined && order !== undefined) e.order = order;
    if (e.hidden && !hidden) { e.pages = pages; e.hidden = false; if (label) e.label = label; else delete e.label; }
  };
  const labels = new Map();
  (function walk(nodes, stack, hidden, grid) {
    for (const n of nodes ?? []) {
      if (n.t === 'p') { place(n.ref, stack, hidden || model.params?.[n.ref]?.access === 'None', seq++, grid ? labels.get(grid)?.get(n) : undefined); continue; }
      if (n.t === 'as') { place(n.target, stack, true); place(n.source, stack, true); continue; }
      if (n.t === 'choose') { for (const w of n.whens) walk(w.children, stack, hidden, grid); continue; }
      const off = hidden || (n.t === 'pb' && n.access === 'None');
      if (n.pref) place(n.pref, stack, off || model.params?.[n.pref]?.access === 'None');
      const isGrid = n.t === 'pb' && (n.layout === 'Grid' || n.layout === 'Table');
      if (isGrid) labels.set(n, cellLabels(n));
      if (n.children) walk(n.children, isPageNode(n) && !isBareChannel(model, null, n) ? [...stack, n] : stack, off, isGrid ? n : n.t === 'pb' ? null : grid);
    }
  })(model.dynamic ?? [], [], false, null);
  Object.defineProperty(model, '_menuPaths', { value: out, configurable: true, enumerable: false });
  return out;
}

export function cellLabels(n) {
  const items = [];
  (function flat(list) { for (const it of list ?? []) { if (it.t === 'choose') { for (const w of it.whens) flat(w.children); continue; } items.push(it); } })(n.children);
  const nCols = Math.max(1, n.cols?.length ?? 0);
  let auto = 0;
  const cells = items.map((it) => {
    let r, c;
    if (it.cell) {
      const [rv, cv] = String(it.cell).split(',').map((v) => Math.trunc(Number(v)));
      r = Number.isNaN(rv) || rv < 0 ? 1 : rv;
      c = Math.max(1, cv || 1);
      if (n.rows?.length) r = Math.min(r, n.rows.length);
      if (n.cols?.length) c = Math.min(c, n.cols.length);
    } else { r = Math.floor(auto / nCols) + 1; c = (auto % nCols) + 1; auto++; }
    return { it, r, c };
  });
  const seg = (x) => (x?.text?.trim() ? { text: x.text, ...(x.tpr ? { tpr: x.tpr } : {}) } : null);
  const sepAt = (pred) => cells.filter((x) => x.it.t === 'sep' && x.it.text?.trim() && pred(x)).sort((a, b) => b.r - a.r)[0]?.it;
  const out = new Map();
  for (const x of cells) {
    if (x.it.t !== 'p') continue;
    const col = (n.layout === 'Table' ? seg(n.cols?.[x.c - 1]) : null) ?? seg(sepAt((s) => s.c === x.c && s.r < x.r));
    const row = (n.layout === 'Table' ? seg(n.rows?.[x.r - 1]) : null) ?? (x.c > 1 ? seg(sepAt((s) => s.r === x.r && s.c === 1)) : null);
    const label = col ?? row;
    if (label) out.set(x.it, label);
  }
  return out;
}

export function buildPages(model, values, nodes = model.dynamic) {
  requireDeviceModel(model);
  const memo = evalMemo();
  return model.preEts4 ? displayOrdered(model, values, nodes, memo) : collectPages(model, values, nodes, memo);
}

function collectPages(model, values, nodes, memo) {
  const pages = [];
  for (const n of expand(nodes, values, [], memo)) {
    if (n.t === 'cib' || isBareChannel(model, values, n, memo)) pages.push(...collectPages(model, values, n.children, memo));
    else if (isPageNode(n)) {
      pages.push({ id: n.id, node: n, title: nodeText(model, values, n, memo), icon: n.icon, kind: n.t, children: collectPages(model, values, n.children, memo) });
    }
  }
  return pages;
}

const orderOf = (model, ref) => (ref ? model.params[ref]?.order : undefined);

function displayOrdered(model, values, nodes, memo) {
  const list = [];
  (function flat(ns) {
    for (const n of expand(ns, values, [], memo)) {
      if (n.t === 'cib' || isBareChannel(model, values, n, memo)) flat(n.children);
      else if (n.t === 'ch') { list.push({ n, key: -1, kind: 'pb' }); flat(n.children); }
      else if (n.t === 'pb' && !n.inline) {
        if (n.access !== 'None') list.push({ n, key: orderOf(model, n.pref) ?? 0, kind: 'pb' });
        flat(n.children);
      } else if (n.t === 'p') list.push({ n, key: orderOf(model, n.ref) ?? 0 });
      else if (n.t === 'sep') list.push({ n, key: n.order ?? 0 });
      else if (n.t === 'pb') list.push({ n, key: orderOf(model, n.pref) ?? 0 });
      else if (n.t === 'btn') list.push({ n, key: -1 });
    }
  })(nodes);
  const result = [];
  let cur = null;
  for (const e of list.sort((x, y) => x.key - y.key)) {
    const { n } = e;
    if (e.kind === 'pb') {
      cur = { id: n.id, node: n, title: nodeText(model, values, n, memo), icon: n.icon, kind: 'pb', items: [], seen: new Set() };
      result.push(cur);
    } else if (cur && (n.t !== 'p' || !cur.seen.has(n.ref))) {
      if (n.t === 'p') cur.seen.add(n.ref);
      cur.items.push(n);
    }
  }
  const pages = result.map((p) => ({ id: p.id, node: { ...p.node, children: p.items }, title: p.title, icon: p.icon, kind: 'pb', children: [] }));
  return pages.filter((p) => hasOwnContent(model, values, p));
}

export function buildComTree(model, values, nodes, useFlag, seen = new Set(), counter = { n: 0 }, memo = evalMemo()) {
  requireDeviceModel(model);
  const orders = model.preEts4 ? new Map() : null;
  const tree = comTree(model, values, nodes, useFlag, seen, counter, orders, false, memo);
  if (orders) sortGroups(tree, orders);
  return tree;
}

function comTree(model, values, nodes, useFlag, seen, counter, orders, onlyChannels = false, memo = evalMemo()) {
  const groups = [];
  const objs = [];
  const items = [];
  for (const n of expand(nodes, values, [], memo)) {
    if (n.t === 'co') {
      const c = model.coms[n.ref];
      if (c && !seen.has(c.id)) { seen.add(c.id); objs.push(c); items.push({ obj: c }); }
    } else if (n.t === 'cib' || n.t === 'ch' || n.t === 'pb') {
      const sub = comTree(model, values, n.children, useFlag, seen, counter, orders, onlyChannels, memo);
      const isNode = (n.t === 'ch' && !isBareChannel(model, values, n, memo)) || (n.t === 'pb' && (onlyChannels === 'topo' ? n.coTree : !onlyChannels && (useFlag ? n.coTree : !n.inline)));
      if (isNode && orders && n.t === 'pb') {
        if (sub.objs.length) {
          const g = { key: n.id ?? `g${counter.n++}`, title: nodeText(model, values, n, memo), icon: n.icon, groups: [], objs: sub.objs };
          orders.set(g, orderOf(model, n.pref));
          groups.push(g);
          items.push({ group: g });
        }
        groups.push(...sub.groups);
        items.push(...sub.groups.map((group) => ({ group })));
      } else if (isNode && (sub.objs.length || sub.groups.length || (onlyChannels === 'topo' && n.t === 'ch'))) {
        const g = { key: n.id ?? `g${counter.n++}`, title: nodeText(model, values, n, memo), icon: n.icon, kind: n.t, ...sub };
        orders?.set(g, orderOf(model, n.pref));
        groups.push(g);
        items.push({ group: g });
      } else {
        groups.push(...sub.groups); objs.push(...sub.objs); items.push(...sub.items);
      }
    }
  }
  return { groups, objs, items };
}

export function buildChannelComTree(model, values, nodes = model.dynamic) {
  return comTree(model, values, nodes, false, new Set(), { n: 0 }, null, 'topo');
}

function sortGroups(g, orders) {
  let last = -Infinity;
  const list = g.groups.map((x, i) => { const o = orders.get(x); if (o !== undefined) last = o; return { x, i, o: o ?? last }; });
  g.groups = list.sort((a, b) => (a.o === b.o ? a.i - b.i : a.o - b.o)).map((e) => e.x);
  for (const x of g.groups) sortGroups(x, orders);
}

export const allObjs = (g) => [...g.objs, ...g.groups.flatMap(allObjs)];

export function hasCoTreeFlag(nodes) {
  for (const n of nodes) {
    if (n.coTree) return true;
    if (n.children && hasCoTreeFlag(n.children)) return true;
    if (n.whens && n.whens.some((w) => hasCoTreeFlag(w.children))) return true;
  }
  return false;
}

export function buildChannels(model, values, nodes = model.dynamic, out = [], memo = evalMemo()) {
  if (nodes === model.dynamic) requireDeviceModel(model);
  for (const n of expand(nodes, values, [], memo)) {
    if (n.t === 'ch' && !isBareChannel(model, values, n, memo)) out.push({ id: n.id, number: n.number, name: n.name, title: nodeText(model, values, n, memo), icon: n.icon });
    else if (n.t === 'cib' || n.t === 'ch') buildChannels(model, values, n.children, out, memo);
  }
  return out;
}

export function countComs(model, values, nodes = model.dynamic, seen = new Set(), memo = evalMemo()) {
  if (nodes === model.dynamic) requireDeviceModel(model);
  for (const x of expand(nodes, values, [], memo)) {
    if (x.t === 'co') seen.add(x.ref);
    else if (x.children) countComs(model, values, x.children, seen, memo);
  }
  return seen.size;
}

export function findPage(pages, id) {
  for (const p of pages) {
    if (p.id === id) return p;
    const f = findPage(p.children, id);
    if (f) return f;
  }
}

export function findPath(pages, id, trail = []) {
  for (const p of pages) {
    if (p.id === id) return [...trail, p];
    const f = findPath(p.children, id, [...trail, p]);
    if (f) return f;
  }
  return null;
}

export function findPageOfRef(model, values, ref, pages = buildPages(model, values)) {
  const memo = evalMemo();
  const shown = (nodes) => {
    for (const n of expand(nodes, values, [], memo)) {
      if (n.t === 'p') { if (n.ref === ref && model.params[ref]?.access !== 'None') return true; }
      else if (n.t === 'pb' && n.inline && n.access !== 'None' && shown(n.children ?? [])) return true;
    }
    return false;
  };
  const visit = (list, trail) => {
    for (const p of list) {
      const here = [...trail, p.id];
      if (shown(p.node.children ?? [])) return { id: p.id, path: here, visible: true };
      const f = visit(p.children, here);
      if (f) return f;
    }
    return null;
  };
  const hit = visit(pages, []);
  if (hit) return hit;
  let best = null;
  const walk = (nodes, stack) => {
    for (const n of nodes ?? []) {
      if (n.t === 'p' && n.ref === ref) {
        for (let i = stack.length - 1; i >= 0 && !best; i--) { const path = findPath(pages, stack[i]); if (path) best = { id: stack[i], path: path.map((x) => x.id), visible: false }; }
        if (best) return true;
        continue;
      }
      const next = n.id && (n.t === 'ch' || n.t === 'pb') ? [...stack, n.id] : stack;
      if (walk(n.children, next)) return true;
      for (const w of n.whens ?? []) if (walk(w.children, next)) return true;
    }
    return false;
  };
  walk(model.dynamic, []);
  return best;
}

export function isChanged(model, values, defaults, node, memo = new Map(), ev = evalMemo()) {
  if (memo.has(node)) return memo.get(node);
  let res = false;
  for (const n of expand(node.children ?? [], values, [], ev)) {
    if (n.t === 'p' ? !atStandard(model, defaults, n.ref, values[n.ref]) : (n.children && isChanged(model, values, defaults, n, memo, ev))) { res = true; break; }
  }
  memo.set(node, res);
  return res;
}

export function ownChanged(model, values, defaults, node, ev = evalMemo()) {
  for (const n of expand(node.children ?? [], values, [], ev)) {
    if (n.t === 'p') { if (!atStandard(model, defaults, n.ref, values[n.ref])) return true; }
    else if (n.t === 'pb' && n.inline && ownChanged(model, values, defaults, n, ev)) return true;
  }
  return false;
}

export function isShown(model, values, n, ev) {
  if (n.t === 'p') { const p = model.params[n.ref]; return !!p && p.access !== 'None' && model.types?.[p.type]?.kind !== 'raw'; }
  if (n.t === 'sep') return n.access !== 'None';
  if (n.t === 'btn') return n.access !== 'None';
  if (n.t === 'pb' && n.inline && n.access !== 'None') { ev ??= evalMemo(); return expand(n.children, values, [], ev).some((c) => isShown(model, values, c, ev)); }
  return false;
}

export const hasOwnContent = (model, values, page) => page.kind !== 'ch' && expand(page.node.children, values).some((n) => isShown(model, values, n));
