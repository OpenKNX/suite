import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { comFunctionText } from '../../../../shared/core/com-settings.js';
import { fullValues, visibleComs } from '../../../../shared/core/upgrade.js';
import { fmt } from '../../../../shared/core/logic.js';
import { late } from './ctx.js';
import { cancelDeferred } from './deferred.js';
import { DERIVE_CODE_VERSION, instanceModelFor, onDropMemory, READER_VERSION, readDerivedFile, writeDerivedFile } from './derive.js';

const FILE_KEY = { kind: 'com-facts', v: 5, reader: READER_VERSION, code: DERIVE_CODE_VERSION };
const fileOf = (id) => `cofacts-${id}.json`;
const DEVICE_MAX = 1024;
const IDLE_MS = 30 * 60_000;

export function comEntries(model, stValues, appId, keys = [], full = undefined) {
  const values = full ?? fullValues(model, stValues);
  const visible = visibleComs(model, values);
  const all = [...new Set([...[...visible.keys()].map((k) => k.slice(1)), ...keys])];
  const coms = {};
  let byOid = null;
  for (const k of all) {
    const vis = visible.get(`_${k}`);
    if (!vis && !byOid) byOid = new Map(Object.values(model.coms ?? {}).map((x) => [x.oid, x]));
    const found = vis?.com ?? byOid.get(`${appId}_${k}`) ?? null;
    let text = found?.text ?? '';
    try { text = fmt(model, values, text, found?.tpr); } catch { }
    let fn = found?.fn ?? '';
    try { fn = comFunctionText(model, values, found); } catch { }
    coms[k] = JSON.parse(JSON.stringify({ visible: !!vis, com: found ?? null, text, fn }));
  }
  return coms;
}

const hashOf = (values) => crypto.createHash('sha1').update(JSON.stringify(values ?? {})).digest('base64url');
const keyOf = (pid, stamp, appId, lang, values) => `${pid}|${stamp}|${appId}|${lang}|${hashOf(values)}`;

