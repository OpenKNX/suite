import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { decodeText } from '../../../../shared/core/knxproj-container.js';
import { effectiveCharset } from '../../../../shared/core/charset.js';
import { initialValues } from '../../../../shared/core/logic.js';
import { isoTime, mapKnxprojStructure } from '../../../../shared/core/knxproj-import.js';
import { deviceOrigin, KnxprojError, ReadMemo, readKnxprojXml } from '../../../../shared/core/knxproj-read.js';
import { createInstanceCache } from '../../../../shared/core/instances.js';
import { deviceModelOf } from '../../../../shared/core/knxproj-device-model.js';
import { importDeviceLinks, importDeviceValues, relinkDevice } from '../../../../shared/core/knxproj-values.js';
import { corruptXmlError, emptyXmlError, hasXmlRoot, StoreError } from './base.js';
import { deferWrite, discardDeferred, flushDeferred, flushDeferredAsync, peekDeferred } from './deferred.js';
import { PLAIN, rawMissingError, rawPath, readBytes, writeAtomicNoSync } from './io.js';

export const READER_VERSION = 12;
export const DERIVE_CODE_VERSION = 7;

export const KO_TREE_VERSION = 1;

export const DERIVE_MODES = ['incremental', 'full', 'verify'];
let deriveMode = DERIVE_MODES.includes(process.env.OPENKNX_DERIVE_MODE) ? process.env.OPENKNX_DERIVE_MODE : 'incremental';
export const getDeriveMode = () => deriveMode;
export function setDeriveMode(mode) {
  if (!DERIVE_MODES.includes(mode)) throw new Error(`Unbekannter Modus der Ableitung: ${mode}`);
  const old = deriveMode;
  deriveMode = mode;
  return old;
}
export class DeriveVerifyError extends Error {
  constructor(message) { super(message); this.name = 'DeriveVerifyError'; }
}
export function assertSameDerived(a, b, what) {
  try {
    assert.deepStrictEqual(a, b);
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('Reihenfolge der Schlüssel weicht ab');
  } catch (e) { throw new DeriveVerifyError(`${what}
${String(e.message).slice(0, 1500)}`); }
}
export const deriveStats = { models: 0, modelsIncremental: 0, structures: 0, verified: 0, deviceMaps: 0, deviceReused: 0, deviceComputed: 0, deviceRelinked: 0, hits: {}, misses: {} };
export function resetDeriveStats() {
  Object.assign(deriveStats, { models: 0, modelsIncremental: 0, structures: 0, verified: 0, deviceMaps: 0, deviceReused: 0, deviceComputed: 0, deviceRelinked: 0, hits: {}, misses: {} });
}

const sha = (...parts) => {
  const h = crypto.createHash('sha256');
  for (const p of parts) h.update(String(p)).update('\0');
  return h.digest('hex');
};

export function stableId(kind, etsId, versuch = 0) {
  return crypto.createHash('sha256').update(`${kind}\0${etsId}\0${versuch}`).digest().subarray(0, 8).toString('base64url');
}

function stableNewId() {
  let n = 0;
  return (kind, etsId, versuch = 0) => (etsId === undefined || etsId === null ? stableId(kind, `#${n++}`, versuch) : stableId(kind, etsId, versuch));
}

const MAX_INSTALLATIONS = 32;
export function readXmlFiles(box, bytesOut = null) {
  const text = (name) => {
    try {
      const bytes = readBytes(box, rawPath(box, `project/${name}`));
      const t = decodeText(bytes);
      if (!hasXmlRoot(t)) throw emptyXmlError();
      bytesOut?.set(name, bytes);
      return t;
    } catch (e) {
      if (e?.code === 'ENOENT') return null;
      throw e;
    }
  };
  const installations = [];
  for (let i = 0; i < MAX_INSTALLATIONS; i++) {
    const t = text(`${i}.xml`);
    if (t !== null) installations.push({ file: `${i}.xml`, text: t });
  }
  if (!installations.length) return null;
  const projectXml = text('project.xml');
  if (projectXml === null) throw rawMissingError(box);
  return { projectXml, installations };
}

const hashed = new WeakMap();
const hashFiles = (files) => {
  let h = hashed.get(files);
  if (h === undefined) { h = sha(files.projectXml ?? '', ...files.installations.flatMap((f) => [f.file, f.text])); hashed.set(files, h); }
  return h;
};
const xmlKeyOf = (files) => files.docKey ?? hashFiles(files);
const persistKey = (key, files) => (files?.docKey && key.xml !== undefined ? { ...key, xml: hashFiles(files) } : key);
export const xmlContentHash = (files) => hashFiles(files);
const hashPids = (catalog) => sha(...[...(catalog?.pids ?? [])].sort());

