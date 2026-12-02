import { initialValues, paramDefaults, restoreValues, fmt } from './logic.js';
import { activeParamRefs } from './active-refs.js';
import { checkValue, valueWarning } from './upgrade.js';
import { paramStored, zeroTerminated } from './charset.js';
import { comKey } from './group-addresses.js';
import { unpadIds, resolveModelKey } from './id-zeros.js';
import { colorRepair } from './format.js';

export { unpadIds, resolveModelKey };

export { activeParamRefs };

const floatNumber = (v) => { const s = String(v ?? '').trim(); return s === '' ? NaN : Number(s); };

export function etsFloat(value) {
  const n = floatNumber(value);
  if (!Number.isFinite(n)) return String(value ?? '');
  const [mant, e] = (n === 0 ? 0 : n).toExponential(15).split('e');
  const exp = Number(e);
  return `${mant}E${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(3, '0')}`;
}

export const paramType = (model, ref) => model?.types?.[model?.params?.[ref]?.type];

export function paramLabel(model, values, ref) {
  const p = model?.params?.[ref];
  if (!p) return ref;
  const shown = fmt(model, values, p.text, p.tpr);
  return shown.trim() ? shown : (p.name || ref);
}

export function importValue(type, value) {
  const s = String(value ?? '');
  if (type?.kind !== 'float') return s;
  const n = floatNumber(s);
  return Number.isFinite(n) ? String(n) : s;
}

export const exportValue = (type, value) => (type?.kind === 'float' ? etsFloat(value) : (type?.kind === 'color' ? colorRepair(value) : null) ?? String(value ?? ''));

export function sameParamValue(type, a, b) {
  if (a === b) return true;
  if (type?.kind !== 'float') return false;
  const x = floatNumber(a);
  return Number.isFinite(x) && x === floatNumber(b);
}

export function importDeviceValues(model, device, { defaults = initialValues(model), charset } = {}) {
  const params = device.parameters ?? [];
  const stats = { instances: params.length, matched: 0, applied: 0, unknown: 0, invalid: 0, skipped: 0, warnings: 0 };
  const unknown = [];
  const invalid = [];
  const saved = {};
  const warnings = [];
  const zeroTerminate = zeroTerminated(model);
  for (const p of params) {
    const key = resolveModelKey(model.params, p.ref) ?? p.ref;
    const mp = model.params[key];
    if (!mp) { stats.unknown++; unknown.push(p.refId); continue; }
    stats.matched++;
    const type = model.types?.[mp.type];
    const why = checkValue(type, p.value);
    if (why) { stats.invalid++; invalid.push({ ref: p.refId, value: p.value, reason: why }); continue; }
    stats.applied++;
    const value = importValue(type, p.value);
    if (!Object.hasOwn(saved, key)) saved[key] = value;
    const reason = valueWarning(type, value, undefined, { charset, stored: paramStored(model, key), zeroTerminate });
    if (reason) warnings.push({ ref: p.refId, value, reason });
  }
  const values = restoreValues(model, saved, { base: paramDefaults(model) });
  const out = {};
  for (const [k, v] of Object.entries(values)) if (!sameParamValue(paramType(model, k), v, defaults[k])) out[k] = v;
  stats.warnings = warnings.length;
  return { values: out, stats, unknown, invalid, warnings };
}

const hasOverride = (c) => Object.keys(c.flags ?? {}).length > 0 || !!(c.datapointType || c.priority || c.description);

export function importDeviceLinks(model, appId, device, gaIds, { keyFallback = false } = {}) {
  const coms = device.comObjects ?? [];
  const stats = { instances: coms.length, skipped: 0, linkedComs: 0, links: 0, unknownCom: 0, missingGa: 0, overrides: 0 };
  const unknownComs = [];
  const links = {};
  const byOid = new Map();
  let byOidZero = null;
  for (const c of Object.values(model?.coms ?? {})) {
    if (!byOid.has(c.oid)) byOid.set(c.oid, c);
  }
  const zeroOid = (oid) => {
    if (!byOidZero) {
      byOidZero = new Map();
      for (const c of Object.values(model?.coms ?? {})) if (!byOidZero.has(unpadIds(c.oid))) byOidZero.set(unpadIds(c.oid), c);
    }
    return byOidZero.get(unpadIds(oid));
  };
  for (const c of coms) {
    if (hasOverride(c)) stats.overrides++;
    if (!c.links?.length) continue;
    const co = model?.coms?.[resolveModelKey(model?.coms, `${appId}_${c.ref}`)] ?? byOid.get(`${appId}_${c.comKey}`)
      ?? zeroOid(`${appId}_${c.comKey}`);
    const key = co ? comKey(appId, co.oid) : keyFallback && !model ? c.comKey ?? null : null;
    if (!key) { stats.unknownCom++; unknownComs.push(c.refId); continue; }
    const ordered = c.send ? [c.send, ...c.links.filter((g) => g !== c.send)] : c.links;
    const list = links[key] ?? [];
    let any = false;
    for (const g of ordered) {
      const id = gaIds.get(g);
      if (!id) { stats.missingGa++; continue; }
      any = true;
      if (!list.includes(id)) list.push(id);
    }
    if (any) { links[key] = list; stats.linkedComs++; }
  }
  stats.links = Object.values(links).reduce((n, l) => n + l.length, 0);
  return { links, stats, unknownComs };
}
