
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { cleanDeviceSpaces, normalizeBuildings } from '../../../../shared/core/buildings.js';
import { cleanChannelRefs, cleanTradeDevices, normalizeTrades } from '../../../../shared/core/functions.js';
import { gaStyleOf, normalizeGroupAddresses } from '../../../../shared/core/group-addresses.js';
import { decodeText } from '../../../../shared/core/knxproj-container.js';
import { etsSchemaOf } from '../../../../shared/core/knxproj-master.js';
import { readProductData as coreProductData } from '../../../../shared/core/knxproj-products.js';
import { VALUES_SCHEMA } from '../../../../shared/core/logic.js';
import { NAMESPACE_RE, namespaceOfSchema, validNamespace } from '../../../../shared/core/project-tags.js';
import { child, mergeXmlTree, parseXml } from '../../../../shared/core/xml.js';
import { writeXml } from '../../../../shared/core/knxproj-write.js';
import { boundedComment } from '../../../../shared/core/rtf.js';
import { ETS6_SCHEMA } from '../../../../shared/core/schema-caps.js';
import { normalizeTopology } from '../../../../shared/core/topology.js';
import { CACHE_MAX, NAME_MAX, StoreError } from './base.js';
import { PROJECT_SCHEMA, validEtsSchema } from './checks.js';
import { late } from './ctx.js';
import { assertSameDerived, deriveDevice, deriveLinks, deriveStructure, deviceModifiedOf, getDeriveMode, ModelDeferred, onDropMemory, projectIdOfFiles, READER_VERSION, readDerivedFile, writeDerivedFile, xmlDevicesOf } from './derive.js';
import { isEntry, PLAIN, rawPath, readBytes, readJson, tamperedError } from './io.js';
import { journalGen } from './journal.js';
import { joinKeys, statKeys, XmlDoc } from './xml-doc.js';

export function metaOfImport(j) {
  return {
    file: typeof j?.file === 'string' ? j.file : '', at: typeof j?.imported === 'string' ? j.imported : '', projectId: j?.projectId,
    schema: etsSchemaOf(j?.schema?.version), namespace: j?.schema?.namespace, projectName: j?.info?.ProjectName,
    apps: j?.apps && typeof j.apps === 'object' ? j.apps : {},
    origin: j?.origin === 'created' ? 'created' : 'import',
  };
}

export function projectOf({ id, s, meta, links = {}, archived = false, projectId = null, modified = null }) {
  const { gaIds, key, report, counts, lastModified, devices, ...rest } = s;
  const nsNumber = Number(NAMESPACE_RE.exec(rest.namespace ?? '')?.[1]);
  const etsSchema = validNamespace(rest.namespace) && validEtsSchema(nsNumber) ? nsNumber : validEtsSchema(meta.schema) ? meta.schema : ETS6_SCHEMA;
  const base = String(meta.file).replace(/\.knxproj$/i, '');
  const p = {
    id, schema: PROJECT_SCHEMA, etsSchema, ...rest,
    name: String(rest.name || meta.projectName || base || 'Projekt').trim().slice(0, NAME_MAX) || 'Projekt',
    description: boundedComment(rest.description),
    modified: lastModified ?? '',
    namespace: validNamespace(rest.namespace) && nsNumber === etsSchema ? rest.namespace : namespaceOfSchema(etsSchema),
    devices: devices.map((d) => {
      const { created: _c, ...bare } = d;
      const at = d.ets?.id ? modified?.get(d.ets.id) : null;
      const x = at ? { ...bare, modified: at } : bare;
      return links[d.id] && Object.keys(links[d.id]).length ? { ...x, links: structuredClone(links[d.id]) } : x;
    }),
    ...(meta.origin !== 'created' && { imported: { kind: 'knxproj', file: meta.file, at: meta.at, projectId: projectId ?? meta.projectId ?? undefined, details: true, functions: true, ip: true, backbone: true, parked: true, passwords: true, secure: true } }),
    ...(archived && { archived: true }),
    ...(meta.origin === 'created' && projectId && { etsProjectId: projectId }),
  };
  p.topology = normalizeTopology(p.topology, p.devices);
  p.buildings = normalizeBuildings(p.buildings);
  p.devices = cleanDeviceSpaces(p.buildings, p.devices);
  const unmapped = gaStyleOf(p.groupAddresses) === 'Free' && !Array.isArray(p.groupAddresses.ranges);
  p.groupAddresses = normalizeGroupAddresses(p.groupAddresses);
  if (unmapped) p.groupAddresses.unmapped = true;
  p.trades = cleanTradeDevices(normalizeTrades(p.trades), p.devices);
  cleanChannelRefs(p.buildings, p.devices);
  return p;
}