export function projectIdOfFiles(files) {
  const text = files?.projectXml ?? files?.installations?.[0]?.text ?? '';
  return /<Project\s[^>]*\bId="(P-[0-9A-Fa-f]{4})"/.exec(text)?.[1] ?? null;
}
const modifiedOf = new WeakMap();
export function deviceModifiedOf(files) {
  let m = modifiedOf.get(files);
  if (m) return m;
  m = new Map();
  const text = files?.installations?.[0]?.text ?? '';
  for (const tag of text.matchAll(/<DeviceInstance\b[^>]*>/g)) {
    const id = /\bId="([^"]*)"/.exec(tag[0])?.[1];
    const at = isoTime(/\bLastModified="([^"]*)"/.exec(tag[0])?.[1]);
    if (id && at) m.set(id, at);
  }
  modifiedOf.set(files, m);
  return m;
}

const DEVICE_MAX = 256;
const memory = new Map();
function memOf(box) {
  const dir = box?.dir ?? '';
  let m = memory.get(dir);
  if (m && m.cipher !== (box?.cipher ?? null)) { memory.delete(dir); m = undefined; }
  if (!m) { m = { cipher: box?.cipher ?? null, struct: null, links: null, model: null, inc: null, devices: new Map(), byOrigin: new Map() }; memory.set(dir, m); while (memory.size > 16) memory.delete(memory.keys().next().value); }
  return m;
}
export function dropDerived(dir, { own = false } = {}) {
  const m = memory.get(dir ?? '');
  if (m && own) { m.struct = null; m.links = null; m.model = null; m.devices.clear(); } else memory.delete(dir ?? '');
  discardDeferred(dir ?? '', 'cache');
}

const memoryHooks = new Set();
export function onDropMemory(fn) { memoryHooks.add(fn); return () => memoryHooks.delete(fn); }
export function dropMemory(prj, reason) {
  for (const fn of memoryHooks) { try { fn(prj, reason); } catch { } }
}

function treesOf(files) {
  if (typeof files.tree !== 'function') return files;
  return {
    projectXml: files.tree('project.xml') ?? files.projectXml,
    installations: files.installations.map((f) => ({ file: f.file, text: files.tree(f.file) ?? f.text })),
  };
}

const incOf = (mem) => (mem.inc ??= { read: new ReadMemo(), map: {}, norm: {} });
const canIncrement = (files) => deriveMode !== 'full' && typeof files.tree === 'function';
const docIdOf = (files) => (typeof files?.docKey === 'string' ? files.docKey.split(':')[0] : null);
const isWarm = (mem, files) => !!mem.inc && mem.inc.read.old.size > 0 && mem.inc.docId !== undefined && mem.inc.docId === docIdOf(files);

const MODEL_MS = 30000;
const INC_MS = 5 * 60_000;
function parsedModel(files, xmlKey, box = PLAIN) {
  const mem = memOf(box);
  if (mem.model?.key === xmlKey) return mem.model.model;
  const inc = canIncrement(files) ? incOf(mem) : null;
  let model;
  try { model = readKnxprojXml(treesOf(files), inc ? { memo: inc.read } : undefined); } catch (e) {
    inc?.read.abort();
    if (e instanceof KnxprojError) throw new StoreError(400, e.text, { code: 'format' }, e.params);
    throw corruptXmlError(e);
  }
  deriveStats.models++;
  if (inc) {
    deriveStats.modelsIncremental++;
    for (const [name, n] of Object.entries(inc.read.hits)) deriveStats.hits[name] = (deriveStats.hits[name] ?? 0) + n;
    for (const [name, n] of Object.entries(inc.read.misses)) deriveStats.misses[name] = (deriveStats.misses[name] ?? 0) + n;
    inc.read.hits = {};
    inc.read.misses = {};
    inc.read.commit();
    inc.used = Date.now();
    inc.docId = docIdOf(files) ?? undefined;
  }
  let full = null;
  if (inc && deriveMode === 'verify') {
    full = readKnxprojXml(treesOf(files));
    assertSameDerived(model, full, 'Inkrementell gelesenes Modell weicht vom vollen ab:');
    deriveStats.verified++;
  }
  mem.model = { key: xmlKey, model, full, at: Date.now() };
  armModelTimer();
  return model;
}
let modelTimer = null;
function armModelTimer() {
  if (modelTimer) return;
  modelTimer = setTimeout(() => {
    modelTimer = null;
    sweepDerived(Date.now());
    if ([...memory.values()].some((m) => m.inc || m.model)) armModelTimer();
  }, MODEL_MS);
  modelTimer.unref?.();
}
export function sweepDerived(t = Date.now()) {
  for (const m of memory.values()) {
    if (m.model && t - (m.model.at ?? 0) >= MODEL_MS) m.model = null;
    if (m.inc && t - (m.inc.used ?? 0) >= INC_MS) m.inc = null;
    if (!m.inc && m.byOrigin.size) m.byOrigin = new Map();
  }
}

