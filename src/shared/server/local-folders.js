import fs from 'node:fs';
import nodeOs from 'node:os';
import nodePath from 'node:path';
import { N_, format } from '../core/i18n.js';

export const MAX_ENTRIES = 5000;
const QUERIES = 3;
const PROBES = 2;
const ROOTS_CACHE_MS = 10_000;

export class LocalFolderError extends Error {
  constructor(status, code, text, params = null) {
    super(format(text, params));
    this.name = 'LocalFolderError';
    this.status = status;
    this.code = code;
    this.text = text;
    this.params = params;
  }
}

export const pathModule = (platform) => (platform === 'win32' ? nodePath.win32 : nodePath.posix);

export function normalizePath(value, { platform = process.platform, ErrorClass = LocalFolderError } = {}) {
  const bad = () => new ErrorClass(400, 'badPath', N_('Ungültiger Pfad'));
  const p = pathModule(platform);
  if (typeof value !== 'string' || !value || value.length > 4096 || value.includes('\0')) throw bad();
  if (platform === 'win32') {
    if (/^[\\/]{2}[.?][\\/]/.test(value)) throw bad();
    const drive = /^[A-Za-z]:[\\/]/.test(value);
    const unc = /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(value);
    if (!drive && !unc) throw bad();
    if (drive && value.slice(2).includes(':')) throw bad();
  } else if (!p.isAbsolute(value)) throw bad();
  const n = p.normalize(value);
  const root = p.parse(n).root;
  return n.length > root.length ? n.replace(/[\\/]+$/, '') : n;
}

export function isInside(root, target, platform = process.platform) {
  const p = pathModule(platform);
  const rel = p.relative(root, target);
  const up = rel === '..' || rel.startsWith(`..${p.sep}`) || rel.startsWith('../');
  return rel === '' || (!up && !p.isAbsolute(rel));
}

export function folderError(e, ErrorClass = LocalFolderError) {
  if (e instanceof ErrorClass) return e;
  switch (e?.code) {
    case 'ENOENT': return new ErrorClass(404, 'notFound', N_('Nicht gefunden'));
    case 'ENOTDIR': return new ErrorClass(400, 'notDir', N_('Das ist kein Ordner'));
    case 'EACCES': case 'EPERM': return new ErrorClass(403, 'denied', N_('Kein Zugriff'));
    default: return new ErrorClass(500, 'fsError', N_('Dateifehler: {reason}'), { reason: e?.code ?? e?.message ?? String(e) });
  }
}

const timeoutError = (ErrorClass) => new ErrorClass(504, 'timeout', N_('Zeitüberschreitung beim Zugriff auf das Dateisystem'));

