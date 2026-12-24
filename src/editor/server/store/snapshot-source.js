import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { N_ } from '../../../shared/core/i18n.js';
import { decodeText, openKnxproj } from '../knxproj/container.js';
import { knxprojProtection } from '../knxproj/rewrap.js';
import { newId, StoreError } from './projects/base.js';
import { discardDeferred } from './projects/deferred.js';
import { dropDerived, dropMemory, onDropMemory, scopeHooks } from './projects/derive.js';
import { deviceSplicer, standDevices, standModel, standSchema } from './snapshot-stand.js';
import { isLegacy } from '../../../shared/server/product-places.js';
import { rawPath, SECRET, writeAtomicNoSync } from './projects/io.js';
import { discardJournalState } from './projects/journal.js';
import { isProjectXml } from './projects/project-names.js';
import { XmlDoc } from './projects/xml-doc.js';

export const SOURCE_TTL_MS = 15 * 60_000;
export const SOURCE_RETRY_MS = 60_000;
export const SOURCE_SLOT_MS = 200;
export const SOURCE_LOADED_MAX = 3;
const SECRET_DIR = 0o700;
const UNREADABLE = new Set(['notZip', 'corrupt', 'noProject', 'missing', 'projectXmlMissing']);

const sourceGone = () => new StoreError(410, N_('Der geöffnete Sicherungsstand ist nicht mehr verfügbar – bitte erneut öffnen.'), { code: 'sourceGone' });
const cancelled = () => new StoreError(409, N_('Abgebrochen – der Sicherungsstand wurde nicht geöffnet.'), { code: 'cancelled' });
const broken = () => new StoreError(409, N_('Der Sicherungsstand ist unvollständig.'), { code: 'snapshotBroken' });
const wrongKey = () => new StoreError(409, N_('Der Sicherungsstand passt nicht zum Passwort des Projekts.'), { code: 'snapshotKey' });
const kindOf = (e) => String(e?.code ?? e?.name ?? 'Error');
const noDevice = () => new StoreError(404, 'Gerät nicht gefunden.');
const tick = () => new Promise((resolve) => { setImmediate(resolve); });

export function createSourceStore(create) {
  let ctx = null;
  const { value: store, release } = scopeHooks(() => create((c) => { ctx = c; }));
  function dispose() {
    let names = [];
    try { names = fs.readdirSync(ctx.ROOT); } catch { }
    ctx.keys.clear();
    try {
      for (const name of names) {
        const dir = path.join(ctx.ROOT, name);
        ctx.xmlFiles.delete(name);
        discardJournalState(dir);
        discardDeferred(dir);
        dropDerived(dir);
        dropMemory(name, 'delete');
      }
    } finally { release(); }
  }
  return { store, ctx, dispose };
}

