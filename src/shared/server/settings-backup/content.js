import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataLayout, projectLayout } from '../../repo/data-layout.mjs';
import { IMAGE_EXTS } from '../../core/image-type.js';
import { LEGACY, PROJECT_DIR } from '../product-places.js';
import { sleepSync } from '../rename-retry.mjs';

const SCOPES = ['settings', 'data', 'full'];
const STORED = /\.(knxprod|knxproj|etsapp|zip|gz|7z|jpe?g|png|gif|webp)$/i;
const NEVER = /\.bak(\.|$)|\.(tmp|seal-tmp|clear-tmp|openknx-tmp)$/i;
const TEMP = /\.(tmp|seal-tmp|clear-tmp)$/i;
const OWN_UPLOAD = /\.openknx-tmp$/i;
const WRITE_LOG = /\.writes\b.*\.json$/i;
const LOCKS = /^LOCK(\.takeover)?$/;
const REMOVE = { recursive: true, force: true, maxRetries: 5, retryDelay: 100 };
const PROJECT_ID = /^[A-Za-z0-9_-]+$/;
const SMALL_JSON = 1024 * 1024;
const ATTEMPTS = 3;
const SHARED = ['keyring', 'connections', 'language', 'theme', 'access', 'settingsBackup', 'mcpAccess', 'mcpToken', 'mcpInstructionsBase', 'mcpInstructions', 'mcpLogSettings'];

const failure = (code, cause) => Object.assign(new Error(`settings backup content: ${code}`, cause ? { cause } : undefined), { code });
const isGone = (e) => e?.code === 'ENOENT' || e?.code === 'ENOTDIR';

function lstat(file, fsImpl) {
  try { return fsImpl.lstatSync(file); } catch (e) { if (isGone(e)) return null; throw failure('contentBusy', e); }
}
function readdir(dir, fsImpl) {
  try { return fsImpl.readdirSync(dir).sort(); } catch (e) { if (isGone(e)) return []; throw failure('contentBusy', e); }
}

function collector(root, fsImpl) {
  const list = [];
  const reach = (target) => {
    let at = root;
    let st = null;
    for (const part of path.relative(root, target).split(path.sep)) {
      at = path.join(at, part);
      st = lstat(at, fsImpl);
      if (!st || st.isSymbolicLink()) return null;
    }
    return st;
  };
  const add = (file, st, extra) => list.push({
    name: path.relative(root, file).split(path.sep).join('/'), path: file, size: st.size, mtimeMs: st.mtimeMs,
    ...(STORED.test(file) && { store: true }), ...extra,
  });
  const walk = (dir, extra, match, deep, skip, above) => {
    for (const name of readdir(dir, fsImpl)) {
      if (skip(name, above)) continue;
      const file = path.join(dir, name);
      const st = lstat(file, fsImpl);
      if (st?.isDirectory() && deep) walk(file, extra, match, deep, skip, [...above, name]);
      else if (st?.isFile() && match(name)) add(file, st, extra);
    }
  };
  const never = (name) => NEVER.test(name);
  const folder = (dir, extra, match, deep, skip = never) => { if (reach(dir)?.isDirectory()) walk(dir, extra, match, deep, skip, []); };
  return {
    list,
    reach,
    file(file, extra) { const st = reach(file); if (st?.isFile()) add(file, st, extra); },
    flat: (dir, match, extra) => folder(dir, extra, match, false),
    tree: (dir, extra, skip) => folder(dir, extra, () => true, true, skip),
  };
}

const skipRaw = (name, above) => TEMP.test(name)
  || (above.length === 0 && name === 'import.bak.json')
  || (above.length === 1 && (above[0] === LEGACY.project || PROJECT_DIR.test(above[0])) && /\.bak$/i.test(name));

function unfinished(dir, fsImpl) {
  const layout = projectLayout(dir);
  if (readdir(layout.work.dir, fsImpl).some((op) => lstat(path.join(layout.work.dir, op, 'COMMIT'), fsImpl))) return true;
  return readdir(layout.knxproj, fsImpl).filter((n) => n === LEGACY.project || PROJECT_DIR.test(n)).some((folder) => {
    const files = readdir(path.join(layout.knxproj, folder), fsImpl);
    return files.some((n) => n.endsWith('.tmp')) && files.some((n) => n.endsWith('.bak'));
  });
}

function projectEntries(root, id, fsImpl) {
  const layout = projectLayout(path.join(dataLayout(root).editor.projects, id));
  const c = collector(root, fsImpl);
  if (!c.reach(layout.dir)?.isDirectory()) return null;
  const broken = unfinished(layout.dir, fsImpl);
  const project = { project: id };
  const all = () => false;
  c.tree(layout.knxproj, project, broken ? all : skipRaw);
  c.tree(layout.products, project, broken ? all : undefined);
  c.tree(layout.attachments, project, broken ? all : (name) => TEMP.test(name));
  c.tree(layout.view, { ...project, volatile: true }, broken ? all : undefined);
  if (broken) c.tree(layout.work.dir, project, (name) => LOCKS.test(name));
  for (const file of [layout.catalogIndex, layout.attachmentsIndex, layout.summary, layout.manage, layout.coverNone, layout.vault]) c.file(file, project);
  for (const ext of IMAGE_EXTS) c.file(`${layout.cover}.${ext}`, project);
  return { list: c.list, broken };
}