export function withTimeout(promise, ms, ErrorClass = LocalFolderError) {
  let id;
  const limit = new Promise((_, reject) => { id = setTimeout(() => reject(timeoutError(ErrorClass)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(id));
}

export function crumbsOf(dir, platform = process.platform) {
  const p = pathModule(platform);
  const root = p.parse(dir).root;
  const out = [{ name: root, path: root }];
  let cur = root;
  for (const seg of dir.slice(root.length).split(/[\\/]+/).filter(Boolean)) { cur = p.join(cur, seg); out.push({ name: seg, path: cur }); }
  return out;
}

export async function fixedRoots({ platform, home, volumes }) {
  const roots = home ? [{ kind: 'home', name: null, path: pathModule(platform).normalize(home) }] : [];
  if (platform === 'win32') return roots;
  roots.push({ kind: 'root', name: null, path: '/' });
  if (platform === 'darwin') {
    try { for (const d of await volumes()) if (!d.name.startsWith('.')) roots.push({ kind: 'volume', name: d.name, path: `/Volumes/${d.name}` }); } catch { }
  }
  return roots;
}

export const DRIVE_LETTERS = Array.from({ length: 24 }, (_, i) => String.fromCharCode(67 + i));

export function createLocalFolders({ fsImpl = fs, platform = process.platform, homedir = () => nodeOs.homedir(), listMs = 8000, probeMs = 1500, now = () => Date.now() } = {}) {
  const p = pathModule(platform);
  const fsp = fsImpl.promises;
  const open = new Map();
  let freed = Promise.withResolvers();
  let cache = null;

  async function ask(name, path, query, ms, { max = PROBES, patient = false } = {}) {
    const key = `${name} ${path}`;
    const until = performance.now() + ms;
    const left = () => Math.max(1, until - performance.now());
    const late = () => [...open.values()].filter((o) => o.late);
    for (;;) {
      const above = late().find((o) => isInside(o.path, path, platform));
      if (!above && (open.has(key) || open.size < max)) break;
      const unasked = (e) => Object.assign(e, { unasked: !above });
      if (!patient && (above || late().length >= max)) throw unasked(timeoutError(LocalFolderError));
      await withTimeout(above ? above.running.catch(() => {}) : freed.promise, left()).catch((e) => { throw unasked(e); });
    }
    if (!open.has(key)) {
      const entry = { path, late: false };
      entry.running = query().finally(() => { open.delete(key); freed.resolve(); freed = Promise.withResolvers(); });
      entry.running.catch(() => {});
      open.set(key, entry);
    }
    const entry = open.get(key);
    try { return await withTimeout(entry.running, left()); } finally { if (open.get(key) === entry) entry.late = true; }
  }
  const readdir = (dir, ms, options) => ask('readdir', dir, () => fsp.readdir(dir, { withFileTypes: true }), ms, options);

  async function buildRoots() {
    const roots = await fixedRoots({ platform, home: homedir(), volumes: () => readdir('/Volumes', probeMs) });
    if (platform !== 'win32') return roots;
    for (const letter of DRIVE_LETTERS) {
      const root = { name: `${letter}:`, path: `${letter}:\\` };
      try {
        const real = await ask('realpath', root.path, () => fsp.realpath(root.path), probeMs);
        roots.push({ kind: real.startsWith('\\\\') ? 'network' : 'drive', ...root });
      } catch (e) {
        if (e?.code === 'timeout') roots.push({ kind: e.unasked ? 'drive' : 'network', ...root });
        else if (e?.code === 'EPERM' || e?.code === 'EACCES') roots.push({ kind: 'drive', ...root });
      }
    }
    return roots;
  }
  function roots() {
    const t = now();
    if (!cache || t - cache.at > ROOTS_CACHE_MS) cache = { at: t, value: buildRoots() };
    return cache.value;
  }

  async function isFolder(d, full) {
    if (d.isDirectory()) return true;
    if (!d.isSymbolicLink()) return false;
    try { return (await ask('stat', full, () => fsp.stat(full), probeMs)).isDirectory(); } catch (e) { return e?.unasked ? null : false; }
  }

  async function read(dir) {
    const until = performance.now() + listMs;
    const dirents = await readdir(dir, listMs, { max: QUERIES, patient: true });
    const folders = [];
    let truncated = false;
    for (const d of dirents) {
      if (d.name.startsWith('.')) continue;
      const path = p.join(dir, d.name);
      if (d.isSymbolicLink() && performance.now() > until) { truncated = true; continue; }
      const folder = await isFolder(d, path);
      if (folder === null) truncated = true;
      if (!folder) continue;
      if (folders.length >= MAX_ENTRIES) return { folders, truncated: true };
      folders.push({ name: d.name, path });
    }
    return { folders, truncated };
  }
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

  async function openFolder(dir) {
    const { folders, truncated } = await read(dir).catch((e) => { throw folderError(e); });
    const up = p.dirname(dir);
    return { path: dir, parent: up === dir ? null : up, crumbs: crumbsOf(dir, platform), folders: folders.sort((a, b) => byName(a.name, b.name)), truncated };
  }

  async function list(value) {
    const wanted = value === undefined || value === null ? null : normalizePath(value, { platform });
    const all = await roots();
    if (wanted) return { ...await openFolder(wanted), roots: all };
    let failed = null;
    for (const root of all.filter((x) => x.kind !== 'network')) {
      try { return { ...await openFolder(root.path), roots: all }; } catch (e) { failed ??= e; }
    }
    throw failed ?? folderError({ code: 'ENOENT' });
  }

  return { list };
}
