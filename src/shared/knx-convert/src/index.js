import { ConvertError } from './errors.js';
import { schemaOfXml, nextSchema, SCHEMA_CHAIN, SCHEMA_MIN, SCHEMA_MIN_PRODUCT, SCHEMA_MIN_PROJECT, SCHEMA_MAX, ETS5_SCHEMA, ETS6_SCHEMA, ETS6_HEAD } from './schema.js';
import { listSteps, checkTarget, checkSchema, runChain, stepsWith } from './registry.js';
import { computeProductHash, computeHardware2ProgramHash, deriveApplicationProgramFingerprint } from './hash.js';
import { parseXml, child } from './xml.js';
import { computeApplicationProgramHash } from './apphash.js';
import { rehashApplications, applyIdMap } from './rehash.js';

export { ConvertError, schemaOfXml, listSteps, nextSchema, SCHEMA_CHAIN, ETS6_HEAD, SCHEMA_MIN, SCHEMA_MIN_PRODUCT, SCHEMA_MIN_PROJECT, SCHEMA_MAX, ETS5_SCHEMA, ETS6_SCHEMA };
export { computeProductHash, computeHardware2ProgramHash, deriveApplicationProgramFingerprint, computeApplicationProgramHash, applyIdMap };

const baseName = (name) => name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
const PRODUCT_FILE = /(^|[\\/])M-[0-9A-Fa-f]+[\\/][^\\/]+\.xml$/;
const INSTALLATION_FILE = /^\d+\.xml$/;

const walkEls = (e, fn) => { fn(e); for (const c of e.children) walkEls(c, fn); };

function collectApplicationProgramHashes(input, names) {
  const map = new Map();
  for (const n of names) {
    let knx;
    try { knx = child(parseXml(input[n]), 'KNX'); } catch { continue; }
    if (!knx) continue;
    walkEls(knx, (e) => {
      if (e.name === 'ApplicationProgram' && e.attrs.Id !== undefined && e.attrs.Hash !== undefined) map.set(e.attrs.Id, e.attrs.Hash);
    });
  }
  return map;
}

const asFiles = (files) => {
  if (files instanceof Map) return Object.fromEntries(files);
  if (!files || typeof files !== 'object') throw new ConvertError('inputInvalid', 'files: Objekt { Name: Text } erwartet.');
  return files;
};

function newAggregate() {
  return { dropped: [], moved: [], added: [], notes: [], codes: [] };
}
function absorb(agg, file, r) {
  for (const k of ['dropped', 'moved', 'added']) for (const e of r[k]) agg[k].push({ file, ...e });
  for (const n of r.notes) agg.notes.push({ code: n.code, file, params: n.params });
}
function finish(agg, { changed, kind }) {
  const codes = new Set(agg.notes.map((n) => n.code));
  if (agg.dropped.length) codes.add('upgradeDropped');
  if (changed.length) codes.add('signatureNotWritten');
  if (changed.length && kind === 'product') {
    codes.add('productSignatureStale');
    const computedIn = new Set(agg.notes.filter((n) => n.code === 'productHashComputed').map((n) => n.file));
    if (changed.some((f) => !computedIn.has(f))) codes.add('productHashStale');
    const h2pComputedIn = new Set(agg.notes.filter((n) => n.code === 'hardware2ProgramHashComputed').map((n) => n.file));
    if (changed.some((f) => !h2pComputedIn.has(f))) codes.add('hardware2ProgramHashStale');
  }
  agg.codes = [...codes].sort();
  return agg;
}

function masterNote(agg, name, text, to) {
  const schema = schemaOfXml(text);
  if (schema !== null && schema < to) agg.notes.push({ code: 'masterNotConverted', file: name, params: { schema, to } });
}