const sameKey = (a, b) => !!a && !!b && Object.keys(b).every((k) => a[k] === b[k]) && Object.keys(a).length === Object.keys(b).length;
function readCache(box, file, key, files = null) {
  if (!box?.dir) return null;
  const waiting = peekDeferred(file);
  if (waiting) return sameKey(waiting.key, key) ? waiting.value : null;
  let buf;
  try { buf = readBytes(box, file); } catch { return null; }
  try {
    const j = JSON.parse(buf.toString('utf8'));
    return sameKey(j?.key, persistKey(key, files)) ? j.value : null;
  } catch { return null; }
}
function writeCache(box, file, key, value, extra = {}, files = null) {
  if (!box?.dir) return;
  deferWrite(file, box.dir, 'cache', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomicNoSync(file, JSON.stringify({ key: persistKey(key, files), value, ...extra }), box, 0o600);
  }, { key, value });
}
export function readDerivedFile(box, name, key) {
  return box?.dir ? readCache(box, cacheFile(box, name), key) : null;
}
export function writeDerivedFile(box, name, key, value) {
  if (!box?.dir) return;
  const file = cacheFile(box, name);
  deferWrite(file, box.dir, 'facts', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomicNoSync(file, JSON.stringify({ key, value }), box, 0o600);
  }, { key, value });
}
export const flushDerived = (dir) => flushDeferred(dir);
export const flushDerivedAsync = (dir, opts) => flushDeferredAsync(dir, opts);
const cacheFile = (box, name) => path.join(box.dir, 'cache', name);

export function mapStable(model, deviceApp, { memo = null, deviceAppSig = null } = {}) {
  const created = isoTime(model.project?.info?.projectStart) ?? '1970-01-01T00:00:00.000Z';
  const s = mapKnxprojStructure(model, { newId: stableNewId(), now: () => created, deviceApp: (D) => deviceApp?.(D) ?? {}, memo, deviceAppSig });
  return { ...s, lastModified: isoTime(model.project?.info?.lastModified) };
}

export function deriveStructure({ files, catalog, box = PLAIN, readerVersion = READER_VERSION, shared = false } = {}) {
  if (!files) throw new StoreError(409, 'Das Projekt enthält keine Projekt-XML.');
  const xmlKey = xmlKeyOf(files);
  const key = { xml: xmlKey, reader: readerVersion, pids: hashPids(catalog) };
  const mem = memOf(box);
  if (mem.struct && sameKey(mem.struct.key, key)) return shared ? mem.struct.value : structuredClone(mem.struct.value);
  const file = box.dir ? cacheFile(box, 'structure.json') : null;
  const cached = file && !isWarm(mem, files) ? readCache(box, file, key, files) : null;
  if (cached) {
    const value = { ...cached, gaIds: new Map(cached.gaIds), key };
    mem.struct = { key, value };
    return shared ? value : structuredClone(value);
  }
  const model = parsedModel(files, xmlKey, box);
  const inc = canIncrement(files) ? incOf(mem) : null;
  const sig = inc ? catalogSig(catalog) : null;
  const s = mapStable(model, (D) => catalog?.deviceApp?.(D), inc && sig !== null ? { memo: inc.map, deviceAppSig: sig } : {});
  deriveStats.structures++;
  const report = { warnings: [...s.report.warnings], notMapped: [...s.report.notMapped], infos: [...s.report.infos] };
  for (const r of model.report) if (r.code !== 'spaceType') (r.code === 'unknownElement' ? report.notMapped : report.warnings).push(r);
  if (inc && sig !== null) { deriveStats.deviceMaps += inc.map.mapped ?? 0; inc.map.mapped = 0; }
  const value = normalizeStructure(s, report, inc && sig !== null ? inc : null);
  if (inc && deriveMode === 'verify') {
    const fullModel = mem.model?.full ?? readKnxprojXml(treesOf(files));
    const fs2 = mapStable(fullModel, (D) => catalog?.deviceApp?.(D));
    const fr = { warnings: [...fs2.report.warnings], notMapped: [...fs2.report.notMapped], infos: [...fs2.report.infos] };
    for (const r of fullModel.report) if (r.code !== 'spaceType') (r.code === 'unknownElement' ? fr.notMapped : fr.warnings).push(r);
    assertSameDerived(value, normalizeStructure(fs2, fr, null), 'Inkrementell abgeleitete Struktur weicht von der vollen ab:');
    deriveStats.verified++;
  }
  if (file) writeCache(box, file, key, value, {}, files);
  const result = { ...value, gaIds: new Map(value.gaIds), key };
  mem.struct = { key, value: result };
  return shared ? result : structuredClone(result);
}

