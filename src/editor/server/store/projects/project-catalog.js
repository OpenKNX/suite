
import crypto from 'node:crypto';
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import AdmZip from 'adm-zip';
import { mergeDpts, readDpts } from '../../../../shared/core/dpt.js';
import { format, N_ } from '../../../../shared/core/i18n.js';
import { appLang, checkProductFileName, importErrorMessage, localize, readKnxprod } from '../../../../shared/core/knxprod.js';
import { checkProductSchemaOld } from '../product-schema-old.js';
import { checkProductBlocked } from '../product-blocked.js';
import { liftFailureMessage, liftNoteWarnings, productRaisedWarning } from '../../../../shared/core/knxproj-products-lift.js';
import { ConvertError } from '../../../../shared/knx-convert/src/index.js';
import { META_VERSION, appHeads, hardware2Programs, pickHardware2Program, conflictSummary, entrySummary, fassungAllowed, fassungenOf, findSameVersion, hardwareCouplerCapabilities, hasAppNames, hasIpConfig, hasReconstructable, hasSchema, hasSegmentCoupler, downloadPluginIn, hasDownloadPlugin, withDownloadPlugin, hardwareOf, manufacturerName, mapAppId, metaFields, metaStale, rebuiltEntry, pickFassung, readMeta, schemaInZip, segmentCouplerInZip, securityProxyInZip, rfInZip, withRf, needsRf, withSecurityProxy, needsSecurityProxy, supersededBy, supersedesFor, withAppNames, withIpConfig, needsCloudConnect, withItemApps, withReconstructable, withSchema, withSegmentCoupler } from '../../../../shared/core/meta.js';
import { etsCaps, productSchemaBlock, SCHEMA_MIN_PRODUCT } from '../../../../shared/core/schema-caps.js';
import { featureMinSchema } from '../../../../shared/core/schema-need.js';
import { checkKnxprodFile, translateProductCheck } from '../../knxproj/check.js';
import { checkZipLimits } from '../../zip-limits.js';
import { convertKnxprodBuffer } from '../knxprod-schema.js';
import { checkMainThreadLift } from '../main-lift-guard.js';
import { CACHE_MAX, now, PID_RE, productId, StoreError } from './base.js';
import { KEEP, validEtsSchema } from './checks.js';
import { late } from './ctx.js';
import { DeriveVerifyError, getDeriveMode, onDropMemory, READER_VERSION, readDerivedFile, writeDerivedFile } from './derive.js';
import { TEMPLATE_DISK_FACTOR, TEMPLATE_FACTOR, TEMPLATE_LOCALIZED_FACTOR } from './model-cache.js';
import { baseFileName, fromKnxproj, isEntry, PLAIN, readClearIndex, readJsonOrThrow, stripKnxprojName, withKnxprojName, writeAtomic, writeJson } from './io.js';

