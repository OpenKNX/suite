import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { forApps } from '../../../../shared/core/knxproj-products.js';
import { META_VERSION, metaFields, metaStale, ownAppsOnly, readMeta } from '../../../../shared/core/meta.js';
import { colorRepairCandidate } from '../../../../shared/core/format.js';
import { repairColorParameters } from '../../../../shared/core/knxproj-values.js';
import { colorCandidatesByDevice, repairColorBytesByDevice } from '../../knxproj/color-repair.js';
import { late } from './ctx.js';
import { DERIVE_CODE_VERSION, deriveDevice, deriveStructure, deviceDerivedStale, deviceModelFor, ModelDeferred, onDropMemory, READER_VERSION, readDerivedFile, writeDerivedFile, xmlContentHash, xmlDeviceOf } from './derive.js';

const PLAN_CHUNK = 16;
const sha1 = (x) => crypto.createHash('sha1').update(x).digest('hex');

const COLORS_FILE = 'colors-checked.json';
const COLORS_KEY = { kind: 'colors-checked', v: 1, reader: READER_VERSION, code: DERIVE_CODE_VERSION };
function colorSigs(files, devices, stampOf) {
  const cands = new Map();
  for (const x of files?.installations ?? []) for (const [id, list] of colorCandidatesByDevice(x.text ?? '')) cands.set(id, [...(cands.get(id) ?? []), ...list]);
  const out = new Map();
  if (!cands.size) return out;
  for (const d of devices ?? []) {
    const list = d.ets?.id ? cands.get(d.ets.id) : null;
    if (!list || !d.pid || !d.appId) continue;
    const stamp = stampOf(d.pid);
    if (!stamp) continue;
    out.set(d.ets.id, { id: d.id, sig: sha1(`${d.pid}|${stamp}|${d.appId}|${list.map((x) => `${x.refId}=${x.value}`).sort().join('|')}`) });
  }
  return out;
}
function colorsPending({ files, box, devices, stampOf }) {
  const mark = readDerivedFile(box, COLORS_FILE, COLORS_KEY);
  const hash = xmlContentHash(files);
  if (mark?.xml === hash) return { pending: [], write: () => {} };
  const sigs = colorSigs(files, devices, stampOf);
  const pending = [...sigs].filter(([k, x]) => mark?.checked?.[k] !== x.sig).map(([, x]) => x.id);
  return { pending, write: () => writeDerivedFile(box, COLORS_FILE, COLORS_KEY, { xml: hash, checked: Object.fromEntries([...sigs].map(([k, x]) => [k, x.sig])) }) };
}
function noteColorsChecked({ files, box, devices, stampOf }, done) {
  const mark = readDerivedFile(box, COLORS_FILE, COLORS_KEY);
  const sigs = colorSigs(files, devices, stampOf);
  const checked = {};
  let open = false;
  for (const [k, x] of sigs) {
    if (done.has(x.id) || mark?.checked?.[k] === x.sig) checked[k] = x.sig;
    else open = true;
  }
  writeDerivedFile(box, COLORS_FILE, COLORS_KEY, { xml: open ? null : xmlContentHash(files), checked });
}
export function primeColorsCheckedAt({ files, box, devices, stampOf }) {
  if (!box?.dir) return;
  noteColorsChecked({ files, box, devices, stampOf }, new Set(devices.map((d) => d.id)));
}

const FACTS_FAILED_FILE = 'facts-failed.json';
import { isEntry, rawPath, readJson, writeJson } from './io.js';

