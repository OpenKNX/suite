import { specDpts, dptInfo, dptRange, dptParse, normalizeDpt, koSizeOf } from '../../../shared/core/dpt-spec.js';
import { compareDpt } from '../../../shared/core/dpt.js';
import { dptExample } from './bus-values.js';

const VALUES_MAX = 32;
const SCENE_MAINS = new Set([17, 18, 26]);

function specValues(text) {
  const parts = String(text ?? '').split(';').map((p) => /^\s*(\d+)\s*=\s*(\S.*?)\s*$/.exec(p));
  return parts.every(Boolean) ? parts.map((m) => ({ value: Number(m[1]), name: m[2] })) : null;
}

function rowOf(id, entry) {
  const info = dptInfo(id);
  const [main, sub] = dptParse(id);
  const range = SCENE_MAINS.has(main) ? { min: 1, max: 64 } : sub === undefined ? null : dptRange(id);
  const values = entry?.values?.length ? entry.values.map((v) => ({ value: v.value, name: v.text })) : specValues(info?.values);
  const example = sub === undefined ? null : dptExample(id);
  const name = info?.name?.replace(/^DPT_/, '');
  const label = entry?.text && entry.text !== entry.number ? entry.text : undefined;
  const size = info?.size ?? koSizeOf(entry?.bits);
  return {
    id,
    out: {
      number: sub === undefined ? `${main}.*` : normalizeDpt(id, 'number'),
      ...(name && { name }), ...(label && { label }), ...(size && { size }), ...(info?.format && { format: info.format }),
      ...(info?.unit && { unit: info.unit }),
      ...(range && range.min !== null && range.max !== null && { range: { min: range.min, max: range.max } }),
      ...(values && { values: values.slice(0, VALUES_MAX), ...(values.length > VALUES_MAX && { values_truncated: true }) }),
      ...(example && { example }),
    },
  };
}

export function dptRows(master = []) {
  const byId = new Map(master.filter((e) => dptParse(e.id)).map((e) => [e.id, e]));
  const ids = new Set(byId.keys());
  for (const { id } of specDpts()) {
    ids.add(id);
    ids.add(normalizeDpt(dptParse(id).slice(0, 1)));
  }
  return [...ids].map((id) => ({ id })).sort(compareDpt).map(({ id }) => rowOf(id, byId.get(id)));
}

export function filterDpts(rows, search) {
  const s = String(search ?? '').trim();
  if (!s) return rows;
  const main = /^(?:DPT-)?(\d+)(?:\.\*)?$/i.exec(s);
  if (main) return rows.filter((r) => dptParse(r.id)[0] === Number(main[1]));
  const sub = dptParse(s.toUpperCase());
  if (sub?.length === 2) return rows.filter((r) => r.id === normalizeDpt(sub));
  const norm = (x) => String(x ?? '').toLowerCase().replace(/[\s_-]+/g, '');
  const q = norm(s);
  return rows.filter((r) => norm(r.out.name).includes(q) || norm(r.out.label).includes(q));
}
