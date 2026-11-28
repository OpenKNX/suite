import fs from 'node:fs';
import path from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { forApps } from '../../../../shared/core/knxproj-products.js';
import { metaFields, metaStale, ownAppsOnly, readMeta } from '../../../../shared/core/meta.js';
import { late } from './ctx.js';
import { DERIVE_CODE_VERSION, deriveDevice, deriveStructure, deviceDerivedStale, ModelDeferred, onDropMemory, READER_VERSION } from './derive.js';

const PLAN_CHUNK = 16;
import { isEntry } from './io.js';

export function createPrepare(ctx) {
  const { prepareChecked, prepareFailed, rekeying, restoring, upgrading, copying } = ctx;
  const { comFactsOf, dirOf, exists, factsMissing, getProduct, localizedTemplate, lockState, productStamp, readIndexShared, rebuildIndexEntries, xmlLinks, xmlParts } = late(ctx,
    'comFactsOf', 'dirOf', 'exists', 'factsMissing', 'getProduct', 'localizedTemplate', 'lockState', 'productStamp', 'readIndexShared', 'rebuildIndexEntries', 'xmlLinks', 'xmlParts');

  function archivedOrUnknown(prj) {
    const file = path.join(dirOf(prj), 'manage.json');
    if (!fs.existsSync(file)) return false;
    try { return JSON.parse(fs.readFileSync(file, 'utf8'))?.archived === true; } catch { return true; }
  }
  const busy = (prj) => rekeying.has(prj) || restoring.has(prj) || upgrading.has(prj) || copying.has(prj) || lockState(prj).locked;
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
      if (deviceDerivedStale({ files: parts.files, structure, device: d, box: parts.box, stamp }) || factsMissing(prj, d)) devices.push({ id: d.id, pid: d.pid, appId: d.appId });
      else noteChecked(checked);
    }
    if (!catalog.length && !devices.length) return null;
    return { catalog, devices };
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
      if (!comFactsOf(prj, { ...d, links }, [], { exact: true })) throw new Error('KO-Angaben nicht berechnet');
    }
  }

  async function runPrepare(prj, plan, { progress = () => {}, signal = null, log = (m) => console.log(m) } = {}) {
    const t0 = performance.now();
    let longestMs = 0;
    const unit = (fn) => { const a = performance.now(); try { return fn(); } finally { longestMs = Math.max(longestMs, performance.now() - a); } };
    const out = { catalog: { done: 0, total: plan.catalog.length, failed: 0, written: 0 }, devices: { done: 0, total: plan.devices.length, failed: 0 }, interrupted: false };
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
      outer: for (const pid of order) {
        const list = groups.get(pid);
        await nextTurn();
        if (stop()) break;
        const broken = new Map();
        let productError = null;
        try { if (!unit(() => getProduct(prj, pid))) productError = new Error('Produktdatei fehlt'); } catch (e) { productError = e; }
        for (const appId of new Set(list.map((x) => x.appId))) {
          if (productError) break;
          await nextTurn();
          if (stop()) break outer;
          try { if (!unit(() => localizedTemplate(prj, pid, appId))) broken.set(appId, new Error('Applikation nicht im Produkt')); } catch (e) { broken.set(appId, e); }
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

  return { preparePlan, runPrepare };
}