export function createProjectCatalog(ctx) {
  const { catalog, appNamesCache, cache, couplerCaps, dptBits, dptCache, i18nCache, ipConfigCache, keys, masterCache, reconstructableCache, schemaCache, segmentCouplerCache, securityProxyCache, rfCache, downloadPluginCache, cloudConnectCache } = ctx;
  const { boxOf, checkPid, dirOf, exists, indexFile, isSealedDir, lockedError, productFile, readProject, readProjectShared, saveProject } = late(ctx, 'boxOf', 'checkPid', 'dirOf', 'exists', 'indexFile', 'isSealedDir', 'lockedError', 'productFile', 'readProject', 'readProjectShared', 'saveProject');

  const indexMemo = new Map();
  onDropMemory((prj) => { indexMemo.delete(prj); });
  function readIndexShared(prj) {
    const box = boxOf(prj);
    const file = indexFile(prj);
    let key = null;
    try { const st = fs.statSync(file); key = `${st.size}/${st.mtimeMs}/${st.ino}/${st.ctimeMs}`; } catch { }
    const hit = key === null ? null : indexMemo.get(prj);
    if (hit && hit.key === key && hit.cipher === box.cipher) return hit.value;
    const value = box.cipher ? readClearIndex(box) : readJsonOrThrow(file, box) ?? [];
    if (key === null) indexMemo.delete(prj);
    else { indexMemo.set(prj, { key, cipher: box.cipher, value }); while (indexMemo.size > CACHE_MAX) indexMemo.delete(indexMemo.keys().next().value); }
    return value;
  }
  function readIndex(prj) {
    return structuredClone(readIndexShared(prj));
  }
  function saveIndex(prj, index) {
    const box = boxOf(prj);
    indexMemo.delete(prj);
    ctx.historyTouchFile?.(prj, indexFile(prj));
    writeJson(indexFile(prj), box.cipher ? index.map(stripKnxprojName) : index, { box: box.cipher ? PLAIN : box });
  }
  function rebuildIndexEntries(prj, fresh) {
    let n = 0;
    const next = readIndex(prj).map((e) => {
      const f = isEntry(e) ? fresh.get(e.id) : null;
      if (!f || !metaStale(e)) return e;
      n++;
      return rebuiltEntry(e, f);
    });
    if (!n) return 0;
    const box = boxOf(prj);
    indexMemo.delete(prj);
    writeJson(indexFile(prj), box.cipher ? next.map(stripKnxprojName) : next, { box: box.cipher ? PLAIN : box });
    return n;
  }
  function publicIndex(prj) {
    const dir = dirOf(prj);
    if (!isSealedDir(dir)) return readJsonOrThrow(indexFile(prj)) ?? [];
    const k = keys.get(prj);
    const index = readClearIndex({ dir, cipher: k?.cipher ?? null });
    if (!index) throw lockedError(prj);
    return index.filter(isEntry);
  }
  const usedBy = (p, e) => {
    const direct = p.devices.filter((d) => d.pid === e.id).map((d) => d.id);
    if (direct.length) return direct;
    const makers = new Set((e.apps ?? []).map((a) => /^M-[0-9A-F]{4}_/i.exec(a.id ?? '')?.[0]).filter(Boolean));
    return makers.size ? p.devices.filter((d) => makers.has(/^M-[0-9A-F]{4}_/i.exec(d.appId ?? '')?.[0]) && ap2Uses(p.id, d, e)).map((d) => d.id) : [];
  };
  const h2pMemo = new Map();
  onDropMemory((prj) => { for (const k of h2pMemo.keys()) if (k.startsWith(`${prj}/`)) h2pMemo.delete(k); });
  function hardware2ProgramsOf(prj, pid) {
    const stamp = productStamp(prj, pid);
    if (!stamp) return [];
    const key = `${prj}/${pid}`;
    const hit = h2pMemo.get(key);
    if (hit?.stamp === stamp) return hit.list;
    let list = [];
    try { list = hardware2Programs(new AdmZip(fs.readFileSync(productFile(prj, pid)))); } catch { list = []; }
    h2pMemo.set(key, { stamp, list });
    return list;
  }
  const CAPS_FILE = 'coupler-caps.json';
  const CAPS_KEY = { kind: 'coupler-caps', v: 1, reader: READER_VERSION, meta: META_VERSION };
  function capsStore(prj) {
    let s = couplerCaps.get(prj);
    if (!s) { s = readDerivedFile(boxOf(prj), CAPS_FILE, CAPS_KEY) ?? {}; couplerCaps.set(prj, s); }
    return s;
  }
  onDropMemory((prj) => { couplerCaps.delete(prj); dptBits.delete(prj); });
  function couplerCapabilitiesOf(prj, pid, appId) {
    if (typeof pid !== 'string' || !PID_RE.test(pid) || !publicIndex(prj).some((e) => e.id === pid)) return null;
    const stamp = productStamp(prj, pid);
    if (!stamp) return null;
    const store = capsStore(prj);
    const hit = store[pid]?.stamp === stamp ? store[pid] : null;
    if (hit && Object.hasOwn(hit.apps, appId)) return hit.apps[appId];
    let caps;
    try { caps = hardwareCouplerCapabilities(new AdmZip(fs.readFileSync(productFile(prj, pid))), appId); } catch { return null; }
    store[pid] = { stamp, apps: { ...hit?.apps, [appId]: caps } };
    writeDerivedFile(boxOf(prj), CAPS_FILE, CAPS_KEY, store);
    return caps;
  }
  function ap2Uses(prj, d, e) {
    if (!d?.pid || !d.appId || d.pid === e.id || !(e.apps ?? []).length || typeof d.pid !== 'string' || !PID_RE.test(d.pid)) return false;
    const hp = pickHardware2Program(hardware2ProgramsOf(prj, d.pid), { h2pId: d.product?.hardware2ProgramRefId ?? null, appId: d.appId });
    if (!hp?.hasAp2 || hp.appIds.length < 2) return false;
    return (e.apps ?? []).some((a) => a.id !== d.appId && hp.appIds.includes(a.id));
  }

  function entrySchema(prj, e, { global = false } = {}) {
    if (hasSchema(e)) return e.schema;
    if (!schemaCache.has(e.id)) {
      let schema = null;
      try { schema = schemaInZip(new AdmZip(global ? catalog.getFile(e.id) : fs.readFileSync(productFile(prj, e.id)))); } catch { }
      schemaCache.set(e.id, structuredClone(schema));
    }
    return schemaCache.get(e.id);
  }
  const SCHEMA_FEATURE_TEXT = {
    secure: N_('KNX Secure gibt es erst ab Schema {schema}. Projekt mit „Schema anheben …“ anheben, um es zu nutzen.'),
    routingLatency: N_('Die Netzwerklatenz des Backbones gibt es erst ab Schema {schema}. Projekt mit „Schema anheben …“ anheben, um sie zu setzen.'),
    groupSecurity: N_('Die Sicherheit von Gruppenadressen gibt es erst ab Schema {schema}. Projekt mit „Schema anheben …“ anheben, um sie zu setzen.'),
    subnetIsolation: N_('Die Subnetz-Isolierung gibt es erst ab Schema {schema}. Projekt mit „Schema anheben …“ anheben, um sie zu setzen.'),
  };
  function requireSchemaFeature(p, feature) {
    if (p.etsSchema === undefined || p.etsSchema === null || etsCaps(p.etsSchema)[feature] !== false) return;
    const schema = featureMinSchema(feature);
    throw new StoreError(409, SCHEMA_FEATURE_TEXT[feature], { code: 'schemaSecure', schema }, { schema });
  }
  function checkProductCapabilities(p, zip, appId = null) {
    if (!zip || p.etsSchema === undefined || p.etsSchema === null || etsCaps(p.etsSchema).segmentCoupler !== false) return;
    let caps = null;
    try { caps = hardwareCouplerCapabilities(zip, appId); } catch { }
    if (!caps?.includes('SegmentCoupler')) return;
    const schema = featureMinSchema('segmentCoupler');
    throw new StoreError(409, N_('Segmentkoppler gibt es erst ab Schema {schema} (ETS6) – das Projekt hat Schema {project}. Projekt mit „Schema anheben …“ anheben, um dieses Produkt zu verwenden.'),
      { code: 'segmentCouplerSchema', schema }, { schema, project: p.etsSchema });
  }
  function checkProductSchema(p, schema) {
    const block = productSchemaBlock(p.etsSchema, schema);
    if (!block) return;
    if (block === 'tooOld') {
      try { checkProductSchemaOld(schema); } catch (e) {
        const m = importErrorMessage(e);
        throw new StoreError(409, m.text, { code: 'productSchemaOld', schema }, m.params);
      }
    }
    throw new StoreError(409, N_('Produktdaten in Schema {schema} – das Projekt hat Schema {project}. Neuere Produktdaten lassen sich erst nach dem Anheben des Projekts übernehmen.'),
      { code: 'productSchema', schema }, { schema, project: p.etsSchema });
  }

  function chooseFassung(prj, p, g, appId) {
    const same = { entry: g, appId };
    const list = fassungenOf(catalog?.listProducts?.() ?? [], g);
    const inProject = new Set(readIndex(prj).map((e) => e.id));
    let pick = list.find((f) => f.id === g.id && inProject.has(f.id) && fassungAllowed(p.etsSchema, f)) ?? list.find((f) => inProject.has(f.id) && fassungAllowed(p.etsSchema, f));
    if (!pick) pick = pickFassung(list, p.etsSchema);
    if (!pick || pick.id === g.id) return same;
    if (appId === undefined || appId === null) return { entry: pick, appId };
    const mapped = mapAppId(g, appId, pick);
    return mapped ? { entry: pick, appId: mapped } : same;
  }

  function listCatalog(prj) {
    const p = readProjectShared(prj);
    return readIndexShared(prj).map((e) => ({ ...withI18n(prj, withKnxprojName(p, e)), usedBy: usedBy(p, e) }));
  }

  function getCatalogEntry(prj, pid) {
    const p = readProjectShared(prj);
    const e = readIndexShared(prj).find((x) => x.id === pid);
    return e ? withI18n(prj, withKnxprojName(p, e)) : null;
  }

  function fillFileCaches(prj, e) {
    const need = {
      i18n: !e.i18n && !i18nCache.has(e.id),
      names: !hasAppNames(e) && !appNamesCache.has(e.id),
      reconstructable: !hasReconstructable(e) && !reconstructableCache.has(e.id),
      ipConfig: !hasIpConfig(e) && !ipConfigCache.has(e.id),
      schema: !hasSchema(e) && !schemaCache.has(e.id),
      segment: !hasSegmentCoupler(e) && !segmentCouplerCache.has(e.id),
      rf: needsRf(e) && !rfCache.has(e.id),
      proxy: needsSecurityProxy(e) && !securityProxyCache.has(e.id),
      plugin: !hasDownloadPlugin(e) && !downloadPluginCache.has(e.id),
    };
    if (!Object.values(need).some(Boolean)) return;
    let zip = null;
    try { zip = new AdmZip(fs.readFileSync(productFile(prj, e.id))); } catch { }
    let meta = null;
    if (zip && (need.i18n || need.segment || need.proxy || need.rf)) {
      try { meta = readMeta(zip, hardwareOf(zip)); } catch { }
    }
    const wanted = ['names', 'reconstructable', 'ipConfig', 'downloadPlugin'].filter((k) => (k === 'downloadPlugin' ? need.plugin : need[k]));
    let heads = null;
    if (zip && wanted.length) {
      try { heads = appHeads(zip, wanted); } catch {
        heads = {};
        for (const k of wanted) { try { heads[k] = appHeads(zip, [k])[k]; } catch { } }
      }
    }
    if (need.i18n) i18nCache.set(e.id, structuredClone(meta?.i18n ?? null));
    if (need.names) appNamesCache.set(e.id, structuredClone(heads?.names ?? null));
    if (need.reconstructable) reconstructableCache.set(e.id, structuredClone(heads?.reconstructable ?? null));
    if (need.ipConfig) ipConfigCache.set(e.id, structuredClone(heads?.ipConfig ?? null));
    if (need.schema) {
      let schema = null;
      if (meta) schema = meta.schema ?? null;
      else if (zip) { try { schema = schemaInZip(zip); } catch { } }
      schemaCache.set(e.id, structuredClone(schema));
    }
    if (need.plugin) {
      let ids = null;
      if (zip) { try { ids = downloadPluginIn(zip, heads); } catch { } }
      downloadPluginCache.set(e.id, structuredClone(ids));
    }
    if (need.rf) rfCache.set(e.id, structuredClone(meta ? rfInZip(zip, meta) : null));
    if (need.proxy) securityProxyCache.set(e.id, structuredClone(meta ? securityProxyInZip(zip, meta) : null));
    if (need.segment) segmentCouplerCache.set(e.id, structuredClone(meta ? segmentCouplerInZip(zip, meta) : null));
  }
  function cloudConnectOf(prj, pid, appId) {
    const e = readIndexShared(prj).find((x) => x.id === pid);
    const a = e && withItemApps(e).apps?.find((x) => x.id === appId);
    if (!a?.secure) return null;
    if (a.cloudConnect !== undefined) return a.cloudConnect;
    if (!needsCloudConnect(e)) return null;
    if (!cloudConnectCache.has(e.id)) {
      let found = null;
      try { found = appHeads(new AdmZip(fs.readFileSync(productFile(prj, e.id))), ['cloudConnect']).cloudConnect; } catch (err) {
        if (['EBUSY', 'EPERM', 'EACCES', 'EMFILE', 'ENFILE', 'EIO'].includes(err?.code)) throw err;
      }
      cloudConnectCache.set(e.id, found);
    }
    return cloudConnectCache.get(e.id)?.[appId] ?? null;
  }
  function withI18n(prj, e) {
    let out = withItemApps(e);
    if (manufacturerName(e.manufacturer) !== e.manufacturer) out = { ...out, manufacturer: manufacturerName(e.manufacturer) };
    fillFileCaches(prj, e);
    if (!e.i18n) {
      const i18n = i18nCache.get(e.id);
      if (i18n) out = { ...out, i18n };
    }
    if (!hasAppNames(e)) out = withAppNames(out, appNamesCache.get(e.id));
    if (!hasReconstructable(e)) out = withReconstructable(out, reconstructableCache.get(e.id));
    if (!hasIpConfig(e)) out = withIpConfig(out, ipConfigCache.get(e.id));
    if (!hasSchema(e)) out = withSchema(out, entrySchema(prj, e));
    if (!hasSegmentCoupler(e)) out = withSegmentCoupler(out, segmentCouplerCache.get(e.id));
    if (needsSecurityProxy(e)) out = withSecurityProxy(out, securityProxyCache.get(e.id));
    if (needsRf(e)) out = withRf(out, rfCache.get(e.id));
    if (!hasDownloadPlugin(e)) out = withDownloadPlugin(out, downloadPluginCache.get(e.id));
    return out;
  }

  function addToCatalog(prj, { pid, buffer, fileName, replace = false, t } = {}) {
    const p = readProject(prj);
    let source;
    let derivedFrom = null;
    if (pid !== undefined) {
      checkPid(pid);
      const g0 = catalog?.getEntry(pid);
      const g = g0 && chooseFassung(prj, p, g0).entry;
      if (g) pid = g.id;
      buffer = g && catalog.getFile(pid);
      if (!buffer) throw new StoreError(404, 'Produkt nicht im globalen Katalog.');
      fileName = g.file;
      source = { kind: 'global', pid };
      if (g.derivedFrom) derivedFrom = g.derivedFrom;
    } else {
      if (!buffer?.length) throw new StoreError(400, 'Keine Datei empfangen.');
      try { checkProductFileName(fileName); } catch (e) { const m = importErrorMessage(e); throw new StoreError(400, m.text, { code: 'zipFile' }, m.params); }
      source = { kind: 'upload' };
    }
    fileName = baseFileName(fileName || 'produkt.knxprod');
    const id = productId(buffer);
    checkProductBlocked(buffer, (text, params) => new StoreError(409, text, { code: 'productBlocked' }, params));
    const original = buffer;
    let converted = false;
    let liftNotes = [];
    let liftedFrom = null;
    if (validEtsSchema(p.etsSchema) && !readIndex(prj).some((e) => e.id === id)) {
      let s = null;
      try { checkZipLimits(buffer); s = schemaInZip(new AdmZip(buffer)); } catch { }
      if (s !== null && s >= SCHEMA_MIN_PRODUCT && s < p.etsSchema) {
        checkMainThreadLift(buffer, { file: fileName, schema: p.etsSchema });
        let r;
        try { r = convertKnxprodBuffer(buffer, p.etsSchema); } catch (e) {
          if (e instanceof ConvertError) { const m = liftFailureMessage(e, p.etsSchema); throw new StoreError(409, m.text, { code: 'productLiftFailed', convertCode: e.code }, m.params); }
          r = { changed: false };
        }
        if (r.changed) { derivedFrom ??= { schema: s, id }; buffer = r.buffer; converted = true; liftNotes = r.notes; liftedFrom = s; }
      }
    }
    const index = readIndex(prj);
    const existing = index.find((e) => e.id === id);

    if (existing && !replace) return { entry: withKnxprojName(p, existing), isNew: false, replaced: [], existing: true };
    const newer = !existing && !replace && supersededBy(index, id);
    if (newer) return { entry: withKnxprojName(p, newer), isNew: false, replaced: [], existing: true, superseded: true };

    let same, drop, hits, parsed, fields, check;
    if (existing) same = drop = [existing];
    else {
      try {
        checkZipLimits(original);
        check = checkKnxprodFile(original);
        parsed = { apps: readKnxprod(buffer), zip: new AdmZip(buffer), size: buffer.length };
        fields = metaFields(readMeta(parsed.zip), parsed.apps);
      } catch (e) {
        const m = importErrorMessage(e);
        throw new StoreError(400, m.text, {}, m.params);
      }
      checkProductSchema(p, fields.schema);
      checkProductCapabilities(p, parsed.zip);
      hits = findSameVersion(index, fields, id);
      same = hits.map((x) => x.entry);
      drop = hits.filter((x) => x.covered).map((x) => x.entry);
    }

    if (same.length) {
      const inUse = drop.flatMap((e) => usedBy(p, e));
      const conflict = { identical: !!existing, entries: existing ? same.map((e) => entrySummary(withKnxprojName(p, e))) : hits.map((h) => conflictSummary({ ...h, entry: withKnxprojName(p, h.entry) })), inUse };
      if (!replace) {
        throw new StoreError(409, 'Diese Applikationsversion ist bereits im Projektkatalog.', { conflict });
      }
      if (inUse.length) {
        throw new StoreError(409, inUse.length === 1
          ? N_('Der Projektkatalog-Eintrag wird von 1 Gerät im Projekt verwendet und kann nicht ersetzt werden.')
          : N_('Der Projektkatalog-Eintrag wird von {n} Geräten im Projekt verwendet und kann nicht ersetzt werden.'), { conflict }, { n: inUse.length });
      }
    }

    if (existing) {
      Object.assign(existing, { file: fileName, added: now(), source });
      saveIndex(prj, index);
      saveProject(p);
      return { entry: existing, isNew: false, replaced: [] };
    }

    ctx.historyTouchFile?.(prj, productFile(prj, id));
    writeAtomic(productFile(prj, id), buffer);
    const entry = { id, file: fileName, size: buffer.length, added: now(), source, ...fields, ...(derivedFrom && { derivedFrom }) };
    const supersedes = supersedesFor(drop, id);
    if (supersedes) entry.supersedes = supersedes;
    const next = index.filter((e) => !drop.includes(e));
    next.push(entry);
    saveIndex(prj, next);
    saveProject(p);
    for (const e of drop) {
      cache.delete(`${prj}/${e.id}`);
      ctx.historyTouchFile?.(prj, productFile(prj, e.id));
      fs.rmSync(productFile(prj, e.id), { force: true });
    }
    parsed.stamp = productStamp(prj, id);
    remember(`${prj}/${id}`, parsed);
    let report = check ? translateProductCheck(check, t) : null;
    if (converted) {
      report ??= { warnings: [], productData: [] };
      const lift = liftNoteWarnings(liftNotes, { ets6Schema: p.etsSchema }).map((w) => ({ code: w.code, message: format((t ?? KEEP)(w.text, w.params), w.params ?? {}) }));
      const raised = productRaisedWarning(liftedFrom, p.etsSchema);
      report = { ...report, productData: [...(report.productData ?? []), { code: raised.code, message: format((t ?? KEEP)(raised.text, raised.params), raised.params) }], warnings: [...report.warnings, ...lift, { code: 'productSignature', message: (t ?? KEEP)(N_('Die Herstellersignatur (M-XXXX.signature) entfällt, weil die Herstellerdateien umgeschrieben wurden; die Datei muss extern signiert werden.')) }] };
    }
    return { entry, isNew: true, replaced: drop.map((e) => e.id), ...(report && { report }) };
  }

  function removeFromCatalog(prj, pid) {
    checkPid(pid);
    const p = readProject(prj);
    const index = readIndex(prj);
    const entry = index.find((e) => e.id === pid);
    if (!entry) throw new StoreError(404, 'Produkt nicht im Projektkatalog.');
    const inUse = usedBy(p, entry);
    if (inUse.length) {
      throw new StoreError(409, inUse.length === 1
        ? N_('Der Projektkatalog-Eintrag wird von 1 Gerät im Projekt verwendet und kann nicht entfernt werden.')
        : N_('Der Projektkatalog-Eintrag wird von {n} Geräten im Projekt verwendet und kann nicht entfernt werden.'), { inUse }, { n: inUse.length });
    }
    return dropEntries(p, index, [entry]);
  }

  function cleanupCatalog(prj) {
    const p = readProject(prj);
    const index = readIndex(prj);
    const unused = index.filter((e) => !usedBy(p, e).length);
    if (!unused.length) return { removed: [] };
    return dropEntries(p, index, unused);
  }

  function catalogToGlobal(prj, pid) {
    checkPid(pid);
    if (!catalog) throw new Error('catalogToGlobal: globaler Katalog fehlt');
    readProject(prj);
    const e = readIndex(prj).find((x) => x.id === pid);
    if (!e) throw new StoreError(404, 'Produkt nicht im Projektkatalog.');
    let buffer;
    try { buffer = fs.readFileSync(productFile(prj, pid)); } catch { throw new StoreError(404, 'Produkt nicht im Projektkatalog.'); }
    const own = fromKnxproj(e) || e.source?.kind === 'knxproj';
    const appId = Array.isArray(e.apps) && typeof e.apps[0]?.id === 'string' ? e.apps[0].id : null;
    const fileName = own && appId ? `${appId}.knxprod` : String(e.file || `${pid}.knxprod`);
    let r;
    const derived = e.derivedFrom && typeof e.derivedFrom === 'object' ? e.derivedFrom : null;
    const outName = baseFileName(fileName);
    try { r = catalog.addProduct(buffer, outName, { onlyOwnApps: own, probeLift: false, ...(derived && { derivedFrom: derived }) }); } catch (err) {
      if (err?.syscall) throw err;
      if (err instanceof StoreError) throw err;
      const m = importErrorMessage(err);
      throw new StoreError(400, m.text, {}, m.params);
    }
    if (r.isNew) return { status: 'added', entry: r.entry };
    const present = r.entry ?? (r.conflict?.entries?.[0] ? catalog.getEntry(r.conflict.entries[0].id) : null);
    return { status: 'present', ...(present && { entry: present }) };
  }

  function dropEntries(p, index, entries) {
    saveIndex(p.id, index.filter((e) => !entries.includes(e)));
    saveProject(p);
    for (const e of entries) cache.delete(`${p.id}/${e.id}`);
    const named = entries.map((e) => withKnxprojName(p, e));
    for (const e of entries) { ctx.historyTouchFile?.(p.id, productFile(p.id, e.id)); fs.rmSync(productFile(p.id, e.id), { force: true }); }
    return { removed: named.map(entrySummary) };
  }

  function remember(key, parsed, factor = TEMPLATE_FACTOR) {
    cache.set(key, parsed, (parsed.size ?? 0) * factor);
  }

  function productZip(prj, entry, global) {
    try { return global ? new AdmZip(catalog.getFile(entry.id)) : getProduct(prj, entry.id)?.zip ?? null; } catch { return null; }
  }
  function productStamp(prj, pid) {
    try { const st = fs.statSync(productFile(prj, pid)); return `${st.size}/${st.mtimeMs}`; } catch { return null; }
  }
  function getProduct(prj, pid) {
    if (typeof pid !== 'string' || !PID_RE.test(pid)) return null;
    const key = `${prj}/${pid}`;
    const hit = cache.get(key);
    if (hit) {
      if (hit.stamp === productStamp(prj, pid)) return hit;
      cache.delete(key);
    }
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    if (!publicIndex(prj).some((e) => e.id === pid)) return null;
    const file = productFile(prj, pid);
    if (!fs.existsSync(file)) return null;
    const stamp = productStamp(prj, pid);
    const buffer = fs.readFileSync(file);
    const disk = ctx.modelDisk?.enabled && !isSealedDir(dirOf(prj)) ? ctx.modelDisk : null;
    const sha = disk ? disk.hashOf(buffer) : null;
    let apps = sha ? disk.read(sha, { size: buffer.length }) : null;
    const fromDisk = !!apps;
    if (apps && getDeriveMode() === 'verify' && !isDeepStrictEqual(apps, readKnxprod(buffer))) {
      throw new DeriveVerifyError(`Modell aus dem Platten-Zwischenspeicher weicht vom frisch gelesenen ab: Produkt ${pid}`);
    }
    if (!apps) {
      apps = readKnxprod(buffer);
      if (sha) disk.store(sha, apps, { size: buffer.length });
    }
    const parsed = { apps, zip: new AdmZip(buffer), size: buffer.length, stamp };
    remember(key, parsed, fromDisk ? TEMPLATE_DISK_FACTOR : TEMPLATE_FACTOR);
    return parsed;
  }
  function templatesOf(prj, pid) {
    return getProduct(prj, pid);
  }
  function localizedTemplate(prj, pid, appId, lang) {
    if (typeof pid !== 'string' || !PID_RE.test(pid)) return null;
    const base = `${prj}/${pid}#T${appId}/`;
    const stamp = productStamp(prj, pid);
    const reqKey = base + (lang ?? '');
    const hit = cache.get(reqKey);
    if (hit && hit.stamp !== stamp) cache.delete(`${prj}/${pid}`);
    else if (hit) {
      if (!hit.alias) return hit.model;
      const target = cache.get(hit.alias);
      if (target?.stamp === stamp) return target.model;
    }
    const all = templatesOf(prj, pid);
    const raw = all?.apps.find((x) => x.id === appId);
    if (!raw) return null;
    const l = appLang(raw, lang);
    const resolved = cache.get(base + l);
    let template = resolved?.stamp === all.stamp ? resolved.model : null;
    if (!template) {
      template = localize(raw, l);
      cache.set(base + l, { model: template, stamp: all.stamp }, Math.round(all.size * TEMPLATE_LOCALIZED_FACTOR / Math.max(1, all.apps.length)));
      setImmediate(() => { ctx.factsModelLoaded?.(prj, pid, appId); });
    }
    if (base + l !== reqKey) cache.set(reqKey, { alias: base + l, stamp: all.stamp }, 0);
    return template;
  }
  function residentTemplate(prj, pid, appId, lang) {
    if (typeof pid !== 'string' || !PID_RE.test(pid)) return null;
    const stamp = productStamp(prj, pid);
    if (!stamp) return null;
    const base = `${prj}/${pid}#T${appId}/`;
    const peekModel = (key) => {
      const hit = cache.peek(key);
      if (!hit || hit.stamp !== stamp) return null;
      if (!hit.alias) return hit.model ?? null;
      const target = cache.peek(hit.alias);
      return target?.stamp === stamp ? target.model ?? null : null;
    };
    const direct = peekModel(base + (lang ?? ''));
    if (direct) return direct;
    const all = cache.peek(`${prj}/${pid}#templates`);
    const raw = all?.stamp === stamp ? all.apps.find((x) => x.id === appId) : null;
    return raw ? peekModel(base + appLang(raw, lang)) : null;
  }

  function dptsOf(pid, read, lang = 'de-DE') {
    const ckey = `${pid}|${lang}`;
    if (dptCache.has(ckey)) return dptCache.get(ckey);
    let list = [];
    try {
      const buffer = read();
      if (!buffer) return [];
      const zip = new AdmZip(buffer);
      const e = zip.getEntries().find((x) => /(^|\/)knx_master\.xml$/i.test(x.entryName));
      if (e) {
        const data = e.getData();
        const hash = crypto.createHash('sha1').update(data).digest('hex');
        const mkey = `${hash}|${lang}`;
        if (!masterCache.has(mkey)) masterCache.set(mkey, structuredClone(readDpts(zip.readAsText(e), { lang })));
        list = masterCache.get(mkey);
      }
    } catch { list = []; }
    dptCache.set(ckey, list);
    return list;
  }

  function dptsOfProject(prj, lang, { check = true } = {}) {
    if (check) readProject(prj);
    const fromProject = publicIndex(prj).map((e) => dptsOf(e.id, () => {
      const f = productFile(prj, e.id);
      return fs.existsSync(f) ? fs.readFileSync(f) : null;
    }, lang));
    if (fromProject.some((l) => l.length)) return { list: mergeDpts(fromProject), own: true };
    return { list: mergeDpts((catalog?.listProducts() ?? []).map((e) => dptsOf(e.id, () => catalog.getFile(e.id), lang))), own: false };
  }
  function listDpts(prj, { lang } = {}) {
    return dptsOfProject(prj, lang).list;
  }
  const DPT_FILE = 'dpt-bits.json';
  const dptKey = (src) => ({ kind: 'dpt-bits', v: 1, reader: READER_VERSION, meta: META_VERSION, src });
  const dptSrc = (prj) => crypto.createHash('sha1').update(publicIndex(prj).map((e) => `${e.id}@${productStamp(prj, e.id) ?? ''}`).sort().join('|')).digest('hex');
  const globalSig = () => crypto.createHash('sha1').update((catalog?.listProducts() ?? []).map((e) => e.id).sort().join('|')).digest('hex');
  function dptBitsSaved(prj, src) {
    const hit = dptBits.get(prj);
    if (hit?.src === src && (hit.own || hit.global === globalSig())) return hit.bits;
    const v = readDerivedFile(boxOf(prj), DPT_FILE, dptKey(src));
    if (!v?.bits || (!v.own && v.global !== globalSig())) return null;
    const bits = new Map(Object.entries(v.bits));
    dptBits.set(prj, { src, bits, own: !!v.own, global: v.global ?? null });
    return bits;
  }
  function dptBitsOf(prj) {
    const src = dptSrc(prj);
    const saved = dptBitsSaved(prj, src);
    if (saved) return saved;
    boxOf(prj);
    const { list, own } = dptsOfProject(prj, undefined, { check: false });
    const obj = Object.fromEntries(list.filter((x) => Number.isFinite(x.bits)).map((x) => [x.id, x.bits]));
    const global = own ? null : globalSig();
    writeDerivedFile(boxOf(prj), DPT_FILE, dptKey(src), { own, global, bits: obj });
    const bits = new Map(Object.entries(obj));
    dptBits.set(prj, { src, bits, own, global });
    return bits;
  }
  const dptBitsMissing = (prj) => !dptBitsSaved(prj, dptSrc(prj));
  function couplerCapsMissing(prj, list) {
    const store = capsStore(prj);
    return list.some((x) => { const stamp = productStamp(prj, x.pid); const e = store[x.pid]; return !!stamp && !(e?.stamp === stamp && Object.hasOwn(e.apps, x.appId)); });
  }

  return { addToCatalog, catalogToGlobal, checkProductCapabilities, couplerCapabilitiesOf, cloudConnectOf, checkProductSchema, productZip, requireSchemaFeature, chooseFassung, cleanupCatalog, entrySchema, getCatalogEntry, getProduct, localizedTemplate, residentTemplate, productStamp, listCatalog, listDpts, dptBitsOf, dptBitsMissing, couplerCapsMissing, publicIndex, readIndex, readIndexShared, rebuildIndexEntries, removeFromCatalog };
}
