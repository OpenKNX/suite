
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { format, N_ } from '../../../../shared/core/i18n.js';
import { decodeText } from '../../../../shared/core/knxproj-container.js';
import { liftNoteWarnings, liftProductText, MANUFACTURER_XML } from '../../../../shared/core/knxproj-products-lift.js';
import { etsTime } from '../../../../shared/core/knxproj-write.js';
import { schemaInZip } from '../../../../shared/core/meta.js';
import { namespaceOfSchema } from '../../../../shared/core/project-tags.js';
import { ETS5_SCHEMA, etsCaps, nextSchema, SCHEMA_CHAIN, SCHEMA_MIN, SCHEMA_MIN_PRODUCT } from '../../../../shared/core/schema-caps.js';
import { ConvertError, convertProject, schemaOfXml } from '../../../../shared/knx-convert/src/index.js';
import { convertKnxprodBuffer } from '../knxprod-schema.js';
import { now, StoreError, UPGRADE, workDir, clearWork } from './base.js';
import { changedCouplersBetween, withSegmentCouplers } from '../../../../shared/core/filter-table.js';
import { KEEP, resetLoaded, validEtsSchema } from './checks.js';
import { late } from './ctx.js';
import { discardDeferred, flushDeferred } from './deferred.js';
import { dropDerived, dropMemory } from './derive.js';
import { commitPlan, PLAIN, rawPath, readBytes, readJson, safeRel, sealFor, SECRET, stripKnxprojName } from './io.js';

