import { setWithCalcs } from '../../../shared/core/calc/plan.js';
import { applyAssigns, restoreValues } from '../../../shared/core/logic.js';
import { sharedInitialValues } from '../../../shared/core/initial-values.js';
import { sameParamValue } from '../../../shared/core/knxproj-values.js';
import { checkValue } from '../../../shared/core/upgrade.js';
import { colorValue, ipValue } from '../../../shared/core/format.js';
import { effectiveCharset, paramStored, patternError, textWarning, zeroTerminated } from '../../../shared/core/charset.js';
import { pageItems } from '../../../shared/core/param-items.js';
import { buildPages, contentPage, hasOwnContent } from '../../../shared/core/model.js';
import { validationsOf, validationJob, validationVerdict, VALIDATION_FAILED } from '../../../shared/core/calc/validations.js';
import { createServerCalc, calcOptionsFor } from '../calc-vm.js';
import { enT } from './common.js';
import { ToolError } from './ids.js';

const ROUNDS = 8;
export const CANDIDATES_MAX = 20;
export const SETTABLE = new Set(['enum', 'number', 'checkbox', 'float', 'time', 'text', 'ip', 'color', 'date']);
const MIN_YEAR = 1900;
const MAX_YEAR = 2999;
export const q = (s) => JSON.stringify(String(s ?? '').slice(0, 120));
export const NO_MODEL = 'The parameters of this device are not available (no application program or unreadable product data).';
export const untrusted = (msg) => new ToolError(msg, { untrusted: true });
const hidden = (msg) => Object.assign(new ToolError(msg), { hidden: true });

const flatPages = (pages) => pages.flatMap((p) => [p, ...flatPages(p.children ?? [])]);

function pageByText(pages, text) {
  const all = flatPages(pages);
  const s = String(text).trim();
  const hits = all.filter((p) => p.id === s);
  const found = hits.length ? hits : all.filter((p) => String(p.title ?? '').toLowerCase() === s.toLowerCase());
  if (found.length > 1) throw untrusted(`Page ${q(s)} is ambiguous; use the page id: ${found.slice(0, CANDIDATES_MAX).map((p) => p.id).join(', ')}.`);
  if (!found.length) throw hidden(`Page ${q(s)} not found (pages can be hidden by the current settings). Use editor_device_params_get to list the pages.`);
  return found[0];
}

export function* shownItems(model, values, page) {
  const pages = buildPages(model, values);
  const scope = page === undefined ? flatPages(pages) : [pageByText(pages, page)];
  const seen = new Set();
  for (const p of scope) {
    const shown = contentPage(p, (x) => hasOwnContent(model, values, x));
    if (seen.has(shown.id)) continue;
    seen.add(shown.id);
    yield pageItems(model, values, shown, { sep: '.' });
  }
}

function findItem(model, values, page, wanted) {
  const items = [];
  for (const list of shownItems(model, values, page)) {
    items.push(...list.filter((x) => x.ref !== undefined));
    if (items.some((x) => x.ref === wanted)) break;
  }
  const byId = items.find((x) => x.ref === wanted);
  if (byId) return byId;
  if (page === undefined) {
    if (model.params[wanted]) throw hidden(`Parameter ${q(wanted)} is not visible with the current settings.`);
    throw new ToolError(`Parameter ${q(wanted)} not found. Without page only parameter ids from editor_device_params_get are accepted.`);
  }
  const low = wanted.toLowerCase();
  for (const key of ['name', 'text']) {
    const hits = [...new Map(items.filter((x) => String(x[key] ?? '').toLowerCase() === low).map((x) => [x.ref, x])).values()];
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw untrusted(`Parameter ${q(wanted)} is ambiguous on this page; use the id: ${hits.slice(0, CANDIDATES_MAX).map((x) => x.ref).join(', ')}.`);
  }
  throw hidden(`Parameter ${q(wanted)} is not visible on this page.`);
}

function dayOf(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= MIN_YEAR && y <= MAX_YEAR && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? m[0] : null;
}

