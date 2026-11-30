
import fs from 'node:fs';
import AdmZip from 'adm-zip';
import { effectiveCharset, isCharset } from '../../../../shared/core/charset.js';
import { removeChannelRefs, walkFunctions } from '../../../../shared/core/functions.js';
import { N_ } from '../../../../shared/core/i18n.js';
import { replacesInZip } from '../../../../shared/core/meta.js';
import { changePreview, linkedBlock, planApplicationChange, relinkComs, unlinkComs } from '../../../../shared/core/upgrade.js';
import { nextAt, now, StoreError } from './base.js';
import { instanceModelFor } from './derive.js';
import { resetLoaded } from './checks.js';
import { late } from './ctx.js';
import { createServerCalc, calcOptionsFor, reconstructWithCalcs } from '../../calc-vm.js';

export function createAppChange(ctx) {
  const { catalog, linkedComs, replacesCache } = ctx;
  let serverCalc = null;
  const calcOf = () => (serverCalc ??= createServerCalc(calcOptionsFor(ctx.calcSpawn)));
  const { xmlStageValues, writeView, autoGroupKeys, gasOfDevice, fastAckSlots, checkAppId, checkPid, checkProductCapabilities, checkProductSchema, chooseFassung, currentComs, entrySchema, findDevice, localizedTemplate, productFile, productZip, publicIndex, readProject, readState, saveProject, tunnelsForApp, withoutImage } = late(ctx, 'xmlStageValues', 'writeView', 'autoGroupKeys', 'gasOfDevice', 'fastAckSlots', 'checkAppId', 'checkPid', 'checkProductCapabilities', 'checkProductSchema', 'chooseFassung', 'currentComs', 'entrySchema', 'findDevice', 'localizedTemplate', 'productFile', 'productZip', 'publicIndex', 'readProject', 'readState', 'saveProject', 'tunnelsForApp', 'withoutImage');

  const loadTemplate = (prj, pid, appId, lang, { global = false } = {}) => (global ? catalog?.getTemplate(pid, appId, lang) ?? null : localizedTemplate(prj, pid, appId, lang));

  function loadDeviceModel(prj, d, { st, lang, values } = {}) {
    if (!d?.appId || !d.pid) return null;
    st ??= values ? null : readState(prj, d, () => localizedTemplate(prj, d.pid, d.appId));
    const tpl = localizedTemplate(prj, d.pid, d.appId, lang ?? st?.lang);
    return tpl ? instanceModelFor(tpl, values ?? st?.values ?? {}) : null;
  }

  function planChange(prj, dev, { pid, appId, global = false, charset, migrate = true } = {}, t = undefined, lang = undefined, calc = null) {
    const p = readProject(prj);
    const d = findDevice(p, dev);
    checkPid(pid);
    checkAppId(appId);
    let entry = global ? catalog?.getEntry(pid) : publicIndex(prj).find((e) => e.id === pid);
    if (!entry) throw new StoreError(404, global ? N_('Produkt nicht im globalen Katalog.') : N_('Produkt nicht im Projektkatalog.'));
    if (!(entry.apps ?? []).some((a) => a.id === appId)) throw new StoreError(404, 'Applikation nicht im Produkt.');
    if (global) {
      const c = chooseFassung(prj, p, entry, appId);
      if (c.entry !== entry) { entry = c.entry; pid = entry.id; appId = c.appId; }
    }
    if (d.pid === pid && d.appId === appId) throw new StoreError(400, 'Das Gerät verwendet diese Applikation bereits.');
    checkProductSchema(p, entrySchema(prj, entry, { global }));
    checkProductCapabilities(p, productZip(prj, entry, global), appId);

    const old = d.appId ? readState(prj, d) ?? {} : {};
    const newTemplate = loadTemplate(prj, pid, appId, lang || old?.lang, { global });
    if (!newTemplate) throw new StoreError(404, 'Applikation nicht im Produkt.');
    const oldTemplate = d.appId ? loadTemplate(prj, d.pid, d.appId, lang || old?.lang) : null;
    const cs = effectiveCharset(newTemplate, { project: p, setting: isCharset(charset) ? charset : undefined }).charset;
    const maker = publicIndex(prj).find((e) => e.id === d.pid)?.manufacturerId ?? entry.manufacturerId;
    const plan = planApplicationChange({
      oldTemplate, newTemplate, inst: instanceModelFor, oldAppId: d.appId, saved: old ?? {}, linked: linkedComs(p, d), links: d.links ?? null, charset: cs, ...(t ? { t } : {}), migrate: migrate !== false, now: nextAt(old?.savedAt, old?.changedAt),
      known: oldTemplate ? knownVersions(prj, maker, oldTemplate.number) : [],
      comSettings: (oldFull, oldModel) => currentComs(prj, d, { model: oldModel, values: oldFull }), calc,
    });
    return { p, d, ...plan };
  }

  function knownVersions(prj, manufacturerId, number) {
    const out = [];
    const add = (e, bytes) => {
      if (!manufacturerId || e.manufacturerId !== manufacturerId) return;
      for (const a of e.apps ?? []) {
        if (String(a.number) !== String(number)) continue;
        let replaces = a.replaces;
        if (!Array.isArray(replaces)) {
          if (!replacesCache.has(e.id)) {
            let m = {};
            try { const buf = bytes(); if (buf) m = replacesInZip(new AdmZip(buf)); } catch { }
            replacesCache.set(e.id, m);
          }
          replaces = replacesCache.get(e.id)[a.id] ?? [];
        }
        out.push({ id: a.id, number: a.number, version: a.version, replaces });
      }
    };
    for (const e of publicIndex(prj)) add(e, () => fs.readFileSync(productFile(prj, e.id)));
    for (const e of catalog?.listProducts?.() ?? []) add(e, () => catalog.getFile(e.id));
    return out;
  }

  function previewApplication(prj, dev, { pid, appId, global, charset, migrate } = {}, { t, lang, calc = null } = {}) {
    const plan = planChange(prj, dev, { pid, appId, global: global === true, charset, migrate: migrate !== false }, t, lang, calc);
    return changePreview(plan);
  }

  async function withChangeCalcs(plan, final, calcLang) {
    let session = null;
    let first = null;
    let asked = false;
    try { first = plan(() => { asked = true; return undefined; }); } catch { first = null; asked = false; }
    if (first && !asked) return final(null, first);
    if (first) {
      try {
        session = calcOf().session({ lang: calcLang, script: first.newModel?.script ?? '', change: true });
        await reconstructWithCalcs(session, () => plan(session.execChange));
      } catch { }
    }
    try { return final(session ? session.execChange : null, null); } finally { session?.close(); }
  }
  const previewApplicationCalc = (prj, dev, body = {}, { t, lang, calcLang } = {}) => withChangeCalcs(
    (calc) => planChange(prj, dev, { pid: body.pid, appId: body.appId, global: body.global === true, charset: body.charset, migrate: body.migrate !== false }, t, lang, calc),
    (calc, planned) => (planned ? changePreview(planned) : previewApplication(prj, dev, body, { t, lang, calc })), calcLang);
  const changeApplicationCalc = (prj, dev, body = {}, { t, lang, calcLang } = {}, change = changeApplication) => withChangeCalcs(
    (calc) => planChange(prj, dev, { pid: body.pid, appId: body.appId, charset: body.charset, migrate: body.migrate !== false }, t, lang, calc),
    (calc, planned) => change(prj, dev, body, { t, lang, calc, planned }), calcLang);

  function changeApplication(prj, dev, { pid, appId, charset, migrate, unlinkDropped } = {}, { t, lang, calc = null, planned = null } = {}) {
    const { p, d, next, mapped, dropped, warnings, coms, comSettings, nextComs, compat, migrate: mig, unlink, relink } = planned ?? planChange(prj, dev, { pid, appId, charset, migrate: migrate !== false }, t, lang, calc);
    const block = linkedBlock(coms, d.appId);
    if (block && unlinkDropped !== true) throw new StoreError(409, block.text, {}, block.params);
    const unlinked = block ? unlink : [];

    const channelRefs = [];
    if (appId !== d.appId) walkFunctions(p.buildings, (f) => { for (const c of f.channels ?? []) if (c.device === dev) channelRefs.push({ func: f.id, ...c }); });
    const gasBefore = gasOfDevice(d);
    const prevAppId = d.appId;
    const gone = new Set(unlinked.map((x) => x.com));
    const freed = [...new Set(unlinked.flatMap((x) => d.links?.[x.com] ?? []))].filter((ga) => !Object.entries(d.links ?? {}).some(([k, l]) => !gone.has(k) && Array.isArray(l) && l.includes(ga)));
    if (freed.length) fastAckSlots(prj, p, null, freed.map((ga) => ({ device: d.id, ga })), { receives: () => false });
    Object.assign(d, { pid, appId, modified: now() });
    if (appId !== prevAppId) tunnelsForApp(prj, p, d);
    if (d.loaded && typeof d.loaded === 'object') { d.loaded = { ...d.loaded }; resetLoaded(d, 'application', 'parameters', 'groups'); }
    d.image = { checkSums: null, loadedImage: null };
    if (Object.keys(nextComs).length || d.ets?.id) d.coms = nextComs;
    else delete d.coms;
    if (unlinked.length) unlinkComs(d, unlinked.map((x) => x.com));
    relinkComs(d, relink);
    if (channelRefs.length) removeChannelRefs(p.buildings, dev);
    autoGroupKeys(prj, p, new Set([...gasBefore, ...gasOfDevice(d)]));
    commitDeviceState(prj, dev, p, next);
    ctx.refreshFacts?.(prj, [dev]);
    const device = readProject(prj).devices.find((x) => x.id === d.id) ?? d;
    return { device: withoutImage(device), mapped: mapped.length, dropped, warnings, coms, comSettings, unlinked, compat, migrate: mig };
  }

  function commitDeviceState(prj, dev, p, nextState) {
    xmlStageValues(p, dev, { values: nextState?.values ?? {}, ...(nextState?.changedAt && { changedAt: nextState.changedAt }) });
    saveProject(p);
    if (nextState) {
      const { values: _v, valuesSchema: _s, savedAt, changedAt: _c, valuesStamp: _t, ...view } = nextState;
      writeView(prj, dev, view, { savedAt });
    }
  }

  return { changeApplication, changeApplicationCalc, commitDeviceState, loadDeviceModel, loadTemplate, previewApplication, previewApplicationCalc };
}
