
import { child, kids } from './xml.js';

export const ATTACHMENT_DIR = 'UserFiles/';
const DIR = ATTACHMENT_DIR;
export const isEtsAppAttachment = (name) => /\.etsapp$/i.test(String(name ?? ''));
const isEtsApp = isEtsAppAttachment;
export const ETSAPP_COMMENT = 'DCA';
const commentOf = (name, comment) => {
  const c = String(comment ?? '').trim();
  return isEtsApp(name) && c === ETSAPP_COMMENT ? '' : c;
};
const low = (s) => String(s ?? '').toLowerCase();

export function projectAttachments({ userFiles = [], files = [], sizeOf = () => null } = {}, { raw = false } = {}) {
  const byLower = new Map();
  for (const f of files) if (typeof f === 'string' && f.toLowerCase().startsWith(DIR.toLowerCase()) && f.length > DIR.length) byLower.set(f.slice(DIR.length).toLowerCase(), f);
  const out = [];
  const seen = new Set();
  const add = (name, comment, path) => {
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    const size = path ? sizeOf(path) : null;
    out.push({
      name, kind: isEtsApp(name) ? 'etsApp' : 'file', comment: commentOf(name, comment), size: Number.isFinite(size) ? size : null,
      ...(raw && { path, xmlComment: comment == null ? '' : String(comment) }),
    });
  };
  for (const a of Array.isArray(userFiles) ? userFiles : []) {
    const name = String(a?.Filename ?? '').trim();
    add(name, a?.Comment, byLower.get(name.toLowerCase()) ?? null);
  }
  const rest = [...byLower.values()].filter((p) => !seen.has(p.slice(DIR.length).toLowerCase())).sort((a, b) => a.localeCompare(b));
  for (const p of rest) add(p.slice(DIR.length), null, p);
  return out;
}

export function userFilesOfXml(root) {
  return kids(child(child(child(root, 'KNX'), 'Project'), 'UserFiles'), 'UserFile').map((e) => ({ ...e.attrs }));
}

export function attachmentPath(files, name) {
  const want = low(DIR + name);
  if (!name) return null;
  return (files ?? []).find((f) => typeof f === 'string' && low(f) === want) ?? null;
}