export function createComFacts(ctx) {
  const { boxOf, localizedTemplate, productStamp, readState, residentTemplate } = late(ctx, 'boxOf', 'localizedTemplate', 'productStamp', 'readState', 'residentTemplate');
  const stores = new Map();
  const stats = { computed: 0, staleServed: 0, marked: 0, renewed: 0 };
  const ref = new WeakRef(stores);
  onDropMemory((prj) => { ref.deref()?.delete(prj); });

  function storeOf(prj, box) {
    let s = stores.get(prj);
    if (s && s.cipher !== (box?.cipher ?? null)) { stores.delete(prj); s = undefined; }
    if (!s) {
      s = { cipher: box?.cipher ?? null, entries: new Map(), used: Date.now() };
      stores.set(prj, s);
      arm();
      while (stores.size > 8) stores.delete(stores.keys().next().value);
    }
    s.used = Date.now();
    return s;
  }
  const validEntry = (e) => !!e && typeof e === 'object' && typeof e.key === 'string' && typeof e.pid === 'string' && typeof e.appId === 'string' && e.coms && typeof e.coms === 'object';
  function loadEntry(box, s, id) {
    let e = s.entries.get(id);
    if (e) { s.entries.delete(id); s.entries.set(id, e); return e; }
    e = readDerivedFile(box, fileOf(id), FILE_KEY);
    if (!validEntry(e)) return null;
    remember(s, id, e);
    return e;
  }
  function remember(s, id, e) {
    s.entries.delete(id);
    s.entries.set(id, e);
    while (s.entries.size > DEVICE_MAX) s.entries.delete(s.entries.keys().next().value);
  }
  function saveEntry(box, s, id, e) {
    remember(s, id, e);
    writeDerivedFile(box, fileOf(id), FILE_KEY, e);
  }
  const viewOf = (e, keys) => ({
    visible: new Map(keys.map((k) => [k, e.coms[k].visible])),
    com: new Map(keys.map((k) => [k, e.coms[k].com])),
    text: new Map(keys.map((k) => [k, e.coms[k].text])),
    fn: new Map(keys.map((k) => [k, e.coms[k].fn])),
  });
  const hasAll = (e, keys) => keys.every((k) => Object.hasOwn(e.coms, k));
  const sameRef = (e, d, stamp) => e.pid === d.pid && e.appId === d.appId && e.stamp === stamp;
  function stateOf(prj, d, { load }) {
    const templateIn = (lang) => {
      const t = load ? localizedTemplate(prj, d.pid, d.appId, lang) : residentTemplate(prj, d.pid, d.appId, lang);
      if (!t) throw new Error(load ? 'Vorlage nicht lesbar' : 'Vorlage nicht im Speicher');
      return t;
    };
    try {
      const st = readState(prj, d, () => templateIn(undefined), { shared: true }) ?? {};
      return { st, modelOf: (lang) => instanceModelFor(templateIn(lang), st.values ?? {}) };
    } catch { return null; }
  }

  function comFactsOf(prj, d, keys, { resident = false, exact = true } = {}) {
    if (!d?.appId || !d.pid) return null;
    const stamp = productStamp(prj, d.pid);
    if (!stamp) return null;
    const box = boxOf(prj);
    const s = storeOf(prj, box);
    const want = [...new Set([...keys, ...Object.keys(d.links ?? {})])];
    let e = loadEntry(box, s, d.id);
    let noLoad = resident;
    if (!exact && e && sameRef(e, d, stamp) && hasAll(e, keys)) {
      const x = stateOf(prj, d, { load: false });
      const lang = x ? x.st.lang ?? 'de-DE' : e.lang;
      if (lang === e.lang) {
        const keyOk = !x || e.key === keyOf(d.pid, stamp, d.appId, lang, x.st.values);
        if (!e.pending && keyOk) return viewOf(e, keys);
        if (e.pending) {
          if (!x || !residentTemplate(prj, d.pid, d.appId, lang)) { stats.staleServed++; return viewOf(e, keys); }
          noLoad = true;
        }
      }
    }
    const x = stateOf(prj, d, { load: !noLoad });
    if (!x) return null;
    const lang = x.st.lang ?? 'de-DE';
    const key = keyOf(d.pid, stamp, d.appId, lang, x.st.values);
    if (e && e.key === key && !e.pending && sameRef(e, d, stamp) && hasAll(e, want)) return viewOf(e, keys);
    let model;
    try { model = x.modelOf(lang); } catch { return null; }
    if (!model) return null;
    stats.computed++;
    e = { key, pid: d.pid, appId: d.appId, lang, stamp, pending: false, coms: comEntries(model, x.st.values, d.appId, want) };
    saveEntry(box, s, d.id, e);
    ctx.factsFresh?.(prj, d.id);
    return viewOf(e, keys);
  }

  function renewFacts(prj, d) {
    if (!d?.appId || !d.pid) return 'none';
    const stamp = productStamp(prj, d.pid);
    if (!stamp) return 'none';
    const box = boxOf(prj);
    const s = storeOf(prj, box);
    const e = loadEntry(box, s, d.id);
    if (!e) return 'none';
    const x = stateOf(prj, d, { load: false });
    let model = null;
    let lang = null;
    if (x) { lang = x.st.lang ?? 'de-DE'; try { model = x.modelOf(lang); } catch { model = null; } }
    if (x && sameRef(e, d, stamp) && e.key === keyOf(d.pid, stamp, d.appId, lang, x.st.values)) {
      if (e.pending) saveEntry(box, s, d.id, { ...e, pending: false });
      return 'current';
    }
    if (!x || !model) {
      if (!e.pending) { stats.marked++; saveEntry(box, s, d.id, { ...e, pending: true }); }
      return 'pending';
    }
    stats.computed++;
    stats.renewed++;
    saveEntry(box, s, d.id, { key: keyOf(d.pid, stamp, d.appId, lang, x.st.values), pid: d.pid, appId: d.appId, lang, stamp, pending: false, coms: comEntries(model, x.st.values, d.appId, Object.keys(d.links ?? {})) });
    return 'renewed';
  }
  function markFacts(prj, id) {
    const box = boxOf(prj);
    const s = storeOf(prj, box);
    const e = loadEntry(box, s, id);
    if (e && !e.pending) { stats.marked++; saveEntry(box, s, id, { ...e, pending: true }); }
  }
  function factsPendingOf(prj, id) {
    const box = boxOf(prj);
    return !!loadEntry(box, storeOf(prj, box), id)?.pending;
  }
  function dropFactsFiles(prj, id) {
    const box = boxOf(prj);
    stores.get(prj)?.entries.delete(id);
    ctx.factsFresh?.(prj, id);
    for (const name of [fileOf(id), `devval-${id}.json`, `device-${id}.json`]) {
      const file = path.join(box.dir, 'cache', name);
      cancelDeferred(file);
      fs.rmSync(file, { force: true });
      fs.rmSync(`${file}.tmp`, { force: true });
    }
  }
  function factsMissing(prj, d) {
    if (!d?.appId || !d.pid || !productStamp(prj, d.pid)) return false;
    const box = boxOf(prj);
    return !loadEntry(box, storeOf(prj, box), d.id);
  }
  function cloneFacts(prj, fromId, toId) {
    const box = boxOf(prj);
    const s = storeOf(prj, box);
    const e = loadEntry(box, s, fromId);
    if (e && !e.pending) saveEntry(box, s, toId, structuredClone(e));
  }

  function primeComFacts(prj, items) {
    const box = boxOf(prj);
    const s = storeOf(prj, box);
    for (const it of items) {
      const stamp = productStamp(prj, it.pid);
      if (!stamp) continue;
      saveEntry(box, s, it.id, { key: keyOf(it.pid, stamp, it.appId, it.lang, it.values), pid: it.pid, appId: it.appId, lang: it.lang, stamp, pending: false, coms: it.coms });
    }
  }

  let timer = null;
  function arm() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const t = Date.now();
      for (const [k, s] of [...stores]) if (t - s.used >= IDLE_MS) stores.delete(k);
      if (stores.size) arm();
    }, 5 * 60_000);
    timer.unref?.();
  }

  return { comFactsOf, renewFacts, markFacts, dropFactsFiles, factsPendingOf, factsMissing, cloneFacts, comFactsStats: stats, primeComFacts };
}
