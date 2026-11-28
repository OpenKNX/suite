import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { convertProducts, schemaOfXml, ETS5_SCHEMA } from '../../../shared/knx-convert/src/index.js';

const PRODUCT_XML = /(^|[\\/])M-[0-9A-Fa-f]+[\\/][^\\/]+\.xml$/;

export function convertKnxprodBuffer(buffer, to, { extraSteps = null } = {}) {
  const zip = new AdmZip(buffer);
  const notes = [];
  const out = new Map();
  const files = [];
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  let from = null;
  for (const e of zip.getEntries()) {
    if (e.isDirectory || !PRODUCT_XML.test(e.entryName)) continue;
    const text = zip.readAsText(e);
    const s = schemaOfXml(text);
    if (s === null || s >= to) continue;
    const r = convertProducts({ files: { [e.entryName]: text }, to, extraSteps, options: { applicationHash: false, ...(to <= ETS5_SCHEMA && { head: null }) } });
    if (!r.changed.length) continue;
    out.set(e.entryName, Buffer.from(r.files[e.entryName], 'utf8'));
    files.push({ name: e.entryName.replaceAll('\\', '/'), from: sha(e.getData()), to: sha(out.get(e.entryName)) });
    notes.push(...r.report.notes);
    from = from === null ? s : Math.min(from, s);
  }
  if (!out.size) return { buffer, changed: false, notes, from: null, files };
  const next = new AdmZip();
  for (const e of zip.getEntries()) {
    if (e.isDirectory || /\.(signature|certificate)$/i.test(e.entryName)) continue;
    next.addFile(e.entryName, out.get(e.entryName) ?? e.getData());
  }
  return { buffer: next.toBuffer(), changed: true, notes, from, files };
}