export function createPrepare(ctx) {
  const { prepareChecked, prepareFailed, rekeying, restoring, upgrading, copying, exporting } = ctx;
  const { activeEnsure, activeMissing, boxOf, comFactsOf, couplerCapabilitiesOf, couplerCapsMissing, deviceAppsMissing, dirOf, dptBitsMissing, dptBitsOf, exists, factsMissing, getProduct, localizedTemplate, lockState, primeDeviceApps, productStamp, proxyCandidate,
    readIndexShared, rebuildIndexEntries, repairRawFiles, xmlDevices, xmlLinks, xmlParts } = late(ctx,
    'activeEnsure', 'activeMissing', 'boxOf', 'comFactsOf', 'couplerCapabilitiesOf', 'couplerCapsMissing', 'deviceAppsMissing', 'dirOf', 'dptBitsMissing', 'dptBitsOf', 'exists', 'factsMissing', 'getProduct', 'localizedTemplate', 'lockState', 'primeDeviceApps',
    'productStamp', 'proxyCandidate', 'readIndexShared', 'rebuildIndexEntries', 'repairRawFiles', 'xmlDevices', 'xmlLinks', 'xmlParts');

  function archivedOrUnknown(prj) {
    const file = path.join(dirOf(prj), 'manage.json');
    if (!fs.existsSync(file)) return false;
    try { return JSON.parse(fs.readFileSync(file, 'utf8'))?.archived === true; } catch { return true; }
  }
  const busy = (prj) => rekeying.has(prj) || restoring.has(prj) || upgrading.has(prj) || copying.has(prj) || !!ctx.foreignWork?.(prj) || lockState(prj).locked;
  const failKey = (prj, kind, id, stamp) => `${prj}|${kind}|${id}|${stamp ?? '-'}`;
  const noteFailed = (key) => { prepareFailed.add(key); while (prepareFailed.size > 4096) prepareFailed.delete(prepareFailed.values().next().value); };
  const checkKey = (prj, d, stamp) => `${prj}|${d.id}|${d.pid}|${d.appId}|${stamp}|${READER_VERSION}|${DERIVE_CODE_VERSION}`;
  const noteChecked = (key) => { prepareChecked.add(key); while (prepareChecked.size > 65536) prepareChecked.delete(prepareChecked.values().next().value); };
  const checkedRef = new WeakRef(prepareChecked);
  onDropMemory((prj) => { const set = checkedRef.deref(); if (set) for (const k of [...set]) if (k.startsWith(`${prj}|`)) set.delete(k); });

  function structureOf(prj) {
    const parts = xmlParts(prj);
    return { parts, structure: deriveStructure({ files: parts.files, catalog: parts.catalog, box: parts.box, shared: true }) };
  }

  async function preparePlan(prj) {
    if (!exists(prj) || busy(prj) || archivedOrUnknown(prj)) return null;
    const catalog = readIndexShared(prj).filter((e) => isEntry(e) && metaStale(e) && !prepareFailed.has(failKey(prj, 'cat', e.id, productStamp(prj, e.id)))).map((e) => e.id);
    const devices = [];
    let parts = null;
    let structure = null;
    try { ({ parts, structure } = structureOf(prj)); } catch { }
    let n = 0;
    for (const d of structure?.devices ?? []) {
      if (!d.appId || !d.pid) continue;
      const stamp = productStamp(prj, d.pid);
      if (!stamp || prepareFailed.has(failKey(prj, 'dev', d.id, stamp))) continue;
      const checked = checkKey(prj, d, stamp);
      if (prepareChecked.has(checked)) continue;
      if (++n % PLAN_CHUNK === 0) {
        await nextTurn();
        if (busy(prj)) return null;
      }
      if (deviceDerivedStale({ files: parts.files, structure, device: d, box: parts.box, stamp }) || factsMissing(prj, d) || activeMissing(prj, d)) devices.push({ id: d.id, pid: d.pid, appId: d.appId });
      else noteChecked(checked);
    }
    if (structure) {
      try {
        const c = colorsPending({ files: parts.files, box: parts.box, devices: structure.devices, stampOf: (pid) => productStamp(prj, pid) });
        const have = new Set(devices.map((x) => x.id));
        for (const id of c.pending) {
          const d = structure.devices.find((x) => x.id === id);
          if (!d || have.has(id) || prepareFailed.has(failKey(prj, 'dev', d.id, productStamp(prj, d.pid)))) continue;
          devices.push({ id: d.id, pid: d.pid, appId: d.appId });
        }
        if (!c.pending.length) c.write();
      } catch { }
    }
    const facts = productFactsMissing(prj);
    if (!catalog.length && !devices.length && !facts) return null;
    return { catalog, devices, facts };
  }

  const couplerDevices = (prj) => xmlDevices(prj).filter((x) => proxyCandidate(x));
  const factsFailedKey = (prj) => ({ kind: 'facts-failed', v: 1, reader: READER_VERSION, meta: META_VERSION, src: sha1(readIndexShared(prj).filter(isEntry).map((e) => `${e.id}@${productStamp(prj, e.id) ?? ''}`).sort().join('|')) });
  function productFactsMissing(prj) {
    if (prepareFailed.has(failKey(prj, 'facts', '-', null))) return false;
    try {
      if (readDerivedFile(boxOf(prj), FACTS_FAILED_FILE, factsFailedKey(prj))) return false;
      return dptBitsMissing(prj) || deviceAppsMissing(prj) || couplerCapsMissing(prj, couplerDevices(prj));
    } catch { return false; }
  }
  function noteFactsFailed(prj) {
    noteFailed(failKey(prj, 'facts', '-', null));
    try { writeDerivedFile(boxOf(prj), FACTS_FAILED_FILE, factsFailedKey(prj), true); } catch { }
  }
  const productFactSteps = (prj) => [
    () => dptBitsOf(prj),
    () => primeDeviceApps(prj),
    () => { for (const x of couplerDevices(prj)) couplerCapabilitiesOf(prj, x.pid, x.appId); },
  ];
  function primeProductFacts(prj) {
    for (const step of productFactSteps(prj)) step();
  }

  function colorPlanOf(prj, list, templates) {
    const { parts, structure } = structureOf(prj);
    const out = { plan: new Map(), idOf: new Map(), file: parts.files.installations[0]?.file ?? null, checked: [] };
    for (const x of list) {
      const d = structure.devices.find((y) => y.id === x.id);
      const t = d?.appId ? templates.get(d.appId) : null;
      if (!t) continue;
      out.checked.push(d.id);
      const D = xmlDeviceOf({ files: parts.files, structure, device: d, box: parts.box });
      const params = (D?.parameters ?? []).filter((p) => colorRepairCandidate(p.value));
      if (!params.length) continue;
      const fixed = repairColorParameters(deviceModelFor(t, D), params.map((p) => ({ ...p })));
      if (fixed.length) { out.plan.set(D.id, fixed); out.idOf.set(D.id, d.id); }
    }
    return out;
  }
  function repairColors(prj, { plan, idOf, file }) {
    const none = { fixed: 0, devices: [], mismatch: [] };
    if (!file || !plan.size) return none;
    const { parts } = structureOf(prj);
    let r = null;
    const changed = repairRawFiles(prj, [file], (name, bytes) => { r = repairColorBytesByDevice(bytes, plan); return r.fixed ? r.bytes : null; });
    const mismatch = (r?.mismatch ?? []).map((id) => idOf.get(id) ?? id);
    if (!changed.length) return { ...none, mismatch };
    const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
    const infoFile = rawPath(parts.box, 'import.json');
    const info = readJson(infoFile, parts.box);
    let infoChanged = false;
    for (const c of changed) {
      for (const m of info?.manifest ?? []) if (m.name === c.name && m.in === 'project' && m.sha256 === sha(c.before)) { m.sha256 = sha(c.after); infoChanged = true; }
    }
    if (infoChanged) writeJson(infoFile, info, { backup: false, box: parts.box });
    return { fixed: r.fixed, devices: r.devices.map((id) => idOf.get(id) ?? id), mismatch };
  }

  function prepareDevice(prj, item) {
    const { parts, structure } = structureOf(prj);
    const d = structure.devices.find((x) => x.id === item.id);
    if (!d || d.pid !== item.pid || d.appId !== item.appId) return;
    const stamp = productStamp(prj, d.pid);
    const model = () => {
      const m = localizedTemplate(prj, d.pid, d.appId);
      if (!m) throw new Error('Applikation nicht im Produkt');
      return m;
    };
    const derived = () => deriveDevice({ files: parts.files, structure, device: d, model, box: parts.box, stamp, shared: true });
    let links = null;
    if (deviceDerivedStale({ files: parts.files, structure, device: d, box: parts.box, stamp })) links = derived().links;
    if (factsMissing(prj, d)) {
      links ??= derived().links;
      if (!comFactsOf(prj, { ...d, links }, [], { exact: true, tree: true })) throw new Error('KO-Angaben nicht berechnet');
    }
    if (activeMissing(prj, d) && !activeEnsure(prj, d)) throw new Error('Liste der aktiven KOs nicht berechnet');
  }

  async function runPrepare(prj, plan, { progress = () => {}, signal = null, log = (m) => console.log(m) } = {}) {
    const t0 = performance.now();
    let longestMs = 0;
    const unit = (fn) => { const a = performance.now(); try { return fn(); } finally { longestMs = Math.max(longestMs, performance.now() - a); } };
    const out = { catalog: { done: 0, total: plan.catalog.length, failed: 0, written: 0 }, devices: { done: 0, total: plan.devices.length, failed: 0 }, colors: { fixed: 0, devices: 0 }, interrupted: false };
    const stop = () => { if (signal?.aborted || busy(prj)) out.interrupted = true; return out.interrupted; };
    const report = (step) => progress({ step, done: out[step].done, total: out[step].total });

    const fresh = new Map();
    const readOrder = [];
    if (plan.catalog.length) report('catalog');
    for (const pid of plan.catalog) {
      await nextTurn();
      if (stop()) break;
      const stamp = productStamp(prj, pid);
      try {
        const entry = readIndexShared(prj).find((e) => isEntry(e) && e.id === pid);
        if (entry && metaStale(entry)) {
          const product = unit(() => getProduct(prj, pid));
          if (!product) throw new Error('Produktdatei fehlt');
          readOrder.push(pid);
          await nextTurn();
          unit(() => { const all = metaFields(readMeta(product.zip), product.apps); fresh.set(pid, ownAppsOnly(entry) ? forApps(all) : all); });
        }
      } catch (e) {
        out.catalog.failed++;
        noteFailed(failKey(prj, 'cat', pid, stamp));
        log(`Projekt ${prj}: Kurzfassung ${pid} nicht neu abgeleitet, der Eintrag bleibt unverändert (${e?.message ?? e}).`);
      }
      out.catalog.done++;
      report('catalog');
    }
    if (fresh.size && !busy(prj)) out.catalog.written = unit(() => rebuildIndexEntries(prj, fresh));

    if (!out.interrupted && plan.devices.length) {
      report('devices');
      const groups = new Map();
      for (const x of plan.devices) (groups.get(x.pid) ?? groups.set(x.pid, []).get(x.pid)).push(x);
      const rank = (pid) => { const i = readOrder.indexOf(pid); return i < 0 ? -1 : i; };
      const order = [...groups.keys()].sort((a, b) => rank(b) - rank(a));
      const fail = (x, e) => {
        out.devices.failed++;
        noteFailed(failKey(prj, 'dev', x.id, productStamp(prj, x.pid)));
        log(`Projekt ${prj}: Zwischenspeicher des Geräts ${x.id} nicht neu aufgebaut, das Gerät rechnet beim Öffnen (${e?.message ?? e}).`);
      };
      const colorDone = new Set();
      outer: for (const pid of order) {
        const list = groups.get(pid);
        await nextTurn();
        if (stop()) break;
        const broken = new Map();
        const templates = new Map();
        let productError = null;
        try { if (!unit(() => getProduct(prj, pid))) productError = new Error('Produktdatei fehlt'); } catch (e) { productError = e; }
        for (const appId of new Set(list.map((x) => x.appId))) {
          if (productError) break;
          await nextTurn();
          if (stop()) break outer;
          try { const t = unit(() => localizedTemplate(prj, pid, appId)); if (!t) broken.set(appId, new Error('Applikation nicht im Produkt')); else templates.set(appId, t); } catch (e) { broken.set(appId, e); }
        }
        if (!productError && templates.size && !busy(prj)) {
          let cp = null;
          try { cp = unit(() => colorPlanOf(prj, list, templates)); } catch (e) { log(`Projekt ${prj}: Farbwerte nicht geprüft (${e?.message ?? e}).`); }
          if (cp?.plan.size && (exporting.get(prj) ?? 0) > 0) { out.interrupted = true; break; }
          if (cp) try {
            const r = unit(() => repairColors(prj, cp));
            for (const id of cp.checked) colorDone.add(id);
            if (r.fixed) {
              out.colors.fixed += r.fixed;
              out.colors.devices += r.devices.length;
              log(`Projekt ${prj}: ${r.fixed} Farbwert(e) aus einem älteren Stand auf „RRGGBB“ gebracht (PAR-36), ${r.devices.length} Gerät(e).`);
            }
            if (r.mismatch.length) log(`Projekt ${prj}: Farbwerte von ${r.mismatch.length} Gerät(en) nicht repariert – die XML trägt sie in einer anderen Form als erwartet, sie bleiben unverändert (${r.mismatch.join(', ')}).`);
          } catch (e) { out.colors.failed = (out.colors.failed ?? 0) + 1; log(`Projekt ${prj}: Farbwerte nicht repariert, die XML bleibt unverändert, das nächste Vorbereiten versucht es erneut (${e?.message ?? e}).`); }
        }
        for (const x of list) {
          await nextTurn();
          if (stop()) break outer;
          const known = productError ?? broken.get(x.appId);
          if (known) fail(x, known);
          else {
            try { unit(() => prepareDevice(prj, x)); noteChecked(checkKey(prj, x, productStamp(prj, x.pid))); } catch (e) { fail(x, e); }
          }
          out.devices.done++;
          report('devices');
        }
      }
      if (colorDone.size && !busy(prj)) {
        try { unit(() => { const { parts, structure } = structureOf(prj); noteColorsChecked({ files: parts.files, box: parts.box, devices: structure.devices, stampOf: (p) => productStamp(prj, p) }, colorDone); }); } catch { }
      }
    }
    if (!out.interrupted && !signal?.aborted && !busy(prj) && productFactsMissing(prj)) {
      try {
        for (const step of productFactSteps(prj)) { await nextTurn(); if (stop()) break; unit(step); }
      } catch (e) { log(`Projekt ${prj}: Angaben der Produktdateien nicht gemerkt, das Verknüpfen liest sie selbst (${e?.message ?? e}).`); }
      if (!out.interrupted && productFactsMissing(prj)) noteFactsFailed(prj);
    }
    if (!out.interrupted) {
      await nextTurn();
      if (!signal?.aborted && !busy(prj)) {
        try { unit(() => xmlLinks(prj, { load: false })); } catch (e) {
          if (!(e instanceof ModelDeferred)) log(`Projekt ${prj}: Verknüpfungen nicht zusammengesetzt, das Laden leitet sie ab (${e?.message ?? e}).`);
        }
      }
    }
    const ms = Math.round(performance.now() - t0);
    longestMs = Math.round(longestMs);
    if (out.catalog.done || out.devices.done) {
      log(`Projekt ${prj} vorbereitet: ${out.catalog.done - out.catalog.failed}/${out.catalog.total} Kurzfassungen, ${out.devices.done - out.devices.failed}/${out.devices.total} Geräte (${ms} ms, längste Einheit ${longestMs} ms${out.interrupted ? ', unterbrochen' : ''})`);
    }
    return { ...out, ms, longestMs };
  }

  return { preparePlan, primeProductFacts, runPrepare };
}
