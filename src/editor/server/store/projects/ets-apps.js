
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EtsAppError, etsAppPublic, readEtsApp } from '../../../../shared/core/etsapp.js';
import { nodeCodec } from '../../knxproj/codec.js';
import { productId, StoreError } from './base.js';
import { late } from './ctx.js';
import { background, rethrowFrozen } from './xml-doc.js';
import { rawPath, rawSize, readBytes, readJson, SECRET, safeRel, writeAtomic, writeJson } from './io.js';
import { ATTACHMENT_COMMENT_MAX, ATTACHMENT_DIR, attachmentNameError, hasEdits, effectiveAttachments, normalizeEdits, projectAttachments, publicAttachment, userFilesOfXml, withAdded, withComment, withRemoved } from '../../../../shared/core/project-attachments.js';

const ATT_INDEX = 'attachments.json';
const ATT_DIR = 'attachments';
const ATT_FILE_RE = /^[0-9a-f]{16}$/;

export function createEtsApps(ctx) {
  const { saveXmlProject, boxOf, checkpoint, dirOf, exists, readProject, xmlTree } = late(ctx, 'saveXmlProject', 'boxOf', 'checkpoint', 'dirOf', 'exists', 'readProject', 'xmlTree');

  const etsAppCacheFile = (prj) => path.join(dirOf(prj), 'cache', 'etsapps.json');
  function readEtsAppIndex(prj) {
    const { box, list } = current(prj);
    const apps = list.filter((a) => a.kind === 'etsApp');
    if (!apps.length) return [];
    const key = JSON.stringify(apps.map((a) => [a.name, a.size, a.added?.file ?? a.path ?? null]));
    const file = etsAppCacheFile(prj);
    let cached = null;
    try { cached = JSON.parse(readBytes(box, file).toString('utf8')); } catch (e) { if (e instanceof StoreError && e.status === 423) throw e; }
    if (cached?.key === key && Array.isArray(cached.value)) return cached.value;
    const value = [];
    for (const a of apps) {
      const f = attachmentFile(prj, a.name);
      if (!f) continue;
      try {
        const { meta, icon } = readEtsApp(f.data, { codec: nodeCodec });
        value.push({ id: productId(f.data), file: a.name, size: f.data.length, ...meta, ...(icon && { iconData: Buffer.from(icon.data).toString('base64') }) });
      } catch (e) { if (!(e instanceof EtsAppError)) throw e; }
    }
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, JSON.stringify({ key, value }), box, SECRET);
    } catch { }
    return value;
  }
  function listEtsApps(prj) {
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    return readEtsAppIndex(prj).map(etsAppPublic);
  }
  function etsAppIcon(prj, id) {
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    const e = readEtsAppIndex(prj).find((x) => x.id === id);
    if (!e?.icon || typeof e.iconData !== 'string') return null;
    return { data: Buffer.from(e.iconData, 'base64'), type: e.icon.type };
  }

  function baseAttachments(prj, box) {
    const imp = path.join(dirOf(prj), 'knxproj', 'import.json');
    if (!fs.existsSync(imp)) return [];
    let files = [];
    try { files = (JSON.parse(readBytes(box, imp).toString('utf8')).manifest ?? []).filter((m) => m?.in === 'project' && typeof m.name === 'string').map((m) => m.name); } catch (e) { if (e instanceof StoreError) throw e; }
    let userFiles = [];
    try { userFiles = userFilesOfXml(background(() => xmlTree(prj, 'project.xml'))); } catch (e) {
      if (e instanceof StoreError) { if (e.extra?.code !== 'rawMissing' && e.extra?.code !== 'noXml') throw e; } else rethrowFrozen(e);
    }
    return projectAttachments({ userFiles, files, sizeOf: (name) => (safeRel(name) ? rawSize(box, `project/${name}`) : null) }, { raw: true });
  }
  const editsOf = (prj, box) => normalizeEdits(readJson(path.join(dirOf(prj), ATT_INDEX), box));
  function current(prj) {
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    const box = boxOf(prj);
    const base = baseAttachments(prj, box);
    const edits = editsOf(prj, box);
    return { box, base, edits, list: effectiveAttachments(base, edits) };
  }
  function listAttachments(prj) {
    return current(prj).list.map(publicAttachment);
  }
  function attachmentStored(prj, file) {
    if (typeof file !== 'string' || !ATT_FILE_RE.test(file)) return null;
    const box = boxOf(prj);
    try { return readBytes(box, path.join(dirOf(prj), ATT_DIR, file)); } catch (e) { if (e instanceof StoreError) throw e; return null; }
  }
  function attachmentFile(prj, name) {
    const { box, list } = current(prj);
    const a = typeof name === 'string' ? list.find((x) => x.name === name) : null;
    if (!a) return null;
    let data = null;
    if (a.added) data = attachmentStored(prj, a.added.file);
    else if (a.path && safeRel(a.path)) {
      try { data = readBytes(box, rawPath(box, `project/${a.path}`)); } catch (e) { if (e instanceof StoreError) throw e; data = null; }
    }
    return data ? { data, name: a.name } : null;
  }
  const checkedName = (name) => {
    if (attachmentNameError(name)) throw new StoreError(400, 'Ungültiger Dateiname für einen Anhang: „{name}“.', { code: 'invalidName' }, { name: String(name ?? '').slice(0, 300) });
    return name;
  };
  const findLower = (list, name) => list.find((x) => x.name.toLowerCase() === String(name).toLowerCase()) ?? null;
  const findExact = (list, name) => (typeof name === 'string' ? list.find((x) => x.name === name) : null) ?? null;
  const writeEdits = (prj, box, edits) => writeJson(path.join(dirOf(prj), ATT_INDEX), edits, { box });

  function addAttachment(prj, { name, data, overwrite = false } = {}) {
    readProject(prj);
    checkedName(name);
    if (!Buffer.isBuffer(data)) throw new StoreError(400, 'Keine Datei empfangen.');
    let { box, base, edits, list } = current(prj);
    const before = findLower(list, name);
    if (before && !overwrite) throw new StoreError(409, 'Ein Anhang „{name}“ ist bereits vorhanden.', { code: 'exists' }, { name: before.name });
    if (before) { checkpoint(prj, 'replaceAttachment'); ({ box, base, edits, list } = current(prj)); }
    const dir = path.join(dirOf(prj), ATT_DIR);
    fs.mkdirSync(dir, { recursive: true });
    let file;
    do file = crypto.randomBytes(8).toString('hex'); while (fs.existsSync(path.join(dir, file)));
    writeAtomic(path.join(dir, file), data, box, SECRET);
    const r = withAdded(edits, base, { name, file, size: data.length });
    writeEdits(prj, box, r.edits);
    if (r.replaced) dropStored(dir, r.replaced);
    foldAttachments(prj);
    const cur = findLower(current(prj).list, name);
    return { attachment: publicAttachment(cur), replaced: !!before };
  }
  function removeAttachment(prj, name) {
    readProject(prj);
    const { box, base, edits, list } = current(prj);
    const a = findExact(list, name);
    if (!a) throw new StoreError(404, 'Anhang nicht gefunden.');
    const r = withRemoved(edits, base, a.name);
    writeEdits(prj, box, r.edits);
    if (r.freed) dropStored(path.join(dirOf(prj), ATT_DIR), r.freed);
    foldAttachments(prj);
    return { name: a.name };
  }
  function setAttachmentComment(prj, name, comment) {
    readProject(prj);
    const { box, base, edits, list } = current(prj);
    const a = findExact(list, name);
    if (!a) throw new StoreError(404, 'Anhang nicht gefunden.');
    if (a.kind === 'etsApp') throw new StoreError(400, 'Der Kommentar einer ETS App lässt sich nicht ändern.', { code: 'etsAppComment' });
    if (typeof comment !== 'string') throw new StoreError(400, 'Ungültiger Kommentar.', { code: 'invalidComment' });
    if (comment.length > ATTACHMENT_COMMENT_MAX) throw new StoreError(400, 'Der Kommentar ist zu lang (höchstens {max} Zeichen).', { code: 'commentTooLong' }, { max: ATTACHMENT_COMMENT_MAX });
    const next = withComment(edits, base, a.name, comment);
    writeEdits(prj, box, next);
    foldAttachments(prj);
    return publicAttachment(findLower(current(prj).list, a.name));
  }
  function foldAttachments(prj) {
    const { box, base, edits } = current(prj);
    if (!hasEdits(edits)) return;
    const low = (s) => String(s).toLowerCase();
    const rawFile = (name) => rawPath(box, `project/${ATTACHMENT_DIR}${name}`);
    const touch = (f) => ctx.historyTouchFile?.(prj, f);
    touch(path.join(dirOf(prj), 'knxproj', 'import.json'));
    for (const a of edits.added) touch(rawFile(a.name));
    for (const r of base) if (edits.removed.includes(low(r.name))) touch(rawFile(r.name));
    for (const a of edits.added) {
      const data = attachmentStored(prj, a.file);
      if (!data) throw new StoreError(409, 'Die angehängte Datei ist nicht lesbar.');
      fs.mkdirSync(path.dirname(rawFile(a.name)), { recursive: true });
      writeAtomic(rawFile(a.name), data, box, SECRET);
    }
    const impFile = path.join(dirOf(prj), 'knxproj', 'import.json');
    const manifestEdit = (change) => {
      const imp = readJson(impFile, box);
      if (!imp || !Array.isArray(imp.manifest)) return;
      change(imp);
      writeJson(impFile, imp, { box, backup: false });
      ctx.xmlMeta.delete(prj);
    };
    manifestEdit((imp) => {
      const of = imp.manifest.find((m) => m?.in === 'project' && m.of)?.of;
      const names = new Set(imp.manifest.filter((m) => m?.in === 'project').map((m) => low(m.name)));
      for (const a of edits.added) if (!names.has(low(`${ATTACHMENT_DIR}${a.name}`))) imp.manifest.push({ name: `${ATTACHMENT_DIR}${a.name}`, in: 'project', of });
    });
    saveXmlProject(readProject(prj), { touch: false, userFiles: edits });
    const gone = base.filter((r) => edits.removed.includes(low(r.name)) && !edits.added.some((a) => low(a.name) === low(r.name)));
    manifestEdit((imp) => {
      imp.manifest = imp.manifest.filter((m) => !(m?.in === 'project' && gone.some((r) => low(m.name) === low(r.path ?? `${ATTACHMENT_DIR}${r.name}`))));
    });
    for (const r of gone) fs.rmSync(rawFile(r.name), { force: true });
    fs.rmSync(path.join(dirOf(prj), ATT_INDEX), { force: true });
    fs.rmSync(path.join(dirOf(prj), ATT_INDEX.replace(/\.json$/, '.bak.json')), { force: true });
    fs.rmSync(path.join(dirOf(prj), ATT_DIR), { recursive: true, force: true });
  }
  function dropStored(dir, file) {
    if (!ATT_FILE_RE.test(file)) return;
    try { fs.rmSync(path.join(dir, file), { force: true }); } catch { }
  }
  return { attachmentFile, attachmentStored, addAttachment, etsAppIcon, listEtsApps, listAttachments, removeAttachment, setAttachmentComment };
}
