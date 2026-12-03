
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { format, N_ } from '../../../../shared/core/i18n.js';
import { decodeText } from '../../../../shared/core/knxproj-container.js';
import { liftNoteWarnings, MANUFACTURER_XML } from '../../../../shared/core/knxproj-products-lift.js';
import { appIdOfHardware2Program, emptyCounts } from '../../../core/knxproj-ets6-import.js';
import { etsTime } from '../../../../shared/core/knxproj-write.js';
import { ownAppsOnly, rebuiltEntry } from '../../../../shared/core/meta.js';
import { namespaceOfSchema } from '../../../../shared/core/project-tags.js';
import { ETS5_SCHEMA, etsCaps, upgradeTarget, SCHEMA_MIN, SCHEMA_MIN_PRODUCT } from '../../../../shared/core/schema-caps.js';
import { ConvertError, schemaOfXml } from '../../../../shared/knx-convert/src/index.js';
import { openZip } from '../../../../shared/core/knxproj-container.js';
import { nodeCodec } from '../../knxproj/codec.js';
import { addKnownApplication } from '../knxprod-schema.js';
import { liftApplications } from '../knxprod-lift-parts.js';
import { renameSync } from '../../fs-retry.js';
import { forApps } from '../../../../shared/core/knxproj-products.js';
import { liftFailureMessage, mergeIdMaps } from '../../../../shared/core/knxproj-products-lift.js';
import { now, StoreError, UPGRADE, workDir, clearWork } from './base.js';
import { changedCouplersBetween, withSegmentCouplers } from '../../../../shared/core/filter-table.js';
import { KEEP, resetLoaded, validEtsSchema } from './checks.js';
import { late } from './ctx.js';
import { discardDeferred, flushDeferred } from './deferred.js';
import { dropDerived, dropMemory } from './derive.js';
import { commitPlan, PLAIN, rawPath, readBytes, readJson, safeRel, sealFor, SECRET, stripKnxprojName } from './io.js';