function valueOf(model, item, input, charset, current) {
  const p = model.params[item.ref];
  const type = model.types[p?.type];
  if (item.readOnly || p?.access === 'None' || p?.access === 'Read') throw untrusted(`Parameter ${q(item.text || item.ref)} is read-only.`);
  if (!type || !SETTABLE.has(type.kind)) throw untrusted(`Parameter ${q(item.text || item.ref)} (type ${type?.kind ?? 'unknown'}) cannot be set over MCP; change it in the editor.`);
  let value = String(input);
  if (type.kind === 'enum') {
    const options = item.options ?? (type.enums ?? []).map((e) => ({ value: String(e.v), text: e.text }));
    let hit = options.find((o) => String(o.value) === value);
    if (!hit) {
      const same = options.filter((o) => String(o.text ?? '').toLowerCase() === value.trim().toLowerCase());
      if (same.length === 1) [hit] = same;
    }
    if (!hit) throw untrusted(`Value ${q(value)} is not a choice of ${q(item.text || item.ref)}. Choices: ${options.slice(0, CANDIDATES_MAX).map((o) => `${o.value} = ${q(o.text)}`).join(', ')}.`);
    return { value: String(hit.value) };
  }
  const refuse = (hint) => untrusted(`Value ${q(input)} for ${q(item.text || item.ref)} is not allowed: ${hint}.`);
  if (type.kind === 'ip') {
    const ip = ipValue(type, value);
    if (ip === null) throw refuse(type.version === 'IPv6' ? 'an IPv6 address is needed' : 'an IPv4 address such as 192.168.1.1 is needed');
    return { value: ip };
  }
  if (type.kind === 'color') {
    let hex = value.trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(hex)) hex = [...hex].map((x) => x + x).join('');
    if (!/^[0-9a-f]{6}$/i.test(hex)) throw refuse('a color "#RRGGBB" is needed');
    return { value: colorValue(current, `#${hex.toLowerCase()}`) };
  }
  if (type.kind === 'date') {
    const day = dayOf(value);
    if (!day) throw refuse(`a date "YYYY-MM-DD" between ${MIN_YEAR} and ${MAX_YEAR} is needed`);
    return { value: day };
  }
  if (type.kind !== 'text') value = value.trim().replace(',', '.');
  const problem = checkValue(type, value, enT);
  if (problem) throw untrusted(`Value ${q(input)} for ${q(item.text || item.ref)} is not allowed: ${problem}.`);
  if (type.kind !== 'text') return { value: String(Number(value)) };
  const wrong = patternError(type, value, model, 'does not match the input pattern');
  if (wrong) throw untrusted(`Value ${q(input)} for ${q(item.text || item.ref)} is not allowed: ${wrong}`);
  const warning = textWarning(value, Number.isFinite(type.size) ? Math.floor(type.size / 8) : undefined, charset, { t: enT, stored: paramStored(model, item.ref), zeroTerminate: zeroTerminated(model) });
  return { value, ...(warning && { warning }) };
}

const uncheckable = (name) => untrusted(`Parameter ${q(name)} is checked by a validation script of the application, which cannot be run here. Change it in the editor.`);

function validate(model, cur, item, value, input, exec) {
  const type = model.types[model.params[item.ref].type];
  if (!model.script || (cur[item.ref] !== undefined && (cur[item.ref] === value || sameParamValue(type, cur[item.ref], value)))) return false;
  let open = false;
  for (const v of validationsOf(model, item.ref)) {
    const job = validationJob(model, cur, v, item.ref, value);
    if (!job || !exec) throw uncheckable(item.text || item.ref);
    const out = exec(job);
    if (out === undefined) { open = true; continue; }
    const verdict = validationVerdict(out);
    if (!verdict) throw uncheckable(item.text || item.ref);
    if (!verdict.ok) {
      const message = (verdict.message || enT(VALIDATION_FAILED)).trim();
      throw Object.assign(untrusted(`The application rejects value ${q(input)} for ${q(item.text || item.ref)}: ${message}${/[.!?]$/.test(message) ? '' : '.'}`), { retry: true });
    }
  }
  return open;
}

export function followModules(projects, prj, dev, model, cur, tooMany) {
  const next = projects.deviceParamModel(prj, dev, { values: cur });
  if (!next || next.model === model) return { model, cur };
  const had = new Set((model.allocatorErrors ?? []).map((e) => JSON.stringify(e)));
  if ((next.model.allocatorErrors ?? []).some((e) => !had.has(JSON.stringify(e)))) throw tooMany();
  return { model: next.model, cur: restoreValues(next.model, cur, { base: sharedInitialValues(next.model) }) };
}