export function listContent(root, scope, { fsImpl = fs } = {}) {
  const rank = SCOPES.indexOf(scope);
  if (rank < 0) throw new Error(`listContent: unbekannter Umfang ${scope}`);
  const l = dataLayout(root);
  const c = collector(root, fsImpl);
  const volatile = { volatile: true };

  c.file(l.version);
  c.file(l.editor.settings);
  c.file(l.editor.view, volatile);
  c.file(l.editor.secureAccess);
  c.file(l.devices.settings);
  c.file(l.devices.devicesJson);
  c.file(l.devices.hardware);
  c.file(l.devices.view, volatile);
  c.file(l.virtual.settings);
  c.tree(l.virtual.states, undefined, (name) => NEVER.test(name) || WRITE_LOG.test(name));
  for (const key of SHARED) c.file(l.shared[key]);

  if (rank >= 1) {
    c.file(l.shared.catalogIndex);
    c.flat(l.shared.products, (n) => n.endsWith('.knxprod'));
    c.flat(l.shared.catalogState, (n) => n.endsWith('.json'));
    c.file(path.join(l.devices.catalogImports, 'index.json'));
    c.flat(l.devices.catalogImports, (n) => /^[0-9a-f]{64}\.zip$/.test(n));
    c.file(l.devices.catalogFavorites);
    c.tree(l.devices.files, undefined, (name) => OWN_UPLOAD.test(name));
  }

  if (rank >= 2) {
    const projects = l.editor.projects;
    if (c.reach(projects)?.isDirectory()) {
      for (const id of readdir(projects, fsImpl)) {
        if (PROJECT_ID.test(id)) for (const entry of projectEntries(root, id, fsImpl)?.list ?? []) c.list.push(entry);
      }
    }
    for (const dir of [l.shared.catalogOnline, l.shared.master, l.shared.icons, l.devices.catalogAssets, l.devices.catalogImages]) c.tree(dir, volatile);
    c.flat(l.devices.catalog, (n) => /^catalog-.*\.json$/.test(n), volatile);
  }

  return c.list;
}

function contentOf(file, fsImpl) {
  let data;
  try { data = fsImpl.readFileSync(file); } catch (e) { throw failure('contentBusy', e); }
  try {
    const doc = JSON.parse(data.toString('utf8'));
    if (doc && typeof doc === 'object') delete doc.savedAt;
    data = JSON.stringify(doc, (key, value) => (key === 'lastUsedAt' ? undefined : value));
  } catch { }
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function digestOf(list, { scope, fsImpl = fs } = {}) {
  if (!SCOPES.includes(scope)) throw new Error(`digestOf: unbekannter Umfang ${scope}`);
  const hash = crypto.createHash('sha256').update(`openknx-settings-backup\0${scope}\n`);
  for (const e of list.filter((x) => !x.volatile).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const state = e.name.endsWith('.json') && e.size <= SMALL_JSON ? contentOf(e.path, fsImpl) : `${e.size}\0${e.sourceMtimeMs ?? e.mtimeMs}`;
    hash.update(`${e.name}\0${state}\n`);
  }
  return hash.digest('hex');
}

const signature = (list) => list.map((e) => `${e.name}\0${e.size}\0${e.mtimeMs}`).join('\n');

function stageProject(root, id, workDir, fsImpl, pauseMs) {
  const dir = path.join(dataLayout(root).editor.projects, id);
  const stage = path.join(workDir, id);
  let cause;
  let previous = null;
  let moved = false;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      fsImpl.rmSync(stage, REMOVE);
      const before = projectEntries(root, id, fsImpl);
      if (!before) return [];
      const state = signature(before.list);
      let ready = true;
      if (before.broken) {
        moved ||= previous !== null && state !== previous;
        ready = attempt === ATTEMPTS && previous !== null && !moved;
        previous = state;
      }
      if (ready) {
        const copies = before.list.map((e) => {
          const copy = path.join(stage, ...e.name.split('/').slice(3));
          fsImpl.mkdirSync(path.dirname(copy), { recursive: true });
          fsImpl.copyFileSync(e.path, copy);
          const st = fsImpl.statSync(copy);
          return { ...e, path: copy, size: st.size, mtimeMs: st.mtimeMs, sourceMtimeMs: e.mtimeMs };
        });
        const after = projectEntries(root, id, fsImpl);
        if (after && after.broken === before.broken && signature(after.list) === state) return copies;
      }
    } catch (e) {
      if (e?.code === 'ENOSPC' || e?.code === 'EDQUOT') throw failure('diskFull', e);
      cause = e;
    }
    if (!lstat(dir, fsImpl)) return [];
    if (attempt < ATTEMPTS) sleepSync(pauseMs);
  }
  throw failure('contentBusy', cause);
}

export function clearStage(workDir, { fsImpl = fs } = {}) {
  try { fsImpl.rmSync(workDir, REMOVE); } catch { }
}

export function stageProjects(list, workDir, { fsImpl = fs, pauseMs = 500 } = {}) {
  clearStage(workDir, { fsImpl });
  const staged = list.filter((e) => !e.project);
  const samples = new Map(list.filter((e) => e.project).map((e) => [e.project, e]));
  try {
    for (const [id, e] of samples) {
      const root = path.resolve(e.path, ...e.name.split('/').map(() => '..'));
      try {
        for (const copy of stageProject(root, id, workDir, fsImpl, pauseMs)) staged.push(copy);
      } catch (e) {
        if (e?.code === 'contentBusy') e.project = id;
        throw e;
      }
    }
  } catch (e) {
    clearStage(workDir, { fsImpl });
    throw e;
  }
  return staged;
}
