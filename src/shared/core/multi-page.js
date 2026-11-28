import { expand, setValue, atStandard, fmt, renamedText } from './logic.js';
import { checkboxOn } from './format.js';
import { sameParamValue } from './knxproj-values.js';

export function defaultKey(model, n, values = {}) {
  if (n.t === 'p') { const p = model.params?.[n.ref]; return `p|${fmt(model, values, p?.text, p?.tpr)}`; }
  if (n.t === 'sep') return `sep|${(n.hint ?? '').toLowerCase()}|${fmt(model, values, renamedText(model, values, n), n.tpr)}`;
  if (n.t === 'btn') return `btn|${fmt(model, values, renamedText(model, values, n), n.tpr)}`;
  return null;
}

export function valueForRef(model, values, ref, value) {
  const v = String(typeof value === 'function' ? value(ref) : value);
  const ty = model.types?.[model.params?.[ref]?.type];
  if (!ty) return v;
  const num = (x) => (x.trim() === '' ? NaN : Number(x.replace(',', '.')));
  switch (ty.kind) {
    case 'enum': return (ty.enums ?? []).some((e) => e.v === v) ? v : null;
    case 'number': case 'float': case 'time': {
      const n = num(v);
      if (Number.isNaN(n) || (Number.isFinite(ty.min) && n < ty.min) || (Number.isFinite(ty.max) && n > ty.max)) return null;
      if (ty.kind !== 'float' && !Number.isInteger(n)) return null;
      return v;
    }
    case 'checkbox': {
      const n = num(v);
      return Number.isNaN(n) ? null : n === 0 ? '0' : checkboxOn(ty);
    }
    case 'date': {
      const m = /^(\d{4})-(\d{2}-\d{2})$/.exec(v);
      if (!ty.noYear || !m) return v;
      const own = /^(\d{4})-/.exec(values?.[ref] ?? '');
      return `${own ? own[1] : m[1]}-${m[2]}`;
    }
    case 'color': {
      const h = v.replace('#', '');
      if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return v;
      const rgbw = /RGBW/i.test(ty.space || '');
      if (rgbw) return h.length === 8 ? h : `${h}${String(values?.[ref] ?? '').replace('#', '').slice(6, 8) || '00'}`;
      return h.length === 8 ? (/^00$/i.test(h.slice(6)) ? h.slice(0, 6) : null) : h;
    }
    default: return v;
  }
}

export const valueFits = (model, ref, value, values = {}) => valueForRef(model, values, ref, value) !== null;

export function resolveAll(model, values, refs, value, valuesList = null) {
  const out = refs.map((r, i) => valueForRef(model, valuesList?.[i] ?? values, r, value));
  return out.includes(null) ? null : out;
}

export function flatPages(pages) {
  const out = [];
  (function walk(list) { for (const p of list) { out.push(p); walk(p.children); } })(pages);
  return out;
}

function rowsOfPage(model, values, page, keyOf) {
  const rows = [];
  const seen = new Map();
  (function walk(nodes, blocks) {
    for (const n of expand(nodes, values)) {
      if (n.t === 'pb') { if (n.inline && n.access !== 'None') walk(n.children, [...blocks, n]); continue; }
      if (n.t === 'p' && (model.params?.[n.ref]?.access ?? 'None') === 'None') continue;
      if (n.t === 'sep' && n.access === 'None') continue;
      const base = keyOf(model, n, values);
      if (base === null || base === undefined) continue;
      const k = (seen.get(base) ?? 0) + 1;
      seen.set(base, k);
      rows.push({ key: `${base}#${k}`, node: n, blocks });
    }
  })(page.node.children, []);
  return rows;
}

export function matchRows(model, values, pages, { keyOf = defaultKey } = {}) {
  if (!pages || pages.length < 2) return null;
  const per = pages.map((p) => (p.kind === 'ch' ? [] : rowsOfPage(model, p.values ?? values, p, keyOf)));
  const byKey = per.map((rows) => new Map(rows.map((r) => [r.key, r])));
  const rows = [];
  const matched = new Set();
  const refOf = new Map();
  for (const r of per[0]) {
    if (!byKey.every((m) => m.has(r.key))) continue;
    const nodes = byKey.map((m) => m.get(r.key).node);
    rows.push({ key: r.key, nodes, refs: nodes.map((n) => n.ref) });
    matched.add(r.node);
    for (const b of r.blocks) matched.add(b);
    refOf.set(r.node, nodes.map((n) => n.ref));
  }
  return { pages, lead: pages[0], rows, matched, refOf, empty: rows.length === 0 };
}

export const refsAt = (match, n) => match.refOf.get(n) ?? [n.ref];