const catalogSig = (catalog) => (typeof catalog?.sig === 'string' ? catalog.sig : null);

function normalizeStructure(s, report, inc) {
  if (!inc) return JSON.parse(JSON.stringify({ ...s, devices: s.devices.map((x) => x.device), gaIds: [...s.gaIds], report }));
  const norm = inc.norm;
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const out = {};
  for (const [k, v] of Object.entries({ ...s, report })) {
    if (k === 'devices') out.devices = v.map((x) => x.device);
    else if (k === 'gaIds') {
      if (norm.gaIds?.src !== v) norm.gaIds = { src: v, value: [...v] };
      out.gaIds = norm.gaIds.value;
    } else if (k === 'groupAddresses') {
      const n = norm.ga;
      if (!n || n.mains !== v.mains || n.ranges !== v.ranges || n.style !== v.style) norm.ga = { mains: v.mains, ranges: v.ranges, style: v.style, value: copy(v) };
      out.groupAddresses = norm.ga.value;
    } else if (v !== undefined) out[k] = copy(v);
  }
  return out;
}

const deviceModelCache = createInstanceCache({ max: 32 });
export const deviceModelFor = (template, D) => deviceModelOf(template, D, deviceModelCache);
export const instanceModelFor = (template, values) => (template?.template ? deviceModelCache.get(template, values ?? {}) : template);
const modelForDevice = (m, D) => (m?.template ? deviceModelFor(m, D) : m);
class NoModel extends Error {}
export class ModelDeferred extends Error {
  constructor() { super('Modell wird hier nicht geladen'); this.name = 'ModelDeferred'; }
}