export function createSchemaRaise(ctx) {
  const { cache, factsChecked, infoCache, masterSource, rawCache, schemaCache, upgradeRun, upgrading, xmlFiles, xmlMeta } = ctx;
  const { boxOf, busyCheck, dirOf, exportBusy, finishUpgrade, indexFile, listFacts, makeCheckpoint, productFile, readIndex, readProject, relOf, saveProject, segmentCouplerIdsOf, tick } = late(ctx, 'saveProject', 'segmentCouplerIdsOf', 'boxOf', 'busyCheck', 'dirOf', 'exportBusy', 'finishUpgrade', 'indexFile', 'listFacts', 'makeCheckpoint', 'productFile', 'readIndex', 'readProject', 'relOf', 'tick');

  const raisePending = new Set();
  const resetAfterRaise = new Map();
  function persistCouplerReset(prj) {
    const ids = resetAfterRaise.get(prj);
    resetAfterRaise.delete(prj);
    if (!ids?.length) return;
    try {
      const p = readProject(prj);
      let any = false;
      for (const d of p.devices ?? []) if (ids.includes(d.id) && resetLoaded(d, 'groups')) any = true;
      if (any) saveProject(p, { touch: false });
    } catch (err) { console.warn(`„Grp“ der Koppler nach dem Anheben nicht zurückgesetzt (${err?.message ?? err}).`); }
  }
  function raiseCheck(prj, target) {
    const r = raiseChecks(prj, target);
    if (raisePending.has(prj)) throw new StoreError(409, N_('Das Schema des Projekts wird gerade angehoben – bitte warten.'), { code: 'upgradeBusy' });
    return r;
  }
  async function raiseSchema(prj, opts = {}) {
    const { to } = raiseCheck(prj, opts.to);
    const progress = opts.progress ?? (() => {});
    raisePending.add(prj);
    try {
      progress({ step: 'master', cancellable: false });
      await tick();
      const { master, error } = await masterSource.official(to);
      if (!master) throw new StoreError(409, N_('Die Stammdaten (knx_master.xml) für Schema {to} sind nicht verfügbar ({reason}) – Anheben nicht möglich. Ohne Internet: die Datei von {url} laden und als {file} im Datenordner ablegen.'), { code: 'masterMissing' }, { to, reason: error ?? '?', ...masterSource.manualHint?.(to) });
      const result = await raiseRun(prj, { ...opts, master });
      persistCouplerReset(prj);
      return result;
    } finally { raisePending.delete(prj); }
  }
  function raiseChecks(prj, target) {
    busyCheck(prj);
    const p = readProject(prj);
    if (p.archived) throw new StoreError(409, N_('Ein Projekt im Archiv lässt sich nicht anheben – bitte zuerst aus dem Archiv holen.'), { code: 'archived' });
    exportBusy(prj);
    const box = boxOf(prj);
    const dir = dirOf(prj);
    const from = p.etsSchema;
    const to = validEtsSchema(from) ? nextSchema(from) : null;
    if (to === null) throw new StoreError(409, N_('Das Projekt hat schon das höchste Schema.'), { code: 'schemaLatest' });
    if (target === undefined || target === null) return { p, box, dir, from, to };
    if (!SCHEMA_CHAIN.includes(target) || target <= from) {
      throw new StoreError(409, N_('Schema {to} ist kein Ziel für dieses Projekt (Schema {from}) – möglich sind nur höhere Schemata der Kette.'), { code: 'schemaTarget' }, { to: String(target), from });
    }
    return { p, box, dir, from, to: target };
  }
  async function raiseRun(prj, { t = KEEP, progress = () => {}, to: target, master = null } = {}) {
    const { p, box, dir, from, to } = raiseChecks(prj, target);
    flushDeferred(dir);
    const head = to <= ETS5_SCHEMA ? { options: { head: null } } : {};
    const fail = (e) => {
      if (!(e instanceof ConvertError)) return e;
      return new StoreError(500, N_('Das Projekt lässt sich nicht nach Schema {to} umschreiben (Fehler {code}).'), { code: 'upgradeFailed' }, { code: e.code, to });
    };
    const root = workDir(dir, UPGRADE);
    upgrading.add(prj);
    upgradeRun.prj = prj;
    const pause = async () => { upgradeRun.prj = null; await tick(); upgradeRun.prj = prj; };
    let committed = false;
    try {
      clearWork(root);
      fs.mkdirSync(path.join(root, 'files'), { recursive: true });
      const moves = [];
      let n = 0;
      const stage = (file, bytes) => {
        const name = `files/${n++}`;
        fs.writeFileSync(path.join(root, ...name.split('/')), bytes, { mode: SECRET });
        const rel = relOf(dir, file);
        moves.push({ from: rel, to: rel, stage: name });
      };
      const notes = [];
      const dropped = [];
      const info = readJson(rawPath(box, 'import.json'), box);
      const names = (info?.manifest ?? []).filter((m) => m?.in === 'project' && m.of && safeRel(m.name)).map((m) => m.name);
      const hasRaw = !!info && names.includes('0.xml');
      let rawFiles = 0;
      const rawNames = hasRaw ? names.filter((x) => x === 'project.xml' || /^\d+\.xml$/.test(x)) : [];
      progress({ step: 'raw', done: 0, total: rawNames.length, cancellable: false });
      await pause();
      if (hasRaw) {
        const files = {};
        const bom = new Map();
        for (const name of rawNames) {
          let buf;
          try { buf = readBytes(box, rawPath(box, `project/${name}`)); } catch (e) {
            if (e instanceof StoreError) throw e;
            throw new StoreError(409, N_('Die Rohdatei „{file}“ des Imports ist nicht lesbar – das Schema wurde nicht angehoben.'), { code: 'rawUnreadable' }, { file: name });
          }
          bom.set(name, buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF);
          files[name] = decodeText(buf);
          progress({ step: 'raw', done: Object.keys(files).length, total: rawNames.length });
          await pause();
        }
        const behind = Object.keys(files).some((name) => { const v = schemaOfXml(files[name]); return v !== null && v < to; });
        if (behind) {
          let r;
          try { r = convertProject({ files, to, ...head }); } catch (e) {
            if (e instanceof ConvertError && e.code === 'schemaTooOld') {
              throw new StoreError(409, N_('Das Projekt stammt aus einem Schema vor {min} (ETS4) und lässt sich nicht nach Schema {to} umschreiben.'), { code: 'schemaTooOld' }, { min: SCHEMA_MIN, to });
            }
            throw fail(e);
          }
          const piStamp = etsTime(now());
          if (r.files['project.xml'] && piStamp) {
            r.files['project.xml'] = r.files['project.xml'].replace(/(<ProjectInformation\b[^>]*?) LastModified="[^"]*"/, `$1 LastModified="${piStamp}"`);
            if (!r.changed.includes('project.xml')) r.changed.push('project.xml');
          }
          for (const name of r.changed) {
            const text = r.files[name].replace(/^\uFEFF+/, '');
            const data = Buffer.concat([bom.get(name) || r.files[name].startsWith('\uFEFF') ? Buffer.from([0xEF, 0xBB, 0xBF]) : Buffer.alloc(0), Buffer.from(text, 'utf8')]);
            stage(rawPath(box, `project/${name}`), sealFor(box, data));
            rawFiles += 1;
          }
          notes.push(...r.report.notes);
          dropped.push(...r.report.dropped);
        }
      }
      const index = readIndex(prj);
      const touched = [];
      const prov = {};
      for (const [k, v] of Object.entries(info?.upgradedFiles && typeof info.upgradedFiles === 'object' ? info.upgradedFiles : {})) prov[k] = (Array.isArray(v) ? v : [v]).filter((x) => x && typeof x.from === 'string' && typeof x.to === 'string');
      const manifestSha = new Map((info?.manifest ?? []).filter((m) => typeof m?.name === 'string' && typeof m.sha256 === 'string').map((m) => [m.name, m.sha256]));
      let kept = 0;
      let rewritten = 0;
      progress({ step: 'products', done: 0, total: index.length, cancellable: false });
      let seen = 0;
      for (const e of index) {
        await pause();
        progress({ step: 'products', done: seen++, total: index.length });
        let buf;
        try { buf = fs.readFileSync(productFile(prj, e.id)); } catch { continue; }
        let r;
        try { r = convertKnxprodBuffer(buf, to); } catch (err) {
          if (err instanceof ConvertError && err.code === 'schemaTooOld') {
            if (to <= ETS5_SCHEMA) { kept += 1; continue; }
            throw new StoreError(409, N_('Die Produktdaten haben Schema {schema} (älter als {min}, ETS4) und lassen sich nicht für ein ETS6-Projekt umwandeln. Sie sind nur in einem ETS5-Projekt verwendbar.'),
              { code: 'productSchemaOld', schema: e.schema }, { schema: e.schema, min: SCHEMA_MIN_PRODUCT });
          }
          if (err instanceof ConvertError) throw fail(err);
          throw new StoreError(409, N_('Die Produktdatei „{file}“ im Projektkatalog ist nicht lesbar – das Schema wurde nicht angehoben.'), { code: 'productUnreadable' }, { file: e.file ?? e.id });
        }
        if (!r.changed) {
          let s = null;
          try { s = schemaInZip(new AdmZip(buf)); } catch { }
          if (s !== null && s !== e.schema) { e.schema = s; touched.push(e); }
          continue;
        }
        stage(productFile(prj, e.id), r.buffer);
        notes.push(...r.notes);
        for (const f of r.files) {
          const list = (prov[f.name] ??= []);
          const prev = list.find((x) => x.to === f.from);
          if (prev) prev.to = f.to;
          else if (manifestSha.get(f.name) === f.from && !list.some((x) => x.from === f.from && x.to === f.to)) list.push({ from: f.from, to: f.to });
          if (!list.length) delete prov[f.name];
        }
        e.derivedFrom ??= { schema: Number.isFinite(Number(e.schema)) ? Number(e.schema) : r.from, id: e.id };
        e.size = r.buffer.length;
        e.schema = to;
        touched.push(e);
        rewritten += 1;
      }
      progress({ step: 'products', done: index.length, total: index.length });
      const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
      let outerRewritten = 0;
      if (info) {
        const outerDir = path.join(dir, 'knxproj', 'outer');
        const outerNames = fs.existsSync(outerDir)
          ? fs.readdirSync(outerDir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => MANUFACTURER_XML.test(f) && fs.statSync(path.join(outerDir, ...f.split('/'))).isFile())
          : [];
        for (const name of outerNames.sort()) {
          await pause();
          const file = rawPath(box, `outer/${name}`);
          let buf;
          try { buf = readBytes(box, file); } catch (err) {
            if (err instanceof StoreError) throw err;
            throw new StoreError(409, N_('Die Produktdatei „{file}“ im Projektkatalog ist nicht lesbar – das Schema wurde nicht angehoben.'), { code: 'productUnreadable' }, { file: name });
          }
          const text = decodeText(buf);
          const fromSchema = schemaOfXml(text);
          if (fromSchema === null || fromSchema >= to) continue;
          let out;
          try { out = liftProductText(name, text, { ets6Schema: to, report: notes }); } catch (err) {
            if (err instanceof ConvertError && err.code === 'schemaTooOld') {
              if (to <= ETS5_SCHEMA) { kept += 1; continue; }
              throw new StoreError(409, N_('Die Produktdaten haben Schema {schema} (älter als {min}, ETS4) und lassen sich nicht für ein ETS6-Projekt umwandeln. Sie sind nur in einem ETS5-Projekt verwendbar.'),
                { code: 'productSchemaOld', schema: fromSchema }, { schema: fromSchema, min: SCHEMA_MIN_PRODUCT });
            }
            if (err instanceof ConvertError) throw fail(err);
            throw err;
          }
          if (out === null) continue;
          const data = Buffer.from(out, 'utf8');
          stage(file, sealFor(box, data));
          const list = (prov[name] ??= []);
          const prev = list.find((x) => x.to === sha(buf));
          if (prev) prev.to = sha(data);
          else if (manifestSha.get(name) === sha(buf) && !list.some((x) => x.from === sha(buf) && x.to === sha(data))) list.push({ from: sha(buf), to: sha(data) });
          if (!list.length) delete prov[name];
          outerRewritten += 1;
        }
        const masterFile = rawPath(box, 'outer/knx_master.xml');
        if (master?.data) {
          if (fs.existsSync(masterFile)) {
            let old = null;
            try { old = readBytes(box, masterFile); } catch (err) { if (err instanceof StoreError) throw err; }
            const oldSchema = old ? schemaOfXml(decodeText(old)) : null;
            if (old && oldSchema !== null && oldSchema !== to) stage(masterFile, sealFor(box, Buffer.from(master.data)));
          } else {
            stage(masterFile, sealFor(box, Buffer.from(master.data)));
          }
        }
      }
      stage(indexFile(prj), sealFor(box.cipher ? PLAIN : box, Buffer.from(JSON.stringify(box.cipher ? index.map(stripKnxprojName) : index, null, 2), 'utf8')));
      if (info) {
        const next = { ...info, upgrades: [...(Array.isArray(info.upgrades) ? info.upgrades : []), { from, to, at: now() }] };
        if (Object.keys(prov).length) next.upgradedFiles = prov;
        if (info.schema && typeof info.schema === 'object') next.schema = { ...info.schema, version: to, namespace: namespaceOfSchema(to) };
        stage(rawPath(box, 'import.json'), sealFor(box, Buffer.from(JSON.stringify(next, null, 2), 'utf8')));
      }
      progress({ step: 'checkpoint', cancellable: false });
      await pause();
      const checkpoint = makeCheckpoint(prj, box, 'upgradeSchema');
      const next = { ...p, etsSchema: to, namespace: namespaceOfSchema(to), modified: now() };
      if (box.cipher) {
        fs.writeFileSync(path.join(root, 'summary.clear'), JSON.stringify(listFacts({ ...next, id: prj }), null, 2));
        moves.push({ from: 'summary.json', to: 'summary.json', stage: 'summary.clear' });
      } else {
        moves.push({ from: 'summary.json', to: null, stage: null });
      }
      progress({ step: 'finish', cancellable: false });
      await pause();
      upgradeRun.prj = null;
      try { await commitPlan(root, { moves }, { tick }); } finally { upgradeRun.prj = prj; }
      committed = true;
      finishUpgrade(dir);
      const was = { ...p };
      Object.assign(p, next);
      try { const ids = changedCouplersBetween(withSegmentCouplers(was, segmentCouplerIdsOf(prj, was)), withSegmentCouplers(p, segmentCouplerIdsOf(prj, p))); if (ids.length) resetAfterRaise.set(prj, ids); } catch (err) { console.warn(`Filtertabellen der Koppler nach dem Anheben nicht geprüft (${err?.message ?? err}).`); }
      let report;
      try {
      const lines = (p.topology?.areas ?? []).reduce((count, a) => count + (a.lines?.length ?? 0), 0);
      const before = etsCaps(from);
      const after = etsCaps(to);
      const classChange = before.ets5 && !after.ets5;
      const warn = [];
      for (const w of liftNoteWarnings(notes, { ets6Schema: to })) warn.push({ code: w.code, text: format(t(w.text, w.params), w.params ?? {}) });
      const droppedAttrs = dropped.filter((d) => d.element !== 'ComObjectInstanceRef');
      if (droppedAttrs.length) {
        const count = droppedAttrs.reduce((c, d) => c + (d.count ?? 1), 0);
        warn.push({ code: 'upgradeDropped', text: format(t(count === 1 ? N_('Beim Umschreiben nach Schema {to} entfällt 1 Attribut, das es dort nicht gibt.') : N_('Beim Umschreiben nach Schema {to} entfallen {count} Attribute, die es dort nicht gibt.'), { to, count }), { to, count }) });
      }
      if (kept) warn.push({ code: 'productSchemaOld', text: format(t(kept === 1 ? N_('1 Herstellerdatei der Produktdaten hat ein Schema älter als {min} (ETS4) und bleibt unverändert im Originalschema (ungeprüft).') : N_('{count} Herstellerdateien der Produktdaten haben ein Schema älter als {min} (ETS4) und bleiben unverändert im Originalschema (ungeprüft).'), { count: kept, min: SCHEMA_MIN_PRODUCT }), { count: kept, min: SCHEMA_MIN_PRODUCT }) });
      if (classChange) warn.push({ code: 'ets5Closed', text: t('Die ETS5 kann dieses Projekt nach dem Anheben nicht mehr öffnen; ein Herabstufen gibt es nicht. Der Zustand davor bleibt als Sicherung („Vor dem Anheben des Schemas“) erhalten.') });
      if (rewritten || outerRewritten) warn.push({ code: 'productSignature', text: t('Die Herstellersignatur (M-XXXX.signature) entfällt, weil die Herstellerdateien umgeschrieben wurden; die Datei muss extern signiert werden.') });
      warn.push({ code: 'signature', text: t('Die Projektdatei muss nach dem Export extern signiert werden, bevor die ETS6 sie öffnet.') });
      report = {
        from, to, classChange, rawFiles, products: rewritten,
        ...(classChange && { segments: { lines, segments: lines } }),
        newlyFree: {
          spaceUsages: after.maxSpaceUsage > before.maxSpaceUsage ? { from: before.maxSpaceUsage + 1, to: after.maxSpaceUsage } : null,
          functionTypes: after.functionTypeMax > before.functionTypeMax ? ['FT-10'] : [],
          projectType: after.projectType && !before.projectType,
        },
        notes: warn,
      };
      } catch (err) {
        console.error('Bericht des Anhebens nicht erstellt:', err?.message ?? err);
        report = { from, to, classChange: false, rawFiles, products: rewritten, newlyFree: { spaceUsages: null, functionTypes: [], projectType: false }, notes: [] };
      }
      dropMemory(prj, 'schema');
      ctx.refreshFacts?.(prj, null);
      return { etsSchema: to, from, to, checkpoint, report };
    } catch (e) {
      if (!committed) clearWork(root);
      if (committed && e && typeof e === 'object') { if (e instanceof StoreError) e.extra = { ...e.extra, committed: true }; else e.upgradeCommitted = true; }
      throw e;
    } finally {
      upgrading.delete(prj);
      upgradeRun.prj = null;
      for (const k of cache.keys()) if (k.startsWith(prj + '/')) cache.delete(k);
      for (const c of [rawCache, infoCache]) c.delete(prj);
      schemaCache.clear();
      factsChecked.delete(prj);
      xmlFiles.delete(prj);
      xmlMeta.delete(prj);
      dropDerived(dir);
      discardDeferred(dir);
    }
  }
  const upgradeEts6 = raiseSchema;

  return { raiseCheck, raiseSchema, upgradeEts6 };
}