export function convertProject({ files, from = null, to = ETS6_SCHEMA, options = {}, extraSteps = null } = {}) {
  const input = asFiles(files);
  const steps = stepsWith(extraSteps);
  checkTarget(to, steps);
  const names = Object.keys(input);
  const projects = names.filter((n) => baseName(n) === 'project.xml');
  if (projects.length > 1) throw new ConvertError('inputInvalid', 'Mehr als eine project.xml: ein Projekt je Aufruf.', { files: projects });
  const roleOf = (n) => (baseName(n) === 'project.xml' ? 'project' : INSTALLATION_FILE.test(baseName(n)) ? 'installation' : null);
  const todo = [...names.filter((n) => roleOf(n) === 'installation'), ...projects];
  const schemas = new Map(todo.map((n) => [n, checkSchema(n, input[n], { from, to, steps, kind: 'project' })]));
  const state = { maxPuid: projects.length ? Number(/<ProjectInformation\s[^>]*?\bLastUsedPuid="(\d+)"/.exec(input[projects[0]])?.[1]) || 0 : 0 };
  const out = { ...input };
  const changed = [];
  const results = [];
  const agg = newAggregate();
  for (const n of todo) {
    const schema = schemas.get(n);
    const r = runChain(n, input[n], { schema, to, steps, kind: 'project', ctx: { name: n, role: roleOf(n), state, options } });
    const text = options.appIdMap ? applyIdMap(r.text, options.appIdMap) : r.text;
    const rewritten = r.changed || text !== r.text;
    out[n] = text;
    if (rewritten) changed.push(n);
    results.push({ file: n, from: schema, to, changed: rewritten, steps: r.steps });
    absorb(agg, n, r.report);
  }
  for (const n of names) if (baseName(n) === 'knx_master.xml') masterNote(agg, n, input[n], to);
  return { files: out, changed, results, report: finish(agg, { changed, kind: 'project' }) };
}

export function convertProducts({ files, from = null, to = ETS6_SCHEMA, options = {}, extraSteps = null } = {}) {
  const input = asFiles(files);
  const steps = stepsWith(extraSteps);
  checkTarget(to, steps);
  const names = Object.keys(input);
  const todo = names.filter((n) => PRODUCT_FILE.test(n));
  const minProduct = options.minProductSchema ?? SCHEMA_MIN_PRODUCT;
  if (!Number.isInteger(minProduct) || minProduct < SCHEMA_MIN_PRODUCT || minProduct > SCHEMA_MIN_PROJECT) {
    throw new ConvertError('inputInvalid', `options.minProductSchema: ${SCHEMA_MIN_PRODUCT} … ${SCHEMA_MIN_PROJECT} erwartet.`, { minProductSchema: options.minProductSchema });
  }
  const schemas = new Map(todo.map((n) => [n, checkSchema(n, input[n], { from, to, steps, kind: 'product', minProduct })]));
  const applicationProgramHashes = collectApplicationProgramHashes(input, todo);
  const out = { ...input };
  const changed = [];
  const results = [];
  const agg = newAggregate();
  for (const n of todo) {
    const schema = schemas.get(n);
    const r = runChain(n, input[n], { schema, to, steps, kind: 'product', ctx: { name: n, options, applicationProgramHashes } });
    out[n] = r.text;
    if (r.changed) changed.push(n);
    results.push({ file: n, from: schema, to, changed: r.changed, steps: r.steps });
    absorb(agg, n, r.report);
  }
  let outFiles = out;
  let appIdMap = {};
  if (options.applicationHash !== false && changed.length) {
    const rh = rehashApplications({ files: out, names: todo, changedNames: new Set(changed) });
    outFiles = rh.files;
    appIdMap = rh.appIdMap;
    const nameOf = (n) => rh.renamed.get(n) ?? n;
    agg.notes = agg.notes.filter((n) => !(n.code === 'productIdsKept' && rh.hashed.has(n.file)));
    for (const n of rh.notes) agg.notes.push(n);
    for (const [n, count] of rh.h2pCounts) {
      if (!agg.notes.some((x) => x.code === 'hardware2ProgramHashComputed' && nameOf(x.file) === n)) agg.notes.push({ code: 'hardware2ProgramHashComputed', file: n, params: { count } });
    }
    for (const nt of agg.notes) if (nt.file) nt.file = nameOf(nt.file);
    for (const r of results) r.file = nameOf(r.file);
    changed.length = 0;
    for (const n of Object.keys(outFiles)) if (rh.changedNames.has(n)) changed.push(n);
    if (rh.renamed.size) agg.notes.push({ code: 'applicationIdsRenamed', file: null, params: { count: Object.keys(appIdMap).length } });
  }
  for (const n of names) if (baseName(n) === 'knx_master.xml') masterNote(agg, n, input[n], to);
  return { files: outFiles, changed, results, appIdMap, report: finish(agg, { changed, kind: 'product' }) };
}