export function createSchemaRaise(ctx) {
  const { cache, factsChecked, infoCache, masterSource, rawCache, schemaCache, upgradeRun, upgrading, xmlFiles, xmlMeta } = ctx;
  const { acquireWork, boxOf, busyCheck, dirOf, exportBusy, finishUpgrade, indexFile, listFacts, makeCheckpoint, plainFacts, preparePlan, productFile, readIndex, readProject, relOf, runPrepare, saveProject, segmentCouplerIdsOf, tick } = late(ctx, 'acquireWork', 'saveProject', 'segmentCouplerIdsOf', 'boxOf', 'busyCheck', 'dirOf', 'exportBusy', 'finishUpgrade', 'indexFile', 'listFacts', 'makeCheckpoint', 'plainFacts', 'preparePlan', 'productFile', 'readIndex', 'readProject', 'relOf', 'runPrepare', 'tick');

  const raisePending = ctx.raisePending;
  const resetAfterRaise = new Map();
  const factsAfterRaise = new Map();
  function markFactsAfterRaise(prj) {
    const ids = factsAfterRaise.get(prj);
    factsAfterRaise.delete(prj);
    if (ids?.length) { try { ctx.refreshFacts?.(prj, ids, { markOnly: true }); } catch (err) { console.warn(`KO-Angaben nach dem Anheben nicht vorgemerkt (${err?.message ?? err}).`); } }
  }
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
  async function prepareAfterRaise(prj) {
    try {
      const plan = await preparePlan(prj);
      if (plan) await runPrepare(prj, plan, { log: () => {} });
    } catch (err) { console.warn(`Abgeleitete Daten nach dem Anheben nicht vorbereitet (${err?.message ?? err}).`); }
  }
  async function raiseSchema(prj, opts = {}) {
    const closeAfter = () => { if (opts.close) { try { ctx.lockProject(prj); } catch (err) { console.warn(`Projekt nach dem Anheben nicht geschlossen (${err?.message ?? err}).`); } } };
    const progress = opts.progress ?? (() => {});
    let to;
    let lock;
    try {
      ({ to } = raiseCheck(prj, opts.to));
      lock = acquireWork(dirOf(prj), UPGRADE);
    } catch (e) {
      if (!raisePending.has(prj)) closeAfter();
      throw e;
    }
    raisePending.add(prj);
    upgrading.add(prj);
    const lockRoot = workDir(dirOf(prj), UPGRADE);
    try {
      progress({ step: 'master', cancellable: false });
      await tick();
      const { master, error } = await masterSource.official(to);
      if (!master) throw new StoreError(409, N_('Die Stammdaten (knx_master.xml) für Schema {to} sind nicht verfügbar ({reason}) – Anheben nicht möglich. Ohne Internet: die Datei von {url} laden und als {file} im Datenordner ablegen.'), { code: 'masterMissing' }, { to, reason: error ?? '?', ...masterSource.manualHint?.(to) });
      const result = await raiseRun(prj, { ...opts, master, lock });
      persistCouplerReset(prj);
      markFactsAfterRaise(prj);
      await prepareAfterRaise(prj);
      flushDeferred(dirOf(prj));
      return result;
    } finally {
      upgrading.delete(prj);
      if (upgradeRun.prj === prj) upgradeRun.prj = null;
      try { lock.discard(lockRoot, { keepCommit: true }); } catch { }
      lock.release();
      raisePending.delete(prj);
      closeAfter();
    }
  }
  function raiseChecks(prj, target) {
    busyCheck(prj);
    const p = readProject(prj);
    if (p.archived) throw new StoreError(409, N_('Ein Projekt im Archiv lässt sich nicht anheben – bitte zuerst aus dem Archiv holen.'), { code: 'archived' });
    exportBusy(prj);
    const box = boxOf(prj);
    const dir = dirOf(prj);
    const from = p.etsSchema;
    const to = validEtsSchema(from) ? upgradeTarget(from) : null;
    if (to === null) throw new StoreError(409, N_('Das Projekt hat schon das höchste Schema.'), { code: 'schemaLatest' });
    if (target === undefined || target === null) return { p, box, dir, from, to };
    if (target !== to) {
      throw new StoreError(409, N_('Schema {to} ist kein Ziel für dieses Projekt (Schema {from}) – möglich ist nur Schema {only}.'), { code: 'schemaTarget' }, { to: String(target), from, only: String(to) });
    }
    return { p, box, dir, from, to: target };
  }
  async function raiseRun(prj, { t = KEEP, progress = () => {}, to: target, master = null, checkpoint: withCheckpoint = true, lock = null } = {}) {
    upgradeRun.prj = prj;
    const { p, box, dir, from, to } = raiseChecks(prj, target);
    flushDeferred(dir);
    const fail = (e) => {
      if (!(e instanceof ConvertError)) return e;
      return new StoreError(500, N_('Das Projekt lässt sich nicht nach Schema {to} umschreiben (Fehler {code}).'), { code: 'upgradeFailed' }, { code: e.code, to });
    };
    const liftFail = (e) => { const m = liftFailureMessage(e, to); return new StoreError(409, m.text, { code: 'productLiftFailed', convertCode: e.code }, m.params); };
    const root = workDir(dir, UPGRADE);
    const sub = lock?.nonce ?? 'local';
    upgrading.add(prj);
    upgradeRun.prj = prj;
    const pause = async () => { upgradeRun.prj = null; await tick(); upgradeRun.prj = prj; };
    const offThread = async (job) => { upgradeRun.prj = null; try { return await ctx.liftRunner.run(job); } finally { upgradeRun.prj = prj; } };
    let committed = false;
    try {
      clearWork(root);
      fs.mkdirSync(path.join(root, sub, 'files'), { recursive: true });
      const moves = [];
      let n = 0;
      const stage = (file, bytes) => {
        if (bytes === null) { moves.push({ from: relOf(dir, file), to: null, stage: null }); return; }
        const name = `${sub}/files/${n++}`;
        fs.writeFileSync(path.join(root, ...name.split('/')), bytes, { mode: SECRET });
        const rel = relOf(dir, file);
        moves.push({ from: rel, to: rel, stage: name });
      };
      const stageFile = (file, src) => {
        const name = `${sub}/files/${n++}`;
        const dest = path.join(root, ...name.split('/'));
        renameSync(src, dest);
        fs.chmodSync(dest, SECRET);
        const rel = relOf(dir, file);
        moves.push({ from: rel, to: rel, stage: name });
      };
      const notes = [];
      const dropped = [];
      const info = readJson(rawPath(box, 'import.json'), box);
      const names = (info?.manifest ?? []).filter((m) => m?.in === 'project' && m.of && safeRel(m.name)).map((m) => m.name);
      const hasRaw = !!info && names.includes('0.xml');
      let rawFiles = 0;
      const factsByApp = new Map();
      const ets6Counts = emptyCounts();
      let rawJob = null;
      const appIdMap = {};
      const removedNames = new Set(Array.isArray(info?.upgradedRemoved) ? info.upgradedRemoved : []);
      const rawNames = hasRaw ? names.filter((x) => x === 'project.xml' || /^\d+\.xml$/.test(x)) : [];
      progress({ step: 'raw', done: 0, total: rawNames.length, cancellable: false });
      await pause();
      const needApps = new Set();
      const readRawProject = (name) => {
        try { return readBytes(box, rawPath(box, `project/${name}`)); } catch (e) {
          if (e instanceof StoreError) throw e;
          throw new StoreError(409, N_('Die Rohdatei „{file}“ des Imports ist nicht lesbar – das Schema wurde nicht angehoben.'), { code: 'rawUnreadable' }, { file: name });
        }
      };
      if (hasRaw) {
        let behind = false;
        for (const name of rawNames) {
          const text = decodeText(readRawProject(name));
          const v = schemaOfXml(text);
          if (v !== null && v < to) behind = true;
          if (to >= 21 && /^\d+\.xml$/.test(name) && v <= ETS5_SCHEMA) for (const m of text.matchAll(/Hardware2ProgramRefId="([^"]+)"/g)) { const id = appIdOfHardware2Program(m[1]); if (id) needApps.add(id); }
          progress({ step: 'raw', done: rawNames.indexOf(name) + 1, total: rawNames.length });
          await pause();
        }
        rawJob = async () => {
          if (!behind) return;
          const load = () => {
            const files = {};
            const transfer = [];
            for (const name of rawNames) {
              const buf = readRawProject(name);
              const u8 = new Uint8Array(buf.length);
              u8.set(buf);
              files[name] = u8;
              transfer.push(u8.buffer);
            }
            return { fields: { files }, transfer };
          };
          let r;
          try { r = await offThread({ kind: 'project', to, head: to <= ETS5_SCHEMA, appIdMap, factsByApp: Object.fromEntries(factsByApp), stamp: etsTime(now()), load }); } catch (e) {
            if (e instanceof ConvertError && e.code === 'schemaTooOld') {
              throw new StoreError(409, N_('Das Projekt stammt aus einem Schema vor {min} (ETS4) und lässt sich nicht nach Schema {to} umschreiben.'), { code: 'schemaTooOld' }, { min: SCHEMA_MIN, to });
            }
            throw fail(e);
          }
          if (!r) return;
          for (const k of Object.keys(r.counts)) ets6Counts[k] += r.counts[k];
          for (const name of r.changed) {
            stage(rawPath(box, `project/${name}`), sealFor(box, Buffer.from(r.data[name].buffer, r.data[name].byteOffset, r.data[name].length)));
            rawFiles += 1;
          }
          notes.push(...r.notes);
          dropped.push(...r.dropped);
        };
      }
      const index = readIndex(prj);
      const touched = [];
      const prov = {};
      for (const [k, v] of Object.entries(info?.upgradedFiles && typeof info.upgradedFiles === 'object' ? info.upgradedFiles : {})) prov[k] = (Array.isArray(v) ? v : [v]).filter((x) => x && typeof x.from === 'string' && typeof x.to === 'string');
      const manifestSha = new Map((info?.manifest ?? []).filter((m) => typeof m?.name === 'string' && typeof m.sha256 === 'string').map((m) => [m.name, m.sha256]));
      const ownersOf = new Map();
      for (const x of index) for (const a of x.apps ?? []) { if (!ownersOf.has(a.id)) ownersOf.set(a.id, []); ownersOf.get(a.id).push(x.id); }
      const ownersFor = (selfId) => {
        const o = {};
        for (const [id, ids] of ownersOf) { const files = ids.filter((x) => x !== selfId).map((x) => productFile(prj, x)); if (files.length) o[id] = files; }
        return o;
      };
      let kept = 0;
      let rewritten = 0;
      const takeResult = (e, r, schemaNow) => {
        if (!r.changed) {
          if (schemaNow !== null && schemaNow !== e.schema) { e.schema = schemaNow; touched.push(e); }
          return;
        }
        stageFile(productFile(prj, e.id), r.file);
        notes.push(...r.notes);
        mergeIdMaps(appIdMap, r.appIdMap);
        for (const n of r.removed) { if (manifestSha.has(n)) removedNames.add(n); if (/(^|\/)Baggages\.xml$/.test(n) && to > ETS5_SCHEMA) ets6Counts.baggages++; }
        for (const f of r.files) {
          const was = f.was ?? f.name;
          const list = (prov[was] ??= []);
          const prev = list.find((x) => x.to === f.from);
          const rec = prev ? { ...prev, to: f.to } : manifestSha.get(was) === f.from && !list.some((x) => x.from === f.from && x.to === f.to) ? { from: f.from, to: f.to, ...(was !== f.name && { was }) } : null;
          if (prev && was !== f.name) { prev.to = f.to; prov[f.name] = [{ ...prev, was: prev.was ?? was }]; delete prov[was]; continue; }
          if (prev) prev.to = f.to;
          else if (rec) list.push(rec);
          if (!list.length) delete prov[was];
        }
        e.derivedFrom ??= { schema: Number.isFinite(Number(e.schema)) ? Number(e.schema) : r.from, id: e.id };
        e.size = r.size;
        e.schema = to;
        touched.push(e);
        rewritten += 1;
        if (Object.keys(r.appIdMap).length) {
          try {
            const metaFile = `${r.file}.meta.json`;
            const all = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
            fs.rmSync(metaFile, { force: true });
            index[index.indexOf(e)] = rebuiltEntry(e, ownAppsOnly(e) ? forApps(all) : all);
          } catch (err) { throw liftCause(e, err); }
        }
      };
      const unreadable = (e) => new StoreError(409, N_('Die Produktdatei „{file}“ im Projektkatalog ist nicht lesbar – das Schema wurde nicht angehoben.'), { code: 'productUnreadable' }, { file: e.file ?? e.id });
      const fileReadable = (e) => { try { openZip(fs.readFileSync(productFile(prj, e.id)), { codec: nodeCodec }); return true; } catch { return false; } };
      const liftCause = (e, err) => {
        console.error(`Anheben der Produktdatei ${e.file ?? e.id} gescheitert:`, err);
        if (!fileReadable(e)) return unreadable(e);
        return new StoreError(409, N_('Beim Anheben der Produktdatei „{file}“ ist ein Fehler aufgetreten: {detail} – das Schema wurde nicht angehoben.'), { code: 'productLiftError' }, { file: e.file ?? e.id, detail: String(err?.message ?? err) });
      };
      const liftError = (e, err) => {
        if (err instanceof StoreError) return err;
        if (err instanceof ConvertError && err.code === 'schemaTooOld') {
          if (to <= ETS5_SCHEMA) return true;
          return new StoreError(409, N_('Die Produktdaten haben Schema {schema} (älter als {min}, ETS4) und lassen sich nicht für ein ETS6-Projekt umwandeln. Sie sind nur in einem ETS5-Projekt verwendbar.'),
            { code: 'productSchemaOld', schema: e.schema }, { schema: e.schema, min: SCHEMA_MIN_PRODUCT });
        }
        if (err instanceof ConvertError) return liftFail(err);
        return liftCause(e, err);
      };
      const appLoc = new Map();
      const prodDir = path.join(root, sub, 'products');
      fs.mkdirSync(prodDir, { recursive: true });
      const known = {};
      const live = index.filter((x) => fs.existsSync(productFile(prj, x.id)));
      const total = live.length * 2;
      let step = 0;
      progress({ step: 'products', done: 0, total, cancellable: false });
      const plans = new Map();
      const lifted = new Map();
      let seq = 0;
      for (const e of live) {
        await pause();
        progress({ step: 'products', done: step, total });
        let plan;
        try { plan = await offThread({ kind: 'plan', file: productFile(prj, e.id), to }); } catch (err) {
          const x = liftError(e, err);
          if (x === true) { kept += 1; step += 2; continue; }
          throw x;
        }
        plans.set(e.id, plan);
        for (const a of plan.apps) if (!appLoc.has(a.id)) appLoc.set(a.id, { e, name: a.name });
        if (!plan.splittable) {
          if (plan.behind) {
            await pause();
            let r;
            const out = path.join(prodDir, `w${seq++}.knxprod`);
            try { r = await offThread({ kind: 'whole', file: productFile(prj, e.id), to, owners: ownersFor(e.id), out, dropEmptyBaggages: to > ETS5_SCHEMA }); } catch (err) {
              const x = liftError(e, err);
              if (x === true) { kept += 1; step += 2; plans.delete(e.id); continue; }
              throw x;
            }
            takeResult(e, { ...r, file: out }, r.changed ? null : plan.schema);
            for (const a of r.applications) addKnownApplication(known, a);
            plans.set(e.id, { ...plan, done: true });
          } else {
            for (const a of plan.apps) addKnownApplication(known, { oldId: a.id, id: a.id, hash: a.hash, fromHash: a.hash });
            takeResult(e, { changed: false }, plan.schema);
            plans.set(e.id, { ...plan, done: true });
          }
          step += 2;
          continue;
        }
        const runs = await liftApplications({
          plan, file: productFile(prj, e.id), to, known,
          exec: async (job) => {
            try { return await offThread(job); } catch (err) {
              const x = liftError(e, err);
              if (x === true) throw unreadable(e);
              throw x;
            }
          },
          outFor: (ext) => path.join(prodDir, `${seq++}.${ext}`),
          beforeJob: () => pause(),
          wantFacts: (a) => needApps.has(a.id),
          onMeta: (a, meta) => { if (meta.facts) factsByApp.set(a.id, meta.facts); },
        });
        lifted.set(e.id, runs);
        step += 1;
      }
      for (const e of live) {
        const plan = plans.get(e.id);
        if (!plan || plan.done) continue;
        await pause();
        progress({ step: 'products', done: step, total });
        const out = path.join(prodDir, `p${seq++}.knxprod`);
        let r;
        try {
          r = await offThread({ kind: 'package', file: productFile(prj, e.id), to, apps: plan.apps.map((a) => ({ name: a.name, lifted: lifted.get(e.id)?.get(a.name) ?? null })), known, ownIds: plan.apps.map((a) => a.id), out, dropEmptyBaggages: to > ETS5_SCHEMA });
        } catch (err) {
          const x = liftError(e, err);
          if (x === true) { kept += 1; step += 1; continue; }
          throw x;
        }
        takeResult(e, { ...r, file: out }, plan.schema);
        for (const a of lifted.get(e.id)?.values() ?? []) if (a) fs.rmSync(a.out, { force: true });
        step += 1;
      }
      for (const id of needApps) {
        if (factsByApp.has(id) || !appLoc.has(id)) continue;
        const { e, name } = appLoc.get(id);
        await pause();
        try { const f = await offThread({ kind: 'facts', file: productFile(prj, e.id), name }); if (f) factsByApp.set(id, f); } catch { }
      }
      for (const [oldId, k] of Object.entries(known)) if (factsByApp.has(oldId) && k.id !== oldId) factsByApp.set(k.id, factsByApp.get(oldId));
      fs.rmSync(prodDir, { recursive: true, force: true });
      progress({ step: 'products', done: total, total });
      const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
      let outerRewritten = 0;
      if (info) {
        const outerDir = path.join(dir, 'knxproj', 'outer');
        const outerNames = fs.existsSync(outerDir)
          ? fs.readdirSync(outerDir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => MANUFACTURER_XML.test(f) && fs.statSync(path.join(outerDir, ...f.split('/'))).isFile())
          : [];
        const byManu = new Map();
        const unreadableOuter = (name) => new StoreError(409, N_('Die Produktdatei „{file}“ im Projektkatalog ist nicht lesbar – das Schema wurde nicht angehoben.'), { code: 'productUnreadable' }, { file: name });
        const readOuter = (name) => { try { return readBytes(box, rawPath(box, `outer/${name}`)); } catch (err) { if (err instanceof StoreError) throw err; throw unreadableOuter(name); } };
        for (const name of outerNames.sort()) {
          await pause();
          const buf = readOuter(name);
          const fromSchema = schemaOfXml(decodeText(buf.subarray(0, 9000)));
          if (fromSchema === null || fromSchema > to) continue;
          if (fromSchema < SCHEMA_MIN_PRODUCT) {
            if (to <= ETS5_SCHEMA) { kept += 1; continue; }
            throw new StoreError(409, N_('Die Produktdaten haben Schema {schema} (älter als {min}, ETS4) und lassen sich nicht für ein ETS6-Projekt umwandeln. Sie sind nur in einem ETS5-Projekt verwendbar.'),
              { code: 'productSchemaOld', schema: fromSchema }, { schema: fromSchema, min: SCHEMA_MIN_PRODUCT });
          }
          const manu = name.split('/')[0];
          if (!byManu.has(manu)) byManu.set(manu, { sha: {}, behind: false });
          const g = byManu.get(manu);
          g.sha[name] = sha(buf);
          if (fromSchema < to) g.behind = true;
        }
        for (const g of byManu.values()) {
          if (!g.behind) continue;
          await pause();
          const load = () => {
            const files = {};
            const transfer = [];
            for (const name of Object.keys(g.sha)) {
              const buf = readOuter(name);
              const u8 = new Uint8Array(buf.length);
              u8.set(buf);
              files[name] = u8;
              transfer.push(u8.buffer);
            }
            return { fields: { files }, transfer };
          };
          let r;
          try { r = await offThread({ kind: 'outer', to, known, dropEmptyBaggages: to > ETS5_SCHEMA, load }); } catch (err) {
            if (err instanceof ConvertError) throw liftFail(err);
            throw err;
          }
          notes.push(...r.notes);
          mergeIdMaps(appIdMap, r.appIdMap);
          for (const n of r.removed) { if (manifestSha.has(n)) removedNames.add(n); if (g.sha[n]) stage(rawPath(box, `outer/${n}`), null); }
          const byOld = new Map((r.moves ?? []).map((m) => [m.to, m.from]));
          for (const n of r.emptyBaggages) { if (manifestSha.has(n)) removedNames.add(n); if (g.sha[n]) stage(rawPath(box, `outer/${n}`), null); ets6Counts.baggages++; }
          for (const name of r.changed.filter((n) => !r.emptyBaggages.includes(n))) {
            const was = byOld.get(name) ?? name;
            const oldSha = g.sha[was];
            const data = Buffer.from(r.data[name].buffer, r.data[name].byteOffset, r.data[name].length);
            stage(rawPath(box, `outer/${name}`), sealFor(box, data));
            if (was !== name) stage(rawPath(box, `outer/${was}`), null);
            const list = (prov[was] ??= []);
            const prev = list.find((x) => oldSha && x.to === oldSha);
            if (prev) { prev.to = sha(data); if (was !== name) { prov[name] = [{ ...prev, was: prev.was ?? was }]; delete prov[was]; } }
            else if (oldSha && manifestSha.get(was) === oldSha) list.push({ from: oldSha, to: sha(data), ...(was !== name && { was }) });
            if (was !== name && prov[was] && !prov[was].length) delete prov[was];
            if (!prov[was]?.length) delete prov[was];
            outerRewritten += 1;
          }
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
      await rawJob?.();
      stage(indexFile(prj), sealFor(box.cipher ? PLAIN : box, Buffer.from(JSON.stringify(box.cipher ? index.map(stripKnxprojName) : index, null, 2), 'utf8')));
      if (info) {
        const next = { ...info, upgrades: [...(Array.isArray(info.upgrades) ? info.upgrades : []), { from, to, at: now() }] };
        if (Object.keys(prov).length) next.upgradedFiles = prov;
        const gone = [...new Set([...(Array.isArray(info.upgradedRemoved) ? info.upgradedRemoved : []), ...removedNames])];
        if (gone.length) next.upgradedRemoved = gone;
        if (info.schema && typeof info.schema === 'object') next.schema = { ...info.schema, version: to, namespace: namespaceOfSchema(to) };
        stage(rawPath(box, 'import.json'), sealFor(box, Buffer.from(JSON.stringify(next, null, 2), 'utf8')));
      }
      progress({ step: 'checkpoint', cancellable: false });
      await pause();
      const checkpoint = withCheckpoint ? makeCheckpoint(prj, box, 'upgradeSchema') : null;
      const next = { ...p, etsSchema: to, namespace: namespaceOfSchema(to), modified: now() };
      fs.writeFileSync(path.join(root, sub, 'summary.clear'), JSON.stringify((box.cipher ? listFacts : plainFacts)({ ...next, id: prj }), null, 2));
      moves.push({ from: 'summary.json', to: 'summary.json', stage: `${sub}/summary.clear` });
      progress({ step: 'finish', cancellable: false });
      await pause();
      upgradeRun.prj = null;
      try { await commitPlan(root, { moves }, { tick, check: () => lock?.check() }); } finally { upgradeRun.prj = prj; }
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
      const droppedAttrs = dropped;
      if (droppedAttrs.length) {
        const count = droppedAttrs.reduce((c, d) => c + (d.count ?? 1), 0);
        warn.push({ code: 'upgradeDropped', text: format(t(count === 1 ? N_('Beim Umschreiben nach Schema {to} entfällt 1 Attribut, das es dort nicht gibt.') : N_('Beim Umschreiben nach Schema {to} entfallen {count} Attribute, die es dort nicht gibt.'), { to, count }), { to, count }) });
      }
      const c6 = ets6Counts;
      if (c6.spaceTags || c6.allocatorArgs || c6.comTexts || c6.comRefs || c6.security || c6.nodeTexts || c6.baggages) {
        const p = { tags: c6.spaceTags, args: c6.allocatorArgs, texts: c6.comTexts, refs: c6.comRefs, security: c6.security, nodes: c6.nodeTexts, baggages: c6.baggages };
        warn.push({ code: 'ets6Import', text: format(t(N_('Wie beim Einlesen in der ETS6 umgesetzt: {tags} Raumnutzungen als Tag, {args} Modul-Argumente als berechneter Wert, {texts} KO-Texte nach dem Standardtext der Applikation entfernt, {refs} KO-Einträge ohne weitere Angaben entfernt, {security} leere Sicherheitsangaben, {nodes} abgeleitete Namen im Gruppenobjekt-Baum, {baggages} leere Baggage-Dateien.'), p), p) });
      }
      if (c6.comTextsUnknown || c6.allocatorOpen) {
        const p = { texts: c6.comTextsUnknown, args: c6.allocatorOpen };
        warn.push({ code: 'ets6ImportOpen', text: format(t(N_('Nicht wie in der ETS6 umgesetzt, weil die Angaben der Applikation fehlen oder nicht auswertbar sind: {texts} KO-Texte und {args} Modul-Argumente bleiben wie in der ETS5.'), p), p) });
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
      factsAfterRaise.set(prj, (p.devices ?? []).filter((d) => d.appId).map((d) => d.id));
      return { etsSchema: to, from, to, checkpoint, report };
    } catch (e) {
      if (!committed) { if (lock) { if (!lock.discard(root)) throw lock.lost(); } else clearWork(root); }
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