const todoMemo = new Map();
const todoMemoMax = 64;
export function alignTodoIds(prj, todos) {
  const prev = todoMemo.get(prj);
  const kept = new Set();
  if (prev?.length) {
    const free = [...prev];
    const same = (a, b, withStatus) => a.description === b.description && (a.objectPath ?? '') === (b.objectPath ?? '') && (!withStatus || a.status === b.status);
    const open = [];
    for (const t of todos) {
      const i = free.findIndex((x) => same(x, t, true));
      if (i >= 0) { t.id = free[i].id; free.splice(i, 1); kept.add(t); } else open.push(t);
    }
    for (const t of open) {
      const i = free.findIndex((x) => same(x, t, false));
      if (i >= 0) { t.id = free[i].id; free.splice(i, 1); kept.add(t); }
    }
  }
  const seen = new Set([...kept].map((t) => t.id));
  for (const t of todos) {
    if (kept.has(t)) continue;
    t.id = uniqueTodoId(t.id, seen);
    seen.add(t.id);
  }
  rememberTodoIds(prj, todos);
}
export function uniqueTodoId(id, used) {
  if (!used.has(id)) return id;
  let n = 2;
  while (used.has(`${id}-${n}`)) n++;
  return `${id}-${n}`;
}
export function rememberTodoIds(prj, todos, ids = todos.map((t) => t.id)) {
  todoMemo.delete(prj);
  todoMemo.set(prj, todos.map((t, i) => ({ id: ids[i], description: t.description, objectPath: t.objectPath, status: t.status })));
  while (todoMemo.size > todoMemoMax) todoMemo.delete(todoMemo.keys().next().value);
}

export const todoIdsOf = (prj) => (todoMemo.get(prj) ? todoMemo.get(prj).map((x) => ({ ...x })) : null);
export function setTodoIds(prj, list) {
  if (!Array.isArray(list)) return;
  todoMemo.delete(prj);
  todoMemo.set(prj, list.map((x) => ({ ...x })));
}

const MERGEABLE = /^M-[0-9A-Fa-f]{4}\/(Catalog|Hardware|Baggages)\.xml$/;
function productContainer(sources) {
  const owner = new Map();
  const all = new Map();
  for (const s of sources) for (const n of s.names) { if (!owner.has(n)) owner.set(n, s); (all.get(n) ?? all.set(n, []).get(n)).push(s); }
  const names = [...owner.keys()];
  const byManufacturer = new Map();
  for (const n of names) {
    const m = /^(M-[0-9A-Fa-f]{4})\//.exec(n);
    if (m) (byManufacturer.get(m[1]) ?? byManufacturer.set(m[1], []).get(m[1])).push(n);
  }
  return {
    names, has: (n) => owner.has(n),
    text: (n) => {
      const list = all.get(n);
      if (list.length < 2 || !MERGEABLE.test(n)) return decodeText(owner.get(n).read(n));
      const docs = list.map((s) => child(parseXml(decodeText(s.read(n))), 'KNX'));
      for (const d of docs.slice(1)) mergeXmlTree(docs[0], d);
      return writeXml(docs[0]);
    },
    master: owner.has('knx_master.xml') ? 'knx_master.xml' : null,
    manufacturers: [...byManufacturer].map(([id, files]) => ({ id, files, signature: null })),
  };
}

export function hashValues(values) {
  const keys = Object.keys(values ?? {}).sort();
  return crypto.createHash('sha256').update(JSON.stringify(keys.map((k) => [k, values[k]]))).digest('base64url').slice(0, 22);
}

const metaIds = new WeakMap();
let metaCount = 0;
const metaSeq = (meta) => { let n = metaIds.get(meta); if (n === undefined) { n = ++metaCount; metaIds.set(meta, n); } return n; };
const deviceAppMemo = new Map();
onDropMemory((prj) => { todoMemo.delete(prj); deviceAppMemo.delete(prj); });