export function storedChanges(old, before, model, cur) {
  const defaults = sharedInitialValues(model);
  const stored = { ...(old?.values ?? {}) };
  const changed = [];
  for (const [ref, v] of Object.entries(cur)) {
    if (v === before[ref] || !model.params[ref]) continue;
    if (v === defaults[ref] || sameParamValue(model.types[model.params[ref].type], v, defaults[ref])) delete stored[ref];
    else stored[ref] = v;
    if (before[ref] !== undefined) changed.push(ref);
  }
  return { stored, changed };
}

export function createParamPlanner({ projects, calcSpawn, settingCharset = () => undefined }) {
  let serverCalc = null;
  const calcOf = () => (serverCalc ??= createServerCalc(calcOptionsFor(calcSpawn)));

  function run(prj, dev, data, { page, changes }, exec, charset) {
    let { model } = data;
    let cur = data.values;
    const warnings = [];
    const computed = new Set();
    let unsafe = 0;
    let unchecked = null;
    const queue = changes.map((change, at) => ({ change, at }));
    const set = [];
    let waiting = 0;
    const failed = (e, at) => (e instanceof ToolError ? new ToolError(`changes[${at}]: ${e.message} Nothing was changed.`, { untrusted: e.untrusted, failed: e.failed }) : e);
    function apply(change, item) {
      const { value, warning } = valueOf(model, item, change.value, charset, cur[item.ref]);
      if (validate(model, cur, item, value, change.value, exec)) unchecked ??= item.text || item.ref;
      if (warning) warnings.push({ parameter: item.ref, warning });
      const r = setWithCalcs(model, cur, [{ to: item.ref, value }], exec);
      if (r.failed.length) throw untrusted(`A calculation of the application rejects value ${q(change.value)} for ${q(item.text || item.ref)}.`);
      unsafe += r.skipped.length;
      set.push({ ref: item.ref, value });
      for (const ref of r.computed) computed.add(ref);
      cur = r.cur;
      applyAssigns(model, cur);
      ({ model, cur } = followModules(projects, prj, dev, model, cur, () => untrusted(`Value ${q(change.value)} is not possible: the application has no room for that many module instances.`)));
    }
    while (queue.length) {
      const next = queue.shift();
      const { change, at } = next;
      try {
        apply(change, findItem(model, cur, change.page ?? page, change.parameter.trim()));
        waiting = 0;
      } catch (e) {
        if (!(e.hidden || e.retry) || ++waiting > queue.length) throw failed(e, at);
        queue.push(next);
      }
    }
    return { model, cur, warnings, computed, unsafe, unchecked, set };
  }

  return async function plan(prj, dev, args) {
    const data = projects.deviceParamModel(prj, dev);
    if (!data) throw new ToolError(NO_MODEL);
    const old = projects.getDeviceState(prj, dev);
    const charset = effectiveCharset(data.model, { project: projects.readProjectShared(prj), setting: settingCharset() }).charset;
    let session = null;
    let out;
    try {
      if (data.model.calcs?.length || (data.model.validations?.length && data.model.script)) session = calcOf().session({ lang: data.lang, script: data.model.script ?? '', change: true });
      for (let round = 1; ; round++) {
        let error = null;
        try { out = run(prj, dev, data, args, session?.execChange ?? null, charset); } catch (e) { error = e; }
        if (session?.pending && round <= ROUNDS) {
          try { await session.fill(); continue; } catch { throw new ToolError('The scripts of this application could not be run; nothing was changed. Change the parameter in the editor.', { failed: true }); }
        }
        if (error) throw error;
        break;
      }
    } finally { session?.close(); }
    if (out.unsafe) throw new ToolError('A calculation of this application cannot be run safely here; nothing was changed. Change the parameter in the editor.');

    if (out.unchecked !== null) throw new ToolError(`${uncheckable(out.unchecked).message} Nothing was changed.`, { untrusted: true });

    const { model: finalModel, cur } = out;
    const before = data.values;
    const { stored, changed } = storedChanges(old, before, finalModel, cur);
    const deviations = out.set.filter(({ ref, value }) => {
      const type = finalModel.types[finalModel.params[ref]?.type];
      return !finalModel.params[ref] || (cur[ref] !== value && !sameParamValue(type, cur[ref], value));
    }).map(({ ref, value }) => ({ id: ref, requested: value, value: cur[ref] ?? null }));
    return { old, stored, model: data.model, before, after: cur, finalModel, changed, computed: out.computed, warnings: out.warnings, deviations };
  };
}