export const visibleShared = (match, values, nodes) => expand(nodes, values).filter((n) => match.matched.has(n));

export function summaryOf(values, refs, model = null, valuesList = null) {
  const at = (i) => (valuesList?.[i] ?? values)[refs[i]] ?? '';
  const first = at(0);
  const same = (r, i) => {
    const v = at(i);
    if (v === first) return true;
    const ty = model?.types?.[model.params?.[r]?.type];
    if (ty?.kind === 'color') return String(v).replace('#', '').toLowerCase() === String(first).replace('#', '').toLowerCase();
    return !!ty && sameParamValue(ty, v, first);
  };
  return { mixed: refs.some((r, i) => !same(r, i)), value: first };
}

export const anyChanged = (model, defaults, values, refs, valuesList = null) => refs.some((r, i) => !atStandard(model, defaults, r, (valuesList?.[i] ?? values)[r]));

export function setAll(model, values, refs, value) {
  if (refs.length === 1) { setValue(model, values, refs[0], typeof value === 'function' ? value(refs[0]) : value); return true; }
  const out = resolveAll(model, values, refs, value);
  if (!out) return false;
  refs.forEach((r, i) => setValue(model, values, r, out[i]));
  return true;
}

export function nextSelection(cur, id, { ctrl = false, shift = false } = {}, rowIds = []) {
  if (shift) {
    const a = rowIds.indexOf(cur.anchor);
    const b = rowIds.indexOf(id);
    if (a < 0 || b < 0) return { ids: [id], anchor: id, active: id };
    const [from, to] = a < b ? [a, b] : [b, a];
    return { ids: [cur.anchor, ...rowIds.slice(from, to + 1).filter((x) => x !== cur.anchor)], anchor: cur.anchor, active: id };
  }
  if (ctrl) {
    if (!cur.ids.includes(id)) return { ids: [...cur.ids, id], anchor: id, active: id };
    const rest = cur.ids.filter((x) => x !== id);
    if (!rest.length) return { ids: [id], anchor: id, active: id };
    return { ids: rest, anchor: id, active: rest[rest.length - 1] };
  }
  return { ids: [id], anchor: id, active: id };
}

export function nextTableSelection(cur, id, { ctrl = false, shift = false } = {}, rowIds = []) {
  const from = { ids: cur.ids, anchor: cur.anchor ?? cur.ids[0] };
  if (shift && from.ids.length) {
    const a = rowIds.indexOf(from.anchor);
    const b = rowIds.indexOf(id);
    const have = new Set(from.ids);
    if (a < 0 || b < 0) return ctrl ? { ids: have.has(id) ? from.ids : [...from.ids, id], anchor: id, active: id } : { ids: [id], anchor: id, active: id };
    const range = rowIds.slice(Math.min(a, b), Math.max(a, b) + 1);
    return { ids: ctrl ? [...from.ids, ...range.filter((x) => !have.has(x))] : range, anchor: from.anchor, active: id };
  }
  if (ctrl && cur.ids.includes(id) && cur.ids.length === 1) return { ids: [], anchor: id, active: null };
  return nextSelection(from, id, { ctrl, shift: false }, rowIds);
}

export function multiOf(V, flat) {
  const m = V?.multi;
  if (!m || m.active !== V.selected?.params) return null;
  const byId = new Map(flat.map((p) => [p.id, p]));
  const list = m.ids.map((id) => byId.get(id)).filter(Boolean);
  return list.length > 1 ? list : null;
}

export function normalizeMulti(V, flat) {
  const m = V?.multi;
  if (!m) return null;
  const present = new Set(flat.map((p) => p.id));
  const ids = m.ids.filter((id) => present.has(id));
  const gone = !present.has(m.active);
  if (ids.length < 2 || m.active !== V.selected?.params) { V.multi = null; return null; }
  m.ids = ids;
  if (gone) { m.active = ids[ids.length - 1]; V.selected.params = m.active; }
  if (!present.has(m.anchor)) m.anchor = ids[0];
  return multiOf(V, flat);
}

function findPathOf(pages, id, trail = []) {
  for (const p of pages) {
    if (p.id === id) return [...trail, p];
    const f = findPathOf(p.children, id, [...trail, p]);
    if (f) return f;
  }
  return null;
}

export function commonPath(pages, selected) {
  const paths = selected.map((s) => findPathOf(pages, s.id)).filter(Boolean);
  const out = [];
  for (let i = 0; paths.every((p) => p[i]); i++) {
    if (paths.every((p) => p[i].id === paths[0][i].id)) out.push(paths[0][i]); else break;
  }
  return out;
}