export function createSnapshotSources({ projects, snapshots, createStore, dir, now = Date.now }) {
  const held = new Map();
  const running = new Map();
  const roots = new Set();
  const stuck = new Set();
  let timer = null;
  let ended = false;

  function removeRoot(root, { patient = true } = {}) {
    roots.delete(root);
    try {
      fs.rmSync(root, { recursive: true, force: true, ...(patient && { maxRetries: 5, retryDelay: 100 }) });
      stuck.delete(root);
    } catch (e) {
      if (stuck.has(root)) return;
      stuck.add(root);
      console.warn(`Geöffneter Sicherungsstand: Ordner ${path.basename(root)} lässt sich nicht löschen (${kindOf(e)}) – es wird weiter versucht.`);
    }
  }
  function dispose(inner) {
    try { inner?.dispose(); } catch (e) { console.warn(`Geöffneter Sicherungsstand: Verwerfen unvollständig (${kindOf(e)}).`); }
  }
  function discard(inner, root) {
    dispose(inner);
    removeRoot(root);
    arm();
  }
  function drop(prj) {
    const h = held.get(prj);
    if (!h) return;
    held.delete(prj);
    h.running?.controller.abort();
    for (const e of h.loaded?.values() ?? []) dispose(e.inner);
    discard(h.inner, h.root);
  }
  function expire() { for (const [prj, h] of [...held]) if (now() - h.used >= SOURCE_TTL_MS) drop(prj); }
  function tidy() {
    expire();
    for (const root of [...stuck]) removeRoot(root, { patient: false });
    arm();
  }
  function arm() {
    clearTimeout(timer);
    timer = null;
    if (!held.size && !stuck.size) return;
    const waits = [...held.values()].map((h) => h.used + SOURCE_TTL_MS - now());
    if (stuck.size) waits.push(SOURCE_RETRY_MS);
    timer = setTimeout(tidy, Math.max(1000, Math.min(...waits)));
    timer.unref?.();
  }

  function closeProject(prj) {
    const run = running.get(prj);
    if (run) { run.closed = true; run.controller.abort(); }
    drop(prj);
  }
  const close = (prj, source) => { if (held.get(prj)?.source === source) drop(prj); };
  function closeAll() {
    ended = true;
    for (const prj of new Set([...running.keys(), ...held.keys()])) closeProject(prj);
    for (const root of [...stuck]) removeRoot(root);
    arm();
  }
  const filesOf = (inner, sid) => {
    const dir = path.join(inner.ctx.ROOT, sid, 'knxproj');
    try { return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== 'journal').map((e) => path.join(e.parentPath, e.name)); } catch { return []; }
  };
  function use(prj, source) {
    expire();
    const h = held.get(prj);
    if (!h || h.source !== source) throw sourceGone();
    const files = [...h.files, ...[...h.loaded?.values() ?? []].flatMap((e) => e.files)];
    if (!files.every((f) => fs.existsSync(f))) { drop(prj); throw sourceGone(); }
    h.used = now();
    return h;
  }

  function select(h, dev) {
    if (h.current === dev) return;
    const c = h.inner.ctx;
    const fresh = h.devices.get(dev).filter((a) => !c.sourceApps.has(a));
    for (const a of fresh) c.sourceApps.add(a);
    if (fresh.length) c.forgetProductList(h.prj);
    const box = c.boxOf(h.prj);
    h.current = null;
    for (const x of h.xml) {
      x.splicer ??= deviceSplicer(x.text);
      writeAtomicNoSync(rawPath(box, `project/${x.file}`), Buffer.from(x.bom + x.splicer.only(dev), 'utf8'), box, SECRET);
    }
    c.xmlFiles.delete(h.prj);
    c.rawCache.delete(h.prj);
    c.infoCache.delete(h.prj);
    dropDerived(path.join(c.ROOT, h.prj));
    h.current = dev;
  }

  async function loadBackup(prj, h, dev, slot) {
    if (held.get(prj) !== h) throw sourceGone();
    if (h.loaded.has(dev)) return;
    if (h.latest !== dev) throw cancelled();
    const controller = new AbortController();
    h.running = { dev, controller };
    let inner = null;
    let dir2 = null;
    let release = null;
    try {
      while (slot && !(release = slot())) await sleep(SOURCE_SLOT_MS, undefined, { signal: controller.signal });
      try { projects.relieve?.('source', prj); } catch { }
      dir2 = path.join(h.root, `d${++h.seq}`);
      fs.mkdirSync(dir2, { recursive: true, mode: SECRET_DIR });
      inner = createStore(dir2);
      const { importKnxproj } = await import('../knxproj/import.js');
      const buffer = await fs.promises.readFile(h.stand);
      if (held.get(prj) !== h) throw sourceGone();
      const { project } = await importKnxproj({ projects: inner.store, buffer, password: projects.keys.get(prj)?.password, fileName: h.fileName, signal: controller.signal, allowUnsupportedMedia: true, adoptMaster: false, onlyDevice: dev });
      if (held.get(prj) !== h) throw sourceGone();
      h.loaded.set(dev, { inner, root: dir2, prj: project.id, files: filesOf(inner, project.id) });
      for (const [id, e] of h.loaded) {
        if (h.loaded.size <= SOURCE_LOADED_MAX) break;
        h.loaded.delete(id);
        discard(e.inner, e.root);
      }
    } catch (e) {
      if (dir2) discard(inner, dir2);
      if (held.get(prj) !== h) { removeRoot(h.root); throw sourceGone(); }
      if (controller.signal.aborted) throw cancelled();
      throw openError(e, 'backup');
    } finally {
      release?.();
      h.running = null;
      h.used = now();
    }
  }
  async function load(prj, source, dev, { slot } = {}) {
    const h = use(prj, source);
    if (!h.devices.has(dev)) throw noDevice();
    if (h.kind === 'checkpoint') return;
    h.latest = dev;
    if (h.running && h.running.dev !== dev) h.running.controller.abort();
    if (h.loaded.has(dev)) return;
    const run = h.queue.then(() => loadBackup(prj, h, dev, slot));
    h.queue = run.catch(() => { });
    await run;
  }
  function inside(prj, source, dev) {
    const h = use(prj, source);
    if (!h.devices.has(dev)) throw noDevice();
    if (h.kind === 'checkpoint') {
      select(h, dev);
      return { ctx: h.inner.ctx, prj: h.prj, inner: h.inner };
    }
    const e = h.loaded.get(dev);
    if (!e) throw sourceGone();
    h.loaded.delete(dev);
    h.loaded.set(dev, e);
    return { ctx: e.inner.ctx, prj: e.prj, inner: e.inner };
  }
  function get(prj, source, dev) {
    const { ctx, prj: sid, inner } = inside(prj, source, dev);
    const d = ctx.readProjectShared(sid).devices.find((x) => x.ets?.id === dev);
    return { store: inner.store, prj: sid, dev: d?.id };
  }

  function sweep() {
    expire();
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return; }
    for (const name of names) { const root = path.join(dir, name); if (!roots.has(root)) removeRoot(root); }
    arm();
  }

  async function placeCheckpoint(prj, id, box, inner, { progress, pause }) {
    const sid = newId();
    const root = path.join(inner.ctx.ROOT, sid);
    const put = (rel, bytes) => {
      const file = path.join(root, ...rel.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes, { mode: SECRET });
    };
    const total = snapshots.restoreWork(prj, 'checkpoint', id);
    progress({ step: 'files', done: 0, total });
    const paths = await snapshots.writeTo(prj, id, box, { put, progress: (x) => progress({ step: 'files', ...x, total }), tick: pause });
    if (isLegacy(root)) throw new StoreError(409, N_('Der Sicherungsstand verwendet die frühere Ablage der Produktdaten – einzelne Geräte lassen sich daraus nicht übernehmen.'), { code: 'snapshotProducts' });
    if (!paths.some((p) => isProjectXml(box, p)) || paths.includes('project.json')) throw broken();
    progress({ step: 'files', done: total, total });
    if (box.cipher) {
      put('vault.json', fs.readFileSync(path.join(box.dir, 'vault.json')));
      inner.store.unlockProject(sid, { password: projects.keys.get(prj)?.password });
    }
    return sid;
  }

  async function placeBackup(prj, id, box, root, { progress, pause }) {
    const f = snapshots.backupFile(prj, id);
    progress({ step: 'files', done: 0, total: 1 });
    const stand = path.join(root, 'stand.knxproj');
    await fs.promises.copyFile(f.path, stand);
    const buffer = await fs.promises.readFile(stand);
    await pause();
    const protection = knxprojProtection(buffer);
    if (protection === null && box.cipher) { try { openKnxproj(buffer); } catch { throw broken(); } }
    if ((protection === 'encrypted') !== !!box.cipher) throw wrongKey();
    progress({ step: 'files', done: 1, total: 1 });
    return { stand, fileName: f.file, buffer };
  }

  const listStand = (model, hardwareText) => ({ model, ...standDevices(model, hardwareText) });
  async function readBackupStand(prj, { buffer }) {
    const { openContainer, readModel } = await import('../knxproj/read.js');
    const container = openContainer(buffer, { password: projects.keys.get(prj)?.password, verify: false });
    const { project, model } = readModel(container);
    if (!project.files.includes('project.xml')) throw broken();
    return listStand(model, (m) => (container.has(`${m}/Hardware.xml`) ? container.text(`${m}/Hardware.xml`) : null));
  }
  function readCheckpointStand(inner, sid) {
    const c = inner.ctx;
    const doc = XmlDoc.load(c.boxOf(sid));
    if (!doc) throw broken();
    const xml = doc.view.installations.map(({ file, text }) => {
      const bytes = doc.files.get(file).bytes;
      return { file, text, bom: bytes?.[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF ? '\uFEFF' : '' };
    });
    const folder = c.folderFiles(sid);
    const hardwareText = (m) => { const bytes = folder.read(`${m}/Hardware.xml`); return bytes ? decodeText(bytes) : null; };
    return { ...listStand(standModel(doc.view), hardwareText), xml };
  }

  function openError(e, kind) {
    if (e?.extra?.code === 'wrongPassword' || e?.extra?.code === 'passwordRequired') return wrongKey();
    if (kind === 'backup' && UNREADABLE.has(e?.extra?.code)) return broken();
    if (e instanceof StoreError) return e;
    const at = String(e?.stack ?? '').split('\n').filter((l) => /^ {4}at /.test(l)).join('\n');
    console.error(`Sicherungsstand öffnen fehlgeschlagen: ${e?.name ?? 'Error'} ${e?.code ?? ''}\n${at}`);
    return new StoreError(500, N_('Der Sicherungsstand konnte nicht geöffnet werden: {detail}'), { code: 'source' }, { detail: kindOf(e) });
  }

  async function open(prj, { kind, id } = {}, { progress = () => {}, signal } = {}) {
    progress({ step: 'check' });
    await tick();
    if (kind !== 'checkpoint' && kind !== 'backup') throw new StoreError(400, 'Unbekannte Art des Sicherungsstands.');
    const box = projects.boxOf(prj);
    snapshots.check(prj, kind, id);
    closeProject(prj);
    tidy();
    try { projects.relieve?.('source', prj); } catch { }
    const run = { controller: new AbortController(), closed: false };
    const onAbort = () => run.controller.abort();
    if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
    running.set(prj, run);
    const still = () => {
      if (signal?.aborted || ended) throw cancelled();
      const cipher = projects.boxOf(prj).cipher;
      if (run.closed || cipher !== box.cipher) throw sourceGone();
    };
    const pause = async () => { await tick(); still(); };
    const source = newId();
    const root = path.join(dir, source);
    roots.add(root);
    let inner = null;
    try {
      still();
      fs.mkdirSync(root, { recursive: true, mode: SECRET_DIR });
      let sid = null;
      let backup = null;
      if (kind === 'checkpoint') {
        inner = createStore(root);
        sid = await placeCheckpoint(prj, id, box, inner, { progress, pause });
      } else backup = await placeBackup(prj, id, box, root, { progress, pause });
      progress({ step: 'finish' });
      await pause();
      const stand = kind === 'checkpoint' ? readCheckpointStand(inner, sid) : await readBackupStand(prj, backup);
      await pause();
      const from = standSchema(stand.model);
      const to = projects.readProjectShared(prj).etsSchema;
      if (from !== to) throw new StoreError(409, N_('Der Sicherungsstand hat Schema {from}, das Projekt Schema {to} – einzelne Geräte lassen sich daraus nicht übernehmen.'), { code: 'snapshotSchema' }, { from, to });
      held.set(prj, {
        source, root, kind, devices: stand.apps, used: now(),
        ...(kind === 'checkpoint'
          ? { inner, prj: sid, files: filesOf(inner, sid), xml: stand.xml, current: null }
          : { stand: backup.stand, fileName: backup.fileName, files: [backup.stand], loaded: new Map(), queue: Promise.resolve(), running: null, latest: null, seq: 0 }),
      });
      arm();
      return { source, devices: stand.devices };
    } catch (e) {
      discard(inner, root);
      still();
      snapshots.check(prj, kind, id);
      throw openError(e, kind);
    } finally {
      signal?.removeEventListener('abort', onAbort);
      if (running.get(prj) === run) running.delete(prj);
    }
  }

  onDropMemory((prj) => closeProject(prj));

  return { open, load, get, inside, close, closeProject, closeAll, sweep };
}
