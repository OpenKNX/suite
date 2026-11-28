import crypto from 'node:crypto';
import { readZipDirectory, readZipEntry, rawZipEntry, decodeText } from './container.js';
import { recoverZipName } from '../../../shared/core/knxproj-container.js';
import { baggagePathsOf, BAGGAGE_REF_RE } from '../../../shared/core/knxproj-products.js';
import { writeZip } from './zip-write.js';

const APP_FILE = /^(M-[0-9A-Fa-f]{4})\/M-[0-9A-Fa-f]{4}_A-[^/]+\.xml$/;
const BAG_FILE = /^M-[0-9A-Fa-f]{4}\/Baggages\//;

export function healCandidates(info) {
  if (!info || typeof info !== 'object' || Number(info.zipNames) >= 1) return [];
  return (info.manifest ?? []).filter((m) => m?.in === 'outer' && typeof m.name === 'string' && BAG_FILE.test(m.name) && /[^\x00-\x7f]/.test(m.name))
    .map((m) => ({ name: m.name, ...(typeof m.sha256 === 'string' && { sha256: m.sha256 }) }));
}

function baggageRefs(buf, e) {
  const refs = new Set();
  for (const m of readZipEntry(buf, e).toString('latin1').matchAll(BAGGAGE_REF_RE)) refs.add(Buffer.from(m[1], 'latin1').toString('utf8'));
  return refs;
}

export function healKnxprod(buf, candidates) {
  const dir = readZipDirectory(buf).filter((e) => !e.dir);
  const have = new Set(dir.map((e) => e.name.toLowerCase()));
  const added = [];
  for (const app of dir.filter((e) => APP_FILE.test(e.name))) {
    const m = APP_FILE.exec(app.name)[1];
    const bg = dir.find((e) => e.name === `${m}/Baggages.xml`);
    if (!bg) continue;
    const paths = baggagePathsOf(m, decodeText(readZipEntry(buf, bg)));
    const known = new Set([...paths.values()].map((p) => p.toLowerCase()));
    const byPath = new Map();
    for (const c of candidates) {
      if (!c.name.startsWith(`${m}/`)) continue;
      const r = recoverZipName(c.name, (p) => known.has(p.toLowerCase()));
      if (r && known.has(r.name.toLowerCase())) byPath.set(r.name.toLowerCase(), { ...c, zipName: r.name });
    }
    if (![...byPath.keys()].some((k) => !have.has(k))) continue;
    for (const id of baggageRefs(buf, app)) {
      const k = paths.get(id)?.toLowerCase();
      const c = k && !have.has(k) ? byPath.get(k) : null;
      if (!c) continue;
      const data = c.read();
      if (!data || (c.sha256 && crypto.createHash('sha256').update(data).digest('hex') !== c.sha256)) continue;
      added.push({ name: c.zipName, from: c.name, data });
      have.add(k);
    }
  }
  if (!added.length) return null;
  const isBag = (name) => BAG_FILE.test(name);
  const bags = [...dir.filter((e) => isBag(e.name)).map((e) => ({ name: e.name, raw: rawZipEntry(buf, e) })), ...added.map((a) => ({ name: a.name, data: a.data }))]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const entries = [...dir.filter((e) => !isBag(e.name)).map((e) => ({ name: e.name, raw: rawZipEntry(buf, e) })), ...bags];
  return { buffer: writeZip(entries), added: added.map(({ name, from }) => ({ name, from })) };
}
