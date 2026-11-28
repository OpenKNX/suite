import { ConvertError } from './errors.js';
import { parseXml, child, writeXml } from './xml.js';
import { computeApplicationProgramHash } from './apphash.js';
import { recomputeHardware2ProgramHashes } from './steps/step20to21.js';

const APP_TAG = /<ApplicationProgram\s(?:[^>"']|"[^"]*"|'[^']*')*>/;
const APP_ID = /^(M-[0-9A-Fa-f]{4}_A-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{2})-([0-9A-Fa-f]{4})(.*)$/;
const attrOf = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const walkEls = (e, fn) => { fn(e); for (const c of e.children) walkEls(c, fn); };

export function applyIdMap(text, map) {
  const entries = map instanceof Map ? [...map] : Object.entries(map ?? {});
  const pairs = entries.filter(([from, to]) => from !== to && from);
  if (!pairs.length) return text;
  const lookup = new Map(pairs);
  const keys = [...lookup.keys()].sort((a, b) => b.length - a.length).map(escapeRe);
  return text.replace(new RegExp(`(?<![0-9A-Za-z-])(?:${keys.join('|')})(?![0-9A-Za-z-])`, 'g'), (m) => lookup.get(m));
}

function fingerprintRenamer(renames) {
  if (!renames.size) return (s) => s;
  const alt = [...renames.keys()].map(escapeRe).join('|');
  const re = new RegExp(`(?<=-)(?:${alt})(?![0-9A-Fa-f])`, 'g');
  return (s) => s.replace(re, (m) => renames.get(m));
}

export function rehashApplications({ files, names, changedNames }) {
  const out = { ...files };
  const notes = [];
  const changed = new Set(changedNames);
  const hashed = new Set();
  const touched = new Set();
  const renames = new Map();
  const appIdMap = {};
  const conflicts = new Set();

  for (const n of names) {
    if (!changedNames.has(n)) continue;
    const text = out[n];
    if (!text.includes('<ApplicationProgram ')) continue;
    const tag = APP_TAG.exec(text);
    if (!tag) continue;
    const id = attrOf(tag[0], 'Id');
    const oldHash = attrOf(tag[0], 'Hash');
    if (id === undefined || oldHash === undefined) continue;
    let r;
    try { r = computeApplicationProgramHash(text); } catch (e) {
      if (!(e instanceof ConvertError)) throw e;
      notes.push({ code: 'applicationProgramHashSkipped', file: n, params: { reason: e.code } });
      continue;
    }
    hashed.add(n);
    notes.push({ code: 'applicationProgramHashComputed', file: n, params: { count: 1 } });
    const m = APP_ID.exec(id);
    if (r.hash !== oldHash) {
      out[n] = text.slice(0, tag.index) + tag[0].replace(/(\sHash=")[^"]*"/, `$1${r.hash}"`) + text.slice(tag.index + tag[0].length);
      changed.add(n);
      if (m) touched.add(`${m[1]}-${r.fingerprint}${m[3]}`);
    }
    if (m && m[2].toUpperCase() !== r.fingerprint) {
      const key = `${m[1].slice(m[1].lastIndexOf('_A-') + 3)}-${m[2]}`;
      if (renames.has(key) && renames.get(key) !== `${key.slice(0, -4)}${r.fingerprint}`) conflicts.add(key);
      renames.set(key, `${key.slice(0, -4)}${r.fingerprint}`);
      appIdMap[id] = `${m[1]}-${r.fingerprint}${m[3]}`;
    }
  }
  for (const key of conflicts) {
    renames.delete(key);
    notes.push({ code: 'applicationIdsRenameSkipped', file: null, params: { key } });
    for (const [from] of Object.entries(appIdMap)) if (from.includes(key)) delete appIdMap[from];
  }

  const rename = fingerprintRenamer(renames);
  const renamed = new Map();
  if (renames.size) {
    for (const n of names) {
      const text = out[n];
      for (const m of text.matchAll(/<Hardware2Program\s[^>]*?\bId="([^"]*)"/g)) {
        const to = rename(m[1]);
        if (to !== m[1]) appIdMap[m[1]] = to;
      }
      const next = rename(text);
      if (next !== text) { out[n] = next; changed.add(n); }
    }
    const result = {};
    for (const [n, text] of Object.entries(out)) {
      const nn = names.includes(n) ? rename(n) : n;
      if (nn !== n) { renamed.set(n, nn); if (changed.delete(n)) changed.add(nn); }
      result[nn] = text;
    }
    for (const k of Object.keys(out)) delete out[k];
    Object.assign(out, result);
  }

  const newNames = names.map((n) => renamed.get(n) ?? n);
  const hashes = new Map();
  for (const n of newNames) {
    const tag = out[n].includes('<ApplicationProgram ') ? APP_TAG.exec(out[n]) : null;
    if (!tag) continue;
    const id = attrOf(tag[0], 'Id');
    const h = attrOf(tag[0], 'Hash');
    if (id !== undefined && h !== undefined) hashes.set(id, h);
  }
  const ids = [...new Set([...touched, ...Object.values(appIdMap)])];
  const h2pCounts = new Map();
  if (ids.length) {
    for (const n of newNames) {
      const text = out[n];
      if (!text.includes('<Hardware2Program ') || !ids.some((id) => text.includes(id))) continue;
      let knx;
      try { knx = child(parseXml(text), 'KNX'); } catch { continue; }
      if (!knx) continue;
      let count = 0;
      walkEls(knx, (e) => {
        if (e.name === 'Hardware' && e.attrs.Id !== undefined) count += recomputeHardware2ProgramHashes(e, hashes).computed;
      });
      if (!count) continue;
      const next = writeXml(knx).replace(/(?<!\r)\n/g, '\r\n');
      if (next !== text) { out[n] = next; changed.add(n); }
      h2pCounts.set(n, count);
    }
  }
  return { files: out, renamed, changedNames: changed, appIdMap, notes, hashed, h2pCounts };
}