export const ATTACHMENT_NAME_MAX = 255;
export const ATTACHMENT_COMMENT_MAX = 4000;
export function attachmentNameError(name) {
  const s = String(name ?? '');
  if (!s.trim()) return 'empty';
  if (s.length > ATTACHMENT_NAME_MAX) return 'long';
  if (/[\0-\x1f<>:"/\\|?*]/.test(s) || s === '.' || s === '..' || /[. ]$/.test(s)) return 'invalid';
  return null;
}

const str = (v) => (typeof v === 'string' ? v : '');
export function normalizeEdits(v) {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const added = [];
  const seen = new Set();
  for (const a of Array.isArray(o.added) ? o.added : []) {
    if (!a || attachmentNameError(a.name) || typeof a.file !== 'string' || seen.has(low(a.name))) continue;
    seen.add(low(a.name));
    added.push({ name: a.name, file: a.file, size: Number.isFinite(a.size) ? a.size : null, comment: str(a.comment) });
  }
  const removed = [...new Set((Array.isArray(o.removed) ? o.removed : []).filter((x) => typeof x === 'string' && x).map(low))];
  const comments = [];
  const cseen = new Set();
  for (const c of Array.isArray(o.comments) ? o.comments : []) {
    if (!c || typeof c.name !== 'string' || !c.name || cseen.has(low(c.name))) continue;
    cseen.add(low(c.name));
    comments.push({ name: c.name, comment: str(c.comment) });
  }
  return { added, removed, comments };
}
export const hasEdits = (e) => !!e && (e.added?.length > 0 || e.removed?.length > 0 || e.comments?.length > 0);

const entry = (name, xmlComment, size, extra) => ({ name, kind: isEtsApp(name) ? 'etsApp' : 'file', comment: commentOf(name, xmlComment), size, xmlComment, ...extra });

export function effectiveAttachments(base, edits) {
  const e = normalizeEdits(edits);
  const added = new Map(e.added.map((a) => [low(a.name), a]));
  const removed = new Set(e.removed);
  const comments = new Map(e.comments.map((c) => [low(c.name), c.comment]));
  const out = [];
  const used = new Set();
  for (const r of base ?? []) {
    const k = low(r.name);
    const a = added.get(k);
    if (a) { used.add(k); out.push(entry(a.name, a.comment, a.size, { path: null, added: { file: a.file, size: a.size } })); continue; }
    if (removed.has(k)) continue;
    const xml = comments.has(k) ? comments.get(k) : r.xmlComment ?? r.comment ?? '';
    out.push(entry(r.name, xml, r.size, { path: r.path ?? null }));
  }
  for (const a of e.added) if (!used.has(low(a.name))) out.push(entry(a.name, a.comment, a.size, { path: null, added: { file: a.file, size: a.size } }));
  return out;
}
export const publicAttachment = (a) => ({ name: a.name, kind: a.kind, comment: a.comment, size: a.size });

export function withAdded(edits, base, { name, file, size }) {
  const e = normalizeEdits(edits);
  const k = low(name);
  const before = effectiveAttachments(base, e).find((a) => low(a.name) === k) ?? null;
  const comment = before ? before.xmlComment : isEtsApp(name) ? ETSAPP_COMMENT : '';
  const old = e.added.find((a) => low(a.name) === k) ?? null;
  const added = e.added.filter((a) => low(a.name) !== k);
  added.push({ name: before?.name ?? name, file, size: Number.isFinite(size) ? size : null, comment });
  return { edits: { ...e, added, comments: e.comments.filter((c) => low(c.name) !== k) }, replaced: old?.file ?? null };
}

export function withRemoved(edits, base, name) {
  const e = normalizeEdits(edits);
  const k = low(name);
  const old = e.added.find((a) => low(a.name) === k) ?? null;
  const inBase = (base ?? []).some((r) => low(r.name) === k);
  return {
    edits: {
      added: e.added.filter((a) => low(a.name) !== k),
      removed: inBase && !e.removed.includes(k) ? [...e.removed, k] : e.removed,
      comments: e.comments.filter((c) => low(c.name) !== k),
    },
    freed: old?.file ?? null,
  };
}

export function withComment(edits, base, name, comment) {
  const e = normalizeEdits(edits);
  const k = low(name);
  const text = str(comment);
  if (e.added.some((a) => low(a.name) === k)) return { ...e, added: e.added.map((a) => (low(a.name) === k ? { ...a, comment: text } : a)) };
  const r = (base ?? []).find((x) => low(x.name) === k);
  const comments = e.comments.filter((c) => low(c.name) !== k);
  if (!r || (r.xmlComment ?? '') !== text) comments.push({ name: r?.name ?? name, comment: text });
  return { ...e, comments };
}

function userFilesEl(projectEl, create) {
  let uf = child(projectEl, 'UserFiles');
  if (uf || !create) return uf ?? null;
  uf = { name: 'UserFiles', attrs: {}, children: [] };
  const after = ['Installations', 'ProjectInformation'].map((n) => projectEl.children.findIndex((c) => c.name === n)).find((i) => i >= 0);
  projectEl.children.splice(after === undefined ? 0 : after + 1, 0, uf);
  return uf;
}
const setComment = (e, text) => {
  const before = e.attrs.Comment;
  if (text) e.attrs = { ...e.attrs, Comment: text };
  else if ('Comment' in e.attrs) { const { Comment: _c, ...rest } = e.attrs; e.attrs = rest; }
  return before !== e.attrs.Comment;
};

export function applyUserFileEdits(projectEl, edits) {
  const e = normalizeEdits(edits);
  if (!projectEl || !hasEdits(e)) return false;
  let changed = false;
  const addedBy = new Map(e.added.map((a) => [low(a.name), a]));
  const find = (uf, k) => uf?.children.find((c) => c.name === 'UserFile' && low(c.attrs.Filename) === k) ?? null;
  const ensure = (name) => {
    const uf = userFilesEl(projectEl, true);
    let x = find(uf, low(name));
    if (!x) { x = { name: 'UserFile', attrs: { Filename: name }, children: [] }; uf.children.push(x); changed = true; }
    return x;
  };
  for (const k of e.removed) {
    if (addedBy.has(k)) continue;
    const uf = userFilesEl(projectEl, false);
    if (!uf) continue;
    const n = uf.children.length;
    uf.children = uf.children.filter((c) => !(c.name === 'UserFile' && low(c.attrs.Filename) === k));
    if (uf.children.length !== n) changed = true;
  }
  for (const c of e.comments) if (!addedBy.has(low(c.name))) changed = setComment(ensure(c.name), c.comment) || changed;
  for (const a of e.added) changed = setComment(ensure(a.name), a.comment) || changed;
  const uf = userFilesEl(projectEl, false);
  if (uf && !uf.children.some((c) => c.name === 'UserFile')) { projectEl.children = projectEl.children.filter((c) => c !== uf); changed = true; }
  return changed;
}