export function createXmlRead(ctx) {
  const { openProjects, xmlFiles, xmlMeta } = ctx;
  const docsRef = new WeakRef(xmlFiles);
  onDropMemory((prj) => { docsRef.deref()?.delete(prj); });
  const { boxOf, dirOf, filesIn, localizedTemplate, productFile, productStamp, readIndexShared, stateFile } = late(ctx, 'boxOf', 'dirOf', 'filesIn', 'localizedTemplate', 'productFile', 'productStamp', 'readIndexShared', 'stateFile');

  function metaOf(prj, box) {
    const file = rawPath(box, 'import.json');
    let st;
    try { st = fs.statSync(file); } catch {
      if (!fs.existsSync(box.dir)) throw new StoreError(404, 'Projekt nicht gefunden.');
      throw new StoreError(409, 'Die Rohdaten des Projekts fehlen.');
    }
    const key = `${st.size}/${st.mtimeMs}`;
    const hit = xmlMeta.get(prj);
    if (hit?.key === key && hit.cipher === box.cipher) return hit.meta;
    const j = readJson(file, box);
    if (!j) throw new StoreError(409, 'Die Rohdaten des Projekts sind nicht lesbar.');
    const meta = metaOfImport(j);
    xmlMeta.set(prj, { key, cipher: box.cipher, meta });
    while (xmlMeta.size > CACHE_MAX) xmlMeta.delete(xmlMeta.keys().next().value);
    return meta;
  }

  function xmlFilesEntry(prj, box) {
    const hit = xmlFiles.get(prj);
    return hit && hit.cipher === box.cipher && hit.gen === journalGen(box.dir) && hit.key === joinKeys(statKeys(box)) ? hit : null;
  }
  function docOf(prj, box) {
    const hit = xmlFilesEntry(prj, box);
    if (hit) { xmlFiles.touch(prj); return hit; }
    xmlFiles.delete(prj);
    const doc = XmlDoc.load(box);
    if (!doc) throw box.cipher ? tamperedError() : new StoreError(409, 'Das Projekt enthält keine Projekt-XML.', { code: 'noXml' });
    xmlFiles.set(prj, doc);
    return doc;
  }
  const filesOf = (prj, box) => docOf(prj, box).view;
  function xmlTree(prj, name) {
    const file = docOf(prj, boxOf(prj)).files.get(name);
    if (!file) throw new StoreError(404, 'Datei der Projekt-XML nicht gefunden.');
    return file.tree;
  }
  function primeXmlFiles(prj, box, prev, written) {
    if (!prev) return;
    const next = prev.next(box, written);
    xmlFiles.delete(prj);
    if (next) xmlFiles.set(prj, next);
  }

  function catalogOf(prj, box, meta) {
    const index = readIndexShared(prj).filter(isEntry);
    const pids = index.map((e) => e.id);
    const catKey = pids.slice().sort().join('|');
    let memo = deviceAppMemo.get(prj);
    const at = { index, meta, box, productPath: (pid) => productFile(prj, pid), outerDir: path.join(dirOf(prj), 'knxproj', 'outer'), stampOf: (pid) => productStamp(prj, pid) };
    if (memo?.meta !== meta || memo.catKey !== catKey) { memo = { meta, catKey, ...deviceAppsOf(at) }; deviceAppMemo.set(prj, memo); }
    let c = catalogAt(at, memo);
    const sig = `${metaSeq(meta)}|${catKey}|${memo.diskKey.cat}`;
    return {
      pids,
      saved: () => {
        const diskKey = deviceAppsKey(at);
        if (!isDeepStrictEqual(memo.diskKey, diskKey)) { memo = { meta, catKey, ...deviceAppsOf(at, diskKey) }; deviceAppMemo.set(prj, memo); c = catalogAt(at, memo); }
        return memo.map.size > 0;
      },
      sig,
      deviceApp: (D) => c.deviceApp(D),
    };
  }

  function deviceAppsKey(at) {
    const sha = (x) => crypto.createHash('sha1').update(x).digest('hex');
    const outerNames = filesIn(at.outerDir).filter((f) => !f.endsWith('.tmp')).sort().join('|');
    const stamps = at.index.map((e) => `${e.id}@${at.stampOf(e.id) ?? ''}`).sort().join('|');
    return { kind: 'device-app', v: 1, reader: READER_VERSION, cat: sha(`${stamps}#${outerNames}`), apps: sha(JSON.stringify(at.meta.apps ?? {})) };
  }
  function deviceAppsOf(at, diskKey = deviceAppsKey(at)) {
    const saved = readDerivedFile(at.box, 'device-app.json', diskKey);
    const obj = saved && typeof saved === 'object' ? saved : {};
    return { map: new Map(Object.entries(obj)), obj, diskKey };
  }
  function catalogAt(at, memo) {
    const { index, meta, box } = at;
    const pids = index.map((e) => e.id);
    let pd = null;
    const open = () => {
      const have = new Set(pids);
      const built = new Map(Object.entries(meta.apps).filter(([, a]) => have.has(a?.pid)).map(([appId, a]) => [appId, { pid: a.pid }]));
      for (const e of index) for (const a of e.apps ?? []) if (a?.id && !built.has(a.id)) built.set(a.id, { pid: e.id });
      const sources = [];
      for (const pid of new Set([...built.values()].map((b) => b.pid))) {
        try {
          const z = new AdmZip(fs.readFileSync(at.productPath(pid)));
          sources.push({ names: z.getEntries().filter((e) => !e.isDirectory).map((e) => e.entryName), read: (n) => z.readFile(n) });
        } catch { built.forEach((b, k) => { if (b.pid === pid) built.delete(k); }); }
      }
      sources.push({ names: filesIn(at.outerDir).filter((f) => !f.endsWith('.tmp')), read: (n) => readBytes(box, path.join(at.outerDir, ...n.split('/'))) });
      return { built, pd: coreProductData(productContainer(sources)) };
    };
    return {
      deviceApp: (D) => {
        const k = [D.productRefId, D.hardware2ProgramRefId, D.appId, D.manufacturer, D.additionalAddresses?.length ? 'zusatz' : '', D.busInterfaces?.length ? 'busif' : ''].join('|');
        if (!memo.map.has(k)) {
          pd ??= open();
          const v = JSON.parse(JSON.stringify(pd.pd.deviceApp(D, pd.built) ?? {}));
          memo.map.set(k, v);
          memo.obj[k] = v;
          writeDerivedFile(box, 'device-app.json', memo.diskKey, memo.obj);
        }
        const r = structuredClone(memo.map.get(k));
        if (!r.pid && !r.appId && D.hardware2ProgramRefId) {
          const prefix = `${D.hardware2ProgramRefId}_CI-`;
          const hit = index.find((e) => (e.items ?? []).some((it) => typeof it?.id === 'string' && it.id.startsWith(prefix)));
          if (hit) r.pid = hit.id;
        } else if (!r.pid && !r.appId && D.productRefId) {
          const hw = /^(.+?)_P-/.exec(D.productRefId)?.[1];
          const hit = hw && index.find((e) => (e.items ?? []).some((it) => typeof it?.id === 'string' && it.id.startsWith(`${hw}_`)));
          if (hit) r.pid = hit.id;
        }
        return r;
      },
    };
  }
  function primeDeviceAppsAt({ dir, box, index, meta, files, structure }) {
    const at = { index: index.filter(isEntry), meta, box, productPath: (pid) => path.join(dir, 'catalog', `${pid}.knxprod`), outerDir: path.join(dir, 'knxproj', 'outer'),
      stampOf: (pid) => { try { const st = fs.statSync(path.join(dir, 'catalog', `${pid}.knxprod`)); return `${st.size}/${st.mtimeMs}`; } catch { return null; } } };
    const c = catalogAt(at, deviceAppsOf(at));
    for (const D of xmlDevicesOf({ files, structure, box })) c.deviceApp(D);
  }
  const modelOf = (prj, d, memo = null) => {
    const key = `${d.pid}/${d.appId}`;
    let m = memo?.get(key);
    if (!m) {
      m = d.pid && d.appId ? localizedTemplate(prj, d.pid, d.appId) : null;
      if (m && memo) memo.set(key, m);
    }
    if (!m) throw new StoreError(404, 'Applikation nicht im Produkt.');
    return m;
  };

  function readManage(prj) {
    try { return readJson(path.join(dirOf(prj), 'manage.json'), PLAIN) ?? {}; } catch { return {}; }
  }

  const pristine = new Map();
  const PRISTINE_MAX = 4;
  onDropMemory((prj) => { pristine.delete(prj); });

  function adoptDerived(prj, { box, meta, files }, structure, links, p2) {
    for (const d of p2.devices) if (links[d.id] && Object.keys(links[d.id]).length) d.links = links[d.id];
    const archived = readManage(prj).archived === true;
    if (archived) p2.archived = true;
    const hit = { files, meta, s: structure, links, archived, cipher: box.cipher, p: p2, todoIds: p2.todos.map((t) => t.id) };
    if (getDeriveMode() === 'verify') {
      const fresh = projectOf({ id: prj, s: structuredClone(structure), meta, links, archived, projectId: projectIdOfFiles(files), modified: deviceModifiedOf(files) });
      assertSameDerived(p2, fresh, 'Übernommenes Projekt weicht vom frisch abgeleiteten ab:');
    }
    pristine.delete(prj);
    pristine.set(prj, hit);
    while (pristine.size > PRISTINE_MAX) pristine.delete(pristine.keys().next().value);
  }

  function linksOf(prj, box, files, s, { load = true } = {}) {
    const model = load
      ? (d) => { try { return modelOf(prj, d); } catch (e) { if (e instanceof StoreError && e.status === 404) return null; throw e; } }
      : () => { throw new ModelDeferred(); };
    return deriveLinks({ files, structure: s, devices: s.devices, model, stamp: (d) => productStamp(prj, d.pid), box });
  }
  function structureOf(prj) {
    const box = boxOf(prj);
    const meta = metaOf(prj, box);
    const files = filesOf(prj, box);
    return { box, files, s: deriveStructure({ files, catalog: catalogOf(prj, box, meta), box, shared: true }) };
  }
  function xmlLinks(prj, { load = true } = {}) {
    const { box, files, s } = structureOf(prj);
    return linksOf(prj, box, files, s, { load });
  }
  const xmlDevices = (prj) => structureOf(prj).s.devices;

  function readXmlProject(prj, { shared = false } = {}) {
    const hit = derivedHit(prj);
    alignTodoIds(prj, hit.p.todos);
    return shared ? hit.p : structuredClone(hit.p);
  }

  function derivedHit(prj) {
    openProjects.add(prj);
    const box = boxOf(prj);
    const meta = metaOf(prj, box);
    const files = filesOf(prj, box);
    const s = deriveStructure({ files, catalog: catalogOf(prj, box, meta), box, shared: true });
    const links = linksOf(prj, box, files, s);
    const archived = readManage(prj).archived === true;
    let hit = pristine.get(prj);
    if (hit && hit.files === files && hit.meta === meta && hit.s === s && hit.links === links && hit.archived === archived && hit.cipher === box.cipher) {
      hit.p.todos.forEach((t, i) => { t.id = hit.todoIds[i]; });
    } else {
      const p = projectOf({ id: prj, s: structuredClone(s), meta, links, archived, projectId: projectIdOfFiles(files), modified: deviceModifiedOf(files) });
      hit = { files, meta, s, links, archived, cipher: box.cipher, p, todoIds: p.todos.map((t) => t.id) };
      pristine.delete(prj);
      pristine.set(prj, hit);
      while (pristine.size > PRISTINE_MAX) pristine.delete(pristine.keys().next().value);
    }
    return hit;
  }

  function xmlDeviceState(prj, d, model = null, { shared = false } = {}) {
    if (!d.appId) return null;
    const box = boxOf(prj);
    const meta = metaOf(prj, box);
    const files = filesOf(prj, box);
    const structure = deriveStructure({ files, catalog: catalogOf(prj, box, meta), box, shared: true });
    const dd = deriveDevice({ files, structure, device: d, model: model ?? (() => modelOf(prj, d)), box, stamp: productStamp(prj, d.pid), shared });
    const stored = readJson(stateFile(prj, d.id), box);
    if (!stored && !Object.keys(dd.values).length) return null;
    const { values: _v, valuesSchema: _s, valuesStamp, ...view } = stored ?? {};
    const changedAt = valuesStamp && typeof valuesStamp.at === 'string' && valuesStamp.hash === hashValues(dd.values) ? valuesStamp.at : undefined;
    return { ...view, valuesSchema: VALUES_SCHEMA, values: dd.values, ...(changedAt && { changedAt }) };
  }

  function xmlParts(prj) {
    const box = boxOf(prj);
    const meta = metaOf(prj, box);
    return { box, meta, files: filesOf(prj, box), catalog: catalogOf(prj, box, meta) };
  }

  function deviceAppsMissing(prj) {
    return !xmlParts(prj).catalog.saved();
  }
  function primeDeviceApps(prj) {
    const { box, files, catalog } = xmlParts(prj);
    if (catalog.saved()) return;
    const structure = deriveStructure({ files, catalog, box, shared: true });
    for (const D of xmlDevicesOf({ files, structure, box })) catalog.deviceApp(D);
  }

  return { adoptDerived, deviceAppsMissing, primeDeviceApps, primeDeviceAppsAt, primeXmlFiles, readXmlProject, xmlDeviceState, xmlDevices, xmlFilesEntry, xmlLinks, xmlParts, xmlTree, xmlModelOf: modelOf };
}