export function deriveDevice({ files, structure, device, model, box = PLAIN, stamp = null, shared = false, relink = null } = {}) {
  const out = (v) => (shared ? v : structuredClone(v));
  if (!device?.appId) return { values: {}, links: {}, v: null, l: null };
  const key = { ...structure.key, pid: device.pid ?? '', app: device.appId, dev: device.ets?.id ?? '', code: DERIVE_CODE_VERSION };
  const mem = memOf(box);
  const hit = mem.devices.get(device.id);
  if (hit && sameKey(hit.key, key)) return out(hit.value);
  const file = box.dir ? cacheFile(box, `device-${device.id}.json`) : null;
  const cached = file && !isWarm(mem, files) ? readCache(box, file, key, files) : null;
  if (cached) { remember(mem, device.id, key, cached); return out(cached); }
  const D = parsedModel(files, structure.key.xml, box).installations[0]?.devices.find((x) => x.id === device.ets?.id);
  if (!D) throw new StoreError(404, 'Gerät nicht in der Projekt-XML gefunden.');
  const shortcuts = deriveMode !== 'full';
  function computeDevice() {
    deriveStats.deviceComputed++;
    const m = modelForDevice(typeof model === 'function' ? model() : model, D);
    const defaults = initialValues(m);
    const { charset } = effectiveCharset(m, { project: { charset: structure.charset } });
    const v = importDeviceValues(m, D, { defaults, charset });
    const l = importDeviceLinks(m, device.appId, D, structure.gaIds);
    return JSON.parse(JSON.stringify({ values: v.values, links: l.links, v, l }));
  }
  function verifyReuse(value) {
    let fresh;
    try { fresh = computeDevice(); } catch (e) {
      if (e instanceof NoModel || e instanceof ModelDeferred) return;
      throw e;
    }
    assertSameDerived(value, fresh, 'Wiederverwendetes Gerät weicht vom frisch abgeleiteten ab:');
    deriveStats.verified++;
  }
  const origin = shortcuts ? deviceOrigin(D) : null;
  const gaStamp = gaStampOf(D, structure.gaIds);
  const prev = origin ? mem.byOrigin.get(device.id) : null;
  if (prev && prev.origin === origin && prev.pid === key.pid && prev.app === key.app && prev.charset === structure.charset && prev.gaStamp === gaStamp && prev.stamp === stamp && prev.code === DERIVE_CODE_VERSION) {
    if (deriveMode === 'verify') verifyReuse(prev.value);
    deriveStats.deviceReused++;
    if (file) writeCache(box, file, key, prev.value, {}, files);
    remember(mem, device.id, key, prev.value);
    return out(prev.value);
  }
  const contentKey = box.dir && shortcuts ? { kind: 'device', reader: key.reader, code: DERIVE_CODE_VERSION, stamp, pid: key.pid, app: key.app, dev: key.dev, h: sha(JSON.stringify(D), structure.charset ?? '', gaStamp) } : null;
  const byContent = contentKey ? readDerivedFile(box, `devval-${device.id}.json`, contentKey) : null;
  if (byContent) {
    if (deriveMode === 'verify') verifyReuse(byContent);
    if (file) writeCache(box, file, key, byContent, {}, files);
    remember(mem, device.id, key, byContent);
    if (origin) rememberOrigin(mem, device.id, { origin, pid: key.pid, app: key.app, charset: structure.charset, gaStamp, stamp, code: DERIVE_CODE_VERSION, value: byContent });
    deriveStats.deviceReused++;
    return out(byContent);
  }
  let value = null;
  if (relink && shortcuts && relink.prev?.l?.refKeys && relink.charset === structure.charset) {
    const l = relinkDevice({ refKeys: { ...relink.prev.l.refKeys, ...relink.created }, refKeysW: relink.prev.l.refKeysW }, D, structure.gaIds);
    if (l) {
      value = JSON.parse(JSON.stringify({ values: relink.prev.values, links: l.links, v: relink.prev.v, l }));
      deriveStats.deviceRelinked++;
      if (deriveMode === 'verify') verifyReuse(value);
    }
  }
  value ??= computeDevice();
  if (file) writeCache(box, file, key, value, {}, files);
  remember(mem, device.id, key, value);
  if (contentKey) writeDerivedFile(box, `devval-${device.id}.json`, contentKey, value);
  if (origin) rememberOrigin(mem, device.id, { origin, pid: key.pid, app: key.app, charset: structure.charset, gaStamp, stamp, code: DERIVE_CODE_VERSION, value });
  return out(value);
}
export function xmlDeviceOf({ files, structure, device, box = PLAIN } = {}) {
  return parsedModel(files, structure.key.xml, box).installations[0]?.devices.find((x) => x.id === device.ets?.id) ?? null;
}
export function xmlDevicesOf({ files, structure, box = PLAIN } = {}) {
  return parsedModel(files, structure.key.xml, box).installations[0]?.devices ?? [];
}
export function primeDevices({ files, structure, box, items } = {}) {
  if (!box?.dir) return;
  const ets = new Map(parsedModel(files, structure.key.xml, box).installations[0]?.devices.map((x) => [x.id, x]) ?? []);
  for (const { device, value, stamp } of items) {
    const D = ets.get(device.ets?.id);
    if (!D || !device.appId) continue;
    const key = { ...structure.key, pid: device.pid ?? '', app: device.appId, dev: device.ets?.id ?? '', code: DERIVE_CODE_VERSION };
    writeCache(box, cacheFile(box, `device-${device.id}.json`), key, value, {}, files);
    const contentKey = { kind: 'device', reader: key.reader, code: DERIVE_CODE_VERSION, stamp, pid: key.pid, app: key.app, dev: key.dev, h: sha(JSON.stringify(D), structure.charset ?? '', gaStampOf(D, structure.gaIds)) };
    writeDerivedFile(box, `devval-${device.id}.json`, contentKey, value);
  }
}
function peekKey(box, file) {
  const waiting = peekDeferred(file);
  if (waiting) return waiting.key ?? null;
  try { return JSON.parse(readBytes(box, file).toString('utf8'))?.key ?? null; } catch { return null; }
}
export function deviceDerivedStale({ files, structure, device, box = PLAIN, stamp = null } = {}) {
  if (!device?.appId) return false;
  const key = { ...structure.key, pid: device.pid ?? '', app: device.appId, dev: device.ets?.id ?? '', code: DERIVE_CODE_VERSION };
  const hit = memOf(box).devices.get(device.id);
  if (hit && sameKey(hit.key, key)) return false;
  if (!box?.dir) return false;
  const k = peekKey(box, cacheFile(box, `devval-${device.id}.json`));
  if (k && k.kind === 'device' && k.reader === key.reader && k.code === DERIVE_CODE_VERSION && k.stamp === stamp && k.pid === key.pid && k.app === key.app && k.dev === key.dev) return false;
  return !readCache(box, cacheFile(box, `device-${device.id}.json`), key, files);
}

