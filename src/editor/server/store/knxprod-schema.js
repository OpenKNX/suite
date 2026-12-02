import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { liftProductPackage, mergeIdMaps } from '../../../shared/core/knxproj-products-lift.js';
import { schemaInZip } from '../../../shared/core/meta.js';
import { appFacts, isEmptyBaggagesFile } from '../../core/knxproj-ets6-import.js';
import { ConvertError, ETS5_SCHEMA, schemaOfXml } from '../../../shared/knx-convert/src/index.js';
import { deflateRawEts } from '../knxproj/loaded-image.js';

const PRODUCT_XML = /(^|[\\/])M-[0-9A-Fa-f]+[\\/][^\\/]+\.xml$/;
const EMBEDDED = /^P-[0-9A-Fa-f]+(?:[\\/]|\.[^\\/]*$)/;
const BAGGAGE = /(^|[\\/])Baggages[\\/]/i;
const norm = (n) => String(n).replaceAll('\\', '/').toLowerCase();
const APP_TAG = /<ApplicationProgram\s(?:[^>"']|"[^"]*"|'[^']*')*>/;
const attrOf = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const slash = (n) => n.replaceAll('\\', '/');
export function applicationInfo(text) {
  if (!text.includes('<ApplicationProgram ')) return null;
  const tag = APP_TAG.exec(text);
  const id = tag ? attrOf(tag[0], 'Id') : undefined;
  return id ? { id, hash: attrOf(tag[0], 'Hash') ?? null } : null;
}

export function convertKnxprodBuffer(buffer, to, { extraSteps = null, deflateRaw = deflateRawEts, appSource = null, probeOnly = false, onProgress = null, knownApplications = null, dropEmptyBaggages = false } = {}) {
  const zip = new AdmZip(buffer);
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  const texts = {};
  const original = new Map();
  let behind = false;
  let newer = 0;
  for (const e of entries) {
    if (!PRODUCT_XML.test(e.entryName)) continue;
    const text = zip.readAsText(e);
    const s = schemaOfXml(text);
    if (s === null) continue;
    if (s > to) { newer += 1; continue; }
    texts[e.entryName] = text;
    original.set(e.entryName, e);
    if (s < to) behind = true;
  }
  const none = { buffer, changed: false, notes: [], from: null, files: [], removed: [], appIdMap: {}, newer, applications: applicationsOf(texts, null, null) };
  if (!behind) return none;
  const embedded = entries.filter((e) => EMBEDDED.test(e.entryName)).map((e) => e.entryName);
  const old = Object.keys(texts).some((n) => schemaOfXml(texts[n]) < 14);
  const baggages = old ? Object.fromEntries(entries.filter((e) => BAGGAGE.test(e.entryName)).map((e) => [e.entryName, e.getData()])) : null;
  const extra = new Set();
  const liftFiles = { ...texts };
  if (appSource) {
    const have = new Set(Object.values(texts).flatMap((t) => [...t.matchAll(/<ApplicationProgram\s[^>]*?Id="([^"]+)"/g)].map((m) => m[1])));
    const wanted = [...new Set(Object.values(texts).flatMap((t) => [...t.matchAll(/<ApplicationProgramRef\s[^>]*?RefId="([^"]+)"/g)].map((m) => m[1])).filter((id) => !have.has(id)))];
    if (wanted.length) {
      for (const [name, text] of Object.entries(appSource(wanted) ?? {})) {
        const v = schemaOfXml(text);
        if (v === null || v > to || name in liftFiles) continue;
        liftFiles[name] = text;
        extra.add(name);
      }
    }
  }
  const r = liftProductPackage({ files: liftFiles, embedded, baggages, to, extraSteps, deflateRaw, onProgress, knownApplications });
  if (dropEmptyBaggages) dropEmptyBaggageFiles(r);
  if (extra.size) {
    const extraTo = new Set(r.moves ? r.moves.filter((m) => extra.has(m.from)).map((m) => m.to) : extra);
    const ownOnly = (n) => !extraTo.has(n) && !extra.has(n);
    r.files = Object.fromEntries(Object.entries(r.files).filter(([n]) => ownOnly(n)));
    r.changed = r.changed.filter(ownOnly);
    r.removed = r.removed.filter(ownOnly);
    if (r.moves) r.moves = r.moves.filter((m) => !extra.has(m.from));
  }
  if (!r.changed.length && !r.removed.length) return { ...none, notes: r.notes };
  if (probeOnly) return { ...none, changed: true, notes: r.notes, from: r.from };
  const out = new Map();
  const files = [];
  for (const [name, text] of Object.entries(r.files)) {
    if (!r.changed.includes(name)) continue;
    out.set(name, Buffer.from(text, 'utf8'));
  }
  if (r.moves) {
    for (const m of r.moves) {
      if (!m.changed || m.removed || !out.has(m.to)) continue;
      const e = original.get(m.from);
      files.push({ name: m.to.replaceAll('\\', '/'), ...(m.to !== m.from && { was: m.from.replaceAll('\\', '/') }), from: sha(e.getData()), to: sha(out.get(m.to)) });
    }
  }
  const gone = new Set([...r.removed, ...Object.keys(texts)].map(norm));
  const next = new AdmZip();
  for (const e of entries) {
    if (/\.(signature|certificate)$/i.test(e.entryName) || gone.has(norm(e.entryName))) continue;
    next.addFile(e.entryName, e.getData());
  }
  for (const [name, text] of Object.entries(r.files)) next.addFile(name, out.get(name) ?? Buffer.from(text, 'utf8'));
  return { buffer: next.toBuffer(), changed: true, notes: r.notes, from: r.from, files, removed: r.removed.map((n) => n.replaceAll('\\', '/')), appIdMap: r.appIdMap, newer, applications: applicationsOf(texts, r.files, r.moves) };
}

export function planKnxprod(buffer, to) {
  const zip = new AdmZip(buffer);
  const apps = [];
  let behind = false;
  let splittable = true;
  let newer = 0;
  for (const e of zip.getEntries()) {
    if (e.isDirectory || !PRODUCT_XML.test(e.entryName)) continue;
    const text = zip.readAsText(e);
    const s = schemaOfXml(text);
    if (s === null) continue;
    if (s > to) { newer += 1; continue; }
    if (s < to) behind = true;
    if (s < ETS5_SCHEMA) splittable = false;
    const a = applicationInfo(text);
    if (a) apps.push({ name: e.entryName, schema: s, ...a });
  }
  let schema = null;
  try { schema = schemaInZip(zip); } catch { }
  return { schema, behind, splittable: behind && splittable, newer, apps };
}

export function liftApplicationFile(buffer, name, to, { deflateRaw = deflateRawEts, extraSteps = null, facts = false } = {}) {
  const zip = new AdmZip(buffer);
  const e = zip.getEntry(name);
  if (!e) throw new Error(`Datei ${name} nicht im Paket`);
  const data = e.getData();
  const text = data.toString('utf8');
  const old = applicationInfo(text);
  const r = liftProductPackage({ files: { [name]: text }, to, extraSteps, deflateRaw });
  const f = facts ? { facts: appFacts(text) } : {};
  const none = { ...f, changed: false, name, text: null, oldId: old?.id ?? null, id: old?.id ?? null, fromHash: old?.hash ?? null, hash: old?.hash ?? null, appIdMap: {}, notes: r.notes, from: null, fromSha: null, toSha: null };
  if (!r.changed.length) return none;
  const newName = r.moves?.[0]?.to ?? Object.keys(r.files)[0];
  const out = r.files[newName];
  const now = applicationInfo(out);
  return { ...f, changed: true, name: newName, text: out, oldId: old?.id ?? null, id: now?.id ?? old?.id ?? null, fromHash: old?.hash ?? null, hash: now?.hash ?? null, appIdMap: r.appIdMap, notes: r.notes, from: r.from, fromSha: sha256(data), toSha: sha256(Buffer.from(out, 'utf8')) };
}
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

function dropEmptyBaggageFiles(r) {
  for (const n of Object.keys(r.files)) {
    if (!isEmptyBaggagesFile(n.split('\\').join('/'), r.files[n])) continue;
    delete r.files[n];
    r.removed.push(n);
    r.changed = r.changed.filter((x) => x !== n);
  }
}

export function applicationFactsOf(buffer, name) {
  const e = new AdmZip(buffer).getEntry(name);
  if (!e) throw new Error(`Datei ${name} nicht im Paket`);
  return appFacts(e.getData().toString('utf8'));
}

export function addKnownApplication(known, { oldId, id, hash, fromHash }) {
  if (!oldId || !id || typeof hash !== 'string') return known;
  const had = known[oldId];
  if (had && (had.id !== id || had.hash !== hash)) throw new ConvertError('idsRenameConflict', `idsRenameConflict: ${oldId} -> ${had.id} / ${id}`, { key: oldId });
  known[oldId] = { id, hash, ...(typeof fromHash === 'string' && { fromHash }) };
  return known;
}
function applicationsOf(texts, files, moves) {
  const out = [];
  const moved = new Map((moves ?? []).map((m) => [m.from, m.to]));
  for (const [name, text] of Object.entries(texts)) {
    const old = applicationInfo(text);
    if (!old) continue;
    const now = files ? applicationInfo(files[moved.get(name) ?? name] ?? text) : old;
    out.push({ oldId: old.id, id: now?.id ?? old.id, hash: now?.hash ?? old.hash, fromHash: old.hash });
  }
  return out;
}

export function assembleKnxprod(buffer, to, { applications, knownApplications = null, extraSteps = null, deflateRaw = deflateRawEts, onProgress = null, dropEmptyBaggages = false } = {}) {
  const zip = new AdmZip(buffer);
  const sha = sha256;
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  const texts = {};
  const original = new Map();
  let behind = false;
  let newer = 0;
  const order = [];
  for (const e of entries) {
    if (!PRODUCT_XML.test(e.entryName)) continue;
    if (applications.has(e.entryName)) { order.push({ name: e.entryName, app: applications.get(e.entryName) }); continue; }
    const text = zip.readAsText(e);
    const s = schemaOfXml(text);
    if (s === null) continue;
    if (s > to) { newer += 1; continue; }
    texts[e.entryName] = text;
    original.set(e.entryName, e);
    order.push({ name: e.entryName });
    if (s < to) behind = true;
  }
  const lifted = [...applications.values()].filter(Boolean);
  const none = { buffer, changed: false, notes: [], from: null, files: [], removed: [], appIdMap: {}, newer };
  if (!behind && !lifted.length) return none;
  const embedded = entries.filter((e) => EMBEDDED.test(e.entryName)).map((e) => e.entryName);
  const r = Object.keys(texts).length ? liftProductPackage({ files: texts, embedded, baggages: null, to, extraSteps, deflateRaw, onProgress, knownApplications }) : { files: {}, changed: [], removed: [], appIdMap: {}, notes: [], moves: [], from: null };
  if (dropEmptyBaggages) dropEmptyBaggageFiles(r);
  if (!lifted.length && !r.changed.length && !r.removed.length) return { ...none, notes: r.notes };
  const moved = new Map((r.moves ?? []).map((m) => [m.from, m]));
  const results = [];
  const files = [];
  const done = new Set();
  for (const o of order) {
    if (o.app === null) continue;
    if (o.app) {
      results.push({ name: o.app.name, data: o.app.data });
      files.push({ name: slash(o.app.name), ...(o.app.name !== o.name && { was: slash(o.name) }), from: o.app.fromSha, to: o.app.toSha });
      continue;
    }
    const m = moved.get(o.name);
    const nn = m?.to ?? o.name;
    if (!(nn in r.files)) continue;
    done.add(nn);
    const data = Buffer.from(r.files[nn], 'utf8');
    results.push({ name: nn, data });
    if (m?.changed && !m.removed) files.push({ name: slash(nn), ...(nn !== o.name && { was: slash(o.name) }), from: sha(original.get(o.name).getData()), to: sha(data) });
  }
  for (const [nn, text] of Object.entries(r.files)) if (!done.has(nn)) results.push({ name: nn, data: Buffer.from(text, 'utf8') });
  const goneNames = new Set([...r.removed, ...Object.keys(texts), ...[...applications].filter(([, v]) => v).map(([k]) => k)].map(norm));
  const next = new AdmZip();
  for (const e of entries) {
    if (/\.(signature|certificate)$/i.test(e.entryName) || goneNames.has(norm(e.entryName))) continue;
    next.addFile(e.entryName, e.getData());
  }
  for (const x of results) next.addFile(x.name, x.data);
  const appIdMap = {};
  for (const a of lifted) mergeIdMaps(appIdMap, a.appIdMap);
  mergeIdMaps(appIdMap, r.appIdMap);
  const notes = [...lifted.flatMap((a) => a.notes), ...r.notes];
  let from = r.from;
  for (const a of lifted) if (a.from !== null && a.from !== undefined) from = from === null ? a.from : Math.min(from, a.from);
  return { buffer: next.toBuffer(), changed: true, notes, from, files, removed: r.removed.map(slash), appIdMap, newer };
}