const BY_ORIGIN_MAX = 1024;
function rememberOrigin(mem, id, entry) {
  mem.byOrigin.delete(id);
  mem.byOrigin.set(id, entry);
  while (mem.byOrigin.size > BY_ORIGIN_MAX) mem.byOrigin.delete(mem.byOrigin.keys().next().value);
}
function gaStampOf(D, gaIds) {
  const seen = new Set();
  const parts = [];
  for (const c of D.comObjects ?? []) {
    for (const g of c.send ? [c.send, ...(c.links ?? [])] : c.links ?? []) {
      if (seen.has(g)) continue;
      seen.add(g);
      parts.push(`${g}=${gaIds?.get(g) ?? ''}`);
    }
  }
  return parts.join(',');
}

const linksKey = (structure) => ({ ...structure.key, kind: 'links', code: DERIVE_CODE_VERSION });
export function deriveLinks({ files, structure, devices, model, box = PLAIN, stamp = () => null } = {}) {
  const key = linksKey(structure);
  const mem = memOf(box);
  if (mem.links && sameKey(mem.links.key, key)) return mem.links.value;
  const file = box.dir ? cacheFile(box, 'links.json') : null;
  const cached = file && !isWarm(mem, files) ? readCache(box, file, key, files) : null;
  if (cached) { mem.links = { key, value: cached }; return cached; }
  const groups = new Map();
  for (const d of devices) {
    if (!d.appId) continue;
    const g = `${d.pid ?? ''}\0${d.appId}`;
    (groups.get(g) ?? groups.set(g, []).get(g)).push(d);
  }
  const found = new Map();
  let complete = true;
  let ets = null;
  for (const list of groups.values()) {
    let held;
    for (const d of list) {
      let fromModel = false;
      const load = () => {
        fromModel = true;
        if (held === undefined) held = model(d) ?? null;
        if (!held) throw new NoModel();
        return held;
      };
      let links;
      try { links = deriveDevice({ files, structure, device: d, model: load, box, stamp: stamp(d) ?? null, shared: true }).links; } catch (e) {
        if (e instanceof NoModel) { complete = false; continue; }
        if (!fromModel && e instanceof StoreError && e.status === 404) continue;
        if (!held || e instanceof DeriveVerifyError) throw e;
        ets ??= new Map(parsedModel(files, structure.key.xml, box).installations[0]?.devices.map((x) => [x.id, x]) ?? []);
        const E = ets.get(d.ets?.id);
        if (!E) continue;
        links = importDeviceLinks(modelForDevice(held, E), d.appId, E, structure.gaIds).links;
      }
      if (Object.keys(links).length) found.set(d.id, links);
    }
  }
  const out = {};
  for (const d of devices) if (found.has(d.id)) out[d.id] = found.get(d.id);
  const value = JSON.parse(JSON.stringify(out));
  if (file) writeCache(box, file, key, value, complete ? {} : { incomplete: true }, files);
  mem.links = { key, value, ...(!complete && { incomplete: true }) };
  return value;
}
export function primeLinks({ structure, links, box = PLAIN, files = null } = {}) {
  const key = linksKey(structure);
  const value = JSON.parse(JSON.stringify(links));
  if (box.dir) writeCache(box, cacheFile(box, 'links.json'), key, value, {}, files);
  memOf(box).links = { key, value };
  return value;
}

function remember(mem, id, key, value) {
  mem.devices.delete(id);
  mem.devices.set(id, { key, value });
  while (mem.devices.size > DEVICE_MAX) mem.devices.delete(mem.devices.keys().next().value);
}
